import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const defaultDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data");
const configuredDir = process.env.DATA_DIR || defaultDir;
let dir = configuredDir;
let file = path.join(dir, "monitor-history.json");
const fallbackDir = path.join(os.tmpdir(), "cashflow-ecosystem-monitor-data");
const MAX_HISTORY = Math.max(20, Number(process.env.MAX_HISTORY_ITEMS || 100));
let state = { updatedAt:null, sources:{}, history:[] };
let persistQueue = Promise.resolve();
let persistSequence = 0;
let fallbackActive = false;
let persistenceWarningShown = false;
let storageReady = false;

function compactForHistory(data) {
  if (!data || typeof data !== "object") return data;
  const ticker = Array.isArray(data.ticker) ? data.ticker[0] : data.ticker;
  const book = data.orderBook?.result ?? data.orderBook ?? {};
  const levels = value => Array.isArray(value) ? value.slice(0,10) : [];
  if (data.symbol === "ECR/USDT" && Array.isArray(data.candles)) {
    return {
      symbol: data.symbol, pairId: data.pairId, receivedAt: data.receivedAt ?? null,
      lastRate: data.lastRate ?? null, bestBid: data.bestBid ?? null, bestAsk: data.bestAsk ?? null,
      bids: (data.bids || []).slice(0, 10), asks: (data.asks || []).slice(0, 10),
      candles: data.candles.slice(-5)
    };
  }
  return {
    symbol:data.symbol ?? ticker?.s ?? null, receivedAt:data.receivedAt ?? null,
    ticker:ticker ? {
      last:ticker.c ?? ticker.lastPrice ?? null,
      changePercent:ticker.cr ?? ticker.changePercent ?? null,
      high:ticker.h ?? ticker.highPrice ?? null,
      low:ticker.l ?? ticker.lowPrice ?? null,
      volume:ticker.q ?? ticker.volume ?? null
    } : null,
    bestBid:levels(book.bids)[0] ?? null, bestAsk:levels(book.asks)[0] ?? null,
    bids:levels(book.bids), asks:levels(book.asks)
  };
}

function switchToFallback(error) {
  if (fallbackActive) return;
  fallbackActive = true;
  dir = fallbackDir;
  file = path.join(dir, "monitor-history.json");
  console.error(
    `History storage at ${configuredDir} is unavailable (${error?.code || error?.message || error}). ` +
    `Continuing with temporary storage at ${fallbackDir}; live monitoring will remain available.`
  );
}

async function ensureStorage() {
  if (storageReady) return;
  try {
    await fs.mkdir(dir, { recursive:true });
    // Verify that the configured directory is writable before relying on it.
    const probe = path.join(dir, `.write-check-${process.pid}`);
    await fs.writeFile(probe, "ok", "utf8");
    await fs.unlink(probe);
    storageReady = true;
  } catch (error) {
    if (!fallbackActive) switchToFallback(error);
    await fs.mkdir(dir, { recursive:true });
    storageReady = true;
  }
}

export async function loadStore() {
  await ensureStorage();
  try {
    const parsed=JSON.parse(await fs.readFile(file,"utf8"));
    state={
      updatedAt:parsed.updatedAt??null,
      sources:parsed.sources&&typeof parsed.sources==="object"
        ? Object.fromEntries(Object.entries(parsed.sources).filter(([name])=>name!=="xt")) : {},
      history:Array.isArray(parsed.history)
        ? parsed.history.filter(item=>item?.source!=="xt").slice(-MAX_HISTORY) : []
    };
  } catch(error) {
    if(error.code!=="ENOENT") {
      if (!fallbackActive && ["EACCES","EPERM","EROFS"].includes(error.code)) {
        switchToFallback(error);
        await ensureStorage();
        try {
          const parsed=JSON.parse(await fs.readFile(file,"utf8"));
          state={updatedAt:parsed.updatedAt??null,sources:parsed.sources||{},history:Array.isArray(parsed.history)?parsed.history.slice(-MAX_HISTORY):[]};
        } catch { /* Start with an empty in-memory snapshot if no fallback history exists. */ }
      } else {
        console.error("History file is invalid; starting with an empty history:",error.message);
      }
    }
    await persist();
  }
}
export function readState(){return structuredClone(state);}
export async function updateSource(name,value,{recordHistory=true}={}) {
  state.sources[name]=value;
  state.updatedAt=new Date().toISOString();
  if(recordHistory && value?.ok && value.data) {
    const data=name==="blackbit" ? compactForHistory(value.data) : value.data;
    state.history.push({source:name,at:state.updatedAt,data});
    state.history=state.history.slice(-MAX_HISTORY);
  }
  // Persistence must never take down the live API or polling scheduler.
  await persist();
}
function persist() {
  persistQueue = persistQueue.catch(() => {}).then(async () => {
    try {
      await ensureStorage();
      const temp=`${file}.${process.pid}.${++persistSequence}.tmp`;
      try {
        await fs.writeFile(temp,JSON.stringify(state),"utf8");
        await fs.rename(temp,file);
      } catch(error) {
        try { await fs.unlink(temp); } catch {}
        if (!fallbackActive && ["EACCES","EPERM","EROFS","ENOSPC"].includes(error.code)) {
          switchToFallback(error);
          await ensureStorage();
          const fallbackTemp=`${file}.${process.pid}.${++persistSequence}.tmp`;
          await fs.writeFile(fallbackTemp,JSON.stringify(state),"utf8");
          await fs.rename(fallbackTemp,file);
        } else {
          throw error;
        }
      }
    } catch(error) {
      // Keep the in-memory state operational even if all storage locations fail.
      if (!persistenceWarningShown) {
        persistenceWarningShown = true;
        console.error("History persistence is unavailable; continuing with in-memory data:", error?.message || error);
      }
    }
  });
  return persistQueue;
}
await loadStore();
