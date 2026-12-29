# CashFlow Ecosystem Monitor

## Active sources
- BlackBit: public ECR/USDT market data, order book and candles.
- Winance: public ERUB/USDT and ERUB/RUB pair rates, reported pair volumes, daily candles, and optional order-book requests.

## Run
Node.js 20+; no third-party npm packages are required.

```bash
npm start
```

Open `http://localhost:8080`.

## Environment
`PORT`, `FAST_POLL_INTERVAL_MS`, `STANDARD_POLL_INTERVAL_MS`, `STATS_POLL_INTERVAL_MS`, `MARKET_HISTORY_CACHE_MS`, legacy `POLL_INTERVAL_MS`, `HISTORY_RETENTION_DAYS`, `DATA_DIR`, `BLACKBIT_BASE_URL`, `WINANCE_BASE_URL`.

## Monitor display rules
- BlackBit and Winance order books are normalized and sorted before display: SELL/ASK (red) descending, BUY/BID (green) ascending.
- Best bid is the maximum BUY price; best ask is the minimum SELL price, independent of display order.
- Candle intervals exposed by the API: 1m, 5m, 15m, 1h, 4h, 1d. 30m and 12h are disabled.
- Candle tables display local date and time for every interval, including daily candles.
- Standard market data (Winance ERUB/USDT, Winance ERUB/RUB, and eRub): every 10 seconds.
- 24-hour candle-derived statistics: refreshed every 30 seconds; Winance daily summary candles are cached for 5 minutes.
- Browser clients read the central server snapshot every 5 seconds; they do not independently poll exchange APIs.
- Candle history endpoints are requested only when the user opens a history section.


## Order-book consistency
- The monitor selects the 10 nearest-to-market levels first: lowest 10 asks and highest 10 bids.
- It then displays those selected levels in the requested visual order: red SELL descending; green BUY ascending.
- Best bid/ask are calculated from the full normalized book, not from the display slice.
- BlackBit last price is selected from available API values that fall within the current best-bid/best-ask spread; the UI shows which field supplied the price and whether it falls inside the spread.




- 24-hour ticker (`/v2/ticker/24hr.do`)
- Order book (`/v2/depth.do`)
- K-lines (`/v2/kline.do`)




Candle history now uses the documented public V3 spot Kline endpoint (`POST /api/v3/market/kline`) with `category=spot`, `symbol=ECRUSDT`, the selected interval, and `limit=500`. The request intentionally omits time bounds to retrieve the latest candles. V2 remains as a compatibility fallback. The UI displays the newest 30 candles and switches to stacked, readable candle cards on narrow mobile screens.


## Responsive layout and performance update (2026-12-02)

- Added responsive layouts for small phones, large phones, portrait/landscape tablets, laptops and wide desktop screens.
- Improved touch targets, keyboard focus visibility, safe-area spacing and reduced-motion handling.
- Reworked tablet navigation to preserve content width and made mobile market/history tables adapt to narrow screens.
- Added long-lived immutable caching for versioned CSS/JS assets; HTML remains no-cache so deployments update cleanly.
- Bumped asset and service-worker cache versions so installed PWA clients receive the new interface.
- Kept the existing 10-second monitor refresh cadence and pause-while-hidden behavior.


## ECR exchange comparison



## Order book and BlackBit 24-hour change fixes

- Reworked mobile order-book levels into labelled cards with explicit price, quantity and total fields.
- Aligned the desktop order-book grid to the actual number of columns and kept all 10 levels visible.
- Reduced the depth overlay intensity on mobile and prevented quantity/total values from being clipped.
- Added BlackBit 24-hour price change calculated from the historical 15-minute candle nearest to 24 hours ago. The value remains unavailable rather than fabricated if a matching reference candle is missing.
- Added the 24-hour change and reference price to the BlackBit market summary.


## BlackBit 24-hour market statistics



## Winance ERUB 24-hour market statistics

Both Winance spot pairs (ERUB/USDT and ERUB/RUB) now show the same core market-statistics fields as the other exchange cards: last price, best bid, best ask, spread, 24-hour change, 24-hour base volume, estimated quote volume, 24-hour high/low, and minimum order size. The 24-hour change/high/low/base volume are calculated from the latest 15-minute public candles. Quote volume is an estimate calculated as candle base volume multiplied by each candle close; it is labelled as an estimate in the UI. If the exchange returns insufficient candle history, unavailable statistics remain blank rather than being fabricated.


## Collapsible market candle history



## ECR comparison page — clearer ERUB-style layout (2026-12-02)

- Reorganized ECR/USDT comparison into a numbered purchase section matching the ERUB comparison layout.
- Highlights the more favorable venue and the ECR advantage for the same USDT amount.
- Added a USDT-denominated purchase calculator with live recalculation.
- Kept detailed market metrics for both exchanges in a separate section below the main comparison.
- Estimates use the best visible ASK only; fees, order-book depth and slippage are not included.


## ECR comparison layout rollback



## Tiered market refresh (2026-12-02)

- Winance ERUB/USDT, Winance ERUB/RUB, and eRub reference rates refresh every 10 seconds.
- Candle-derived 24-hour statistics refresh every 30 seconds; Winance daily summary history is cached for 5 minutes.
- Browser clients poll the central `/api/status` snapshot every 5 seconds; upstream exchange polling remains centralized on the server.
- History candles remain on-demand and are fetched when a history panel is opened, not on every market refresh.
- Source refreshes do not overlap; failed requests retain explicit error status and do not fabricate market values.


## Unified exchange refresh cadence (2026-12-02)
- Winance ERUB/USDT and ERUB/RUB live prices and order books refresh every 10 seconds, in sync with the eRub website rates.
- 24-hour candle-derived statistics remain cached/refreshed on a 30-second cadence.


## Market refresh policy (2026-12-02)
- Winance ERUB/USDT and ERUB/RUB quotes/order books: every 5 seconds.
- eRub website reference rates: every 10 seconds.
- 24-hour statistics: every 30 seconds using the existing adapter caches.
- Historical candles remain on-demand.


## Source reliability and diagnostics (2026-12-24)

- Every source refresh records the attempt time, last successful refresh, consecutive failure count, last error, and request duration.
- Failed refreshes are logged on the server and keep the last successful payload only for reference; the source is marked as an error, not LIVE.
- Upstream refreshes have a 90-second hard guard; individual adapters also use request-level timeouts and retry policies.
- Scheduler cycles are serialized per source group to prevent overlapping requests, and completed timer handles are released.
- The browser reads the server snapshot every 5 seconds; this does not increase the upstream exchange request frequency.
- Actual data availability still depends on the public exchange APIs and the hosting service. The monitor cannot guarantee a quote if an exchange is unavailable, rate-limits requests, or serves stale data.

## BlackBit markets

The BlackBit market adapter now loads ECR/USDT and ECT/USDT independently from the public `currency_pairs` list. Each pair has its own live order book, ticker-derived price, 15-minute statistics and selectable candle history. The Market and Order Book view provides a pair switcher. The Asset Sale calculator supports ECR and ECT against USDT using the BlackBit spot fee configured by the monitor.


## Mobile responsive pass (2026-12-29, v24)

- Unified mobile layout rules for BlackBit and Winance market pair cards.
- Replaced compressed order-book columns on phones with labelled, wrapping level cards so price, quantity, total and order count cannot overlap.
- Tuned pair headers, market-statistic cards, candle history and last-update rows for narrow screens.
- Improved mobile spacing and width constraints for the sale-assets calculator, comparison cards, navigation, and data tables.
- Bumped the PWA asset and service-worker cache version to v24.


## Mobile responsive update v25

- Kept BlackBit and Winance order-book rows readable on narrow screens, including legacy and unified order-book layouts.
- Kept spot commission percentages (0,1% and 0,2%) on a single line in the mobile sale-assets summary.
- Prevented sale-detail numeric values from wrapping while retaining responsive labels.
- Bumped the PWA cache key and asset query strings to v25.
- No exchange fees, calculation formulas, API integrations, or trading rules were changed.
