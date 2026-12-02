import { config } from "../config.js";

const base = config.winanceBaseUrl.replace(/\/$/, "");

async function get(path) {
  const maxAttempts = 2;
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetch(base + path, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(18000),
        cache: "no-store"
      });
      if (!response.ok) {
        const error = new Error(`Winance ${path}: HTTP ${response.status}`);
        // Retry only transient upstream/server responses.
        if (attempt < maxAttempts && (response.status === 408 || response.status === 429 || response.status >= 500)) {
          lastError = error;
          await new Promise(resolve => setTimeout(resolve, 600 * attempt));
          continue;
        }
        throw error;
      }
      const json = await response.json();
      if (json?.status !== 200 || json?.result !== "ok") {
        throw new Error(`Winance API returned unexpected response for ${path}`);
      }
      return json;
    } catch (error) {
      lastError = error;
      const isAbort = error?.name === "TimeoutError" || error?.name === "AbortError" ||
        /timed out|timeout|aborted/i.test(error?.message || "");
      const isNetwork = error instanceof TypeError;
      if (attempt >= maxAttempts || (!isAbort && !isNetwork)) throw error;
      await new Promise(resolve => setTimeout(resolve, 600 * attempt));
    }
  }
  throw lastError || new Error(`Winance ${path}: request failed`);
}

function normalizeLevels(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map(level => {
    const rate = Number(level?.rate ?? level?.[0]);
    const amountBase = Number(level?.amount_base ?? level?.amountBase ?? level?.[1]);
    const amountQuoted = Number(level?.amount_quoted ?? level?.amountQuoted ?? (rate * amountBase));
    const orders = Number(level?.orders ?? level?.count ?? level?.[2] ?? 1);
    return { rate, amountBase, amountQuoted, orders };
  }).filter(level =>
    Number.isFinite(level.rate) && level.rate > 0 &&
    Number.isFinite(level.amountBase) && level.amountBase > 0 &&
    Number.isFinite(level.amountQuoted) && level.amountQuoted >= 0
  );
}

async function fetchOrderBook(pair) {
  // Winance exposes the same public website-style pair IDs as its market page.
  // This endpoint shape is attempted but is not documented; failure is non-fatal.
  try {
    const response = await get(`/site/v2/orders/book?currency_pair=${encodeURIComponent(pair.id)}&depth=100`);
    const book = response?.data && !response.levels_buy ? response.data : response;
    // BUY (green): descending for display. SELL (red): descending for display.
    const bids = normalizeLevels(book?.levels_buy ?? book?.bids).sort((a, b) => b.rate - a.rate);
    const asks = normalizeLevels(book?.levels_sell ?? book?.asks).sort((a, b) => b.rate - a.rate);
    if (!bids.length || !asks.length) {
      return {
        ok: false,
        status: "unavailable",
        message: "Winance ответил, но формат стакана не распознан",
        bids: [],
        asks: []
      };
    }
    const bestBid = Math.max(...bids.map(level => level.rate));
    const bestAsk = Math.min(...asks.map(level => level.rate));
    if (!(bestBid > 0) || !(bestAsk > 0) || bestBid >= bestAsk) {
      return {
        ok: false,
        status: "unavailable",
        message: `Winance: некорректные лучшие цены стакана (BUY ${bestBid}, SELL ${bestAsk})`,
        bids: [],
        asks: []
      };
    }
    return {
      ok: true,
      status: "live",
      bids: bids.slice(0, 100),
      asks: asks.slice(0, 100),
      bestBid,
      bestAsk,
      receivedAt: new Date().toISOString()
    };
  } catch (error) {
    return {
      ok: false,
      status: "unavailable",
      message: error?.message || String(error),
      bids: [],
      asks: []
    };
  }
}

const statsCache = new Map();
const dailyHistoryCache = new Map();
async function cachedFetch(cache, key, ttl, loader) {
  const current = cache.get(key);
  if (current?.data && Date.now() - current.at < ttl) return current.data;
  if (current?.promise) return current.promise;
  const promise = loader().then(data => { cache.set(key, { data, at: Date.now(), promise: null }); return data; })
    .catch(error => { cache.delete(key); throw error; });
  cache.set(key, { data: current?.data ?? null, at: current?.at ?? 0, promise });
  return promise;
}

async function fetch24hStatsUncached(pair) {
  try {
    const response = await get(`/site/graph_data?currency_pair=${encodeURIComponent(pair.id)}&interval=900`);
    const rows = Array.isArray(response.data) ? response.data : [];
    const candles = rows.map(c => ({
      timestamp: Number(c.timestamp),
      open: Number(c.open),
      high: Number(c.high),
      low: Number(c.low),
      close: Number(c.close),
      volume: Number(c.volume)
    })).filter(c =>
      Number.isFinite(c.timestamp) &&
      [c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite) &&
      c.high > 0 && c.low > 0 && c.volume >= 0
    ).map(c => ({
      ...c,
      timestamp: c.timestamp > 1e12 ? Math.floor(c.timestamp / 1000) : c.timestamp
    })).sort((a,b)=>a.timestamp-b.timestamp);

    if (!candles.length) {
      return {
        change24h: null, high24h: null, low24h: null,
        volumeBase24h: null, volumeQuote24h: null,
        statsSource: "15-minute candles unavailable"
      };
    }

    const now = Math.floor(Date.now()/1000);
    const start = now - 24*60*60;
    const windowCandles = candles.filter(c => c.timestamp >= start && c.timestamp <= now + 15*60);
    const selected = windowCandles.length ? windowCandles : candles.slice(-96);
    const first = selected[0];
    const last = selected[selected.length-1];
    const currentRate = Number(pair.rate);
    const reference = Number(first.open);
    const change24h = reference > 0 && currentRate > 0
      ? (currentRate / reference - 1) * 100
      : null;
    const volumeBase24h = selected.reduce((sum,c)=>sum+c.volume,0);
    const volumeQuote24h = selected.reduce((sum,c)=>sum+c.volume*c.close,0);

    return {
      change24h,
      change24hReferenceRate: reference > 0 ? reference : null,
      high24h: Math.max(...selected.map(c=>c.high)),
      low24h: Math.min(...selected.map(c=>c.low)),
      volumeBase24h,
      volumeQuote24h,
      statsCandles: selected.length,
      statsSource: "15-minute public candles",
      statsReceivedAt: new Date().toISOString()
    };
  } catch (error) {
    return {
      change24h: null, high24h: null, low24h: null,
      volumeBase24h: null, volumeQuote24h: null,
      statsSource: `24h statistics unavailable: ${error?.message || String(error)}`
    };
  }
}

async function fetch24hStats(pair) {
  return cachedFetch(statsCache, String(pair.id), config.statsPollIntervalMs, () => fetch24hStatsUncached(pair));
}
async function fetchDailyHistory(pair) {
  try {
    return await cachedFetch(dailyHistoryCache, String(pair.id), config.historyCacheMs, () =>
      get(`/site/graph_data?currency_pair=${encodeURIComponent(pair.id)}&interval=86400`)
    );
  } catch (error) {
    // Historical candles are optional: a slow graph endpoint must not take
    // the live Winance ticker and the other market data offline.
    return {
      data: [],
      historyUnavailable: true,
      historyError: error?.message || String(error)
    };
  }
}

export async function fetchWinanceMarket() {
  const pairsResponse = await get("/site/currency_pairs");
  const pairs = pairsResponse.currency_pairs;
  if (!Array.isArray(pairs)) throw new Error("Winance: currency_pairs list missing");

  const erubUsdt = pairs.find(x => x.name === "ERUB/USDT");
  const erubRub = pairs.find(x => x.name === "ERUB/RUB");
  if (!erubUsdt || !erubRub) throw new Error("Winance: ERUB/USDT or ERUB/RUB pair not found");

  const [usdtHistory, rubHistory, usdtBook, rubBook, usdtStats, rubStats] = await Promise.all([
    fetchDailyHistory(erubUsdt),
    fetchDailyHistory(erubRub),
    fetchOrderBook(erubUsdt),
    fetchOrderBook(erubRub),
    fetch24hStats(erubUsdt),
    fetch24hStats(erubRub)
  ]);

  const normalizeHistory = value => (Array.isArray(value.data) ? value.data : [])
    .slice(-30)
    .map(c => ({
      timestamp: Number(c.timestamp),
      open: Number(c.open),
      high: Number(c.high),
      low: Number(c.low),
      close: Number(c.close),
      volume: Number(c.volume)
    }))
    .filter(c => Number.isFinite(c.timestamp) &&
      [c.open, c.high, c.low, c.close, c.volume].every(Number.isFinite));

  const normalizePair = pair => ({
    name: pair.name,
    id: pair.id,
    rate: Number(pair.rate),
    volumeBase: Number(pair.volume_base),
    volumeQuoted: Number(pair.volume_quoted),
    minimumAmount: Number(pair.minimum_amount)
  });

  return {
    receivedAt: new Date().toISOString(),
    pairs: {
      erubUsdt: { ...normalizePair(erubUsdt), ...usdtStats },
      erubRub: { ...normalizePair(erubRub), ...rubStats }
    },
    orderBooks: {
      erubUsdt: usdtBook,
      erubRub: rubBook
    },
    dailyHistory: {
      erubUsdt: normalizeHistory(usdtHistory),
      erubRub: normalizeHistory(rubHistory)
    },
    historyStatus: {
      erubUsdt: usdtHistory.historyUnavailable ? "unavailable" : "live",
      erubRub: rubHistory.historyUnavailable ? "unavailable" : "live"
    },
    source: "Winance public website endpoints; order-book endpoint is an unverified optional endpoint; no account/private trading access"
  };
}

export async function fetchWinanceCandles(pairKey = "erubUsdt", interval = 86400) {
  const response = await get("/site/currency_pairs");
  const pairs = response.currency_pairs;
  if (!Array.isArray(pairs)) throw new Error("Winance: currency_pairs list missing");
  const name = pairKey === "erubRub" ? "ERUB/RUB" : "ERUB/USDT";
  const pair = pairs.find(x => x.name === name);
  if (!pair) throw new Error(`Winance: ${name} not found`);
  const history = await get(`/site/graph_data?currency_pair=${encodeURIComponent(pair.id)}&interval=${interval}`);
  return (Array.isArray(history.data) ? history.data : []).map(c => ({ timestamp:Number(c.timestamp), open:Number(c.open), high:Number(c.high), low:Number(c.low), close:Number(c.close), volume:Number(c.volume) }))
    .filter(c => Number.isFinite(c.timestamp) && [c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite)).slice(-500);
}
