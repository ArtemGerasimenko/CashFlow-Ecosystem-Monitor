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

function toTimestamp(value) {
  if (value === null || value === undefined || value === "") return NaN;
  const n = Number(value);
  if (Number.isFinite(n)) return n;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}
function findCandleRows(value, depth = 0) {
  if (!value || depth > 6) return [];
  if (Array.isArray(value)) {
    if (value.length && (Array.isArray(value[0]) || (value[0] && typeof value[0] === "object"))) return value;
    for (const item of value) { const found = findCandleRows(item, depth + 1); if (found.length) return found; }
    return [];
  }
  if (typeof value === "object") {
    for (const key of ["data", "candles", "list", "rows", "items", "result", "history"]) {
      const found = findCandleRows(value[key], depth + 1);
      if (found.length) return found;
    }
  }
  return [];
}
function normalizeCandles(response) {
  return findCandleRows(response).map(candle => {
    if (Array.isArray(candle)) return {
      timestamp: toTimestamp(candle[0]), open: Number(candle[1]), high: Number(candle[2]),
      low: Number(candle[3]), close: Number(candle[4]), volume: Number(candle[5] ?? 0)
    };
    return {
      timestamp: toTimestamp(candle.timestamp ?? candle.time ?? candle.t ?? candle.date),
      open: Number(candle.open ?? candle.o), high: Number(candle.high ?? candle.h),
      low: Number(candle.low ?? candle.l), close: Number(candle.close ?? candle.c),
      volume: Number(candle.volume ?? candle.v ?? 0)
    };
  }).filter(c => Number.isFinite(c.timestamp) && c.timestamp > 0 &&
    [c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite))
    .map(c => ({ ...c, timestamp: c.timestamp > 1e12 ? Math.floor(c.timestamp / 1000) : Math.floor(c.timestamp) }))
    .sort((a,b) => a.timestamp-b.timestamp);
}

function normalizeLevels(value) {
  if (!Array.isArray(value)) return [];
  return value.map(level => {
    const rate = Number(level?.rate ?? level?.price);
    const amountBase = Number(level?.amount_base ?? level?.amountBase ?? level?.amount ?? level?.quantity);
    const quotedRaw = level?.amount_quoted ?? level?.amountQuoted;
    const amountQuoted = quotedRaw == null ? rate * amountBase : Number(quotedRaw);
    const ordersRaw = level?.orders ?? level?.count;
    return { rate, amountBase, amountQuoted, orders: ordersRaw == null ? null : Number(ordersRaw) };
  }).filter(level =>
    Number.isFinite(level.rate) && level.rate > 0 &&
    Number.isFinite(level.amountBase) && level.amountBase > 0 &&
    Number.isFinite(level.amountQuoted) && level.amountQuoted >= 0
  );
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

  const now = Math.floor(Date.now() / 1000);
  // The order book is essential for live quotes; chart history is optional.
  // A temporary graph_data outage must not take the whole BlackBit source offline.
  const [bookResponse, candlesResult] = await Promise.all([
    get(`/site/v2/orders/book?currency_pair=${encodeURIComponent(pairId)}&depth=100`),
    get(`/site/graph_data?currency_pair=${encodeURIComponent(pairId)}&values=500&interval=900&end_time=${now}`)
      .then(response => ({ response, error: null }))
      .catch(error => ({ response: null, error }))
  ]);

  const book = bookResponse?.data && !bookResponse.levels_buy ? bookResponse.data : bookResponse;
  // Normalize all known graph_data response envelopes and candle formats.
  const candles = candlesResult.response ? normalizeCandles(candlesResult.response) : [];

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
  // Prefer an exchange-supplied 24h percentage when present. BlackBit's
  // currency-pair payload can expose it under different field names.
  const pairChange24hRaw = pair.change24h ?? pair.change_24h ?? pair.changePercent ??
    pair.change_percent ?? pair.priceChangePercent ?? pair.price_change_percent;
  const pairChange24h = pairChange24hRaw === null || pairChange24hRaw === undefined || pairChange24hRaw === ""
    ? null : Number(String(pairChange24hRaw).replace(/%$/, ""));
  // Otherwise calculate from the real 15m candle nearest to exactly 24h ago.
  // Allow a wider 12h tolerance for sparse/newly listed markets; the reference
  // timestamp and price are returned so the UI can disclose the basis.
  const change24hReferenceRate = referenceAge <= 43200 ? Number(referenceCandle.close) : null;
  const candleChange24h = change24hReferenceRate > 0
    ? (lastRate / change24hReferenceRate - 1) * 100
    : null;
  const change24h = Number.isFinite(pairChange24h) ? pairChange24h : candleChange24h;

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
    stats24h: { change24h, source: Number.isFinite(pairChange24h) ? "BlackBit pair 24h field" : (change24h !== null ? "15m candles" : "24h history unavailable") },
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
    bookVersion: book.version ?? null,
    candleHistoryStatus: candlesResult.error ? "unavailable" : (candles.length ? "live" : "empty"),
    candleHistoryMessage: candlesResult.error?.message ?? null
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
  return normalizeCandles(response);
}
