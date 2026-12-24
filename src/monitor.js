import { config } from "./config.js";
import { readState, updateSource } from "./store.js";
import { fetchWinanceMarket } from "./adapters/winance.js";
import { fetchBlackBitMarket } from "./adapters/blackbit.js";
import { fetchErubMarket } from "./adapters/erub.js";

const adapters = {
  blackbit: async () => ({ data: await fetchBlackBitMarket() }),
  winance: async () => ({ data: await fetchWinanceMarket() }),
  erub: async () => ({ data: await fetchErubMarket() }),
};
const inFlight = new Map();
const lastHistoryRecordAt = new Map();
const sourceHealth = new Map();
const SOURCE_TIMEOUT_MS = 90000;

function healthFor(name) {
  return sourceHealth.get(name) || { attempts: 0, successes: 0, consecutiveFailures: 0, lastAttemptAt: null, lastSuccessAt: null, lastError: null, durationMs: null };
}

function validate(name, data) {
  if (!data || typeof data !== "object") throw new Error("Источник вернул пустые данные");
  if (name === "blackbit") {
    if (!(Number(data.bestBid) > 0) || !(Number(data.bestAsk) > 0) || Number(data.bestBid) >= Number(data.bestAsk)) {
      throw new Error("BlackBit: некорректные лучшие цены стакана");
    }
    if (!Array.isArray(data.bids) || !data.bids.length || !Array.isArray(data.asks) || !data.asks.length) {
      throw new Error("BlackBit: отсутствует одна из сторон стакана");
    }
    if (!(Number(data.lastRate) > 0)) throw new Error("BlackBit: отсутствует текущая цена");
  }
  if (name === "winance") {
    for (const [key, pairName] of [["erubUsdt", "ERUB/USDT"], ["erubRub", "ERUB/RUB"]]) {
      const pair = data.pairs?.[key];
      if (!pair || !Number.isFinite(Number(pair.rate)) || Number(pair.rate) <= 0) {
        throw new Error(`Winance: отсутствует корректная последняя цена ${pairName}`);
      }
    }
    for (const [key, book] of Object.entries(data.orderBooks || {})) {
      if (book?.ok && (!(Number(book.bestBid) > 0) || !(Number(book.bestAsk) > 0) || Number(book.bestBid) >= Number(book.bestAsk))) {
        throw new Error(`Winance ${key}: некорректные лучшие цены стакана`);
      }
    }
  }
  if (name === "erub") {
    if (!Array.isArray(data.rates)) throw new Error("eRub: список курсов отсутствует");
    for (const [from, to] of [["USDT", "ERUB"], ["RUB", "ERUB"]]) {
      const match = data.rates.find(rate => rate?.from === from && rate?.to === to);
      if (!match || !Number.isFinite(Number(match.rate)) || Number(match.rate) <= 0) {
        throw new Error(`eRub: отсутствует корректный курс ${from} → ${to}`);
      }
    }
    if (data.totalBought == null || !Number.isFinite(Number(data.totalBought)) || Number(data.totalBought) < 0) {
      throw new Error("eRub: некорректное значение total_bought");
    }
  }
  return { status: "live", message: "Данные получены" };
}

async function refreshSource(name, { forceHistory = false } = {}) {
  if (inFlight.has(name)) return inFlight.get(name);
  const task = (async () => {
    const startedAt = Date.now();
    const previousHealth = healthFor(name);
    const health = { ...previousHealth, attempts: previousHealth.attempts + 1, lastAttemptAt: new Date(startedAt).toISOString() };
    sourceHealth.set(name, health);
    try {
      // A hung upstream must not block future scheduler cycles indefinitely.
      let timeout;
      const result = await Promise.race([
        adapters[name](),
        new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error(`${name}: тайм-аут обновления после ${SOURCE_TIMEOUT_MS / 1000} сек.`)), SOURCE_TIMEOUT_MS); })
      ]).finally(() => clearTimeout(timeout));
      const validation = validate(name, result.data);
      const now = Date.now();
      const recordHistory = forceHistory || !lastHistoryRecordAt.has(name) || now - lastHistoryRecordAt.get(name) >= config.statsPollIntervalMs;
      const successfulAt = new Date(now).toISOString();
      const nextHealth = {
        ...health,
        successes: health.successes + 1,
        consecutiveFailures: 0,
        lastSuccessAt: successfulAt,
        lastError: null,
        durationMs: now - startedAt
      };
      sourceHealth.set(name, nextHealth);
      await updateSource(name, {
        ok: true,
        source: name,
        status: validation.status,
        message: validation.message,
        data: result.data,
        checkedAt: successfulAt,
        lastSuccessfulAt: successfulAt,
        health: { ...nextHealth }
      }, { recordHistory });
      if (recordHistory) lastHistoryRecordAt.set(name, now);
    } catch (error) {
      const previous = readState().sources?.[name];
      const message = error?.message || String(error);
      const nextHealth = {
        ...health,
        consecutiveFailures: health.consecutiveFailures + 1,
        lastError: message,
        durationMs: Date.now() - startedAt
      };
      sourceHealth.set(name, nextHealth);
      console.error(`[monitor:${name}] refresh failed (${nextHealth.consecutiveFailures} consecutive): ${message}`);
      await updateSource(name, {
        ok: false,
        source: name,
        status: "error",
        message,
        ...(previous?.data ? { data: previous.data } : {}),
        lastSuccessfulAt: previous?.lastSuccessfulAt || previous?.data?.receivedAt || null,
        checkedAt: new Date().toISOString(),
        health: { ...nextHealth }
      }, { recordHistory: false });
    }
  })();
  inFlight.set(name, task);
  try { await task; } finally { inFlight.delete(name); }
}

async function refreshSources(names, options = {}) {
  await Promise.all(names.map(name => refreshSource(name, options)));
  return readState();
}

export async function refreshAll() {
  return refreshSources(Object.keys(adapters), { forceHistory: true });
}
export function getSnapshot() { return readState(); }

export function startScheduler() {
  let stopped = false;
  const groups = [
    { name: "fast-market", names: ["blackbit", "winance"], interval: config.fastPollIntervalMs },
    { name: "standard-market", names: ["erub"], interval: config.standardPollIntervalMs }
  ];
  const timers = new Set();
  const schedule = (group, delay) => {
    if (stopped) return;
    const timer = setTimeout(async () => {
      timers.delete(timer);
      if (stopped) return;
      const startedAt = Date.now();
      await refreshSources(group.names);
      if (!stopped) schedule(group, Math.max(250, group.interval - (Date.now() - startedAt)));
    }, delay);
    timers.add(timer);
    timer.unref?.();
  };
  // Start all sources immediately; subsequent cycles are scheduled only after
  // the previous cycle finishes, preventing overlapping upstream requests.
  for (const group of groups) schedule(group, 0);
  return () => {
    stopped = true;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  };
}
