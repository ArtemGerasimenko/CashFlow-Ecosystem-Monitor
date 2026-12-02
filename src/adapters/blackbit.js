import { config } from "../config.js";

const base = config.blackbitBaseUrl.replace(/\/$/, "");
const PAIR_NAME = "ECR/USDT";
const DEFAULT_PAIR_ID = "6";

async function get(path) {
  const response = await fetch(`${base}${path}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(12000),
    cache: "no-store"
  });
  if (!response.ok) throw new Error(`BlackBit ${path}: HTTP ${response.status}`);
  const json = await response.json();
  if (json?.status != null && Number(json.status) !== 200) {
    throw new Error(`BlackBit ${path}: API status ${json.status}`);
  }
  if (json?.result != null && json.result !== "ok") {
    throw new Error(`BlackBit ${path}: API result ${json.result}`);
  }
  return json;
}

function collectObjects(value, out = []) {
  if (Array.isArray(value)) {
    for (const item of value) collectObjects(item, out);
  } else if (value && typeof value === "object") {
    if (typeof value.name === "string" && value.name.toUpperCase() === PAIR_NAME) out.push(value);
    for (const [key, child] of Object.entries(value)) {
      if (key !== "name") collectObjects(child, out);
    }
  }
  return out;
}

function normalizeLevels(value) {
  if (!Array.isArray(value)) return [];
  return value.map(level => ({
    rate: Number(level?.rate),
    amountBase: Number(level?.amount_base),
    amountQuoted: Number(level?.amount_quoted),
    orders: Number(level?.orders)
  })).filter(level =>
    Number.isFinite(level.rate) &&
    Number.isFinite(level.amountBase) &&
    Number.isFinite(level.amountQuoted)
  );
}


let candlesCache = { pairId: null, at: 0, data: null, promise: null };
async function getCachedMarketCandles(pairId) {
  const now = Date.now();
  if (candlesCache.pairId === pairId && candlesCache.data && now - candlesCache.at < config.statsPollIntervalMs) return candlesCache.data;
  if (candlesCache.promise) return candlesCache.promise;
  candlesCache.promise = (async () => {
    const end = Math.floor(Date.now() / 1000);
    const response = await get(`/site/graph_data?currency_pair=${encodeURIComponent(pairId)}&values=500&interval=900&end_time=${end}`);
    const raw = Array.isArray(response?.data) ? response.data
      : Array.isArray(response?.data?.data) ? response.data.data
      : Array.isArray(response?.result) ? response.result : [];
    const candles = raw.map(candle => ({
      timestamp: Number(candle.timestamp ?? candle.time ?? candle[0]),
      open: Number(candle.open ?? candle[1]), high: Number(candle.high ?? candle[2]),
      low: Number(candle.low ?? candle[3]), close: Number(candle.close ?? candle[4]),
      // Missing volume must not discard otherwise valid price candles.
      volume: Number(candle.volume ?? candle.vol ?? candle[5] ?? 0)
    })).filter(candle => Number.isFinite(candle.timestamp) &&
      [candle.open,candle.high,candle.low,candle.close].every(value => Number.isFinite(value) && value > 0) &&
      Number.isFinite(candle.volume));
    candlesCache = { pairId, at: Date.now(), data: candles, promise: null };
    return candles;
  })();
  try { return await candlesCache.promise; }
  catch (error) { candlesCache.promise = null; throw error; }
}

export async function fetchBlackBitMarket() {
  const pairsResponse = await get("/site/currency_pairs");
  const matches = collectObjects(pairsResponse);
  const pair = matches.find(item =>
    String(item.base_currency).toUpperCase() === "ECR" &&
    String(item.quoted_currency).toUpperCase() === "USDT"
  );
  if (!pair) throw new Error("BlackBit: ECR/USDT was not found in currency_pairs");

  const pairId = String(pair.id ?? DEFAULT_PAIR_ID);
  if (!/^[0-9]+$/.test(pairId)) throw new Error("BlackBit: invalid ECR/USDT pair ID");

  const [bookResponse, candles] = await Promise.all([
    get(`/site/v2/orders/book?currency_pair=${encodeURIComponent(pairId)}&depth=100`),
    getCachedMarketCandles(pairId)
  ]);

  const book = bookResponse?.data && !bookResponse.levels_buy ? bookResponse.data : bookResponse;

  // Display convention requested for the monitor:
  // BUY (green): minimum at top -> maximum at bottom.
  // SELL (red): maximum at top -> minimum at bottom.
  // Sort the complete book before the UI limits it to 10 levels.
  const bids = normalizeLevels(book?.levels_buy).sort((a, b) => b.rate - a.rate);
  const asks = normalizeLevels(book?.levels_sell).sort((a, b) => b.rate - a.rate);
  if (!bids.length || !asks.length) {
    throw new Error("BlackBit: стакан не содержит обе стороны levels_buy и levels_sell");
  }
  const bestBid = Math.max(...bids.map(level => level.rate));
  const bestAsk = Math.min(...asks.map(level => level.rate));
  if (!(bestBid > 0) || !(bestAsk > 0) || bestBid >= bestAsk) {
    throw new Error(`BlackBit: некорректные лучшие цены стакана (BUY ${bestBid}, SELL ${bestAsk})`);
  }

  // The API's book.last_rate can lag behind the live pair/ticker.
  // Prefer a valid trade/pair/candle price that belongs to the current spread.
  const latestCandle = candles.slice().sort((a, b) => b.timestamp - a.timestamp)[0];
  const candidates = [
    { value: Number(book.last_rate), source: "order_book.last_rate" },
    { value: Number(pair.rate), source: "currency_pairs.rate" },
    { value: Number(latestCandle?.close), source: "latest_15m_candle.close" }
  ];
  const inSpread = candidates.find(x =>
    Number.isFinite(x.value) && x.value > 0 &&
    x.value >= bestBid && x.value <= bestAsk
  );
  const validCandidate = candidates.find(x => Number.isFinite(x.value) && x.value > 0);
  const selectedPrice = inSpread || validCandidate;
  if (!selectedPrice) throw new Error("BlackBit: нет корректной текущей цены ECR/USDT");
  const lastRate = selectedPrice.value;
  const priceSource = selectedPrice.source;
  const priceInsideSpread = lastRate >= bestBid && lastRate <= bestAsk;

  // Derive the 24-hour change from the historical 15-minute candle nearest
  // to the same time yesterday. Do not invent a value if history is missing.
  const nowSeconds = Math.floor(Date.now() / 1000);
  const target24h = nowSeconds - 86400;
  const referenceCandle = candles
    .map(candle => ({
      ...candle,
      timestampSeconds: candle.timestamp > 1e12 ? Math.floor(candle.timestamp / 1000) : candle.timestamp
    }))
    .filter(candle => Number.isFinite(candle.timestampSeconds) && Number(candle.close) > 0)
    .sort((a, b) => Math.abs(a.timestampSeconds - target24h) - Math.abs(b.timestampSeconds - target24h))[0];
  const referenceAge = referenceCandle
    ? Math.abs(referenceCandle.timestampSeconds - target24h)
    : Infinity;
  // Allow modest candle-feed delays while still requiring a candle close near the 24h target.
  const change24hReferenceRate = referenceAge <= 7200 ? Number(referenceCandle.close) : null;
  const change24h = change24hReferenceRate > 0
    ? (lastRate / change24hReferenceRate - 1) * 100
    : null;

  // Match LBank's 24-hour market statistics using BlackBit's own 15-minute
  // candles. Volume is expressed in base currency (ECR); quote volume is
  // estimated candle-by-candle as base volume multiplied by candle close.
  const candles24h = candles.filter(candle => {
    const ts = candle.timestamp > 1e12 ? Math.floor(candle.timestamp / 1000) : candle.timestamp;
    return Number.isFinite(ts) && ts >= nowSeconds - 86400 && ts <= nowSeconds + 900;
  });
  const high24h = candles24h.length ? Math.max(...candles24h.map(c => c.high)) : null;
  const low24h = candles24h.length ? Math.min(...candles24h.map(c => c.low)) : null;
  const volumeBase24h = candles24h.length
    ? candles24h.reduce((sum, c) => sum + Math.max(0, c.volume), 0)
    : null;
  const volumeQuote24h = candles24h.length
    ? candles24h.reduce((sum, c) => sum + Math.max(0, c.volume) * Math.max(0, c.close), 0)
    : null;

  return {
    source: "blackbit.exchange public website endpoints",
    symbol: PAIR_NAME,
    pairId,
    pair: {
      name: pair.name,
      baseCurrency: pair.base_currency,
      baseId: pair.base_id,
      quoteCurrency: pair.quoted_currency,
      quoteId: pair.quoted_id,
      minimumAmount: Number(pair.minimum_amount),
      rate: Number(pair.rate),
      volumeBase: Number(pair.volume_base),
      volumeQuoted: Number(pair.volume_quoted)
    },
    lastRate,
    change24h,
    high24h,
    low24h,
    volumeBase24h,
    volumeQuote24h,
    stats24hSource: candles24h.length ? "15m candles" : null,
    stats24hCandles: candles24h.length,
    change24hReferenceRate,
    change24hReferenceTimestamp: change24hReferenceRate ? referenceCandle.timestampSeconds : null,
    priceSource,
    priceInsideSpread,
    bestBid,
    bestAsk,
    bids,
    asks,
    candles,
    receivedAt: new Date().toISOString(),
    apiStatus: Number(book.status ?? bookResponse.status ?? 200),
    apiResult: book.result ?? bookResponse.result ?? "ok",
    bookVersion: book.version ?? null
  };
}

export async function fetchBlackBitCandles(interval = 900) {
  const pairsResponse = await get("/site/currency_pairs");
  const matches = collectObjects(pairsResponse);
  const pair = matches.find(item => String(item.base_currency).toUpperCase() === "ECR" && String(item.quoted_currency).toUpperCase() === "USDT");
  if (!pair) throw new Error("BlackBit: ECR/USDT was not found");
  const pairId = String(pair.id ?? DEFAULT_PAIR_ID);
  const now = Math.floor(Date.now() / 1000);
  const response = await get(`/site/graph_data?currency_pair=${encodeURIComponent(pairId)}&values=500&interval=${interval}&end_time=${now}`);
  const raw = Array.isArray(response?.data) ? response.data
    : Array.isArray(response?.data?.data) ? response.data.data
    : Array.isArray(response?.result) ? response.result : [];
  return raw.map(c => ({ timestamp:Number(c.timestamp ?? c.time ?? c[0]), open:Number(c.open ?? c[1]), high:Number(c.high ?? c[2]), low:Number(c.low ?? c[3]), close:Number(c.close ?? c[4]), volume:Number(c.volume ?? c.vol ?? c[5] ?? 0) }))
    .filter(c => Number.isFinite(c.timestamp) && [c.open,c.high,c.low,c.close].every(v => Number.isFinite(v) && v > 0) && Number.isFinite(c.volume));
}
