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
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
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
  return {
    source: "LBank public spot market API",
    symbol: "ECR/USDT",
    lastRate,
    bestBid,
    bestAsk,
    spread,
    change24h: numeric(ticker.change),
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
  [60,"minute1"],[300,"minute5"],[900,"minute15"],[1800,"minute30"],
  [3600,"hour1"],[14400,"hour4"],[28800,"hour8"],[43200,"hour12"],[86400,"day1"]
]);
export async function fetchLBankCandles(interval = 900) {
  const type = INTERVALS.get(Number(interval));
  if (!type) throw new Error("LBank: неподдерживаемый интервал свечей");
  const time = Math.floor(Date.now()/1000);
  const response = await get(`/v2/kline.do?symbol=${SYMBOL}&type=${type}&size=500&time=${time}`);
  return normalizeCandles(payload(response));
}
