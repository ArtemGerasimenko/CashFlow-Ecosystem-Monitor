import { config } from "./config.js";
import { readState, updateSource } from "./store.js";
import { fetchWinanceMarket } from "./adapters/winance.js";
import { fetchBlackBitMarket } from "./adapters/blackbit.js";
import { fetchErubMarket } from "./adapters/erub.js";
import { fetchLBankMarket } from "./adapters/lbank.js";

const adapters = {
  blackbit: async () => ({ data: await fetchBlackBitMarket() }),
  winance: async () => ({ data: await fetchWinanceMarket() }),
  erub: async () => ({ data: await fetchErubMarket() }),
  lbank: async () => ({ data: await fetchLBankMarket() })
};
const inFlight = new Map();
const lastHistoryRecordAt = new Map();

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
  if (name === "lbank" && !(Number(data.lastRate) > 0)) throw new Error("LBank: текущая цена ECR/USDT отсутствует");
  return { status: "live", message: "Данные получены" };
}

async function refreshSource(name, { forceHistory = false } = {}) {
  if (inFlight.has(name)) return inFlight.get(name);
  const task = (async () => {
    try {
      const result = await adapters[name]();
      const now = Date.now();
      const recordHistory = forceHistory || !lastHistoryRecordAt.has(name) || now - lastHistoryRecordAt.get(name) >= config.statsPollIntervalMs;
      // LBank exposes live quotes and 24h statistics in the same ticker response.
      // Keep the 24h summary on the 30s display cadence while refreshing price/book every 5s.
      if (name === "lbank" && !recordHistory) {
        const previous = readState().sources?.lbank?.data;
        if (previous) {
          for (const key of ["change24h", "high24h", "low24h", "volumeBase24h", "volumeQuote24h"]) {
            result.data[key] = previous[key] ?? result.data[key];
          }
        }
      }
      const validation = validate(name, result.data);
      await updateSource(name, {
        ok: validation.ok !== false,
        source: name,
        status: validation.status,
        message: validation.message,
        data: result.data,
        checkedAt: new Date().toISOString()
      }, { recordHistory });
      if (recordHistory) lastHistoryRecordAt.set(name, now);
    } catch (error) {
      await updateSource(name, {
        ok: false,
        source: name,
        status: "error",
        message: error?.message || String(error),
        checkedAt: new Date().toISOString()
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
    // All exchange quotes and order books share the 5-second market cadence.
    // The eRub website reference rates remain on the 10-second cadence.
    { name: "fast-market", names: ["blackbit", "lbank", "winance"], interval: config.fastPollIntervalMs },
    { name: "standard-market", names: ["erub"], interval: config.standardPollIntervalMs }
  ];
  const timers = new Set();
  const schedule = (group, delay) => {
    if (stopped) return;
    const timer = setTimeout(() => run(group), delay);
    timers.add(timer);
    timer.unref?.();
  };
  const run = async group => {
    if (stopped) return;
    const startedAt = Date.now();
    try { await refreshSources(group.names); }
    catch (error) { console.error(`Monitor ${group.name} refresh failed:`, error); }
    if (!stopped) schedule(group, Math.max(0, group.interval - (Date.now() - startedAt)));
  };
  for (const group of groups) run(group);
  return () => {
    stopped = true;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  };
}
