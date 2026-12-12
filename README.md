# Japan Financial Watch

Check Japanese financial releases from a research agent. The Node.js client can monitor JGB yields and auctions, monthly foreign reserves and TONA. Its local MCP server also finds figures in Japanese earnings PDFs and compares economic releases. Results include dates and official sources.

日本国債の金利と入札予定、外貨準備、日銀金利を監視できます。決算資料の対象ページや経済統計の更新は無料で確認できます。購入時は対象版と料金を確認してください。

## Get a free result

Install with Node.js 22 or newer. No API key or payment is needed for these commands.

```sh
npm install https://x402-boj-macro-snapshot.vercel.app/japan-financial-watch.tgz
npm exec -- japan-financial-watch --offer auction
npm exec -- japan-financial-watch --offer reserves
npm exec -- japan-financial-watch --offer curve --min-move-bp 5
```

Each command returns JSON with the latest release information. Use the [checksum](https://x402-boj-macro-snapshot.vercel.app/japan-financial-watch.tgz.sha256) to verify a downloaded archive. See the [agent skill](skills/japan-financial-watch/SKILL.md) for scheduling, buyer limits and recovery.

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
| `japan_finance_quote` | `{"product":"japan-ir-evidence","code":"7203","period":"2026-03","question":"What was Toyota's North America operating income?"}` | Verified Base USDC terms and a URL for a separate x402 client |

The MCP server is read-only. It sends the query to the [Japan Financial Data API](https://x402-boj-macro-snapshot.vercel.app/llms.txt). Keep personal data, secrets and wallet keys out of queries.

## Run recurring checks

Use one persistent private state directory per buyer and one opaque installation ID across runs. For example, run this on Japanese banking days from an existing scheduler.

```sh
npm exec -- japan-financial-watch --offer curve --integration yen-daily --min-move-bp 5 --max-spend-usdc 0.005
```

Only the watcher with an explicit `--buy` flag and a locally configured Base wallet can pay. Get the buyer's approval for the product, amount and frequency first. The cap applies per invocation. A saved release is reused. If a payment is interrupted, follow the [recovery instructions](skills/japan-financial-watch/SKILL.md) and keep the original authorization private. Never create a replacement payment for an uncertain result.

For custom integrations see the [catalog](https://x402-boj-macro-snapshot.vercel.app/agents.json) and [OpenAPI](https://x402-boj-macro-snapshot.vercel.app/openapi.json). Verify the current quote before signing.
