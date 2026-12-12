#!/usr/bin/env node
// Read-only MCP tools shared by the local stdio and hosted HTTP transports.
import { createHash } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

export const origin = "https://x402-boj-macro-snapshot.vercel.app";
const network = "eip155:8453";
const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const seller = "0x4f0a582068729204d96827febd5c7d47b7874d5c";
const ir = "japan-ir-evidence";
const stats = "japan-stat-release-diff";
const bank = "bank-month-end";
const filing = "disclosure-diff";
const filingCode = /^[0-9][0-9A-Z]{3}$/;
const filingKinds = ["interim", "annual"];
const filingMetrics = ["revenue", "operatingProfit", "profitAttributableToOwners"];
const maxFilings = 10;
const reports = ["jgb-curve-change", "jgb-auction-calendar", "japan-fx-reserves", "japan-bond-market-brief", ir, stats];
const codes = ["6098", "6758", "6857", "6902", "7203", "7267", "7974", "8001", "8035", "9432"];
const series = ["cpi-headline-yoy", "cpi-core-yoy", "cpi-core-core-yoy", "real-gdp-qoq", "real-gdp-annualized",
  "unemployment-rate", "employment"];
const periodPattern = /^(?:latest|20\d{2}-(?:03|06|09|12))$/;
const datePattern = /^20\d{2}-\d{2}-\d{2}$/;
const releasePattern = /^[0-9a-f]{32}$/;
const fields = {
  code: { type: "string", enum: codes, description: "Japanese security code. Required for earnings PDFs." },
  period: { type: "string", pattern: periodPattern.source, description: "Earnings period end YYYY-MM, default latest." },
  question: { type: "string", minLength: 1, maxLength: 280, description:
    "Required for earnings PDFs. Ask about revenue, operating income or capex in Japanese or English. Sent in the seller URL. Omit private information." },
  series: { type: "string", enum: series, description: "Economic release only. Defaults to cpi-core-yoy." },
};

function tool(action, description, products, additional = {}) {
  return {
    name: "japan_finance_" + action, description,
    inputSchema: { type: "object", properties: { product: { type: "string", enum: products }, ...additional },
      required: ["product"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  };
}

const tools = [
  tool("sample", "Preview a fixed example for free. For Japan earnings PDFs (日本株の決算資料), GDP or CPI, follow nextSteps to check current coverage.", reports),
  tool("status", "Check Japan JGB yields, bond auctions, FX reserves, earnings PDF evidence (日本株の決算資料) or GDP, CPI and labour releases for free. Returns available coverage, release ID, price and a pinned x402 URL. Use code and question only for earnings PDFs.", reports, fields),
  tool("quote", "Get an unsigned x402 quote in Base USDC. Also supports Japanese bank month-end dates. For published reports, supply releaseId from status to reject a changed release. This tool cannot pay. A separate buyer must check the price and obtain approval.", [...reports, bank], {
    ...fields,
    date: { type: "string", pattern: datePattern.source, description: "Bank month-end only. Defaults to today in Tokyo." },
    releaseId: { type: "string", pattern: releasePattern.source, description: "Optional expected release for reports, excluding bank-month-end." },
  }),
  {
    name: "japan_finance_watchlist",
    description: "Compare Japanese stocks using EDINET filings (有価証券報告書・半期報告書). Check 1–10 codes for free. See reporting periods, available earnings metrics, filing IDs and total Base USDC cost before buying. Each report is a separate purchase. This tool cannot pay.",
    inputSchema: { type: "object", properties: {
      codes: { type: "array", items: { type: "string", pattern: filingCode.source }, minItems: 1, maxItems: maxFilings,
        uniqueItems: true, description: "Public securities codes such as 7203 and 7267. Visible in request URLs." },
      kind: { type: "string", enum: filingKinds, description: "Annual or interim. Omit for the latest available filing of either kind." },
    }, required: ["codes"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
];

class InputError extends Error {}
class ServiceError extends Error {}
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

function validate(input, condition) {
  if (!condition) throw new InputError(input);
}

function queryFor(action, args) {
  const { product, code, period = "latest", question, date, releaseId } = args;
  validate("Unknown product", reports.includes(product) || (action === "quote" && product === bank));
  const allowed = ["product"];
  if (action !== "sample") {
    if (product === ir) allowed.push("code", "period", "question");
    if (product === stats) allowed.push("series");
    if (product === bank) allowed.push("date");
    else if (action === "quote") allowed.push("releaseId");
  }
  validate("Unexpected argument for selected product", Object.keys(args).every(key => allowed.includes(key)
    && typeof args[key] === "string"));
  validate("Invalid releaseId", releaseId === undefined || releasePattern.test(releaseId));
  if (action === "sample") return new URLSearchParams({ via: "mcp" });
  if (product === bank) {
    const day = date ?? new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date());
    const parsed = new Date(day);
    validate("Invalid bank date", datePattern.test(day) && Number.isFinite(+parsed) && parsed.toISOString().startsWith(day));
    return new URLSearchParams({ date: day });
  }
  const params = new URLSearchParams();
  if (product === ir) {
    validate("Earnings PDFs require a supported code and quarter end", codes.includes(code) && periodPattern.test(period));
    const normalized = question?.normalize("NFKC").trim();
    validate("Supply one brief public earnings question", normalized && normalized.length <= 280 && question.length <= 280
      && !/[\x00-\x1f\x7f]/.test(question) && normalized.isWellFormed());
    params.set("code", code);
    params.set("period", period);
    params.set("question", normalized);
  }
  if (product === stats) {
    const key = args.series ?? "cpi-core-yoy";
    validate("Unknown economic series", series.includes(key));
    params.set("series", key);
  }
  params.set("via", "mcp");
  return params;
}

function check(condition) {
  if (!condition) throw new ServiceError("Unexpected release, resource URL or Base USDC price. Refresh status before buying.");
}

function atomic(price) {
  check(price?.network === network && price.currency === "USDC" && typeof price.amount === "string"
    && /^(0|[1-9]\d{0,8})(\.\d{1,6})?$/.test(price.amount));
  const [whole, fraction = ""] = price.amount.split(".");
  const amount = BigInt(whole + fraction.padEnd(6, "0"));
  check(amount > 0n);
  return amount.toString();
}

function watchlistQuery(args) {
  const { codes, kind } = args;
  validate("Supply 1–10 distinct public securities codes and an optional annual or interim kind.",
    Object.keys(args).every(key => key === "codes" || key === "kind")
    && Array.isArray(codes) && codes.length > 0 && codes.length <= maxFilings
    && codes.every(code => typeof code === "string" && filingCode.test(code))
    && new Set(codes).size === codes.length && (kind === undefined || filingKinds.includes(kind)));
  return { codes: [...codes].sort(), ...(kind && { kind }) };
}

function watchlistUrl({ codes, kind }) {
  return origin + "/api/jp-data/disclosure-watchlist?" + new URLSearchParams({ codes: codes.join(","), ...(kind && { kind }) });
}

// Rebuild every URL from public codes and release IDs. The digest binds the entire
// selection to one approval even when a saved plan comes from an external MCP host.
export function watchlistPlan(args, data) {
  const selection = watchlistQuery(args);
  const { codes, kind } = selection;
  check(Array.isArray(data.entries) && Array.isArray(data.unavailableCodes)
    && data.entries.length + data.unavailableCodes.length === codes.length);
  const unavailableCodes = [...data.unavailableCodes].sort();
  const available = codes.filter(code => !unavailableCodes.includes(code));
  check(available.length === data.entries.length);
  const entries = available.map(code => {
    const item = data.entries.find(value => value?.code === code);
    check(item?.product === filing && filingKinds.includes(item.kind) && (!kind || item.kind === kind)
      && typeof item.issuer === "string" && item.issuer.trim() && item.issuer.length <= 240
      && !/[\x00-\x1f\x7f]/.test(item.issuer)
      && ["year_over_year", "correction"].includes(item.comparison)
      && typeof item.docId === "string" && /^S[A-Z0-9]{7}$/.test(item.docId)
      && typeof item.releaseId === "string" && releasePattern.test(item.releaseId)
      && [item.periodStart, item.periodEnd, item.asOf].every(value => typeof value === "string" && datePattern.test(value)
        && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value))
      && item.periodStart < item.periodEnd && item.periodEnd <= item.asOf
      && Array.isArray(item.availableMetrics) && item.availableMetrics.length > 0
      && item.availableMetrics.every(metric => filingMetrics.includes(metric))
      && new Set(item.availableMetrics).size === item.availableMetrics.length && atomic(item.releasePrice) === "200000");
    const params = new URLSearchParams({ code, ...(kind && { kind }), releaseId: item.releaseId, via: "watchlist" });
    const purchaseUrl = origin + "/api/jp-data/" + filing + "?" + params;
    check(item.purchaseUrl === purchaseUrl);
    return { product: filing, code, issuer: item.issuer, kind: item.kind, comparison: item.comparison,
      periodStart: item.periodStart, periodEnd: item.periodEnd, asOf: item.asOf, docId: item.docId,
      availableMetrics: item.availableMetrics, releaseId: item.releaseId, purchaseUrl,
      releasePrice: { amount: "0.20", currency: "USDC", network }, atomicAmount: "200000" };
  });
  check(new Set(entries.map(e => e.releaseId)).size === entries.length);
  const total = entries.reduce((sum, entry) => sum + BigInt(entry.atomicAmount), 0n);
  const complete = unavailableCodes.length === 0;
  const plan = { product: filing, unsigned: true, selection, statusUrl: watchlistUrl(selection), complete,
    unavailableCodes, entries, network, asset: usdc, payTo: seller, scheme: "exact", x402Version: 2,
    commonMetrics: complete ? filingMetrics.filter(key => entries.every(item => item.availableMetrics.includes(key))) : [],
    totalAtomicAmount: total.toString(), totalUSDC: (Number(total) / 1e6).toFixed(2),
    sameReportingPeriod: entries.length > 0 && entries.every(entry => entry.kind === entries[0].kind
      && entry.periodStart === entries[0].periodStart && entry.periodEnd === entries[0].periodEnd
      && entry.comparison === entries[0].comparison) };
  const planId = complete ? createHash("sha256").update(JSON.stringify(plan)).digest("hex") : null;
  return { ...plan, planId, nextStep: complete
    ? "Review each issuer, reporting period and metric. Save this plan as JSON. Only after buyer approval use japan-finance-buy with --quote-file, --buy, --plan-id and --max-spend-usdc. Charges settle separately."
    : "Some filings are unavailable. No purchase is enabled. Revise your selection and check again." };
}

async function lookup(action, args, request) {
  const signal = AbortSignal.timeout(30_000);
  const get = async (url, status) => {
    const response = await request(url, {
      method: "GET", headers: { Accept: "application/json" }, redirect: "error", credentials: "omit", signal,
    });
    if (response.status !== status) throw new ServiceError("Seller returned HTTP " + response.status
      + (response.status === 409 ? ". Check the release again." : ". No payment was made."));
    return response;
  };
  if (action === "watchlist") {
    const selection = watchlistQuery(args);
    const data = await (await get(watchlistUrl(selection), 200)).json();
    return watchlistPlan(selection, data);
  }
  const params = queryFor(action, args);
  const base = origin + "/api/jp-data/" + args.product;
  if (action === "sample") {
    const sampleUrl = base + "/sample?" + params;
    const data = await (await get(sampleUrl, 200)).json();
    check(data.sample?.product === args.product && data.price?.amount === "0");
    atomic(data.releasePrice);
    const result = { sampleUrl, exampleOnly: true, historical: data.historical === true, sample: data.sample,
      releasePrice: data.releasePrice };
    if (data.nextSteps !== undefined) {
      check(Array.isArray(data.nextSteps) && data.nextSteps.length <= 5);
      result.nextSteps = data.nextSteps.map(step => {
        check(step?.tool === "japan_finance_status" && isObject(step.arguments) && step.arguments.product === args.product);
        // Rebuild the URL from the same allowlist as a tool call. Never execute links from sample data.
        const query = queryFor("status", step.arguments);
        return { tool: "japan_finance_status", arguments: step.arguments, statusUrl: base + "/status?" + query };
      });
    }
    return result;
  }
  const result = { product: args.product };
  if (args.product === bank) {
    result.purchaseUrl = base + "?" + params;
  } else {
    result.statusUrl = base + "/status?" + params;
    const data = await (await get(result.statusUrl, 200)).json();
    check(data.product === args.product);
    atomic(data.releasePrice);
    for (const field of ["state", "asOf", "releasePrice", "releaseId", "checkAgainAfterSeconds", "maxAbsoluteYieldMoveBp",
      "upcomingCount", "scheduleId", "referenceMonth", "currentPeriod", "previousPeriod", "currentEdition", "series", "code", "period", "availableFacts"]) {
      if (Object.hasOwn(data, field)) result[field] = data[field];
    }
    if (data.purchaseUrl === null && !data.releaseId) {
      if (action === "status") return { ...result, purchaseUrl: null };
      throw new ServiceError("This release is unavailable. Check status later.");
    }
    check(typeof data.releaseId === "string" && releasePattern.test(data.releaseId));
    if (args.releaseId && args.releaseId !== data.releaseId) throw new ServiceError("Release changed. Refresh status.");
    // Preserve the seller's parameter order for x402 after checking every field.
    params.set("releaseId", data.releaseId);
    const target = new URL(data.purchaseUrl);
    check(target.href === base + "?" + target.searchParams && target.searchParams.size === params.size
      && [...params].every(([key, value]) => target.searchParams.get(key) === value));
    result.purchaseUrl = target.href;
    if (action === "status") return result;
  }
  const response = await get(result.purchaseUrl, 402);
  const header = response.headers.get("PAYMENT-REQUIRED");
  check(header);
  const challenge = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  const body = await response.json();
  check(challenge.x402Version === 2 && challenge.resource?.url === result.purchaseUrl
    && Array.isArray(challenge.accepts) && challenge.accepts.length === 1 && body.product === args.product);
  const terms = challenge.accepts[0];
  const amount = atomic(body.price);
  check(terms.scheme === "exact" && terms.network === network && terms.amount === amount
    && terms.asset?.toLowerCase() === usdc && terms.payTo?.toLowerCase() === seller
    && body.price.atomicAmount === amount && body.price.asset?.toLowerCase() === usdc && body.price.payTo?.toLowerCase() === seller
    && (!result.releasePrice || atomic(result.releasePrice) === amount));
  if (body.priceTrial) {
    const { endsAt, regularPriceUSDC } = body.priceTrial;
    check(typeof endsAt === "string" && Number.isFinite(Date.parse(endsAt)));
    atomic({ amount: regularPriceUSDC, currency: "USDC", network });
    result.priceTrial = { endsAt, regularPriceUSDC };
  }
  if (args.product === ir || args.product === stats) {
    result.directCheckout = {
      packageUrl: origin + "/japan-financial-watch.tgz", command: "japan-finance-buy",
      quoteInput: "Save structuredContent as quote.json and pass --quote-file quote.json for a free recheck.",
      requiresBuyerApproval: true, requiredPurchaseFlags: ["--buy", "--release-id", "--max-spend-usdc"],
    };
  }
  return { ...result, releasePrice: { amount: body.price.amount, network, currency: "USDC" },
    unsigned: true, method: "GET", x402Version: 2, scheme: "exact", atomicAmount: amount, asset: usdc, payTo: seller };
}

export const versions = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const failure = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });

export function createSession(request = fetch, { stateless = false } = {}) {
  let ready = stateless;
  return async function handle(message) {
    if (!isObject(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
      return failure(null, -32600, "Invalid request");
    }
    const { id, method, params = {} } = message;
    if (id === undefined) return;
    if (typeof id !== "string" && !Number.isSafeInteger(id)) return failure(null, -32600, "Invalid id");
    const reply = result => ({ jsonrpc: "2.0", id, result });
    if (!isObject(params)) return failure(id, -32602, "Expected object parameters");
    if (method === "initialize") {
      if (typeof params.protocolVersion !== "string") return failure(id, -32602, "Missing protocolVersion");
      ready = true;
      return reply({
        protocolVersion: versions.includes(params.protocolVersion) ? params.protocolVersion : versions[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "japan-finance-mcp", title: "Japan Financial Watch", version: "1.2.0" },
        instructions: "Read-only Japan financial data previews and unsigned quotes. Never provide credentials or payment signatures.",
      });
    }
    if (method === "ping") return reply({});
    if (!ready) return failure(id, -32002, "Initialize first");
    if (method === "tools/list") return reply({ tools });
    if (method !== "tools/call") return failure(id, -32601, "Method not found");
    if (!tools.some(tool => tool.name === params.name) || !isObject(params.arguments)) {
      return failure(id, -32602, "Expected a known tool with object arguments");
    }
    try {
      const data = await lookup(params.name.slice("japan_finance_".length), params.arguments, request);
      return reply({ content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data });
    } catch (error) {
      if (error instanceof InputError) return failure(id, -32602, error.message);
      const text = error instanceof ServiceError ? error.message : "Could not verify the seller response. No payment was made.";
      return reply({ isError: true, content: [{ type: "text", text }] });
    }
  };
}

async function runStdio() {
  const handle = createSession();
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    let message;
    try { message = JSON.parse(line); } catch {
      console.log(JSON.stringify(failure(null, -32700, "Parse error")));
      continue;
    }
    const response = await handle(message);
    if (response) console.log(JSON.stringify(response));
  }
}

if (import.meta.main ?? (process.argv[1] && existsSync(process.argv[1])
  && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href)) {
  void runStdio();
}
