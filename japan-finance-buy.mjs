#!/usr/bin/env node
// Standalone checkout. The MCP server never receives a key or a payment signature.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import { lstat, mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { x402Client } from "@x402/core/client";
import { decodePaymentRequiredHeader, decodePaymentResponseHeader, decodePaymentSignatureHeader, encodePaymentSignatureHeader } from "@x402/core/http";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
import { asksForNetIncome, createSession, pinFilingQuery, queryFor, tokyoIssuer, watchlistPlan } from "./japan-finance-mcp.mjs";

const root = "https://x402-boj-macro-snapshot.vercel.app/api/jp-data/";
const network = "eip155:8453";
const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const seller = "0x4f0a582068729204d96827febd5c7d47b7874d5c";
const ir = "japan-ir-evidence";
const stats = "japan-stat-release-diff";
const filing = "disclosure-diff";
const guidance = "japan-guidance-revision";
const batch = "japan-guidance-revision-batch";
const prices = new Map([
  [ir, ["10000", "100000"]], [stats, ["10000", "50000"]], [filing, ["200000"]],
  [guidance, ["50000"]], [batch, ["50000", "200000"]],
]);
const help = [
  'japan-finance-buy --product japan-ir-evidence --code 7203 --period latest --question "How did operating income change?"',
  'japan-finance-buy --product japan-ir-evidence --code 285A.T --question "What was consolidated revenue?"',
  'japan-finance-buy --product japan-ir-evidence --code 2371 --doc-id S100ZBT9 --period 2026-09 --question "How did consolidated operating income change?"',
  "japan-finance-buy --product japan-stat-release-diff --series cpi-core-yoy",
  "japan-finance-buy --product japan-guidance-revision --code 6902",
  "japan-finance-buy --product japan-guidance-revision-batch --codes 6758,6902,7203,7267,9432",
  "japan-finance-buy --product disclosure-diff --code 7203 --kind interim",
  "japan-finance-buy --product disclosure-diff --codes 7203,7267,6902 --kind interim",
  "japan-finance-buy --quote-file quote.json",
  "japan-finance-buy --product disclosure-diff --codes 7203,7267 --kind interim --wallet-quote",
  "--wallet-quote is a free estimate for one combined charge. It never signs and cannot be used with --buy.",
  "The default is a free unsigned quote. Questions appear in URLs. Use public information only.",
  "To pay, set X402_BUYER_PRIVATE_KEY locally and append --buy --release-id ID --max-spend-usdc AMOUNT.",
  "For a multi-filing EDINET plan use --quote-file FILE --buy --plan-id ID --max-spend-usdc TOTAL only after approval.",
  "For ONE payment covering a saved combined quote, approve --quote-file FILE --buy --combined-release-id ID --max-spend-usdc TOTAL.",
  "Do not authorize both routes. --plan-id settles each filing separately. --resume never signs a new authorization.",
  "For an interrupted purchase repeat the same arguments with --resume, wallet and state directory.",
  "Preserve X402_BUYER_STATE_DIR (default ~/.x402-japan-finance) to avoid duplicate payments.",
].join("\n");

class CheckoutError extends Error {}
function requireThat(ok, message = "Unexpected quote, release or Base USDC terms.") {
  if (!ok) throw new CheckoutError(message);
}

function atomic(value) {
  requireThat(typeof value === "string" && /^(0|[1-9]\d{0,8})(\.\d{1,6})?$/.test(value),
    "Expected a decimal USDC amount with up to six decimal places.");
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole + fraction.padEnd(6, "0"));
}

function normalize({ product, series, code, codes, kind, period, question, docId }) {
  if (code !== undefined) {
    code = tokyoIssuer(code);
    requireThat(code, "Use one Tokyo ticker or an exact covered company name.");
  }
  requireThat(docId === undefined || (product === ir && /^S[A-Z0-9]{7}$/.test(docId)), "Use an EDINET document ID with japan-ir-evidence.");
  requireThat(prices.has(product), "Unsupported direct checkout product. See --help.");
  if (product === batch) {
    requireThat(typeof codes === "string" && ![series, code, kind, period, question].some(v => v !== undefined),
      "Supply only --codes for a batch of guidance revisions.");
    return { product, codes: codes.split(",").sort() };
  }
  requireThat(codes === undefined && (kind === undefined || product === filing), "Unexpected codes or filing kind.");
  if (product === filing || product === guidance) {
    requireThat(code && series === undefined && period === undefined && question === undefined,
      "Supply --code for a single issuer.");
    return { product, code, ...(kind !== undefined && { kind }) };
  }
  if (product === stats) {
    requireThat(series && code === undefined && period === undefined && question === undefined, "Supply --series for statistics.");
    return { product, series };
  }
  requireThat(product === ir && code && question && series === undefined, "Supply an earnings code and public question or a statistics series.");
  const text = question.normalize("NFKC").trim();
  requireThat(text && text.length <= 280 && question.length <= 280 && !/[\x00-\x1f\x7f]|[0-9a-f]{64}/i.test(question)
    && !/[0-9a-f]{64}/i.test(text), "Use a short public question without credentials.");
  return { product, code, period: period ?? "latest", question: text, ...(docId && { docId }) };
}

// A file can describe the query, never the destination, headers, budget or authority to sign.
function validateQuote(quote, query, releaseId) {
  const { product } = query;
  const price = quote.releasePrice;
  requireThat(quote.product === product && quote.unsigned === true && quote.method === "GET" && quote.x402Version === 2
    && quote.scheme === "exact" && quote.asset === usdc && quote.payTo === seller && price?.network === network
    && price.currency === "USDC" && quote.atomicAmount === atomic(price.amount).toString()
    && prices.get(product)?.includes(quote.atomicAmount)
    && typeof quote.releaseId === "string" && /^[a-f0-9]{32}$/.test(quote.releaseId) && quote.releaseId === releaseId);
  query = pinFilingQuery(query, quote);
  const params = queryFor("quote", query);
  requireThat(quote.statusUrl === root + product + "/status?" + params);
  params.set("releaseId", releaseId);
  const received = new URL(quote.purchaseUrl).searchParams;
  requireThat(quote.purchaseUrl === root + product + "?" + received && received.size === params.size
    && [...params].every(([key, value]) => received.get(key) === value));
  if (product === ir && query.docId) {
    requireThat(quote.source === "EDINET" && quote.docId === query.docId && quote.code === query.code
      && /^20\d{2}-\d{2}-\d{2}$/.test(quote.periodEnd) && quote.period === quote.periodEnd.slice(0, 7)
      && (query.period === "latest" || query.period === quote.period), "The EDINET document or period changed.");
  }
  if (product === filing) {
    watchlistPlan({ codes: [query.code], kind: query.kind }, { entries: [quote], unavailableCodes: [] });
  }
  if (product === guidance || product === batch) {
    const codes = product === guidance ? [query.code] : query.codes;
    const min = product === guidance ? 1 : 4;
    requireThat(quote.state === "available" && quote.minimumMatches === min
      && isDeepStrictEqual(quote.requestedCodes, codes) && Array.isArray(quote.matches) && quote.matches.length >= min
      && new Set(quote.matches.map(row => row.code)).size === quote.matches.length
      && quote.matches.every(row => codes.includes(row.code) && [row.fiscalYearEnd, row.publishedOn].every(value =>
        typeof value === "string" && /^20\d\d-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value))
        && new Date(value).toISOString().startsWith(value)) && row.publishedOn <= row.fiscalYearEnd),
    "Check the guidance issuers, fiscal years and revision dates.");
  }
}

async function importQuote(path) {
  try {
    const info = await lstat(path);
    requireThat(info.isFile() && info.size <= 1024 * 1024);
    const file = JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
    const quote = file.result?.structuredContent ?? file.structuredContent ?? file;
    if (quote.product === filing && quote.mode === "combined") {
      requireThat(quote.unsigned === true && quote.paymentMade === false && typeof quote.releaseId === "string"
        && /^[a-f0-9]{32}$/.test(quote.releaseId));
      return { walletQuote: quote };
    }
    if (quote.product === filing && (quote.entries || quote.selection)) {
      const plan = watchlistPlan(quote.selection, quote);
      requireThat(isDeepStrictEqual(plan, quote));
      return { plan };
    }
    const params = new URL(quote.purchaseUrl).searchParams;
    const query = normalize({ ...Object.fromEntries(params), product: quote.product });
    validateQuote(quote, query, quote.releaseId);
    return { query, quote };
  } catch {
    throw new CheckoutError("Invalid --quote-file. Save an unsigned japan_finance_quote, japan_finance_watchlist or free CLI result.");
  }
}

// Only verify a combined challenge here. Payment needs a separate,
// explicitly approved quote file and must never become a series of debits.
async function combinedWalletQuote(args, expected, releaseId, budget, request) {
  const { product, codes, kind } = expected ?? { ...args, codes: args.codes?.split(",") };
  requireThat(product === filing && Array.isArray(codes) && codes.length >= 2 && codes.length <= 10
    && codes.every(code => typeof code === "string" && tokyoIssuer(code))
    && ["annual", "interim"].includes(kind)
    && Object.keys(args).every(key => ["product", "codes", "kind"].includes(key))
    && (releaseId === undefined || /^[a-f0-9]{32}$/.test(releaseId)),
    "Use --wallet-quote with disclosure-diff, 2–10 --codes and --kind interim or annual.");
  const amount = BigInt(codes.length) * 200000n;
  requireThat(budget === undefined || amount <= budget, "Combined price exceeds --max-spend-usdc.");
  const { quote, challenge } = await liveQuote({ product, codes, kind }, releaseId ?? expected?.releaseId, request);
  requireThat(quote.mode === "combined" && quote.atomicAmount === String(amount) && quote.payments === 1
    && quote.unsigned && quote.paymentMade === false && quote.requiresBuyerApproval
    && (!expected || isDeepStrictEqual(quote, expected)), "Combined quote changed. Verify a fresh selection.");
  return { quote, challenge };
}

async function liveQuote(query, releaseId, fetchQuote) {
  let header;
  const call = createSession(async (url, options) => {
    const response = await fetchQuote(url, { ...options, headers: { ...options.headers, "X-Japan-Finance-Client": "buyer-cli" } });
    if (response.status === 402) header = response.headers.get("PAYMENT-REQUIRED");
    return response;
  });
  await call({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  const response = await call({ jsonrpc: "2.0", id: 2, method: "tools/call", params: {
    name: "japan_finance_quote", arguments: { ...query, ...(releaseId && { releaseId }) },
  } });
  const quote = response.result?.structuredContent;
  requireThat(quote && header, response.error?.message ?? response.result?.content?.[0]?.text ?? "Could not obtain a verified quote.");
  return { quote, challenge: checkedChallenge(quote, header) };
}

function checkedChallenge(quote, header) {
  const required = decodePaymentRequiredHeader(header);
  const terms = required.accepts[0];
  requireThat(required.x402Version === 2 && required.resource?.url === quote.purchaseUrl && required.accepts.length === 1
    && terms.scheme === "exact" && terms.network === network && terms.amount === quote.atomicAmount
    && terms.asset.toLowerCase() === usdc && terms.payTo.toLowerCase() === seller
    && terms.extra?.name === "USD Coin" && terms.extra.version === "2"
    && (terms.extra.assetTransferMethod ?? "eip3009") === "eip3009"
    && Number.isSafeInteger(terms.maxTimeoutSeconds) && terms.maxTimeoutSeconds > 0 && terms.maxTimeoutSeconds <= 300);
  // The facilitator reads the public listing from the payment payload. Take
  // only the merchant's live GET declaration, never metadata from a quote file.
  // Wallet extensions and alternate route templates are out of scope here.
  const resource = { url: quote.purchaseUrl };
  for (const field of ["description", "mimeType", "serviceName", "tags"]) {
    if (Object.hasOwn(required.resource, field)) resource[field] = required.resource[field];
  }
  const bazaar = required.extensions?.bazaar;
  if (bazaar !== undefined) {
    requireThat(bazaar?.info?.input?.type === "http" && bazaar.info.input.method === "GET"
      && bazaar.schema?.type === "object" && !Object.hasOwn(bazaar, "routeTemplate"),
      "Unexpected discovery declaration for this GET request.");
  }
  return { x402Version: 2, resource, accepts: [terms],
    ...(bazaar && { extensions: { bazaar: { info: bazaar.info, schema: bazaar.schema } } }) };
}

// A pending signature is a bearer credential even after settlement. Authenticate and
// encrypt local state with a separate per-release key, including on Windows.
async function purchaseState(dir, id, privateKey) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const info = await lstat(dir);
  requireThat(info.isDirectory() && (process.platform === "win32" || (info.uid === process.getuid() && !(info.mode & 0o077))),
    "Use a private X402_BUYER_STATE_DIR (mode 0700).");
  const path = join(dir, id + ".enc");
  const key = hkdfSync("sha256", Buffer.from(privateKey.slice(2), "hex"), id, "japan-finance-buy/v1", 32);
  async function read() {
    try {
      const bytes = await readFile(path);
      const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
      cipher.setAuthTag(bytes.subarray(12, 28));
      return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8"));
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw new CheckoutError("Purchase state is busy or unreadable. Check the original wallet and state directory.");
    }
  }
  async function write(createValue, complete = false) {
    const target = complete ? path + "." + randomUUID() : path;
    // Only the exclusive creator can sign a new authorization. A receipt
    // replaces it atomically, so failed delivery always leaves the same proof.
    const handle = await open(target, "wx", 0o600).catch(() => {
      throw new CheckoutError("Could not reserve purchase state. Check for an existing or concurrent purchase.");
    });
    let value;
    try {
      try {
        value = await createValue();
        const nonce = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", key, nonce);
        const body = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
        await handle.writeFile(Buffer.concat([nonce, cipher.getAuthTag(), body]));
        await handle.sync();
      } finally {
        await handle.close();
      }
      if (complete) await rename(target, path);
      return value;
    } catch (error) {
      await unlink(target).catch(() => {});
      throw error;
    }
  }
  // Roll back only this invocation's marker if preparation fails before
  // dispatch. Never remove a pending signature or a completed receipt.
  async function releaseMarker(reservation) {
    const value = await read();
    if (value?.reservation === reservation && value.coveredBy && !value.header && !value.result) await unlink(path);
  }
  return { read, reserve: write, complete: value => write(() => value, true), releaseMarker };
}

async function signAndDeliver(request, quote, challenge, wallet, state) {
  const { header } = await state.reserve(async () => {
    const client = registerExactEvmScheme(new x402Client(), { signer: wallet });
    const payload = await client.createPaymentPayload(challenge);
    const header = encodePaymentSignatureHeader(payload);
    requireThat(header.length <= 8190, "The authorization exceeds the supported header size. No payment was submitted.");
    return { quote, header };
  });
  return deliver(request, quote, header, wallet, state);
}

function requireNoCombinedPurchase(saved) {
  requireThat(!saved?.coveredBy,
    "A combined checkout already reserved this filing. Use the original combined quote and wallet to recover it.");
}

// The member hashes bind the original filings, but not the derived ranking.
// Check each row against its source metrics, including ties and signed changes.
function validComparison(result, key, entries) {
  const net = key === "netIncomeComparison";
  const scaled = (a, b) => {
    if (b <= 0n) return NaN;
    const units = ((a < 0n ? -a : a) * 1000000n + b / 2n) / b;
    return Number(a < 0n ? -units : units);
  };
  let previous, rank = 0;
  return result.rows.every((row, i) => {
    const index = entries.findIndex(x => x.report.data.code === row.code);
    const data = entries[index].report.data;
    if (row.issuer !== data.issuer || data.accountingScope !== "consolidated"
      || data.previousFiling.periodStart !== result.previousPeriodStart
      || data.previousFiling.periodEnd !== result.previousPeriodEnd) return false;
    const root = "/data/entries/" + index + "/report/data/metrics/";
    const find = metric => data.metrics.findIndex(m => m.metric === metric);
    let change;
    if (net) {
      const p = find("profitAttributableToOwners");
      const { current, previous, changePercent } = data.metrics[p];
      change = BigInt(current.jpy) - BigInt(previous.jpy);
      if (result.metric !== "profitAttributableToOwners" || row.metricRef !== root + p
        || row.currentJpy !== current.jpy || row.previousJpy !== previous.jpy
        || row.changeJpy !== String(change) || row.changePercent !== (BigInt(previous.jpy) > 0n ? changePercent : null)) return false;
    } else {
      const s = find("revenue"), p = find("operatingProfit");
      const sales = data.metrics[s], profit = data.metrics[p];
      const a = BigInt(profit.current.jpy), b = BigInt(sales.current.jpy);
      const c = BigInt(profit.previous.jpy), d = BigInt(sales.previous.jpy);
      change = scaled(a * d - b * c, b * d);
      if (row.revenueRef !== root + s || row.operatingProfitRef !== root + p
        || row.currentPercent !== scaled(a, b) / 10000 || row.previousPercent !== scaled(c, d) / 10000
        || row.changeBps !== change / 100) return false;
    }
    if (i && previous < change) return false;
    if (previous !== change) rank = i + 1;
    previous = change;
    return row.rank === rank;
  });
}

function matchesCombined(quote, data, sources) {
  if (data?.mode !== "combined" || data.releaseId !== quote.releaseId || data.quantity !== quote.quantity
    || !Array.isArray(data.entries) || data.entries.length !== quote.filings.length) return false;
  const complete = data.entries.every(({ report, releaseId }, i) => {
    const row = quote.filings[i], { product, data, sources } = report;
    if (product !== filing || row.releaseId !== releaseId || data.code !== row.code
      || data.kind !== quote.kind || data.comparison !== "year_over_year" || data.currentFiling.docId !== row.docId
      || data.currentFiling.periodStart !== quote.periodStart || data.currentFiling.periodEnd !== quote.periodEnd
      || !Array.isArray(sources) || !sources.length
      || !quote.commonMetrics.every(key => data.metrics.some(value => value.metric === key))) return false;
    return createHash("sha256").update(JSON.stringify({ product, data, sources })).digest("hex").slice(0, 32) === releaseId;
  });
  if (!complete || !isDeepStrictEqual(data.entries.flatMap(x => x.report.sources), sources)) return false;
  for (const key of ["operatingMarginComparison", "netIncomeComparison"]) {
    const expected = quote[key], result = data[key];
    if (!expected && !result) continue;
    if (!expected || result?.scope !== "consolidated" || result.previousPeriodStart !== expected.previousPeriodStart
      || result.previousPeriodEnd !== expected.previousPeriodEnd || (expected.order && expected.order !== result.order)
      || result.periodStart !== quote.periodStart || result.periodEnd !== quote.periodEnd
      || !Array.isArray(result.rows) || !isDeepStrictEqual(result.rows.map(row => row.code).sort(), quote.codes)
      || !validComparison(result, key, data.entries)) return false;
  }
  return true;
}

function matchesRelease(quote, { product, data, sources }) {
  const params = new URL(quote.purchaseUrl).searchParams;
  if (product !== quote.product || !Array.isArray(sources) || !sources.length) return false;
  if (product === filing && quote.mode === "combined") return matchesCombined(quote, data, sources);
  if (product === ir) {
    if (data.code !== params.get("code") || data.releaseId !== quote.releaseId) return false;
    const docId = params.get("docId");
    if (quote.source === "issuer_pdf") {
      const fact = quote.availableFacts[0];
      const url = fact.documentUrl + "#page=" + fact.page;
      return !docId && data.docId === undefined && data.kind === undefined && data.metric === fact.metric
        && data.scope === fact.scope && data.unit === "JPY" && data.periodStart === quote.periodStart
        && data.current?.periodEnd === quote.periodEnd && data.evidence?.publishedOn === quote.asOf
        && data.evidence.page === fact.page && data.evidence.url === url && sources.some(source => source.url === url);
    }
    if (asksForNetIncome(params.get("question")) && (!docId || data.metric !== "net_income"
        || data.scope !== "連結 / Consolidated" || data.unit !== "JPY"
        || data.evidence?.page !== quote.availableFacts?.[0]?.page)) return false;
    if (!docId) return data.docId === undefined;
    const page = data.evidence?.page;
    const url = "https://disclosure2dl.edinet-fsa.go.jp/searchdocument/pdf/" + docId + ".pdf#page=" + page;
    return data.docId === docId && data.current?.periodEnd === quote.periodEnd && data.periodStart === quote.periodStart
      && data.kind === quote.kind && Number.isSafeInteger(page) && page > 0
      && data.evidence.url === url && sources.some(source => source.url === url);
  }
  const digest = createHash("sha256").update(JSON.stringify({ product, data, sources })).digest("hex").slice(0, 32);
  if (digest !== quote.releaseId) return false;
  if (product === stats) return data.series === params.get("series");
  if (product === guidance || product === batch) {
    return isDeepStrictEqual(data.requestedCodes, quote.requestedCodes) && data.matchCount === quote.matches.length
      && isDeepStrictEqual(data.revisions.map(row => ({
        code: row.code, fiscalYearEnd: row.fiscalYearEnd, publishedOn: row.current.publishedOn,
      })), quote.matches);
  }
  return product === filing && data.code === quote.code && data.issuer === quote.issuer && data.kind === quote.kind
    && data.comparison === quote.comparison && data.currentFiling.docId === quote.docId
    && data.currentFiling.periodStart === quote.periodStart && data.currentFiling.periodEnd === quote.periodEnd
    && data.currentFiling.filedOn === quote.asOf && isDeepStrictEqual(data.metrics.map(v => v.metric), quote.availableMetrics);
}

async function deliver(request, quote, header, wallet, state) {
  const payment = decodePaymentSignatureHeader(header);
  const terms = payment.accepted;
  const auth = payment.payload.authorization;
  requireThat(payment.x402Version === 2 && payment.resource?.url === quote.purchaseUrl
    && terms.scheme === "exact" && terms.network === network && terms.amount === quote.atomicAmount
    && terms.asset.toLowerCase() === usdc && terms.payTo.toLowerCase() === seller
    && auth.from === wallet.address && auth.to.toLowerCase() === seller && auth.value === quote.atomicAmount);
  let status, insufficientEvidence;
  try {
    const response = await request(quote.purchaseUrl, { method: "GET", redirect: "error", credentials: "omit",
      headers: { Accept: "application/json", "X-Japan-Finance-Client": "buyer-cli", "PAYMENT-SIGNATURE": header },
      signal: AbortSignal.timeout(60_000) });
    status = response.status;
    insufficientEvidence = status === 422 && quote.product === ir && (await response.json()).error === "insufficient_ir_evidence";
    requireThat(status === 200);
    const receipt = decodePaymentResponseHeader(response.headers.get("PAYMENT-RESPONSE"));
    const report = await response.json();
    const { product } = report;
    requireThat(receipt.success === true && receipt.network === network && /^0x[a-f0-9]{64}$/i.test(receipt.transaction)
      && (receipt.payer === undefined || receipt.payer.toLowerCase() === wallet.address.toLowerCase())
      && (receipt.amount === undefined || receipt.amount === quote.atomicAmount)
      && matchesRelease(quote, report));
    const result = { product, releaseId: quote.releaseId, priceUSDC: quote.releasePrice.amount, transaction: receipt.transaction, report };
    const serialized = JSON.stringify(result);
    requireThat(![header, payment.payload.signature, auth.nonce].some(secret => serialized.includes(secret)));
    await state.complete({ quote, result });
    return { action: "purchased", ...result };
  } catch {
    if (insufficientEvidence) throw new CheckoutError("Insufficient IR evidence. Choose another question from the available facts.");
    throw new CheckoutError("Delivery unconfirmed" + (status ? " (HTTP " + status + ")" : "")
      + ". Keep the original wallet and state directory. Repeat the same command with --resume to reuse the saved signature.");
  }
}

// A combined approval is bound to one saved quote, one release, and one
// authorization. Reserve the individual release IDs in the same namespace
// used by single orders and per-filing plans before signing anything.
async function runCombined({ quote, budget, request, resume, env }) {
  const { releaseId, codes, filings } = quote;
  requireThat(quote.requiresBuyerApproval === true && quote.payments === 1
    && Array.isArray(codes) && codes.length >= 2 && codes.length <= 10 && quote.quantity === codes.length
    && Array.isArray(filings) && filings.length === codes.length
    && filings.every((row, i) => row?.code === codes[i] && typeof codes[i] === "string"
      && tokyoIssuer(codes[i]) === codes[i] && (i === 0 || codes[i - 1] < codes[i])
      && typeof row.releaseId === "string" && /^[a-f0-9]{32}$/.test(row.releaseId))
    && new Set(filings.map(row => row.releaseId)).size === codes.length
    && quote.atomicAmount === String(codes.length * 200000) && atomic(quote.releasePrice?.amount) === BigInt(quote.atomicAmount),
  "Invalid combined quote. Review a fresh --wallet-quote before approving a single payment.");
  requireThat(BigInt(quote.atomicAmount) <= budget, "Combined price exceeds --max-spend-usdc.");
  const privateKey = env.X402_BUYER_PRIVATE_KEY;
  requireThat(/^0x[0-9a-f]{64}$/i.test(privateKey ?? ""), "Set X402_BUYER_PRIVATE_KEY locally for the authorized buyer.");
  const dir = env.X402_BUYER_STATE_DIR || join(homedir(), ".x402-japan-finance");
  const state = await purchaseState(dir, filing + "-combined-" + releaseId, privateKey);
  const saved = await state.read();
  if (saved) {
    requireThat(isDeepStrictEqual(saved.quote, quote), "Use the original approved combined quote file.");
    if (saved.result) return { action: "already_purchased", ...saved.result };
    requireThat(resume, "Combined payment pending. Repeat with --resume to reuse the same signature.");
  } else requireThat(!resume, "No saved combined authorization for --resume. Check the original state directory.");

  const members = [];
  for (const row of filings) {
    const child = await purchaseState(dir, filing + "-" + row.releaseId, privateKey);
    const other = await child.read();
    requireThat(saved ? other?.coveredBy === releaseId : !other,
      "A filing is already reserved or purchased, or its state is missing. Check prior orders before choosing a new set.");
    members.push(child);
  }
  const wallet = privateKeyToAccount(privateKey);
  if (saved) return deliver(request, saved.quote, saved.header, wallet, state);
  const current = await combinedWalletQuote({}, quote, releaseId, budget, request);
  const groupState = {
    complete: state.complete,
    async reserve(create) {
      const reservation = randomUUID();
      const held = [];
      try {
        return await state.reserve(async () => {
          for (const child of members) {
            await child.reserve(() => ({ coveredBy: releaseId, reservation }));
            held.push(child);
          }
          return create();
        });
      } catch (error) {
        // This callback exits before the signed request can be sent. Once
        // saved, retain every marker even on timeout or a rejected delivery.
        await Promise.all(held.map(child => child.releaseMarker(reservation)));
        throw error;
      }
    },
  };
  return signAndDeliver(request, current.quote, current.challenge, wallet, groupState);
}

async function currentPlan(selection, request) {
  const call = createSession((url, options) => request(url, { ...options,
    headers: { ...options.headers, "X-Japan-Finance-Client": "buyer-cli" } }), { stateless: true });
  const response = await call({ jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "japan_finance_watchlist", arguments: selection } });
  const current = response.result?.structuredContent;
  requireThat(current, response.error?.message ?? "Could not verify the EDINET watchlist. No new authorization was signed.");
  return current;
}

async function filingChallenge(quote, request) {
  try {
    const response = await request(quote.purchaseUrl, { method: "GET", redirect: "error", credentials: "omit",
      headers: { Accept: "application/json", "X-Japan-Finance-Client": "buyer-cli" }, signal: AbortSignal.timeout(20_000) });
    requireThat(response.status === 402);
    const body = await response.json();
    requireThat(body.product === filing && body.releaseId === quote.releaseId && body.purchaseUrl === quote.purchaseUrl
      && body.purchaseMode === "pinned" && body.price.network === network && body.price.currency === "USDC"
      && body.price.atomicAmount === quote.atomicAmount && atomic(body.price.amount) === BigInt(quote.atomicAmount)
      && body.price.asset.toLowerCase() === usdc && body.price.payTo.toLowerCase() === seller);
    return checkedChallenge(quote, response.headers.get("PAYMENT-REQUIRED"));
  } catch {
    throw new CheckoutError("Could not verify the pinned filing for " + quote.code + ". No new authorization was signed.");
  }
}

async function runWatchlist({ selection, plan, buy, resume, planId, budget, request, env }) {
  if (!buy) {
    requireThat(planId === undefined, "Use --plan-id only with --buy.");
    const current = await currentPlan(selection, request);
    requireThat(!plan || isDeepStrictEqual(plan, current), "Watchlist changed. Review a new plan before buying.");
    requireThat(budget === undefined || BigInt(current.totalAtomicAmount) <= budget, "Plan exceeds --max-spend-usdc.");
    return current;
  }
  requireThat(plan?.complete && planId && planId === plan.planId && budget !== undefined,
    "EDINET checkout requires a complete --quote-file, matching --plan-id and --max-spend-usdc.");
  requireThat(BigInt(plan.totalAtomicAmount) <= budget, "Plan exceeds --max-spend-usdc.");
  const privateKey = env.X402_BUYER_PRIVATE_KEY;
  requireThat(/^0x[0-9a-f]{64}$/i.test(privateKey ?? ""), "Set X402_BUYER_PRIVATE_KEY locally for the authorized buyer.");
  const wallet = privateKeyToAccount(privateKey);
  const dir = env.X402_BUYER_STATE_DIR || join(homedir(), ".x402-japan-finance");
  const rows = [];
  for (const quote of plan.entries) {
    const state = await purchaseState(dir, filing + "-" + quote.releaseId, privateKey);
    const saved = await state.read();
    requireNoCombinedPurchase(saved);
    if (saved?.result) {
      requireThat(matchesRelease(quote, saved.result.report), "Saved filing does not match the approved release.");
    } else if (saved) {
      requireThat(resume && isDeepStrictEqual(saved.quote, quote),
        "Pending filing found. Use --resume with the original plan and wallet. No new authorization was signed.");
    }
    rows.push({ quote, state, saved });
  }
  const outstanding = rows.filter(row => !row.saved);
  if (resume) {
    requireThat(rows.some(row => row.saved), "No saved watchlist authorization for --resume.");
  } else if (outstanding.length) {
    // Check the whole selection and every unpaid challenge before signing the first payment.
    requireThat(isDeepStrictEqual(plan, await currentPlan(selection, request)),
      "Watchlist changed. Review a new plan before buying. Previously delivered reports remain saved.");
    for (const row of outstanding) row.challenge = await filingChallenge(row.quote, request);
  }
  const reports = [];
  const unsentCodes = [];
  for (const { quote, state, saved, challenge } of rows) {
    if (saved?.result) reports.push({ action: "already_purchased", ...saved.result });
    else if (resume && !saved) unsentCodes.push(quote.code);
    else {
      try {
        reports.push(saved ? await deliver(request, quote, saved.header, wallet, state)
          : await signAndDeliver(request, quote, challenge, wallet, state));
      } catch {
        throw new CheckoutError("Stopped at " + quote.code + " after " + reports.length + " confirmed reports. "
          + "Keep your plan, wallet and state directory. Use --resume to check existing signatures before continuing.");
      }
    }
  }
  // Never align mismatched fiscal periods or present a correction as year-on-year growth.
  const comparisonRows = !unsentCodes.length && plan.sameReportingPeriod ? reports.flatMap(({ report }) => {
    const { code, issuer, currentFiling, comparison, metrics } = report.data;
    return metrics.filter(metric => plan.commonMetrics.includes(metric.metric)).map(m => ({
      code, issuer, periodStart: currentFiling.periodStart, periodEnd: currentFiling.periodEnd, comparison, metric: m.metric,
      currentJpy: m.current.jpy, previousJpy: m.previous.jpy, changeJpy: m.changeJpy, changePercent: m.changePercent,
      currentSource: m.current.evidence.url, previousSource: m.previous.evidence.url,
    }));
  }) : [];
  return { action: unsentCodes.length ? "incomplete" : "complete", planId, totalUSDC: plan.totalUSDC,
    sameReportingPeriod: plan.sameReportingPeriod, unsentCodes, comparisonRows, reports };
}

export async function runJapanFinanceBuy(argv, { request = fetch, env = process.env } = {}) {
  let parsed;
  try {
    const strings = ["product", "series", "code", "period", "question", "quote-file", "release-id", "max-spend-usdc",
      "codes", "kind", "plan-id", "combined-release-id", "doc-id"];
    parsed = parseArgs({ args: argv, tokens: true, options: {
      ...Object.fromEntries(strings.map(name => [name, { type: "string" }])),
      "wallet-quote": { type: "boolean" }, buy: { type: "boolean" }, resume: { type: "boolean" }, help: { type: "boolean", short: "h" },
    } });
  } catch {
    throw new CheckoutError("Invalid arguments. See --help. Never pass wallet keys as arguments.");
  }
  const { values, tokens } = parsed;
  requireThat(tokens.length === Object.keys(values).length, "Do not repeat options.");
  if (values.help) return help;
  const { buy, resume, "quote-file": file, "release-id": releaseId, "plan-id": planId, "max-spend-usdc": cap,
    "doc-id": docId, "wallet-quote": walletQuote, "combined-release-id": combinedId, ...args } = values;
  if (docId !== undefined) args.docId = docId;
  requireThat(file === undefined || (file && !Object.keys(args).length), "Use either --quote-file or product arguments.");
  requireThat(!resume || buy, "--resume requires --buy.");
  const budget = cap === undefined ? undefined : atomic(cap);
  const imported = file ? await importQuote(file) : null;
  if (combinedId !== undefined) {
    requireThat(buy && !walletQuote && releaseId === undefined && planId === undefined && budget !== undefined
      && imported?.walletQuote?.releaseId === combinedId,
    "Use --buy, a saved combined --quote-file, its exact --combined-release-id and --max-spend-usdc. Do not mix payment modes.");
    return runCombined({ quote: imported.walletQuote, budget, request, resume, env });
  }
  if (walletQuote || imported?.walletQuote) {
    requireThat(!buy && !resume && planId === undefined && (!file || imported?.walletQuote),
      "A combined wallet quote cannot sign, resume or approve a plan. Use one approved wallet route only.");
    return (await combinedWalletQuote(args, imported?.walletQuote, releaseId, budget, request)).quote;
  }
  if ((args.product === filing && args.code === undefined) || imported?.plan) {
    requireThat(releaseId === undefined && Object.keys(args).every(key => ["product", "codes", "kind"].includes(key)),
      "Use --codes, optional --kind, or an approved EDINET plan file.");
    const selection = imported?.plan?.selection ?? { codes: args.codes?.split(",").map(tokyoIssuer), kind: args.kind };
    return runWatchlist({ selection, plan: imported?.plan, buy, resume, planId, budget, request, env });
  }
  requireThat(planId === undefined, "Only an EDINET watchlist accepts --plan-id.");
  requireThat(!buy || (releaseId && cap), "--buy requires --release-id and --max-spend-usdc.");
  requireThat(releaseId === undefined || /^[a-f0-9]{32}$/.test(releaseId), "Invalid --release-id.");
  const query = imported?.query ?? normalize(args);
  const expected = imported?.quote;
  requireThat(!expected || releaseId === undefined || releaseId === expected.releaseId);
  const check = quote => {
    validateQuote(quote, query, releaseId ?? expected?.releaseId ?? quote.releaseId);
    requireThat(!expected || (quote.purchaseUrl === expected.purchaseUrl && quote.atomicAmount === expected.atomicAmount),
      "The URL or price changed. Get a new unsigned quote.");
    if (expected && (query.product === guidance || query.product === batch)) {
      requireThat(isDeepStrictEqual(quote.matches, expected.matches), "The matched revisions changed. Get a new unsigned quote.");
    }
    if (expected && query.product === filing) {
      requireThat(["code", "issuer", "docId", "periodStart", "periodEnd", "kind", "comparison", "asOf", "availableMetrics"]
        .every(field => isDeepStrictEqual(quote[field], expected[field])), "The filing changed. Get a new unsigned quote.");
    }
    requireThat(budget === undefined || BigInt(quote.atomicAmount) <= budget, "Price exceeds --max-spend-usdc.");
  };
  if (!buy) {
    const { quote } = await liveQuote(query, releaseId ?? expected?.releaseId, request);
    check(quote);
    return quote;
  }
  const privateKey = env.X402_BUYER_PRIVATE_KEY;
  requireThat(/^0x[0-9a-f]{64}$/i.test(privateKey ?? ""), "Set X402_BUYER_PRIVATE_KEY locally for the authorized buyer.");
  const wallet = privateKeyToAccount(privateKey);
  const state = await purchaseState(env.X402_BUYER_STATE_DIR || join(homedir(), ".x402-japan-finance"),
    query.product + "-" + releaseId, privateKey);
  const saved = await state.read();
  if (saved) {
    requireNoCombinedPurchase(saved);
    if (query.product === filing && !saved.quote.unsigned) {
      // The same release may already have been acquired as part of a watchlist.
      requireThat(saved.result && saved.result.releaseId === releaseId && saved.quote.code === query.code
        && (!query.kind || query.kind === saved.quote.kind) && BigInt(saved.quote.atomicAmount) <= budget
        && matchesRelease(expected ?? saved.quote, saved.result.report),
      "Check this filing in the original watchlist. Recover pending payments with the original plan.");
      return { action: "already_purchased", ...saved.result };
    }
    check(saved.quote);
    if (saved.result) return { action: "already_purchased", ...saved.result };
    requireThat(resume, "Pending purchase found. Repeat with --resume to reuse the saved signature.");
    return deliver(request, saved.quote, saved.header, wallet, state);
  }
  requireThat(!resume, "No saved authorization for --resume. Check the original state directory.");
  const { quote, challenge } = await liveQuote(query, releaseId, request);
  check(quote);
  return signAndDeliver(request, quote, challenge, wallet, state);
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const result = await runJapanFinanceBuy(process.argv.slice(2));
    console.log(typeof result === "string" ? result : JSON.stringify(result));
  } catch (error) {
    console.error(error instanceof CheckoutError ? error.message : "Checkout failed. Check your wallet, quote and state directory.");
    process.exitCode = 1;
  }
}
