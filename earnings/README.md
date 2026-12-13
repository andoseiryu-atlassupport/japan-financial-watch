# Japan Financial Watch — Earnings

Find one figure in a Japanese stock earnings PDF, with the reporting period, source link and cited page. Ask for sales, operating income, net income attributable to owners of the parent or capital expenditure. The answer can compare the previous year when the filing supports it.

日本株の決算資料を調べるエージェント向けの専用MCPです。銘柄と対象期間を指定し、原典PDFの該当ページ付きで1つの数値を取得します。決済を自動承認するウォレットでは、接続前に自動承認を無効にしてください。

## Try a free example first

- [Toyota's North American result, including swaps](https://x402-boj-macro-snapshot.vercel.app/api/jp-data/japan-ir-evidence/sample) is a historical answer with a PDF citation.
- [Nine companies with higher sales and lower net income](https://x402-boj-macro-snapshot.vercel.app/guides/japan-sales-up-profit-down.txt) lists source pages and filing IDs. Check the filing and period before choosing a question.
- For read-only discovery, use [Japan Financial Watch](../server.json) at `https://x402-boj-macro-snapshot.vercel.app/mcp`. That connection cannot purchase data.

## Find a reporting period and PDF page for free

Use `japan_finance_find_earnings` on this connection. It cannot accept a payment. No wallet or key is required.

- Send `{}` to list the covered issuers and dates. This is a limited catalog.
- Send `{"code":"株式会社キーエンス"}` to match the registered name to Tokyo code 6861. Verify `company.corporateNumber`, `company.edinetCode` and the date `company.checkedOn`. The free tool covers 34 issuers.
- For one year-over-year change, add `"metric":"revenue"`, `"metric":"operating_income"` or `"metric":"net_income"`. Verify the period, filing, page and price. The free reply includes `questionForMetric` for the corresponding question. Use the returned Tokyo code and that question for a separate quote. The purchase tool does not accept `metric`.
- Send `{"code":"富士通"}` to see the available metrics and pages. Use `options` for cumulative results, `singleQuarterOptions` for a single quarter and `netIncomeOptions` for profit attributable to owners of the parent.
- Check one question with the same tool before considering a purchase. Keep the document ID when the chosen option includes one. Check the period, release ID and USDC price. An unsupported question requires a new selection.

銘柄の指定を省くと、無料の検索ツールは対象企業の一覧を返します。有料の購入ツールは空の引数でトヨタの連結営業利益を選びます。対象銘柄を探す際は無料の検索ツールを使ってください。

```json
{
  "name": "japan_finance_find_earnings",
  "arguments": {
    "code": "6702",
    "period": "2026-09",
    "docId": "S100ZB0O",
    "question": "How did consolidated net income attributable to owners of the parent change year over year?"
  }
}
```

## Quote one question

The [earnings server](server.json) exposes one payment-capable tool over Streamable HTTP at `https://x402-boj-macro-snapshot.vercel.app/mcp/earnings`. Disable wallet auto-payment first. A call **without a payment signature** returns an x402 v2 quote as a tool error with `structuredContent.error` equal to `Payment required` for a supported question. No key or wallet is needed to quote.

```json
{
  "name": "japan_finance_buy_earnings",
  "arguments": {
    "code": "6702",
    "period": "2026-09",
    "docId": "S100ZB0O",
    "question": "How did consolidated net income attributable to owners of the parent change year over year?"
  }
}
```

This asks about Fujitsu's six months ended September 2026. An empty arguments object selects Toyota's latest covered operating income. Only send public questions. Never put keys, seed phrases or private information in the request.

## Buy only with explicit approval

Review the exact issuer, period, question, release ID, price, recipient and currency. A supported question costs 0.01 USDC during the trial ending 26 December 2026 at 15:00 JST, then 0.10 USDC. Check the live quote each time. Use native USDC on Base (`eip155:8453`). Stop if anything differs from the approved terms.

With buyer approval, an x402 v2 MCP wallet can retry the same tool and arguments with its signed payment payload in `_meta["x402/payment"]`. Check the settlement receipt. If the outcome is uncertain, reconcile it before authorizing another payment. Read the [source and metric guide](https://x402-boj-macro-snapshot.vercel.app/guides/japan-earnings.txt) for coverage limits.

This directory contains the remote server's public connection metadata and usage guide. The server runs remotely. Installing the parent client does not add the earnings purchase tool to its read-only server.
