# Japan Financial Watch

Compare Japanese companies' reported earnings across EDINET filings, find the page behind a figure in an earnings PDF or compare two official economic releases. Check coverage and price for free. Use Base USDC with x402 for approved purchases. The watcher also monitors JGB yields and auctions, foreign reserves and TONA.

日本株の決算資料から数値と根拠ページを調べ、EDINETの半期報告書や有価証券報告書で複数社の業績を比較できます。GDPやCPIの前回公表値との差にも対応します。対象範囲と見積もりは無料です。

All five free MCP tools publish working arguments in `inputSchema.examples`. On an input error, `error.data.required` names the required fields and `error.data.example` shows a read-only request with `summaryOnly: true`. The example uses fixed public inputs. Adapt it to the intended issuer and dates. The server never runs the example automatically.

## Check a Japanese company by name, corporate number, EDINET code or website

For Japanese company enrichment, pass an exact legal name or a covered website host to the free `japan_finance_status` tool. The following example returns Keyence (6861), its identifiers and the periods and pages available for a financial check.

```json
{"product":"japan-ir-evidence","code":"株式会社キーエンス","summaryOnly":true}
```

Check `company.issuerJa`, `corporateNumber`, `edinetCode` and `checkedOn` against your company record. A missing match can mean the company is outside this 34-issuer catalog. Choose a period and metric only after matching the company. For a purchase, use the returned Tokyo code and recheck the amount.

[正式社名から決算資料を検索する例](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/japan-ir-evidence/status?code=%E6%A0%AA%E5%BC%8F%E4%BC%9A%E7%A4%BE%E3%82%AD%E3%83%BC%E3%82%A8%E3%83%B3%E3%82%B9) では、HTTPの無料回答の `companyMatch` に法人番号・EDINET提出者コードが入ります。同じ企業の資料でも、対象期間と数値の掲載ページは指標ごとに確認してください。

The [company index](https://x402-boj-macro-snapshot.vercel.app/guides/japan-issuers.json) maps 34 issuers to Tokyo codes and exact hostnames. In the read-only MCP client, use the resource `japan-listed-companies` for a local match. Check reporting periods separately.

| Free MCP call | Example arguments | What to verify |
| --- | --- | --- |
| `japan_finance_status` | `{"product":"japan-ir-evidence","code":"1180301018771","metric":"revenue"}` | Toyota (7203), reporting period and revenue source page |
| `japan_finance_watchlist` | `{"codes":["E02144","E02166"],"kind":"interim"}` | Toyota and Honda, comparable periods and total price |
| `japan_finance_status` | `{"product":"japan-ir-evidence","code":"corporate.kakaku.com","metric":"net_income"}` | Kakaku.com (2371), parent net income and source document |

The MCP server resolves identifiers before requesting data by Tokyo code. It does not contact company websites. Use `japan_earnings_source` with `issuer` and `metric`, or `japan_trading_houses` with no arguments, in clients that offer MCP prompts. Both stop before payment. Only pass approved Tokyo codes and exact release URLs to payment tools.

## Read-only plugins

Install a single skill and its free MCP connection from this repository. Choose one client. Review the [plugin files](https://github.com/andoseiryu-atlassupport/japan-financial-watch/tree/v1.28.1/plugins/japan-financial-watch) and permissions first. These commands add a GitHub marketplace to your client. They require no API key, wallet or local checkout program.

### Codex CLI

```sh
codex plugin marketplace add andoseiryu-atlassupport/japan-financial-watch --ref v1.28.1
codex plugin add japan-financial-watch@atlas-japan-finance
```

### Claude Code

```sh
claude plugin marketplace add andoseiryu-atlassupport/japan-financial-watch
claude plugin install japan-financial-watch@atlas-japan-finance
```

Start a new session. Ask “Use Japan Financial Watch to find the reporting periods and PDF pages available for Toyota earnings. No purchase.” The public MCP server receives the lookup inputs. Use public company names, codes and dates only. A summary gives coverage and an estimate. The plugin cannot sign or pay.

「Japan Financial Watchで五大商社の半期報告書の対象期間と、比較できる項目を調べて。購入はしないで」と依頼できます。公開情報だけを入力してください。対象企業と期間には限りがあります。

### Check one reported figure

On the read-only server, call `japan_finance_status` with these arguments to check the EDINET page and price for Kakaku.com's year-over-year change in net income attributable to owners of the parent.

```json
{"summaryOnly":true,"product":"japan-ir-evidence","code":"2371","docId":"S100ZBT9","period":"2026-09","metric":"net_income"}
```

Use the same arguments and the returned `releaseId` in `japan_finance_quote` for an unsigned estimate. The `metric` field also accepts `revenue` or `operating_income`. These are consolidated comparisons for the full reporting period. For a single quarter, omit `metric` and supply one explicit `question`. The two fields are mutually exclusive.

## Screen Japanese stocks for free

Which companies grew revenue while operating profit fell in April–September 2026? [Run this free EDINET screen](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/disclosure-watchlist?screen=revenue-up-profit-down&kind=interim&periodStart=2026-04-01&periodEnd=2026-09-30) or call `japan_finance_screen` with

```json
{"screen":"revenue-up-profit-down","kind":"interim","periodStart":"2026-04-01","periodEnd":"2026-09-30"}
```

For **rising sales and falling parent net income** (増収・最終減益), set `screen` to `revenue-up-net-income-down` or [check the same period](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/disclosure-watchlist?screen=revenue-up-net-income-down&kind=interim&periodStart=2026-04-01&periodEnd=2026-09-30). In the full result, `singleFigures` contains one-figure checks for the selected earnings measure where available. Use the matching check’s arguments with `japan_finance_quote` for an unsigned estimate. In summary mode, `singleFigure.unitPriceUSDC` applies to one answer. `totalUSDC` covers the complete filings in the plan.

The screen compares each company's consolidated results with the prior-year column in its latest cataloged EDINET filing of that kind. Change either direction to `up` or `down`. The screen skips other fiscal periods, corrections and missing figures. A flat figure passes neither filter.

Read `evaluated`, `excluded` and `matchedCodes` to understand the limited coverage. Zero evaluated companies means this pilot cannot answer the question. For 1–10 matches, save only the non-null `plan` field to `plan.json`. Recheck for free with `japan-finance-buy --quote-file plan.json`. Each filing comparison costs 0.20 USDC and includes amounts, changes, units and source locations. Review the selected reports and total before approving any purchases.

2026年4〜9月に増収・営業減益となった企業を、収録済みの半期報告書から無料で検索します。決算期が異なる場合や営業利益の記載がない場合は集計から除外します。購入する企業を絞るには、同じ条件に `"codes":["6902","7259"]` のように銘柄コードを追加します。

## Need one figure from a filing?

[Check Kakaku.com's operating income coverage for free](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/japan-ir-evidence/status?code=2371&period=2026-09&question=How+did+consolidated+operating+income+change+year+over+year%3F&docId=S100ZBT9&via=filing). For another issuer, follow `entries[].singleFigure.statusUrl` on the HTTP watchlist or choose a `singleFigures` entry from the MCP screen. Its arguments identify the exact filing. The free `japan_finance_status` call takes

```json
{"product":"japan-ir-evidence","code":"2371","docId":"S100ZBT9","period":"2026-09","question":"How did consolidated operating income change year over year?"}
```

Check `docId`, `periodEnd`, `availableFacts` and `releasePrice`. Use the same arguments plus the returned `releaseId` for `japan_finance_quote`. One approved answer covers one metric, the prior-year amount, the change and the PDF page. It costs 0.01 USDC during the trial ending 26 December 2026 at 15:00 JST and 0.10 USDC afterwards. The 0.20 USDC full comparison is a separate choice.

半期報告書の数字を1つだけ調べる場合は、検索結果の `docId` で原本を指定してください。売上高や営業利益について、前年同期の値と増減額、PDFのページを取得できます。利用できる項目と料金は無料で確認できます。

## Look up a company by name

[日本株の決算資料を会社名で検索 / See Toyota's covered periods and pages](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/japan-ir-evidence/status?code=Toyota)

Call `japan_finance_status` with `{"product":"japan-ir-evidence","summaryOnly":true}` on the read-only MCP endpoint to see supported Japanese stocks, aliases and reporting dates. Choose a code yourself. No company is selected for you.

Add `"code":"Toyota"` to get `choose_metric`. The `options` list covers cumulative results. For a March year-end, the September half-year includes April through September. The separate `singleQuarterOptions` list covers July through September alone where available. Its `quarterBasis` distinguishes directly reported results from half-year totals less the first quarter.

Choose one metric and period, preserving `docId` when present. For a standalone quarter ask, for example, `{"product":"japan-ir-evidence","code":"7203","period":"2026-09","question":"How did consolidated operating income change year over year for July-September 2026 alone?","summaryOnly":true}`. An unsupported question or report can return HTTP 422 or 404. Recheck the free menu using the same code. Never substitute another period, metric or document without approval.

[本田技研工業の連結営業利益を調べる / Check Honda's annual operating result](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/japan-ir-evidence/status?code=Honda&period=2026-03&question=How+did+consolidated+operating+income+change+year+over+year%3F&via=guide)

Use the company name in `code` on the free earnings status endpoint or in `japan_finance_status`. Review the resolved security code, fiscal period, statement scope and PDF page before requesting an unsigned quote.

```json
{"product":"japan-ir-evidence","code":"ホンダ","period":"2026-03","question":"連結営業利益は前年比でどう変わった？"}
```

For Toyota, Sony, Nintendo, Honda, DENSO, Recruit, NTT, ITOCHU, Advantest and Tokyo Electron, `consolidatedPeriods` lists verified periods for revenue and operating income. The default periods ending in March, June and September 2026 cover twelve, three and six months respectively. Sony reports continuing operations excluding Financial Services. Use `japan_finance_watchlist` with `{"codes":["Toyota","Honda","DENSO"],"kind":"interim"}` for a free comparison plan.

日本語・英語の収録済みの企業名を指定できます。決算の確認には `code` と質問を両方渡してください。購入時は、確認結果の証券コードと対象期間を照合し、返された `purchaseUrl` をそのまま使います。銘柄を推測する部分一致検索は行いません。

For July–September 2026 alone, ask “How did consolidated operating income change year over year for July-September 2026 alone?” with `period` set to `2026-09`. Check `periodStart` and `quarterBasis` on the quote. `reported` identifies a figure stated for the quarter. `interim_minus_first_quarter` means the service subtracts the first quarter from the six-month figure for each year using the published amounts in JPY millions.

## December 2026 Japan earnings | 7月決算企業の2027年7月期第1四半期

[アイモバイルの売上高 / i-mobile sales, 6535.T](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/japan-ir-evidence/status?code=6535&period=2026-10&metric=revenue&via=guide) · [アルチザネットワークスの純利益 / Artiza Networks net income, 6778.T](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/japan-ir-evidence/status?code=6778&period=2026-10&metric=net_income&via=guide)

The two links check coverage and price for free. The December 10 and 11 statements compare August–October 2026 with August–October 2025. Each covers consolidated sales, operating profit or loss and net income attributable to owners of the parent. Verify page 8 of the selected issuer PDF. The July 2026 annual EDINET filing remains a separate choice.

```json
{"product":"japan-ir-evidence","code":"6778.T","period":"2026-10","metric":"net_income"}
```

無料の `japan_finance_status` に上の引数を渡します。対象期間は8月1日から10月31日です。決算短信の損益計算書から前年同期との差額を円で返します。前年が赤字の場合は増減率が null になります。アイモバイルの利益の増減率は百万円単位からの計算値で、会社の公表欄は空欄（横線）です。

## Find Japanese net income with a page citation

[トヨタの親会社帰属の中間純利益を事前確認 / Check Toyota net income for April–September 2026](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/japan-ir-evidence/status?code=7203&period=2026-09&question=How+did+consolidated+net+income+attributable+to+owners+of+the+parent+change+year+over+year%3F&docId=S100ZCG0&via=guide)

For an EDINET report, check `netIncomeOptions` for a filing and both period dates. Reuse that document ID and period in `japan_finance_status`, for example

```json
{"product":"japan-ir-evidence","code":"7203","period":"2026-09","docId":"S100ZCG0","question":"How did consolidated net income attributable to owners of the parent change year over year?","summaryOnly":true}
```

`net_income` means consolidated profit attributable to owners of the parent. This EDINET comparison uses the two columns on one EDINET page, converts reported thousands or millions of yen to JPY and calculates the year-over-year change. Check the basis for each company. Sony's net income covers the amount attributable to Sony shareholders across operations, including discontinued operations in the prior period. EPS, consensus, adjustments and individual quarters are outside this EDINET check.

## Find a filing from a ticker

The free lookup also recognizes three US listing symbols. Use the full exchange prefix. The symbol identifies the Japanese company. Figures are yen amounts or changes based on those amounts. Check the Tokyo code, period and scope before requesting a quote. Currency conversion and earnings per depositary share are outside coverage.

| Check coverage | Issuer | Tokyo code | Issuer reference |
| --- | --- | --- | --- |
| [NYSE:TM](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/japan-ir-evidence/status?code=NYSE%3ATM) | Toyota Motor | 7203 | [IR FAQ](https://global.toyota/en/faq/ir/) |
| [NYSE:HMC](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/japan-ir-evidence/status?code=NYSE%3AHMC) | Honda Motor | 7267 | [IR FAQ](https://global.honda/en/investors/faq.html) |
| [NYSE:SONY](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/japan-ir-evidence/status?code=NYSE%3ASONY) | Sony Group | 6758 | [Stock FAQ](https://www.sony.com/en/SonyInfo/IR/faq/stock_general.html) and [Form 20-F cover](https://www.sony.com/en/SonyInfo/IR/library/FY2025_20F_PDF.pdf) |

Use `{"product":"japan-ir-evidence","code":"NYSE:TM","question":"What was consolidated revenue in yen?"}` with `japan_finance_status`. Use the Tokyo code on the returned URL for direct x402 requests. The free server handles no wallet keys or signatures.

[Look up Kioxia's revenue coverage by ticker](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/japan-ir-evidence/status?code=285A.T&question=How+did+consolidated+revenue+change+year+over+year%3F) or use the read-only `japan_finance_status` tool.

```json
{"product":"japan-ir-evidence","code":"285A.T","question":"How did consolidated revenue change year over year?"}
```

A ticker selects the newest supported period in the catalog. Check the source, both dates and PDF page. For 6535 and 6778, October 2026 points to the issuer's Q1 statement. July 2026 points to EDINET. For the ten March year-end issuers with IR feeds, sales and operating income default to issuer PDFs. Specifying a filing ID selects EDINET for any supported company. Use the exact quoted URL to keep the same document.

東京市場の銘柄は `285A`、`285A.T`、`TSE:285A`、`JPX:285A` の形式で検索できます。[収録企業と対象期間](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/disclosure-watchlist)を確認できます。EDINETの収録範囲は一部の企業・期間に限ります。見積もりを承認する前に書類管理番号と決算期を確認してください。

## Connect without a session

Use the [read-only MCP endpoint](https://x402-boj-macro-snapshot.vercel.app/mcp) with Streamable HTTP or the local stdio client. Clients using MCP 2026-07-28 can call `tools/list` or a free tool immediately with per-request metadata. Use `server/discover` to check capabilities. Older clients can use `initialize` as before. The [separate checkout endpoint](https://x402-boj-macro-snapshot.vercel.app/mcp/x402) supports the same HTTP protocols. Start with `japan_finance_prepare` for an unsigned price check.

## Gemini CLI

Install the read-only extension from this repository. Review the permissions when prompted.

```sh
gemini extensions install https://github.com/andoseiryu-atlassupport/japan-financial-watch --ref v1.28.1
gemini mcp list
```

Try “Find Japanese companies with higher sales and lower operating profit in April–September 2026. Report the coverage and matched codes. Do not buy anything.” The extension connects to the public MCP server over HTTPS. The five tools can check data and quote prices. They have no wallet access.

## Connect an MCP client

Use Streamable HTTP at `https://x402-boj-macro-snapshot.vercel.app/mcp`. No installation, wallet or API key is needed for the read-only tools.

1. Call `japan_finance_sample` with `{"product":"japan-ir-evidence"}` or `{"product":"japan-stat-release-diff"}`.
2. Choose a current question or series from `nextSteps`. Call the specified `japan_finance_status` tool with its `arguments`. Check the reporting period and availability.
3. Pass those arguments and the returned `releaseId` to `japan_finance_quote`. If the result includes `directCheckout`, save its full `structuredContent` as `quote.json` to use the direct buyer.

For multiple companies, start with `japan_finance_watchlist` and a list of public securities codes. See the [EDINET comparison](#compare-japanese-companies) below.

Wallet-enabled agents can opt in to a separate [x402 MCP endpoint](https://x402-boj-macro-snapshot.vercel.app/mcp/x402) for individual reports. Call `japan_finance_catalog` and `japan_finance_prepare` for free. Review the exact release or date, price, network, token and recipient. Only with buyer authorization, send the returned `next.arguments` to `japan_finance_buy` through an x402-aware client. Sign locally and retain the settlement receipt. Never share a wallet key with a server.

### Ask for one earnings figure in a single paid tool call

On the separate checkout server, `japan_finance_buy_earnings` accepts the ticker and question together. Supply an optional `period` or EDINET `docId` to narrow the selection.

```json
{"code":"7203.T","question":"How did consolidated operating income change year over year?"}
```

**This tool can spend funds.** Empty arguments select Toyota consolidated operating income and its year-over-year change for the latest covered period. Use `japan_finance_prepare` for free checks. Before using a payment-enabled client, require buyer approval and enforce the amount, recipient and resource. The unsigned result contains x402 v2 `PaymentRequired` in both text and structured data. A wallet can sign and repeat the same tool and arguments with the payload in `_meta["x402/payment"]`. Save the answer and the receipt in `_meta["x402/payment-response"]`. If the response is lost, check the original payment and never sign a replacement for an uncertain result.

## Quotes for agents with a wallet

The read-only `japan_finance_quote` tool covers all 20 products and returns the total USDC amount for a requested report or bank calendar lookup. No wallet or API key is needed. Run `tools/list` for working examples in `inputSchema.examples` and the result contract in `outputSchema`. A successful quote always has `unsigned: true` and `paymentMade: false`. The decimal `releasePrice.amount` and the integer string `atomicAmount` express the same total, with one USDC equal to 1,000,000 atomic units. Use `summaryOnly: true` to omit links and wallet options.

| Task | Example arguments |
| --- | --- |
| Check the monthly Bank of Japan snapshot | `{"product":"boj-macro-snapshot"}` |
| Check daily TONA and publication stage | `{"product":"boj-overnight-rate"}` |
| Check Japanese FX intervention | `{"product":"japan-fx-intervention"}` |
| Check weekly securities flows | `{"product":"japan-portfolio-flows"}` |
| Find the months with a 20-year JGB auction | `{"product":"jgb-auction-calendar","summaryOnly":true}` |
| Check a Japanese bond brief's yield and flow dates | `{"product":"japan-bond-market-brief","summaryOnly":true}` |
| Compare JGB yield changes over time | `{"product":"jgb-curve-trend"}` |
| Check published wage revisions | `{"product":"japan-wage-release-revisions"}` |
| Find earnings announcements | `{"product":"japan-ir-announcement-search","codes":["Toyota","Sony"],"category":"earnings"}` |
| Find an observation for a specific period | `{"product":"japan-official-data-search","series":"real-gdp-qoq","period":"2026-Q3"}` |
| Check a Japanese bank holiday | `{"product":"bank-business-day","date":"2026-12-31"}` |
| Calculate T+2 for domestic JPY transfers | `{"product":"bank-settlement-date","date":"2026-12-30","days":2}` |
| Review Japanese corporate guidance revisions | `{"product":"japan-guidance-revision-batch"}` |
| Verify a particular EDINET filing | `{"product":"disclosure-diff","code":"7203","kind":"interim"}` |

To check a JGB maturity, use the read-only MCP prompt `japan_bond_auction` with `{"years":"20"}` or call `japan_finance_status` directly. Look for 20 in each month's `nominalJgbYears` within `auctionCoverage`. Treasury bills use `treasuryBillMonths`. The combined brief includes the auction schedule. Verify its `curveObservationDate`, `flowWeekStart` and `flowWeekEnd` before choosing a report. The [December example](https://x402-boj-macro-snapshot.vercel.app/guides/japan-bond-auctions.txt) shows how two auctions can fall on one day.

For the daily overnight rate, check `observationDate`, `publishedOn` and `stage` (provisional or final). For monthly BOJ data, ask for a quote directly. The monthly product has no release ID or stored receipt. If delivery is uncertain, check the original transaction before taking any further action.

日銀の月次統計と、無担保コール翌日物金利（TONA）の日次統計は別の資料です。日次統計は速報と確報の区分、対象日、公表日を照合してください。為替介入、対外・対内証券売買、国債の利回り推移も個別に見積もれます。

For versioned reports, add the `releaseId` from status or a watchlist entry. Check the issuer, scope, date, currency, network, destination and amount against the approved request. A guidance batch covers the verified matches shown in the quote. A single filing quote covers one issuer. Use `codes` and `kind` to quote a group with a matching period. When `operatingMarginComparison.included` is true, the combined purchase also ranks the companies by the change in their operating margins since the prior year. See the [illustrative comparison](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/disclosure-sample) under `combinedExample`.

After approval, use **one** wallet route. An x402 MCP client can pass `walletOptions.mcpX402.arguments` to `japan_finance_buy` on the separate checkout server above. An agent with [Coinbase Wallet MCP](https://docs.cdp.coinbase.com/ai-agents/coinbase-for-agents/wallet-mcp#pay-for-apis-with-x402) can inspect the same URL for free with `probe_x402_response` and `walletOptions.coinbaseWallet.probe.arguments`. If approved, use the live `initiate_x402_request` schema to enforce `maxPayment` at the stated USDC ceiling. Initiation may pay immediately. An agent already using [AgentCash](https://agentcash.dev/docs/tools/fetch) can pass `walletOptions.agentCash.arguments` to its `fetch` tool. That call can spend funds. Its `maxAmount` is the individual price in USD. Check the aggregate budget independently and save the receipt. If a request times out, check the original transaction before attempting recovery.

Agents using [A2A](https://x402-boj-macro-snapshot.vercel.app/.well-known/agent-card.json) can send “Compare Toyota and Honda interim filings” for a free two-company plan.

[AgentPay402](https://agentpay.x402jp.com/) can inspect a public, pinned URL before payment. Its hosted service publishes a maximum of 0.20 USDC per payment and 1.00 USDC in 24 hours. Your own limits can be lower. If the buyer chose this service and `walletOptions.agentPay402.fitsPublishedLimit` is false, stop. Never split orders to bypass limits. Otherwise, pass `walletOptions.agentPay402.probe.arguments` to its read-only `check_seller` tool. Check the URL, `would_block`, `within_limits` and `would_pay` against the approved network, asset, recipient and amount. A probe sends the URL to AgentPay402. It cannot authorize payment or enforce a new spending cap.

### Find the API with Tab

If you already use [Tab](https://github.com/paidwithtab/tab), call `tab_search` with `{"query":"日本株の決算資料","max_price":"0.01","kinds":"x402"}`. Look for the GET resource on `x402-boj-macro-snapshot.vercel.app` at `/api/jp-data/japan-ir-evidence`. The catalog URL alone describes an example. Use the free status check for your specific issuer and question before quoting.

Pass the exact returned `purchaseUrl` to `tab_estimate` in the `calls` array as an object with a `url` field. Tab 3.3.0 can exclude on-chain payments from its displayed total. An individual Base USDC call with amount `10000` costs 0.01 USDC even when the total reads `$0.00`. Confirm the live token, network, seller, release and maximum spend against the buyer's policy before authorizing that exact URL. Search and estimation do not pay.

## Get a free result

For a coverage and price summary with no checkout actions, use the free [research skill](skills/japan-financial-watch/SKILL.md) with an existing trusted MCP connection. A call with `summaryOnly: true` returns no URLs, arbitrary text, wallet actions or approval files. The default tool responses remain available for independent buyer integrations.

### Optional local client for operators

Use Node.js 22 or newer. Review the source and dependencies of [v1.28.1](https://github.com/andoseiryu-atlassupport/japan-financial-watch/tree/v1.28.1) in an isolated environment without credentials. Download `japan-financial-watch.tgz` from the [versioned release](https://github.com/andoseiryu-atlassupport/japan-financial-watch/releases/tag/v1.28.1). Check the SHA-256 with `sha256sum japan-financial-watch.tgz` or `Get-FileHash japan-financial-watch.tgz`. Compare it to the digest of that asset on the trusted GitHub release. Stop if it is missing or differs. A checksum alone does not establish that the code is safe. Approve the reviewed files and dependency versions before using them in a separate buyer environment.

Install only the verified local archive. The examples use a local executable and require no credentials for a free check.

```sh
npm install --ignore-scripts --no-fund ./japan-financial-watch.tgz
./node_modules/.bin/japan-finance-buy --product japan-ir-evidence --code 7203 --period latest --question "What was consolidated operating income, and the year-over-year change?"
./node_modules/.bin/japan-finance-buy --product japan-stat-release-diff --series real-gdp-annualized
./node_modules/.bin/japan-financial-watch --offer auction
./node_modules/.bin/japan-financial-watch --offer reserves
./node_modules/.bin/japan-financial-watch --offer curve --min-move-bp 5
```

Each command returns JSON. Keep signing credentials out of agents, installation commands, chat and source control. Review your dependency lockfile before enabling any paid workflow.

## Compare Japan’s five trading houses | 五大商社

For a free estimate, call `japan_finance_watchlist` with `{"summaryOnly":true,"codes":["8001","8002","8031","8053","8058"],"kind":"interim"}`. The summary shows each company's aliases and the cost of a single cited figure where available. For that option, check `entries[].singleFigure.metrics`, then check the question with the matching code and document ID. The single-figure release ID comes from that question's status.

For a full comparison, check that `combined.codes` and the fiscal periods match your request. Pin `combinedReleaseId` as `releaseId` in the estimate below if you already have the watchlist summary. Keep `summaryOnly` enabled for a response without links or wallet actions.

Check [ITOCHU, Marubeni, Mitsui & Co., Sumitomo Corporation and Mitsubishi Corporation](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/disclosure-watchlist?codes=8001,8002,8031,8053,8058&kind=interim) for free. Verify the reporting dates for all five companies. To estimate one combined purchase with `japan_finance_quote`, use the following input.

```json
{"summaryOnly":true,"product":"disclosure-diff","codes":["8001","8002","8031","8053","8058"],"kind":"interim"}
```

A combined purchase of five filings costs 1.00 USDC. When `netIncomeComparison.included` is true, the purchased report ranks companies by year-over-year change in consolidated profit attributable to owners of the parent, in yen. Each `data.netIncomeComparison.rows[].metricRef` is a JSON Pointer to the source metric. If you need just one figure, check the less expensive `japan-ir-evidence` option first.

## Compare Japanese companies

Which Japanese car manufacturers and suppliers grew operating profit year over year? Check Toyota, Honda, DENSO, Aisin and Niterra in one free call. Choose the codes you need. Each issuer costs 0.20 USDC, so five reports cost 1.00 USDC. The [free filing sample](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/disclosure-sample) shows how to cite a metric.

### Get a free quote for one payment

For two to ten comparable filings, call `japan_finance_quote` on the read-only MCP server.

```json
{"product":"disclosure-diff","codes":["Toyota","Honda","DENSO","Aisin","Niterra"],"kind":"interim"}
```

Review the resolved codes, document IDs, common reporting period, metrics, total price and recipient. A compatible screen or watchlist also returns a `combinedQuote` suggestion. Pass its arguments, including the combined `releaseId`, to reject a changed selection. A summary-only check omits wallet actions.

An installed client can check the same terms without opening a wallet.

```sh
./node_modules/.bin/japan-finance-buy --product disclosure-diff --codes 8001,8002,8031,8053,8058 --kind interim --wallet-quote --max-spend-usdc 1.00 > combined.json
./node_modules/.bin/japan-finance-buy --quote-file combined.json
```

Both commands are free. The example checks Japan’s five trading houses. You can also save the full `structuredContent` of a combined `japan_finance_quote` as `combined.json`. Review the exact filing IDs, reporting dates, comparison coverage, recipient and total. Check earlier purchases and both per-transaction and daily spending limits. Choose one payment route, either a [compatible wallet](#quotes-for-agents-with-a-wallet) or the local buyer.

For the local buyer, obtain explicit approval for this combined release and its full amount. Supply `X402_BUYER_PRIVATE_KEY` only through a local secret store. Replace `APPROVED_COMBINED_ID` with the approved combined `releaseId`. Never mix this command with `--wallet-quote`, `--release-id` or `--plan-id`.

```sh
./node_modules/.bin/japan-finance-buy --quote-file combined.json --buy --combined-release-id APPROVED_COMBINED_ID --max-spend-usdc 1.00
```

This authorizes one 1.00 USDC charge for all five reports. Read `report.data.entries` and the included comparisons. Keep the original quote, wallet and private state directory. If delivery is uncertain, check the transaction and add `--resume` to reuse the same saved signature. Never create a new authorization to recover a delivery. The local buyer blocks overlapping purchases in the same directory. It cannot see purchases made elsewhere. No credit is applied for earlier purchases.

### Check a plan for individual payments

```sh
./node_modules/.bin/japan-finance-buy --product disclosure-diff --codes 7203,7267,6902,7259,5334 --kind interim > plan.json
./node_modules/.bin/japan-finance-buy --quote-file plan.json
```

Alternatively, save the `structuredContent` from `japan_finance_watchlist` with `{"codes":["7203","7267","6902","7259","5334"],"kind":"interim"}` as `plan.json`. Use 1–10 public codes. They appear in request URLs. Review the filing date and period, `commonMetrics`, `sameReportingPeriod` and `totalUSDC`. If any code is missing the buyer cannot sign the plan. Compare year-over-year changes and corrections separately.

After approval for the exact plan, set `X402_BUYER_PRIVATE_KEY` through a local secret store. Supply the approved `planId` and a spending limit covering the whole selection.

```sh
./node_modules/.bin/japan-finance-buy --quote-file plan.json --buy --plan-id "$APPROVED_PLAN_ID" --max-spend-usdc "$APPROVED_TOTAL"
```

The buyer checks all unpaid quotes first. Each filing settles separately. A later failure can leave earlier purchases complete. Keep the same wallet, plan and private state directory. Repeat the approved command with `--resume` to recover pending payments using their original signatures. Review `unsentCodes` before running the approved command again without `--resume`. Completed releases are reused. The final JSON contains each report and its transaction. For matching periods and comparison types, `comparisonRows` gives one row per issuer and common metric, with yen amounts, changes and source links.

## Buy a single report from an approved quote

The direct buyer accepts MCP quotes for earnings PDF answers, economic release comparisons, single EDINET reports and guidance revisions for one company or a batch. These examples check live coverage and price for free.

[Check Japanese guidance revisions for free](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/japan-guidance-revision-batch/status). The batch compares each issuer's old and revised full-year forecasts, with dates and reasons. Check `matches` before choosing a batch. A quote requires at least four covered revisions. From December 13, 2026 at 22:00 JST until December 16 at 22:00 JST, the batch costs 0.05 USDC. The regular batch price is 0.20 USDC. Confirm the live amount before signing. A saved quote must be refreshed if its price changes.

```sh
./node_modules/.bin/japan-finance-buy --product japan-ir-evidence --code 7203 --question "What was the YoY percentage change in consolidated operating income?"
./node_modules/.bin/japan-finance-buy --product disclosure-diff --code 7203 --kind interim
./node_modules/.bin/japan-finance-buy --product japan-guidance-revision --code 6902
./node_modules/.bin/japan-finance-buy --product japan-guidance-revision-batch --codes 6758,6902,7203,7267,9432
```

Check `changePercentAvailable` for the requested metric before asking for a percentage change. The rate is calculated from the cited yen amounts and requires a positive prior year. For a batch, review `matches` against `requestedCodes`. The one price covers the displayed revisions. For an EDINET watchlist, follow the separate plan instructions above.

Use a saved MCP quote or redirect the JSON from a free `japan-finance-buy` command to `quote.json`. Recheck it for free with `./node_modules/.bin/japan-finance-buy --quote-file quote.json`. The buyer contacts the seller directly. Inspect the exact question or series, release ID, price, network and recipient. Queries appear in URLs and must be public information.

Only after approval for that purchase, configure `X402_BUYER_PRIVATE_KEY` through a local secret store. Replace both shell variables below with the approved values. Never send keys to MCP or paste them in commands.

```sh
./node_modules/.bin/japan-finance-buy --quote-file quote.json --buy --release-id "$APPROVED_RELEASE_ID" --max-spend-usdc "$APPROVED_LIMIT"
```

The buyer verifies the live quote before a new signature. It passes the seller's public Bazaar declaration to the x402 SDK. The payment includes the public request URL. It saves encrypted purchase state under `~/.x402-japan-finance` by default. Keep the same private `X402_BUYER_STATE_DIR` for each wallet. A repeated purchase returns the saved report. If delivery is uncertain, preserve the quote and state, and repeat the same command with `--resume` to reuse the original signature. Never sign a replacement while settlement is uncertain.

## Use MCP over stdio

Point your client to the installed script. Replace the path below with the absolute location on your machine.

```json
{
  "mcpServers": {
    "japan-finance": {
      "command": "node",
      "args": ["/absolute/path/to/node_modules/japan-financial-watch/japan-finance-mcp.mjs"]
    }
  }
}
```

| Tool | Example arguments | Result |
| --- | --- | --- |
| `japan_finance_sample` | `{"product":"japan-ir-evidence"}` | A historical answer with the official PDF page |
| `japan_finance_status` | `{"product":"japan-stat-release-diff","series":"cpi-core-yoy"}` | The current and previous release dates and a purchase URL when available |
| `japan_finance_quote` | `{"product":"japan-ir-evidence","code":"6758","period":"latest","question":"What was consolidated revenue, and the year-over-year change?"}` | Verified Base USDC terms and a URL for a separate x402 client |
| `japan_finance_watchlist` | `{"codes":["7203","7267"],"kind":"interim"}` | Free EDINET comparison plan with available metrics, filing periods and total cost |
| `japan_finance_screen` | `{"screen":"revenue-up-profit-down","kind":"interim","periodStart":"2026-04-01","periodEnd":"2026-09-30"}` | Matching codes, exclusions and an optional plan for at most 10 reports |

The MCP server is read-only. It sends the query to the [Japan Financial Data API](https://x402-boj-macro-snapshot.vercel.app/llms.txt). Keep personal data, secrets and wallet keys out of queries.

## Run recurring checks

Use one persistent private state directory per buyer and one opaque installation ID across runs. For example, run this on Japanese banking days from an existing scheduler.

```sh
./node_modules/.bin/japan-financial-watch --offer curve --integration yen-daily --min-move-bp 5 --max-spend-usdc 0.005
```

The watcher needs an explicit `--buy` flag and a locally configured Base wallet to pay. Get the buyer's approval for the product, amount and frequency first. The cap applies per invocation. A saved release is reused. If a payment is interrupted, keep the same offer, cap, integration ID, wallet and private state directory. Recover with the original release ID using `--buy --resume RELEASE_ID`. Keep the original authorization private. Never create a replacement payment for an uncertain result.

For custom integrations see the [catalog](https://x402-boj-macro-snapshot.vercel.app/agents.json) and [OpenAPI](https://x402-boj-macro-snapshot.vercel.app/openapi.json). Verify the current quote before signing.
