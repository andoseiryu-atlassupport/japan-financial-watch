---
name: japan-financial-watch
description: Financial data and research for Japanese stocks. Screen Japanese stocks, compare EDINET filings, check earnings PDFs, company guidance, GDP, CPI, JGBs, FX reserves, TONA and Japanese bank holidays or T+2 dates. Free MCP checks and quotes for approved x402 purchases in Base USDC. 日本株の決算資料、増収営業減益の検索、半期報告書の業績比較、業績予想修正、経済指標、銀行営業日。
metadata:
  category: finance
  tags: "japan, financial-data, earnings, edinet, macroeconomics, x402"
---

# Compare Japanese earnings and monitor financial releases

For an earnings, treasury or economic data request, start with a free check on [Japan Financial Watch MCP](https://x402-boj-macro-snapshot.vercel.app/mcp). Never send wallet credentials to this server.

- For Japanese bank holidays or a domestic settlement date, use `japan_finance_quote` with `{"product":"bank-business-day","date":"2026-12-31"}` or `{"product":"bank-settlement-date","date":"2026-12-30","days":2}`. Use the requested date. The latter rolls closed starts forward before adding business days.
- For a guidance change, use `japan_finance_status` with `{"product":"japan-guidance-revision","code":"7203"}` or `{"product":"japan-guidance-revision-batch"}`. Review which issuers matched before requesting the quote.
- For agents with funded wallets, `japan_finance_quote` provides `walletOptions`. Confirm the URL, price, Base USDC asset, payee and spending limit with the buyer. Only after approval, choose **one** route. Use `mcpX402.arguments` on the separate x402 MCP server or `agentCash.arguments` with an existing AgentCash fetch tool. The latter can spend up to maxAmount per call. Keep the original receipt and stop on an uncertain outcome.

Use this workflow for a daily yen rates report, an auction alert, or a monthly treasury update. Each check is free. The buyer pays only for approved reports. Use Japan time for dates and deadlines.

| Task | Watcher offer | Suggested checks | USDC per purchase |
| --- | --- | --- | --- |
| JGB yield moves and the 10Y–2Y spread | `curve` | Banking days, with the buyer's basis-point threshold | 0.005 |
| Upcoming Japanese government bond and T-bill auction dates | `auction` | Once a day, reuse a saved calendar while its schedule ID is unchanged | 0.005 |
| Japan's official reserve assets and month-over-month change | `reserves` | Once a day until the target month is published, then wait for the next month | 0.005 |
| Final daily TONA and change from the preceding business day | `overnight` | Banking days, wait for the final rate | 0.01 |
| Combined yield, securities flow and auction report | `brief` | Banking days when all three inputs are needed | 0.02 |

## Start with a free check

Install the [buyer package](https://x402-boj-macro-snapshot.vercel.app/japan-financial-watch.tgz) in a Node.js 22+ project. Set `JAPAN_WATCH_ID` to one persistent installation ID of 1–32 lowercase letters, digits or hyphens, starting with a letter or digit. Keep personal information out of this ID.

```sh
npm install https://x402-boj-macro-snapshot.vercel.app/japan-financial-watch.tgz
npm exec -- japan-financial-watch --offer auction --integration "$JAPAN_WATCH_ID" --max-spend-usdc 0.005
npm exec -- japan-financial-watch --offer reserves --integration "$JAPAN_WATCH_ID" --max-spend-usdc 0.005
npm exec -- japan-financial-watch --offer curve --min-move-bp 5 --integration "$JAPAN_WATCH_ID" --max-spend-usdc 0.005
```

For an existing Node.js project with `@x402/core`, `@x402/evm` and `viem`, download [the watcher](https://x402-boj-macro-snapshot.vercel.app/japan-bond-watch.mjs) and run `node japan-bond-watch.mjs` with the same flags. The CLI performs one check per invocation. Use the buyer's scheduler only if recurring runs were requested.

Read the JSON result before proceeding.

- `status_only` includes the price and pinned purchase URL. Check the date, scope and budget. On the first run, a purchase would retrieve the current release, which may predate the monitoring period.
- `already_purchased` returns the saved report path. For auctions, filter the saved rows to dates on or after today in Tokyo. A past auction dropping off the list does not trigger another purchase.
- `below_threshold`, `no_upcoming_auctions` and `budget_exceeded` require no payment. Keep the approved cap unchanged.
- For `awaiting_final`, use `nextExpectedAt` if available. On `try_status_again`, wait at least `retryAfterSeconds`. Respect `checkAgainAfterSeconds` as a minimum interval for subsequent checks.

## Screen Japanese stocks for rising revenue and falling operating profit

Call `japan_finance_screen` for free. Use the buyer's exact fiscal dates. For example, to find 増収営業減益 in April–September 2026, use `{"screen":"revenue-up-profit-down","kind":"interim","periodStart":"2026-04-01","periodEnd":"2026-09-30"}`. Both directions can be up or down.

Report `matchedCodes`, `evaluated` and `excluded`. Coverage is limited to the most recent cataloged filing per code and kind. Zero evaluated means no comparable coverage. For more than ten matches, request a narrower selection. For 1–10 matches, save just the non-null `plan` as `plan.json` and recheck it for free with `japan-finance-buy --quote-file plan.json`. Review the matched companies, dates, exclusions and total with the buyer before paying.

## Cite one figure from an EDINET PDF

If only revenue or operating income is needed, check `singleFigures` in the screen or `entries[].singleFigure` on the HTTP watchlist. Call `japan_finance_status` with the selected arguments, for example `{"product":"japan-ir-evidence","code":"2371","docId":"S100ZBT9","period":"2026-09","question":"How did consolidated operating income change year over year?"}`. Verify the code, document ID, exact fiscal dates, available metric and price. An approved single answer gives the amount, prior-year change and page citation. To quote it, use the same arguments plus its own release ID. A full filing plan has a separate price and needs separate approval.

## Compare EDINET filings

Use `japan_finance_watchlist` on the read-only [MCP server](https://x402-boj-macro-snapshot.vercel.app/mcp) with 1–10 public codes such as `{"codes":["7203","7267","6902"],"kind":"interim"}`. Save `structuredContent` to `plan.json`. The same free check is available via `npm exec -- japan-finance-buy --product disclosure-diff --codes 7203,7267,6902 --kind interim`. Codes are sent in URLs. Inspect the issuers, filing periods, comparison type, available metrics and total cost. Each report costs 0.20 USDC. Stop if any code is missing.

Only after approval of the exact plan and total, run `npm exec -- japan-finance-buy --quote-file plan.json --buy --plan-id APPROVED_ID --max-spend-usdc APPROVED_TOTAL` with the local wallet. Charges settle separately. Retain the plan and encrypted state. On uncertain delivery repeat with `--resume` to reuse existing signatures. Check which codes remain unsent before continuing the same approved purchase. Reuse completed reports. Cite EDINET links from `comparisonRows` and the full reports. Compare only matching periods and distinguish corrections from year-over-year changes.

## Check Japanese earnings, guidance, a filing or an economic release

For year-over-year earnings growth, check `changePercentAvailable` for the exact metric. The returned rate uses the two yen amounts shown on the cited page. To compare annual guidance revisions, check `matches` and the fiscal years before approving the batch. The single batch price covers only the matching revisions. For one EDINET report, check the filing ID and reporting period. Each of these requests can use the direct buyer when the quote includes `directCheckout`.

Connect to `https://x402-boj-macro-snapshot.vercel.app/mcp` over Streamable HTTP. Call `japan_finance_sample` with product `japan-ir-evidence` or `japan-stat-release-diff`. The example is historical. Use the `nextSteps` arguments for a free `japan_finance_status` call, or specify your own code and question or series. Keep queries public. When coverage matches, include the returned `releaseId` in `japan_finance_quote`.

Save the quote's `structuredContent` as `quote.json` and run `npm exec -- japan-finance-buy --quote-file quote.json` to recheck for free. The CLI also accepts `--product japan-stat-release-diff --series cpi-core-yoy` without a file. Check the exact query, release ID and live Base USDC amount with the buyer. For a single approved purchase, add `--buy --release-id ID --max-spend-usdc LIMIT` with the approved values and local wallet. Preserve encrypted state in the same private directory. On uncertain delivery, add `--resume` to that exact command to reuse its authorization.

## Approve a watcher purchase and avoid duplicate payments

Use `--buy` only with buyer authorization for the specific offer and amount. Set `--max-spend-usdc` to the approved per-run limit. Enforce any daily or monthly budget in the caller. Configure the buyer's Base key locally via `X402_BUYER_PRIVATE_KEY` in a secret store. Never send the key to the service or include it in messages.

For each buyer, use one persistent private `X402_BUYER_STATE_DIR` across runs. The watcher verifies the seller, Base USDC, price and pinned URL before signing, then saves the authorization and receipt locally. On `resume_required` or a lost response, keep the original offer, cap, ID and state directory and use `--buy --resume RELEASE_ID` with the original release ID. Preserve the files on errors. Never sign a replacement while settlement is uncertain.

## Other agent workflows

- **Month-end banking dates.** Use `japan_finance_quote` with `{"product":"bank-month-end","date":"2027-01-01"}`, replacing the date with the target month. The [unsigned GET](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/bank-month-end?date=2027-01-01) returns an x402 quote for 0.005 USDC. A paid report covers three months. Reuse it until the next required month falls outside the saved range.
- **Earnings and economic releases.** For a Japanese earnings PDF question use `japan-ir-evidence` with a security code and a question. For current GDP, CPI or labour comparisons use `japan-stat-release-diff` with the requested series. The watcher option `gdp` is reserved for the 2026 Q3 second estimate and cannot buy another edition. Check the live quote and the buyer's limit before every purchase.
- **MCP.** Start the package's read-only stdio server with `npm exec -- japan-finance-mcp`. Use `japan_finance_sample` for a historical example, `japan_finance_status` for current coverage and `japan_finance_quote` for unsigned terms. Use a separate authorized x402 client to buy. Follow the [API contract](https://x402-boj-macro-snapshot.vercel.app/openapi.json), preserving the exact purchase URL and original signature on retries.
