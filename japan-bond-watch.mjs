#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import { link, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { x402Client } from "@x402/core/client";
import { decodePaymentRequiredHeader, decodePaymentResponseHeader, decodePaymentSignatureHeader, encodePaymentSignatureHeader } from "@x402/core/http";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";

const origin = "https://x402-boj-macro-snapshot.vercel.app";
const network = "eip155:8453";
const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const seller = "0x4f0a582068729204d96827febd5c7d47b7874d5c";
const releasePattern = /^[a-f0-9]{32}$/;
const integrationPattern = /^[a-z0-9][a-z0-9-]{0,31}$/;
const offers = {
  curve: { product: "jgb-curve-change", path: "/api/jp-data/jgb-curve-change",
    channel: "bond-watch", price: "0.005", releasePattern },
  auction: { product: "jgb-auction-calendar", path: "/api/jp-data/jgb-auction-calendar",
    channel: "bond-watch", price: "0.005", releasePattern },
  reserves: { product: "japan-fx-reserves", path: "/api/jp-data/japan-fx-reserves",
    channel: "bond-watch", price: "0.005", releasePattern },
  brief: { product: "japan-bond-market-brief", path: "/api/jp-data/japan-bond-market-brief",
    channel: "bond-watch", price: "0.02", releasePattern },
  overnight: { product: "boj-overnight-rate", path: "/api/boj/overnight-rate",
    channel: "rate-watch", price: "0.01", releasePattern: /^\d{4}-\d{2}-\d{2}-final-[a-f0-9]{16}$/ },
  gdp: { product: "japan-stat-release-diff", path: "/api/jp-data/japan-stat-release-diff",
    channel: "gdp-release", price: "0.05", trialPrice: "0.01", releasePattern, query: { series: "real-gdp-annualized" } },
};
const gdpPeriod = "2026-Q3";
const gdpEdition = "second_preliminary";
const gdpScheduledDate = "2026-12-08";

async function readState(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw new Error("Cannot read the saved purchase state. Check the state directory before retrying.");
  }
}

async function saveOnce(path, value) {
  // Publish complete files atomically so overlapping runs can reuse the same authorization.
  const temporaryPath = path + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temporaryPath, JSON.stringify(value) + "\n", { flag: "wx", mode: 0o600 });
    await link(temporaryPath, path);
    return true;
  } catch (error) {
    if (error.code === "EEXIST") return false;
    throw error;
  } finally {
    await unlink(temporaryPath).catch(error => { if (error.code !== "ENOENT") throw error; });
  }
}

function statusParameters(offer, integration) {
  const params = new URLSearchParams(offer.query);
  params.set("via", offer.channel);
  if (integration !== undefined) params.set("integration", integration);
  return params;
}

function purchaseUrl(value, offer, releaseId, integration) {
  const url = new URL(value);
  const required = statusParameters(offer, integration);
  required.set("releaseId", releaseId);
  if (url.origin !== origin || url.username || url.password || url.hash || url.pathname !== offer.path
      || url.searchParams.size !== required.size || [...required].some(([key, value]) => url.searchParams.get(key) !== value)) {
    throw new Error("The purchase URL does not match the selected report, release or integration");
  }
  return url.href;
}

function isTargetGdp(period, edition, publishedOn) {
  return period === gdpPeriod && edition === gdpEdition
    && /^\d{4}-\d{2}-\d{2}$/.test(publishedOn ?? "") && publishedOn >= gdpScheduledDate;
}

function atomicUsdc(value) {
  const match = typeof value === "string" && /^(\d+)(?:\.(\d{1,6}))?$/.exec(value);
  if (!match) throw new Error("Use --max-spend-usdc with a non-negative USDC amount and at most six decimal places");
  const [, whole, fraction = ""] = match;
  return BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, "0"));
}

function matchesTerms(terms, price) {
  return terms?.scheme === "exact" && terms.network === network && terms.amount === atomicUsdc(price).toString()
    && terms.asset?.toLowerCase() === usdc && terms.payTo?.toLowerCase() === seller;
}

// Expired rows disappear from the upcoming list. Buy once per published schedule
// and keep the original release ID for recovering a response after a date rolls.
async function previousSchedule(stateDir, result, claim = false) {
  const file = join(stateDir, result.product + "-schedule-" + result.scheduleId + ".json");
  if (claim && await saveOnce(file, { releaseId: result.releaseId })) return;
  const prior = await readState(file);
  if (!claim && !prior) return;
  if (!releasePattern.test(prior?.releaseId)) throw new Error("Invalid saved schedule reference");
  if (prior.releaseId === result.releaseId) return;
  const reportFile = join(stateDir, result.product + "-" + prior.releaseId + ".report.json");
  const info = { ...result, currentReleaseId: result.releaseId, releaseId: prior.releaseId };
  if (await readState(reportFile)) return { action: "already_purchased", ...info, reportFile };
  return { action: "resume_required", ...info };
}

export async function watchJapanBonds({
  offerName = "curve", buy = false, minMoveBp, resume, integration, maxSpendUsdc,
  stateDir = process.env.X402_BUYER_STATE_DIR || join(homedir(), ".x402-japan-bond-watch"),
  buyerKey = process.env.X402_BUYER_PRIVATE_KEY, request = fetch,
} = {}) {
  if (!Object.hasOwn(offers, offerName)) throw new Error("Use --offer " + Object.keys(offers).join(", "));
  if (minMoveBp !== undefined && (offerName !== "curve" || !Number.isFinite(minMoveBp) || minMoveBp < 0)) {
    throw new Error("Use a non-negative --min-move-bp with --offer curve");
  }
  const offer = offers[offerName];
  if (resume !== undefined && (!buy || !offer.releasePattern.test(resume))) throw new Error("Use --buy --resume with a saved release ID");
  if (integration !== undefined && (typeof integration !== "string" || !integrationPattern.test(integration))) {
    throw new Error("Use --integration with a lowercase ID of up to 32 letters, digits or hyphens, starting with a letter or digit");
  }
  const budget = atomicUsdc(maxSpendUsdc ?? offer.price);
  const allowedPrices = offer.trialPrice ? [offer.trialPrice, offer.price] : [offer.price];
  const get = (url, headers) => request(url, { headers, redirect: "error", signal: AbortSignal.timeout(20_000) });
  const details = { product: offer.product, ...(integration !== undefined && { integration }) };

  let releaseId = resume;
  let url;
  let signal;
  if (!resume) {
    const response = await get(origin + offer.path + "/status?" + statusParameters(offer, integration));
    if (response.status === 503 || response.status === 429) {
      const retry = Number(response.headers.get("Retry-After"));
      return { action: "try_status_again", ...details, retryAfterSeconds: Number.isSafeInteger(retry) && retry > 0 ? retry : 300 };
    }
    if (!response.ok) throw new Error("Free status returned HTTP " + response.status);
    const status = await response.json();
    if (status.product !== offer.product || !allowedPrices.includes(status.releasePrice?.amount)
        || status.releasePrice?.currency !== "USDC" || status.releasePrice?.network !== network) {
      throw new Error("Unexpected release metadata or price");
    }
    details.priceUSDC = status.releasePrice.amount;
    if (status.asOf) details.asOf = status.asOf;
    if (offerName === "reserves" && status.referenceMonth) details.referenceMonth = status.referenceMonth;
    if (status.nextExpectedAt) details.nextExpectedAt = status.nextExpectedAt;
    if (Number.isSafeInteger(status.checkAgainAfterSeconds) && status.checkAgainAfterSeconds > 0) {
      details.checkAgainAfterSeconds = status.checkAgainAfterSeconds;
    }
    if (offerName === "overnight" && status.stage === "provisional") {
      return { action: "awaiting_final", ...details, nextExpectedAt: status.nextExpectedAt };
    }
    if (offerName === "gdp" && (status.state !== "available" || !isTargetGdp(status.currentPeriod, status.currentEdition, status.asOf))) {
      return { action: "awaiting_release", ...details, scheduledAt: status.targetRelease?.scheduledAt };
    }
    releaseId = status.releaseId;
    if (!offer.releasePattern.test(releaseId)) throw new Error("Unexpected release ID");
    if (offerName === "auction") {
      if (!releasePattern.test(status.scheduleId) || !Number.isSafeInteger(status.upcomingCount) || status.upcomingCount < 0) {
        throw new Error("Unexpected auction schedule metadata");
      }
      details.scheduleId = status.scheduleId;
      details.upcomingCount = status.upcomingCount;
      if (status.upcomingCount === 0) return { action: "no_upcoming_auctions", ...details, releaseId };
    }
    url = purchaseUrl(status.purchaseUrl, offer, releaseId, integration);
    signal = status.maxAbsoluteYieldMoveBp;
  }

  const filename = join(stateDir, offer.product + "-" + releaseId);
  const authorizationFile = filename + ".authorization.json";
  const reportFile = filename + ".report.json";
  const result = { ...details, releaseId };
  const delivered = await readState(reportFile);
  if (delivered) return { action: "already_purchased", ...result, priceUSDC: delivered.priceUSDC ?? offer.price, reportFile };
  if (offerName === "auction" && !resume) {
    const previous = await previousSchedule(stateDir, result);
    if (previous) return previous;
  }
  if (!buy) return { action: "status_only", ...result, purchaseUrl: url, maxAbsoluteYieldMoveBp: signal };
  if (!resume && budget < atomicUsdc(result.priceUSDC)) return { action: "budget_exceeded", ...result, maxSpendUSDC: maxSpendUsdc };

  let authorization = await readState(authorizationFile);
  if (!authorization) {
    if (resume) throw new Error("No saved payment authorization for that release");
    if (offerName === "curve") {
      if (!Number.isFinite(signal)) throw new Error("The yield-change signal is unavailable");
      if (signal < (minMoveBp ?? 1)) return { action: "below_threshold", ...result, maxAbsoluteYieldMoveBp: signal };
    }
    const response = await get(url);
    if (response.status !== 402) throw new Error("The pinned quote returned HTTP " + response.status);
    const header = response.headers.get("PAYMENT-REQUIRED");
    if (!header) throw new Error("The payment requirement header is missing");
    const quote = decodePaymentRequiredHeader(header);
    const terms = quote.accepts.find(candidate => matchesTerms(candidate, result.priceUSDC));
    if (!terms || quote.x402Version !== 2 || quote.resource?.url !== url) throw new Error("The quote does not match the expected Base USDC terms");
    if (!/^0x[a-f0-9]{64}$/i.test(buyerKey ?? "")) throw new Error("Set X402_BUYER_PRIVATE_KEY for your own Base wallet");
    const client = registerExactEvmScheme(new x402Client(), { signer: privateKeyToAccount(buyerKey) });
    const payload = await client.createPaymentPayload({ ...quote, accepts: [terms] });
    authorization = { url, header: encodePaymentSignatureHeader(payload), scheduleId: result.scheduleId };
    await mkdir(stateDir, { recursive: true, mode: 0o700 });
    if (!await saveOnce(authorizationFile, authorization)) authorization = await readState(authorizationFile);
  }

  url = purchaseUrl(authorization?.url, offer, releaseId, integration);
  if (typeof authorization.header !== "string" || !authorization.header) throw new Error("Saved payment authorization is incomplete");
  const payment = decodePaymentSignatureHeader(authorization.header);
  const signedPrice = allowedPrices.find(price => matchesTerms(payment.accepted, price));
  if (payment.x402Version !== 2 || payment.resource?.url !== url || !signedPrice) {
    throw new Error("Saved payment authorization does not match the selected quote");
  }
  if (!resume && result.priceUSDC !== signedPrice) {
    throw new Error("The price changed. Check the original authorization and cap before using --resume " + releaseId);
  }
  result.priceUSDC = signedPrice;
  if (budget < atomicUsdc(signedPrice)) return { action: "budget_exceeded", ...result, maxSpendUSDC: maxSpendUsdc };
  if (offerName === "auction") {
    if (!releasePattern.test(authorization.scheduleId) || (!resume && authorization.scheduleId !== result.scheduleId)) {
      throw new Error("The saved authorization does not match the auction schedule");
    }
    result.scheduleId = authorization.scheduleId;
    const previous = await previousSchedule(stateDir, result, true);
    if (previous) return previous;
  }
  let response;
  try {
    response = await get(url, { "PAYMENT-SIGNATURE": authorization.header });
  } catch (error) {
    throw new Error((error instanceof Error ? error.message : "Payment response unavailable")
      + ". The same authorization is saved for --resume " + releaseId, { cause: error });
  }
  if (!response.ok) throw new Error("Payment retry returned HTTP " + response.status + ". The same authorization is saved for --resume " + releaseId);
  const header = response.headers.get("PAYMENT-RESPONSE");
  if (!header) throw new Error("Payment receipt is missing. Retry with --resume " + releaseId);
  const receipt = decodePaymentResponseHeader(header);
  const report = await response.json();
  const expectedReport = offerName === "overnight" ? report.releaseId === releaseId && report.stage === "final"
    : report.product === offer.product && (offerName !== "gdp" || isTargetGdp(report.data?.current?.period, report.data?.current?.edition, report.data?.current?.publishedOn));
  if (!receipt.success || receipt.network !== network || !/^0x[a-f0-9]{64}$/i.test(receipt.transaction) || !expectedReport) {
    throw new Error("Unexpected payment response. Retry with --resume " + releaseId);
  }
  await saveOnce(reportFile, { receipt, report, priceUSDC: signedPrice });
  return { action: "purchased", ...result, reportFile, report };
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: {
      offer: { type: "string", default: "curve" },
      help: { type: "boolean", short: "h" },
      buy: { type: "boolean" },
      "min-move-bp": { type: "string" },
      integration: { type: "string" },
      "max-spend-usdc": { type: "string" },
      resume: { type: "string" },
    } });
    if (values.help) {
      console.log([
        "japan-financial-watch --offer " + Object.keys(offers).join("|"),
        "  [--integration ID] [--min-move-bp N (curve only)] [--max-spend-usdc AMOUNT]",
        "  [--buy [--resume RELEASE_ID]]",
        "Checks status for free by default. --buy signs only with your authorized Base wallet.",
      ].join("\n"));
      process.exit(0);
    }
    const minMoveBp = values["min-move-bp"];
    const result = await watchJapanBonds({ offerName: values.offer, buy: values.buy, resume: values.resume,
      integration: values.integration, maxSpendUsdc: values["max-spend-usdc"],
      minMoveBp: minMoveBp === undefined ? undefined : Number(minMoveBp) });
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Bond watch failed");
    process.exitCode = 1;
  }
}
