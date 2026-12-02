# CashFlow Ecosystem Monitor

## Active sources
- BlackBit: public ECR/USDT market data, order book and candles.
- LBank: public ECR/USDT ticker, order book and candles.
- Winance: public ERUB/USDT and ERUB/RUB pair rates, reported pair volumes, daily candles, and optional order-book requests.
- eRub: public reference rates and purchase totals.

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
- Fast exchange market data (BlackBit and LBank price/order book): every 5 seconds.
- Standard market data (Winance ERUB/USDT, Winance ERUB/RUB, and eRub): every 10 seconds.
- 24-hour candle-derived statistics: refreshed every 30 seconds; Winance daily summary candles are cached for 5 minutes.
- Browser clients read the central server snapshot every 5 seconds; they do not independently poll exchange APIs.
- Candle history endpoints are requested only when the user opens a history section.


## Order-book consistency
- The monitor selects the 10 nearest-to-market levels first: lowest 10 asks and highest 10 bids.
- It then displays those selected levels in the requested visual order: red SELL descending; green BUY ascending.
- Best bid/ask are calculated from the full normalized book, not from the display slice.
- BlackBit last price is selected from available API values that fall within the current best-bid/best-ask spread; the UI shows which field supplied the price and whether it falls inside the spread.



## LBank ECR/USDT market monitoring

The monitor includes the LBank spot pair `ecr_usdt` using public market-data endpoints:
- 24-hour ticker (`/v2/ticker/24hr.do`)
- Order book (`/v2/depth.do`)
- K-lines (`/v2/kline.do`)

The default API host is `https://api.lbkex.com`. Set `LBANK_API_BASE` to override it. The adapter also retries against `https://api.lbank.info` if the primary host is unavailable. No API key or private trading permission is used. Market price/order-book snapshots refresh every 5 seconds; 24-hour ticker summary fields are presented on a 30-second cadence. Candle history is loaded separately on demand.
The trading-page link shown in the UI is https://www.lbkpro.net/ru/trade/ecr_usdt.


### LBank candle-history fix

Candle history now uses the documented public V3 spot Kline endpoint (`POST /api/v3/market/kline`) with `category=spot`, `symbol=ECRUSDT`, the selected interval, and `limit=500`. The request intentionally omits time bounds to retrieve the latest candles. V2 remains as a compatibility fallback. The UI displays the newest 30 candles and switches to stacked, readable candle cards on narrow mobile screens.


## Responsive layout and performance update (2026-12-02)

- Added responsive layouts for small phones, large phones, portrait/landscape tablets, laptops and wide desktop screens.
- Improved touch targets, keyboard focus visibility, safe-area spacing and reduced-motion handling.
- Reworked tablet navigation to preserve content width and made mobile market/history tables adapt to narrow screens.
- Added long-lived immutable caching for versioned CSS/JS assets; HTML remains no-cache so deployments update cleanly.
- Bumped asset and service-worker cache versions so installed PWA clients receive the new interface.
- Kept the existing 10-second monitor refresh cadence and pause-while-hidden behavior.


## ECR exchange comparison

A dedicated `Сравнение курсов ECR` page compares the live ECR/USDT best ASK (lowest current sell offer) from BlackBit and LBank. The lower ASK is marked as the cheaper venue to buy ECR. The page also shows last traded price and best BID, and calculates estimated savings for a user-entered ECR quantity. The comparison refreshes with the existing 5-second market snapshot. Fees, slippage and order-book impact are explicitly excluded from the estimate.


## Order book and BlackBit 24-hour change fixes

- Reworked mobile order-book levels into labelled cards with explicit price, quantity and total fields.
- Fixed the LBank mobile order book so the total USDT column is not hidden when the exchange does not provide per-level order counts.
- Aligned the desktop order-book grid to the actual number of columns and kept all 10 levels visible.
- Reduced the depth overlay intensity on mobile and prevented quantity/total values from being clipped.
- Added BlackBit 24-hour price change calculated from the historical 15-minute candle nearest to 24 hours ago. The value remains unavailable rather than fabricated if a matching reference candle is missing.
- Added the 24-hour change and reference price to the BlackBit market summary.


## BlackBit 24-hour market statistics

BlackBit's ECR/USDT market card now mirrors the LBank market-stat fields: last price, best bid/ask, spread, 24-hour change, 24-hour base/quote volume, and 24-hour high/low. Since the current BlackBit public adapter does not provide a dedicated 24-hour ticker in this integration, these statistics are derived from the latest 15-minute candles. Base volume is summed from candle volume; quote volume is estimated as each candle's base volume multiplied by its close. The UI labels this methodology so estimated values are not mistaken for an exchange-reported ticker.


## Winance ERUB 24-hour market statistics

Both Winance spot pairs (ERUB/USDT and ERUB/RUB) now show the same core market-statistics fields as the other exchange cards: last price, best bid, best ask, spread, 24-hour change, 24-hour base volume, estimated quote volume, 24-hour high/low, and minimum order size. The 24-hour change/high/low/base volume are calculated from the latest 15-minute public candles. Quote volume is an estimate calculated as candle base volume multiplied by each candle close; it is labelled as an estimate in the UI. If the exchange returns insufficient candle history, unavailable statistics remain blank rather than being fabricated.


## Collapsible market candle history

Historical candle panels for all four pairs (BlackBit ECR/USDT, LBank ECR/USDT, Winance ERUB/USDT and Winance ERUB/RUB) are collapsed by default. Users can expand or collapse each pair independently. Candle data is requested only when the user opens a history panel and selects an interval; live tickers and order books continue refreshing independently. Expanded/collapsed state is preserved across the monitor's 10-second re-render cycle for the current page session.


## ECR comparison page — clearer ERUB-style layout (2026-12-02)

- Reorganized ECR/USDT comparison into a numbered purchase section matching the ERUB comparison layout.
- Compares BlackBit and LBank by the live best ASK and shows how much ECR one USDT buys at each exchange.
- Highlights the more favorable venue and the ECR advantage for the same USDT amount.
- Added a USDT-denominated purchase calculator with live recalculation.
- Kept detailed market metrics for both exchanges in a separate section below the main comparison.
- Estimates use the best visible ASK only; fees, order-book depth and slippage are not included.


## ECR comparison layout rollback

Restored the previous ECR comparison layout with separate BlackBit and LBank market cards, the live best-ASK winner panel, and the ECR quantity-based savings field. This rollback applies only to the ECR comparison section; other monitor features remain unchanged.


## Tiered market refresh (2026-12-02)

- BlackBit ECR/USDT and LBank ECR/USDT live prices and order books refresh every 5 seconds.
- Winance ERUB/USDT, Winance ERUB/RUB, and eRub reference rates refresh every 10 seconds.
- Candle-derived 24-hour statistics refresh every 30 seconds; Winance daily summary history is cached for 5 minutes.
- Browser clients poll the central `/api/status` snapshot every 5 seconds; upstream exchange polling remains centralized on the server.
- History candles remain on-demand and are fetched when a history panel is opened, not on every market refresh.
- Source refreshes do not overlap; failed requests retain explicit error status and do not fabricate market values.


## Unified exchange refresh cadence (2026-12-02)
- Winance ERUB/USDT and ERUB/RUB live prices and order books refresh every 10 seconds, in sync with the eRub website rates.
- BlackBit and LBank remain on the 5-second cadence.
- 24-hour candle-derived statistics remain cached/refreshed on a 30-second cadence.


## Market refresh policy (2026-12-02)
- BlackBit and LBank quotes/order books: every 5 seconds.
- Winance ERUB/USDT and ERUB/RUB quotes/order books: every 5 seconds.
- eRub website reference rates: every 10 seconds.
- 24-hour statistics: every 30 seconds using the existing adapter caches.
- Historical candles remain on-demand.


## Reliability audit fixes (2026-12-02)

- Restored the missing `withdrawCalculators` mount point inside the withdrawal page so its calculator UI can render.
- Kept BlackBit live order-book data available when the optional candle-history endpoint fails.
- Kept Winance live pair rates/order books available when optional daily history fails.
- Prevented Winance 24-hour statistics from falling back to stale candles outside the requested 24-hour window.
- Kept LBank ticker data available when its optional order-book request fails; the book status is reported separately.
- Corrected the ERUB-to-USDT calculator to treat the input as the desired net wallet receipt and reverse-calculate withdrawal and trading fees.
- Fixed scheduler timer bookkeeping, made history persistence recover after a transient write error, and applied the documented `HISTORY_RETENTION_DAYS` setting.
- Added correct PNG/JPEG/WebP MIME types and aligned the service-worker precache URLs with the assets referenced by `index.html`.
