import "node:process";
const boundedMs = (value, fallback, min = 1000, max = 300000) => {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
};
const configuredPort = Number(process.env.PORT ?? 8080);
const port = Number.isInteger(configuredPort) && configuredPort >= 1 && configuredPort <= 65535 ? configuredPort : 8080;
const configuredRetentionDays = Number(process.env.HISTORY_RETENTION_DAYS ?? 0);
const retentionDays = Number.isFinite(configuredRetentionDays) ? Math.max(0, Math.floor(configuredRetentionDays)) : 0;
export const config = {
  port,
  // Separate market polling tiers. POLL_INTERVAL_MS remains a legacy override for standard polling.
  fastPollIntervalMs: boundedMs(process.env.FAST_POLL_INTERVAL_MS, 5000),
  standardPollIntervalMs: boundedMs(process.env.STANDARD_POLL_INTERVAL_MS ?? process.env.POLL_INTERVAL_MS, 10000),
  statsPollIntervalMs: boundedMs(process.env.STATS_POLL_INTERVAL_MS, 30000),
  historyCacheMs: boundedMs(process.env.MARKET_HISTORY_CACHE_MS, 300000),
  retentionDays,
  winanceBaseUrl: process.env.WINANCE_BASE_URL || "https://winance.exchange",
  blackbitBaseUrl: process.env.BLACKBIT_BASE_URL || "https://blackbit.exchange",
  lbankApiBase: process.env.LBANK_API_BASE || "https://api.lbkex.com",
};
