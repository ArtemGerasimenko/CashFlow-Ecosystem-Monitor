import { config } from "../config.js";
const API_BASES = [
  (config.lbankApiBase || "https://api.lbkex.com").replace(/\/$/, ""),
  "https://api.lbank.info"
];
const SYMBOL = "ecr_usdt";

async function get(path) {
  let lastError;
  for (const base of [...new Set(API_BASES)]) {
    try {
      const response = await fetch(`${base}${path}`, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(10000),
        cache: "no-store"
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json = await response.json();
      if (json?.result === false || json?.result === "false" || (json?.error_code && Number(json.error_code) !== 0)) {
        throw new Error(json?.msg || json?.message || `API error ${json.error_code}`);
      }
      return json;
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`LBank API: ${lastError?.message || "нет ответа"}`);
}
const numeric = value => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (Number.isFinite(n)) return n;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const percent = value => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(String(value).trim().replace(/%$/, ""));
  return Number.isFinite(n) ? n : null;
};

let statsCandlesCache = { at: 0, data: null, promise: null };
async function getLBankStatsCandles() {
  const now = Date.now();
  if (statsCandlesCache.data && now - statsCandlesCache.at < config.statsPollIntervalMs) return statsCandlesCache.data;
  if (statsCandlesCache.promise) return statsCandlesCache.promise;
  statsCandlesCache.promise = fetchLBankCandles(900);
  try {
    const data = await statsCandlesCache.promise;
    statsCandlesCache = { at: Date.now(), data, promise: null };
    return data;
  } catch (error) {
    statsCandlesCache.promise = null;
    throw error;
  }
}
function derive24hChange(candles, currentRate) {
  if (!Array.isArray(candles) || !candles.length || !(currentRate > 0)) return null;
  const now = Math.floor(Date.now() / 1000);
  const target = now - 86400;
  const reference = candles
    .filter(c => Number(c.timestamp) > 0 && Number(c.close) > 0)
    .map(c => ({ ...c, age: Math.abs(Number(c.timestamp) - target) }))
    .sort((a, b) => a.age - b.age)[0];
  // 15-minute history can arrive a little late; tolerate up to two hours.
  if (!reference || reference.age > 7200) return null;
  return (currentRate / Number(reference.close) - 1) * 100;
}
function payload(json) {
  return json?.data ?? json;
}
function normalizeLevels(rows) {
  return (Array.isArray(rows) ? rows : []).map(level => {
    const rate = numeric(level?.[0] ?? level?.rate ?? level?.price);
    const amountBase = numeric(level?.[1] ?? level?.amount ?? level?.quantity);
    return { rate, amountBase, amountQuoted: rate !== null && amountBase !== null ? rate * amountBase : null, orders: null };
  }).filter(x => x.rate > 0 && x.amountBase > 0);
}
function normalizeCandles(rows) {
  return (Array.isArray(rows) ? rows : []).map(c => {
    if (Array.isArray(c)) return {
      timestamp: numeric(c[0]), open: numeric(c[1]), high: numeric(c[2]),
      low: numeric(c[3]), close: numeric(c[4]), volume: numeric(c[5])
    };
    return {
      timestamp: numeric(c.timestamp), open: numeric(c.open), high: numeric(c.high),
      low: numeric(c.low), close: numeric(c.close), volume: numeric(c.qty ?? c.volume)
    };
  }).filter(c => c.timestamp !== null && [c.open,c.high,c.low,c.close,c.volume].every(v => v !== null))
    .map(c => ({ ...c, timestamp: c.timestamp > 1e12 ? Math.floor(c.timestamp / 1000) : c.timestamp }));
}
function unwrapTicker(raw) {
  const item = Array.isArray(raw) ? raw[0] : raw;
  return item?.ticker ? { ...item.ticker, timestamp: item.timestamp } : item;
}
export async function fetchLBankMarket() {
  const [tickerResponse, bookResponse] = await Promise.all([
    get(`/v2/ticker/24hr.do?symbol=${SYMBOL}`),
    get(`/v2/depth.do?symbol=${SYMBOL}&size=100`)
  ]);
  const ticker = unwrapTicker(payload(tickerResponse));
  if (!ticker) throw new Error("LBank: ECR/USDT не найден в 24h ticker");
  const book = payload(bookResponse);
  const bids = normalizeLevels(book?.bids).sort((a,b) => b.rate-a.rate);
  const asks = normalizeLevels(book?.asks).sort((a,b) => a.rate-b.rate);
  const lastRate = numeric(ticker.latest ?? ticker.last ?? ticker.price);
  if (!(lastRate > 0)) throw new Error("LBank: текущая цена ECR/USDT недоступна");
  const bestBid = bids[0]?.rate ?? null;
  const bestAsk = asks[0]?.rate ?? null;
  const spread = bestBid > 0 && bestAsk > 0 ? bestAsk-bestBid : null;
  // Prefer explicitly percentage-valued ticker fields. Some API variants
  // expose `change` as an absolute price delta, so derive the percentage
  // from real 15-minute candles when no percentage field is present.
  let change24h = percent(ticker.changePercent ?? ticker.cr ?? ticker.change_percent);
  if (change24h === null) {
    try { change24h = derive24hChange(await getLBankStatsCandles(), lastRate); }
    catch (error) { console.warn("LBank 24h candle fallback unavailable:", error?.message || error); }
  }
  return {
    source: "LBank public spot market API",
    symbol: "ECR/USDT",
    lastRate,
    bestBid,
    bestAsk,
    spread,
    change24h,
    high24h: numeric(ticker.high),
    low24h: numeric(ticker.low),
    volumeBase24h: numeric(ticker.vol),
    volumeQuote24h: numeric(ticker.turnover),
    bids,
    asks,
    receivedAt: new Date().toISOString(),
    apiTimestamp: numeric(ticker.timestamp ?? book?.timestamp)
  };
}
const INTERVALS = new Map([
  // Official LBank V3 identifiers.
  [60,"1m"],[300,"5m"],[900,"15m"],[1800,"30m"],
  [3600,"1h"],[14400,"4h"],[28800,"8h"],[43200,"12h"],[86400,"1d"]
]);

async function getV3Candles(interval, limit = 500) {
  const response = await fetch("https://openapi.lbank.com/api/v3/market/kline", {
    method: "POST",
    headers: {
      "accept": "application/json",
      "content-type": "application/json"
    },
    body: JSON.stringify({
      category: "spot",
      symbol: "ecr_usdt",
      interval,
      limit
    }),
    signal: AbortSignal.timeout(12000),
    cache: "no-store"
  });
  if (!response.ok) throw new Error(`LBank V3 kline: HTTP ${response.status}`);
  const json = await response.json();
  if (Number(json?.code) !== 200) {
    throw new Error(json?.message || `LBank V3 kline: API code ${json?.code ?? "unknown"}`);
  }
  const rows = json?.data?.list ?? json?.data?.rows ?? json?.data?.items ?? json?.data?.data ?? json?.data;
  const candles = normalizeCandles(rows);
  if (!candles.length) throw new Error("LBank V3: история свечей пуста");
  return candles;
}

export async function fetchLBankCandles(interval = 900) {
  const type = INTERVALS.get(Number(interval));
  if (!type) throw new Error("LBank: неподдерживаемый интервал свечей");

  // V3 supports an explicit spot symbol, interval and limit (up to 1000).
  // Omitting the time bounds asks LBank for the most recent candles rather
  // than anchoring the query at the current second and returning a tiny tail.
  try {
    const candles = await getV3Candles(type, 500);
    return candles
      .sort((a,b) => a.timestamp-b.timestamp)
      .slice(-500);
  } catch (v3Error) {
    // Keep V2 as a compatibility fallback for regions where V3 is unavailable.
    const time = Math.floor(Date.now()/1000) - (Number(interval) * 500);
    const response = await get(`/v2/kline.do?symbol=${SYMBOL}&type=${({
      60:"minute1",300:"minute5",900:"minute15",1800:"minute30",
      3600:"hour1",14400:"hour4",28800:"hour8",43200:"hour12",86400:"day1"
    })[Number(interval)]}&size=500&time=${time}`);
    const candles = normalizeCandles(payload(response));
    if (!candles.length) {
      throw new Error(`LBank: V3 history failed (${v3Error.message}); V2 returned no candles`);
    }
    return candles.sort((a,b)=>a.timestamp-b.timestamp).slice(-500);
  }
}
