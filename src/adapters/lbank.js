import { config } from "../config.js";
const API_BASES = [
  (config.lbankApiBase || "https://api.lbkex.com").replace(/\/$/, ""),
  "https://api.lbank.info"
];
const SYMBOL = "ecr_usdt";
// LBank V3 tickers use compact symbols (e.g. BTCUSDT), while depth and V2
// endpoints use the underscored market symbol (e.g. btc_usdt).
const V3_TICKER_SYMBOL = "ECRUSDT";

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
  // Prefer a real historical candle near the 24h point. Sparse ECR trading
  // can leave gaps, so tolerate up to 12h and expose no fabricated value.
  if (!reference || reference.age > 43200) return null;
  return (currentRate / Number(reference.close) - 1) * 100;
}
function payload(json) {
  return json?.data ?? json;
}
function findTicker(value, depth = 0) {
  if (!value || depth > 7) return null;
  if (Array.isArray(value)) {
    for (const item of value) { const found = findTicker(item, depth + 1); if (found) return found; }
    return null;
  }
  if (typeof value !== "object") return null;
  if (value.ticker && typeof value.ticker === "object") return { ...value.ticker, timestamp: value.timestamp ?? value.ts ?? value.ticker.timestamp };
  if (value.latest != null || value.last != null || value.price != null || value.lastPrice != null) return value;
  for (const key of ["data", "result", "ticker", "list", "rows", "items"]) {
    const found = findTicker(value[key], depth + 1);
    if (found) return found;
  }
  return null;
}
function findCandleRows(value, depth = 0) {
  if (!value || depth > 6) return [];
  if (Array.isArray(value)) {
    if (value.length && (Array.isArray(value[0]) || (value[0] && typeof value[0] === "object"))) return value;
    for (const item of value) { const found = findCandleRows(item, depth + 1); if (found.length) return found; }
    return [];
  }
  if (typeof value === "object") {
    for (const key of ["data", "candles", "list", "rows", "items", "result"]) {
      const found = findCandleRows(value[key], depth + 1);
      if (found.length) return found;
    }
  }
  return [];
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
      low: numeric(c[3]), close: numeric(c[4]), volume: numeric(c[5] ?? 0)
    };
    return {
      timestamp: numeric(c.timestamp ?? c.time ?? c.t ?? c.date),
      open: numeric(c.open ?? c.o), high: numeric(c.high ?? c.h),
      low: numeric(c.low ?? c.l), close: numeric(c.close ?? c.c),
      volume: numeric(c.qty ?? c.volume ?? c.v ?? 0)
    };
  }).filter(c => c.timestamp !== null && c.timestamp > 0 &&
    [c.open,c.high,c.low,c.close,c.volume].every(v => v !== null))
    .map(c => ({ ...c, timestamp: c.timestamp > 1e12 ? Math.floor(c.timestamp / 1000) : c.timestamp }));
}
function unwrapTicker(raw) {
  return findTicker(raw);
}
async function postV3(path, body) {
  const response = await fetch(`https://openapi.lbank.com${path}`, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "ex-timestamp": String(Date.now() * 1_000_000)
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
    cache: "no-store"
  });
  if (!response.ok) throw new Error(`LBank V3 ${path}: HTTP ${response.status}`);
  const json = await response.json();
  if (Number(json?.code) !== 200) throw new Error(json?.message || `LBank V3 ${path}: API code ${json?.code ?? "unknown"}`);
  return json?.data ?? json;
}

async function fetchTickerV3() {
  const data = await postV3("/api/v3/market/tickers", { category: "spot", symbols: [V3_TICKER_SYMBOL] });
  const ticker = findTicker(data);
  if (!ticker) throw new Error("LBank V3: тикер ECR/USDT не найден");
  return {
    ...ticker,
    latest: ticker.lastPrice ?? ticker.latest ?? ticker.price,
    high: ticker.highestPrice24 ?? ticker.high,
    low: ticker.lowestPrice24 ?? ticker.low,
    vol: ticker.volume24 ?? ticker.vol,
    turnover: ticker.turnover24 ?? ticker.turnover,
    change: ticker.price24hPcnt != null ? Number(ticker.price24hPcnt) * 100 : ticker.change,
    timestamp: ticker.ts ?? ticker.timestamp
  };
}

async function fetchDepthV3() {
  return postV3("/api/v3/market/depth", { category: "spot", symbol: SYMBOL, depth: 100 });
}

export async function fetchLBankMarket() {
  let ticker, book, tickerSource = "LBank V3", bookSource = "LBank V3";
  const failures = [];
  try { ticker = await fetchTickerV3(); }
  catch (error) {
    failures.push(`V3 ticker: ${error?.message || error}`);
    try {
      ticker = unwrapTicker(payload(await get(`/v2/ticker/24hr.do?symbol=${SYMBOL}`)));
      tickerSource = "LBank V2 fallback";
    } catch (fallbackError) { failures.push(`V2 ticker: ${fallbackError?.message || fallbackError}`); }
  }
  try { book = await fetchDepthV3(); }
  catch (error) {
    failures.push(`V3 depth: ${error?.message || error}`);
    try {
      book = payload(await get(`/v2/depth.do?symbol=${SYMBOL}&size=100`));
      bookSource = "LBank V2 fallback";
    } catch (fallbackError) { failures.push(`V2 depth: ${fallbackError?.message || fallbackError}`); }
  }
  if (!ticker) throw new Error(`LBank: не удалось получить актуальный тикер ECR/USDT. ${failures.join("; ")}`);
  const lastRate = numeric(ticker.latest ?? ticker.last ?? ticker.price ?? ticker.lastPrice);
  if (!(lastRate > 0)) throw new Error("LBank: API вернул некорректную текущую цену ECR/USDT");
  const bids = normalizeLevels(book?.bids).sort((a,b) => b.rate-a.rate);
  const asks = normalizeLevels(book?.asks).sort((a,b) => a.rate-b.rate);
  const bestBid = bids[0]?.rate ?? numeric(ticker.bid1Price) ?? null;
  const bestAsk = asks[0]?.rate ?? numeric(ticker.ask1Price) ?? null;
  const spread = bestBid > 0 && bestAsk > 0 ? bestAsk-bestBid : null;
  let change24h = percent(ticker.changePercent ?? ticker.change_percent ?? ticker.priceChangePercent ??
    ticker.price_change_percent ?? ticker.change24h ?? ticker.change_24h ?? ticker.cr ?? ticker.change);
  if (change24h === null) {
    try { change24h = derive24hChange(await getLBankStatsCandles(), lastRate); }
    catch (error) { console.warn("LBank 24h candle fallback unavailable:", error?.message || error); }
  }
  return {
    source: `${tickerSource} public spot market API${book ? ` + ${bookSource} order book` : ""}`,
    symbol: "ECR/USDT",
    lastRate,
    bestBid,
    bestAsk,
    spread,
    change24h,
    stats24h: { change24h, source: change24h !== null ? "LBank 24h ticker or 15m candles" : "24h statistic unavailable" },
    high24h: numeric(ticker.highestPrice24 ?? ticker.high),
    low24h: numeric(ticker.lowestPrice24 ?? ticker.low),
    volumeBase24h: numeric(ticker.volume24 ?? ticker.vol),
    volumeQuote24h: numeric(ticker.turnover24 ?? ticker.turnover),
    bids,
    asks,
    receivedAt: new Date().toISOString(),
    apiTimestamp: numeric(ticker.ts ?? ticker.timestamp ?? book?.snapshotTime ?? book?.timestamp)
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
  const candles = normalizeCandles(findCandleRows(json));
  if (!candles.length) throw new Error("LBank V3: история свечей пуста");
  return candles;
}

export async function fetchLBankCandles(interval = 900) {
  const type = ({60:"minute1",300:"minute5",900:"minute15",1800:"minute30",3600:"hour1",14400:"hour4",28800:"hour8",43200:"hour12",86400:"day1"})[Number(interval)];
  if (!type) throw new Error("LBank: неподдерживаемый интервал свечей");

  // Use the documented V2 endpoint first: its `time` parameter is Unix seconds
  // and its response is data: [[timestamp, open, high, low, close, volume]].
  const startSeconds = Math.floor(Date.now() / 1000) - Number(interval) * 500;
  let v2Error;
  try {
    const response = await get(`/v2/kline.do?symbol=${SYMBOL}&type=${type}&size=500&time=${startSeconds}`);
    const candles = normalizeCandles(findCandleRows(response));
    if (candles.length) return candles.sort((a,b) => a.timestamp-b.timestamp).slice(-500);
    v2Error = new Error("V2 returned no usable candles");
  } catch (error) { v2Error = error; }

  // V3 fallback for gateways where V2 is unavailable.
  try {
    const candles = await getV3Candles(({60:"1m",300:"5m",900:"15m",1800:"30m",3600:"1h",14400:"4h",28800:"8h",43200:"12h",86400:"1d"})[Number(interval)], 500);
    return candles.sort((a,b) => a.timestamp-b.timestamp).slice(-500);
  } catch (v3Error) {
    throw new Error(`LBank: V2 history failed (${v2Error?.message || "unknown"}); V3 history failed (${v3Error?.message || "unknown"})`);
  }
}
