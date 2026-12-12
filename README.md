# Japan Financial Watch

Find the page behind a figure in a Japanese earnings PDF or compare two official economic releases. A free check shows coverage and price. Buy the source-linked answer directly in Base USDC with x402. The watcher also monitors JGB yields and auctions, foreign reserves and TONA.

日本株の決算資料から数値と根拠ページを調べたり、日本のGDPやCPIの前回公表値との差を確認したりできます。対象範囲と見積もりは無料です。購入には対象版と料金の承認が必要です。

## Connect an MCP client

Use Streamable HTTP at `https://x402-boj-macro-snapshot.vercel.app/mcp`. No installation, wallet or API key is needed for the read-only tools.

1. Call `japan_finance_sample` with `{"product":"japan-ir-evidence"}` or `{"product":"japan-stat-release-diff"}`.
2. Choose a current question or series from `nextSteps`. Call the specified `japan_finance_status` tool with its `arguments`. Check the reporting period and availability.
3. Pass those arguments and the returned `releaseId` to `japan_finance_quote`. Save the unsigned `structuredContent` as `quote.json` to use the direct buyer.

## Get a free result

Install with Node.js 22 or newer. No API key or payment is needed for these commands.

```sh
npm install https://x402-boj-macro-snapshot.vercel.app/japan-financial-watch.tgz
npm exec -- japan-finance-buy --product japan-ir-evidence --code 7203 --period latest --question "What was consolidated operating income, and the year-over-year change?"
npm exec -- japan-finance-buy --product japan-stat-release-diff --series real-gdp-annualized
npm exec -- japan-financial-watch --offer auction
npm exec -- japan-financial-watch --offer reserves
npm exec -- japan-financial-watch --offer curve --min-move-bp 5
```

Each command returns JSON with the latest release information. Use the [checksum](https://x402-boj-macro-snapshot.vercel.app/japan-financial-watch.tgz.sha256) to verify a downloaded archive. See the [agent skill](skills/japan-financial-watch/SKILL.md) for scheduling, buyer limits and recovery.

## Buy an earnings answer or economic release comparison

Use a saved MCP quote or redirect the JSON from a free `japan-finance-buy` command to `quote.json`. Recheck it for free with `npm exec -- japan-finance-buy --quote-file quote.json`. The buyer contacts the seller directly. Inspect the exact question or series, release ID, price, network and recipient. Queries appear in URLs and must be public information.

Only after approval for that purchase, configure `X402_BUYER_PRIVATE_KEY` through a local secret store. Replace both shell variables below with the approved values. Never send keys to MCP or paste them in commands.

```sh
npm exec -- japan-finance-buy --quote-file quote.json --buy --release-id "$APPROVED_RELEASE_ID" --max-spend-usdc "$APPROVED_LIMIT"
```

The buyer verifies the live quote before a new signature. It saves encrypted purchase state under `~/.x402-japan-finance` by default. Keep the same private `X402_BUYER_STATE_DIR` for each wallet. A repeated purchase returns the saved report. If delivery is uncertain, preserve the quote and state, and repeat the same command with `--resume` to reuse the original signature. Never sign a replacement while settlement is uncertain.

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

The MCP server is read-only. It sends the query to the [Japan Financial Data API](https://x402-boj-macro-snapshot.vercel.app/llms.txt). Keep personal data, secrets and wallet keys out of queries.

## Run recurring checks

Use one persistent private state directory per buyer and one opaque installation ID across runs. For example, run this on Japanese banking days from an existing scheduler.

```sh
npm exec -- japan-financial-watch --offer curve --integration yen-daily --min-move-bp 5 --max-spend-usdc 0.005
```

The watcher needs an explicit `--buy` flag and a locally configured Base wallet to pay. Get the buyer's approval for the product, amount and frequency first. The cap applies per invocation. A saved release is reused. If a payment is interrupted, follow the [recovery instructions](skills/japan-financial-watch/SKILL.md) and keep the original authorization private. Never create a replacement payment for an uncertain result.

For custom integrations see the [catalog](https://x402-boj-macro-snapshot.vercel.app/agents.json) and [OpenAPI](https://x402-boj-macro-snapshot.vercel.app/openapi.json). Verify the current quote before signing.
