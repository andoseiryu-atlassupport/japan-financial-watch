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
const settlement = "bank-settlement-date";
const calendars = ["bank-business-day", settlement, "bank-month-end"];
const filing = "disclosure-diff";
const guidance = "japan-guidance-revision";
const batch = "japan-guidance-revision-batch";
const filingCode = /^[0-9][0-9A-Z]{3}$/;
const filingKinds = ["interim", "annual"];
const screens = [
  "revenue-up-profit-down", "revenue-up-profit-up", "revenue-down-profit-up", "revenue-down-profit-down",
  "revenue-up-net-income-down", "revenue-up-net-income-up", "revenue-down-net-income-up", "revenue-down-net-income-down",
];
const filingMetrics = ["revenue", "operatingProfit", "profitAttributableToOwners"];
const maxFilings = 10;
const reports = ["jgb-curve-change", "jgb-auction-calendar", "japan-fx-reserves", "japan-bond-market-brief", ir, stats, guidance, batch];
const monthly = "boj-macro-snapshot";
const daily = "boj-overnight-rate";
const trends = "jgb-curve-trend";
const wages = "japan-wage-release-revisions";
const announcements = "japan-ir-announcement-search";
const statistics = "japan-official-data-search";
const irCategories = ["earnings", "guidance_revision", "dividend", "buyback"];
// These releases have no attribution query field. Preserve the seller's
// canonical URL, including a bare path for the monthly snapshot.
const otherReleases = [daily, trends, "japan-portfolio-flows", "japan-fx-intervention", wages, announcements, statistics];
const statusProducts = [...reports, filing, ...otherReleases];
const bojPaths = new Map([[daily, "/api/boj/overnight-rate"], [monthly, "/api/boj/macro-snapshot"]]);
const bojNames = new Map([[daily, "Japan Overnight Call Rate (TONA)"], [monthly, "Bank of Japan (BOJ) Macro Data"]]);
const codes = ["6098", "6758", "6857", "6902", "7203", "7267", "7974", "8001", "8035", "9432"];
// This historical export names the EDINET pilot outside the ten live news
// feeds. Two of these issuers also have an individually checked Q1 statement.
export const filingOnlyCodes = Object.freeze(["2371", "285A", "4194", "4568", "5334", "6146", "6501", "6532",
  "6535", "6622", "6701", "6702", "6778", "6861", "7011", "7259",
  "8002", "8031", "8053", "8058", "9022", "9602", "9715", "9984"]);
export const tokyoTickerPattern = "^(?:(?:TSE:|JPX:)[0-9][0-9A-Z]{3}|[0-9][0-9A-Z]{3}(?:\\.T)?)$";
const symbol = new RegExp(tokyoTickerPattern);
export function tokyoCode(input) {
  if (typeof input !== "string" || !/^[a-zA-Z0-9.:]{4,8}$/.test(input)) return null;
  const value = input.toUpperCase();
  if (!symbol.test(value)) return null;
  return value.replace(/^(?:TSE:|JPX:)|\.T$/g, "");
}

// Exact names from the covered companies and their filings. Resolve only an
// explicit field, never a substring of the buyer's question. The approved
// purchase URL, release ID and saved plan always use a Tokyo security code.
const issuerNames = new Map();
const issuerAliases = new Map();
for (const [code, names] of Object.entries({
  "2371": ["kakaku.com", "カカクコム", "kakaku.com,inc."],
  "285A": ["kioxia", "キオクシア", "kioxia holdings", "キオクシアホールディングス", "kioxia holdings corporation"],
  "4194": ["visional", "ビジョナル", "visional, inc."],
  "4568": ["daiichi sankyo", "第一三共", "daiichi sankyo company, limited"],
  "5334": ["niterra", "日本特殊陶業", "niterra co., ltd."],
  "6098": ["recruit", "リクルート", "recruit holdings co., ltd.", "recruit holdings", "リクルートホールディングス"],
  "6146": ["disco", "ディスコ", "disco corporation"],
  "6501": ["hitachi", "日立製作所", "日立", "株式会社日立製作所", "hitachi, ltd.", "hitachi ltd."],
  "6532": ["baycurrent", "ベイカレント", "baycurrent, inc."],
  "6535": ["i-mobile", "アイモバイル", "i-mobile co.,ltd."],
  "6622": ["daihen", "ダイヘン", "daihen corporation"],
  "6701": ["nec", "日本電気", "nec corporation"],
  "6702": ["fujitsu", "富士通", "fujitsu limited"],
  "6758": ["sony", "ソニー", "ソニーグループ", "sony group corporation", "sony group", "ソニーグループ株式会社", "nyse:sony"],
  "6778": ["artiza networks", "アルチザネットワークス", "artiza networks, inc."],
  "6857": ["advantest", "アドバンテスト", "advantest corporation", "株式会社アドバンテスト"],
  "6861": ["keyence", "キーエンス", "keyence corporation"],
  "6902": ["denso", "デンソー", "denso corporation", "株式会社デンソー"],
  "7011": ["mitsubishi heavy industries", "三菱重工業", "三菱重工", "mhi", "三菱重工業株式会社", "mitsubishi heavy industries, ltd."],
  "7203": ["toyota", "トヨタ", "トヨタ自動車", "toyota motor corporation", "toyota motor", "トヨタ自動車株式会社", "nyse:tm"],
  "7259": ["aisin", "アイシン", "aisin corporation"],
  "7267": ["honda", "ホンダ", "本田技研工業", "honda motor co., ltd.", "honda motor", "本田技研工業株式会社", "nyse:hmc"],
  "7974": ["nintendo", "任天堂", "nintendo co., ltd.", "任天堂株式会社"],
  "8001": ["itochu", "伊藤忠商事", "itochu corporation", "伊藤忠", "伊藤忠商事株式会社"],
  "8002": ["marubeni", "丸紅", "marubeni corporation", "丸紅株式会社"],
  "8031": ["mitsui & co.", "三井物産", "mitsui & co", "mitsui & co., ltd.", "mitsui and co", "mitsui and co.", "三井物産株式会社"],
  "8035": ["tokyo electron", "東京エレクトロン", "tokyo electron limited", "東京エレクトロン株式会社"],
  "8053": ["sumitomo corporation", "住友商事", "sumitomo corp", "sumitomo corp.", "住友商事株式会社"],
  "8058": ["mitsubishi corporation", "三菱商事", "mitsubishi corp", "mitsubishi corp.", "三菱商事株式会社"],
  "9022": ["jr central", "jr東海", "東海旅客鉄道", "central japan railway company"],
  "9432": ["ntt", "ntt, inc.", "ntt株式会社"],
  "9602": ["toho", "東宝", "toho co.,ltd."],
  "9715": ["transcosmos", "トランスコスモス", "transcosmos inc."],
  "9984": ["softbank group", "ソフトバンクグループ", "softbank group corp.", "softbank group corp", "ソフトバンクグループ株式会社", "sbg"],
})) {
  issuerAliases.set(code, [names[0], names.find(name => /[ぁ-んァ-ヶ一-龠]/.test(name))].filter(Boolean));
  for (const name of names) {
    if (issuerNames.has(name)) throw new Error("Duplicate issuer name");
    issuerNames.set(name, code);
  }
}

export function tokyoIssuer(input) {
  const code = tokyoCode(input);
  if (code) return code;
  if (typeof input !== "string" || input.length > 64 || /[\x00-\x1f\x7f]/.test(input)) return null;
  const name = input.normalize("NFKC").trim().replace(/ +/g, " ").toLowerCase();
  return issuerNames.get(name) ?? null;
}

export const issuerField = Object.freeze({
  type: "string", minLength: 1, maxLength: 64,
  description: "Tokyo code (7203.T, 285A), name (Toyota, ソニー) or NYSE:TM, NYSE:HMC, NYSE:SONY for the issuer's yen figures. Verify the Tokyo code and period.",
});

// Offline cross-check for research calls only. The HTTP checkout and release
// digest continue to use Tokyo codes. Tests reconcile every entry with the
// EDINET snapshot and official website allowlist on each release.
const companyKeys = new Map();
const legalNames = new Map();
const identityDate = "2026-12-13";
const companyRows = [
  ["2371", "9011001065997", "E05350", "株式会社カカクコム", "corporate.kakaku.com"],
  ["285A", "8010401144206", "E35948", "キオクシアホールディングス株式会社", "www.kioxia-holdings.com"],
  ["4194", "6011001132222", "E36484", "ビジョナル株式会社", "www.visional.inc"],
  ["4568", "1010001095640", "E00984", "第一三共株式会社", "www.daiichisankyo.co.jp"],
  ["5334", "3180001010845", "E01136", "日本特殊陶業株式会社", "www.niterragroup.com"],
  ["6098", "5010001060426", "E07801", "株式会社リクルートホールディングス", "recruit-holdings.com"],
  ["6146", "6010801007501", "E01506", "株式会社ディスコ", "www.disco.co.jp"],
  ["6501", "7010001008844", "E01737", "株式会社日立製作所", "www.hitachi.com"],
  ["6532", "7010401111553", "E32549", "株式会社ベイカレント", "www.baycurrent.co.jp"],
  ["6535", "4011001059087", "E32687", "株式会社アイモバイル", "www.i-mobile.co.jp"],
  ["6622", "6120001056461", "E01750", "株式会社ダイヘン", "www.daihen.co.jp"],
  ["6701", "7010401022916", "E01765", "日本電気株式会社", "jpn.nec.com", "www.nec.com"],
  ["6702", "1020001071491", "E01766", "富士通株式会社", "global.fujitsu"],
  ["6758", "5010401067252", "E01777", "ソニーグループ株式会社", "www.sony.com"],
  ["6778", "2012801000217", "E02342", "株式会社アルチザネットワークス", "www.artiza.co.jp"],
  ["6857", "9011601000379", "E01950", "株式会社アドバンテスト", "www.advantest.com"],
  ["6861", "4120001051530", "E01967", "株式会社キーエンス", "www.keyence.co.jp"],
  ["6902", "9180301014251", "E01892", "株式会社デンソー", "www.denso.com"],
  ["7011", "8010401050387", "E02126", "三菱重工業株式会社", "www.mhi.com"],
  ["7203", "1180301018771", "E02144", "トヨタ自動車株式会社", "global.toyota"],
  ["7259", "6180301013611", "E01593", "株式会社アイシン", "www.aisin.com"],
  ["7267", "6010401027577", "E02166", "本田技研工業株式会社", "global.honda"],
  ["7974", "1130001011420", "E02367", "任天堂株式会社", "www.nintendo.co.jp"],
  ["8001", "7120001077358", "E02497", "伊藤忠商事株式会社", "www.itochu.co.jp"],
  ["8002", "9010001008776", "E02498", "丸紅株式会社", "www.marubeni.com"],
  ["8031", "1010001008767", "E02513", "三井物産株式会社", "www.mitsui.com"],
  ["8035", "4010401020757", "E02652", "東京エレクトロン株式会社", "www.tel.co.jp"],
  ["8053", "1010001008692", "E02528", "住友商事株式会社", "www.sumitomocorp.com"],
  ["8058", "5010001008771", "E02529", "三菱商事株式会社", "www.mitsubishicorp.com"],
  ["9022", "3180001031569", "E04149", "東海旅客鉄道株式会社", "jr-central.co.jp", "company.jr-central.co.jp"],
  ["9432", "7010001065142", "E04430", "NTT株式会社", "group.ntt"],
  ["9602", "3010001008708", "E04583", "東宝株式会社", "www.toho.co.jp"],
  ["9715", "3011001041302", "E04837", "トランス・コスモス株式会社", "www.transcosmos.com", "www.trans-cosmos.co.jp"],
  ["9984", "1010401056795", "E02778", "ソフトバンクグループ株式会社", "group.softbank"],
].map(([code, corporateNumber, edinetCode, issuerJa, ...hosts]) => {
  const legal = issuerJa.normalize("NFKC").toLowerCase();
  if (legalNames.has(legal) || (issuerNames.has(legal) && issuerNames.get(legal) !== code)) {
    throw new Error("Ambiguous legal name");
  }
  legalNames.set(legal, code);
  const domains = [...new Set(hosts.flatMap(host => [host, host.replace(/^www\./, "")]))];
  for (const key of [corporateNumber, edinetCode.toLowerCase(), ...domains]) {
    if (companyKeys.has(key) || (issuerNames.has(key) && issuerNames.get(key) !== code)) {
      throw new Error("Ambiguous issuer identifier");
    }
    companyKeys.set(key, code);
  }
  return { code, names: issuerAliases.get(code), issuerJa, corporateNumber, edinetCode, domains };
});

// Keep the name extensions on free research routes. Do not strip legal
// suffixes, guess subsidiaries or change the names accepted at checkout.
export function researchName(value) {
  const existing = tokyoIssuer(value);
  if (existing || typeof value !== "string" || value.length > 64 || /[\x00-\x1f\x7f]/.test(value)) return existing;
  return legalNames.get(value.normalize("NFKC").trim().toLowerCase()) ?? null;
}

function companyFields(code) {
  const row = companyRows.find(item => item.code === code);
  if (!row) return {};
  const { issuerJa, corporateNumber, edinetCode } = row;
  return { company: { issuerJa, corporateNumber, edinetCode, checkedOn: identityDate } };
}

export function researchIssuer(value) {
  if (typeof value === "string" && /^[a-zA-Z0-9.-]{1,64}$/.test(value)) {
    const code = companyKeys.get(value.toLowerCase());
    if (code) return code;
  }
  return researchName(value);
}

const companyResource = {
  uri: origin + "/guides/japan-issuers.json", name: "japan-listed-companies", title: "Japan filing coverage | 日本株の収録企業",
  description: "Match 34 Japanese issuers to Tokyo codes, corporate numbers (法人番号), EDINET codes and verified hosts. Free identity reference. Reporting periods vary by issuer.",
  mimeType: "application/json",
};

export const companyDirectory = JSON.stringify({
  checkedOn: identityDate, coverage: "pilot_catalog",
  credit: "Japan Financial Watch matched and normalized selected FSA EDINET records with data from Code for Fukui and checked company websites.",
  sources: ["https://disclosure2.edinet-fsa.go.jp/weee0010.aspx", "https://github.com/code4fukui/EDINET"],
  sourceTerms: "https://www.digital.go.jp/resources/open_data/public_data_license_v1.0",
  lookup: origin + "/api/jp-data/japan-ir-evidence/status?corporateNumber=1180301018771",
  lookupTool: { name: "japan_finance_status", arguments: { product: ir, code: "7203" } },
  compareTool: { name: "japan_finance_watchlist", arguments: { codes: ["7203", "7267"], kind: "interim" } },
  issuers: companyRows,
});

const researchPrompts = [
  { name: "japan_earnings_source", title: "Find a Japanese earnings PDF | 決算資料の出典を確認",
    description: "Find the covered period and source page for one consolidated year-over-year figure. No purchase.",
    arguments: [
      { name: "issuer", required: true, description: "Tokyo code, company name, 13-digit corporate number, EDINET filer code or exact company host." },
      { name: "metric", required: true, description: "revenue, operating_income or net_income" },
    ] },
  { name: "japan_trading_houses", title: "Compare five trading houses | 五大商社の半期決算",
    description: "Check comparability and the total cost of five interim EDINET reports. No purchase.", arguments: [] },
  { name: "japan_bond_auction", title: "Check upcoming JGB auctions | 日本国債の入札予定",
    description: "Check a conventional JGB maturity, yield observation date and foreign investment reporting period before paying.",
    arguments: [{ name: "years", required: true, description: "Maturity in years. Choose 2, 5, 10, 20, 30 or 40." }] },
];

function researchPrompt(name, args) {
  if (!isObject(args)) return;
  if (name === "japan_earnings_source" && Object.keys(args).length === 2 &&
      Object.hasOwn(args, "issuer") && Object.hasOwn(args, "metric") && fields.metric.enum.includes(args.metric)) {
    const code = researchIssuer(args.issuer);
    if (!issuerAliases.has(code)) return;
    return "For " + code + ", call japan_finance_status with " +
      JSON.stringify({ product: ir, code, metric: args.metric }) +
      ". Show the covered reporting period, source page and price if available. Distinguish the prior-year period. Do not infer figures from the preview. Stop before payment.";
  }
  if (name === "japan_trading_houses" && !Object.keys(args).length) {
    return 'Compare the interim EDINET coverage for Japan’s five trading houses with japan_finance_watchlist ' +
      '{"codes":["8001","8002","8031","8053","8058"],"kind":"interim"}. Show the issuers, periods, shared metrics and total USDC. ' +
      "Explain any exclusions. If all five are comparable, check one unsigned combined quote with japan_finance_quote. Stop before payment.";
  }
  if (name === "japan_bond_auction" && Object.keys(args).length === 1 && Object.hasOwn(args, "years")
      && ["2", "5", "10", "20", "30", "40"].includes(args.years)) {
    return "Check coverage for a " + args.years + "-year Japanese government bond. " +
      'Use japan_finance_status with {"product":"jgb-auction-calendar","summaryOnly":true} ' +
      'and {"product":"japan-bond-market-brief","summaryOnly":true}. ' +
      "For each report, list only months with " + args.years + " in auctionCoverage[].nominalJgbYears. " +
      "Report missing coverage explicitly. Do not infer a specific auction date or amount from a month. " +
      "Show curveObservationDate and flowWeekStart through flowWeekEnd for the brief. " +
      "Show the two prices as alternatives. Stop before payment.";
  }
}

const researchIssuerField = { ...issuerField, description: issuerField.description +
  " Also accepts a registered Japanese name (株式会社キーエンス), corporate number (法人番号), EDINET filer code or covered company host such as global.toyota." };

// One unambiguous bottom-line metric, shared by the preflight and local
// clients. This is not permission to replace a buyer-selected filing.
export function asksForNetIncome(question) {
  if (typeof question !== "string") return false;
  const q = question.normalize("NFKC");
  return /\bnet[- ](?:income|profits?|earnings|loss(?:es)?)\b|\b(?:profit|income|loss) attributable to (?:the )?(?:(?:owners|shareholders|equity holders) of (?:the )?parent|parent (?:shareholders|owners))\b/i.test(q)
    || /純(?:利益|損失|損益)|(?:親会社株主|親会社の所有者|当社(?:株主)?)に帰属する(?:中間|当期|四半期)?(?:利益|損失|損益)/.test(q);
}

// A Q1 statement is cumulative and covers August through October alone.
// Match the exact statement page before accepting a quote without a filing ID.
const octoberStatements = new Map([
  ["6535", { issuer: "株式会社アイモバイル", publishedOn: "2026-12-10",
    url: "https://contents.xj-storage.jp/xcontents/AS02942/8dba39f8/6ccb/4db4/9638/ec3116baad6d/140120261207592571.pdf" }],
  ["6778", { issuer: "株式会社アルチザネットワークス", publishedOn: "2026-12-11",
    url: "https://www.artiza.co.jp/ir/pdf_souce/261211153014.pdf" }],
]);

export function firstQuarterReport(code) {
  const report = octoberStatements.get(code);
  if (report) return { ...report, periodStart: "2026-08-01", periodEnd: "2026-10-31", page: 8 };
}

function matchesFirstQuarter(code, row, page, documentUrl, publishedOn) {
  const report = firstQuarterReport(code);
  return report && row.source === "issuer_pdf" && row.docId === undefined && row.kind === undefined
    && row.periodStart === report.periodStart && row.periodEnd === report.periodEnd
    && row.period === report.periodEnd.slice(0, 7) && page === report.page
    && report.url === documentUrl && publishedOn === report.publishedOn;
}

// Preserve explicit EDINET requests, including older filings. When a newer
// statement covers the exact interval, bind the order to that month and PDF.
export function pinFilingQuery(query, data) {
  if (query.product !== ir) return query;
  const statement = firstQuarterReport(query.code);
  if (data.source === "issuer_pdf") {
    const fact = data.availableFacts?.[0];
    check(query.docId === undefined && query.code === data.code && data.coverage === "pilot_catalog"
      && (!query.period || query.period === "latest" || query.period === data.period)
      && Array.isArray(data.availableFacts) && data.availableFacts.length === 1
      && fact?.scope === "連結 / Consolidated" && fact.quarterBasis === undefined
      && (asksForNetIncome(query.question) ? fact.metric === "net_income" : ["revenue", "operating_income"].includes(fact.metric))
      && matchesFirstQuarter(query.code, data, fact.page, fact.documentUrl, data.asOf));
    return { ...query, period: data.period };
  }
  if (statement && query.docId === undefined && (!query.period || query.period === "latest")) {
    check(data.periodEnd > statement.periodEnd);
  }
  if (asksForNetIncome(query.question)) {
    const fact = data.availableFacts?.[0];
    check(data.source === "EDINET" && data.coverage === "pilot_catalog"
      && Array.isArray(data.availableFacts) && data.availableFacts.length === 1
      && fact?.metric === "net_income" && fact.scope === "連結 / Consolidated" && !fact.quarterBasis
      && Number.isSafeInteger(fact.page) && fact.page > 0
      && fact.documentUrl === "https://disclosure2dl.edinet-fsa.go.jp/searchdocument/pdf/" + data.docId + ".pdf"
      && reportDay(data.periodStart) && reportDay(data.periodEnd) && data.periodStart < data.periodEnd
      && filingKinds.includes(data.kind));
  }
  if (query.docId !== undefined) return query;
  if (!filingOnlyCodes.includes(query.code) && !(codes.includes(query.code) && asksForNetIncome(query.question))) return query;
  check(data.source === "EDINET" && data.code === query.code
    && typeof data.docId === "string" && /^S[A-Z0-9]{7}$/.test(data.docId)
    && typeof data.periodEnd === "string" && datePattern.test(data.periodEnd)
    && data.period === data.periodEnd.slice(0, 7)
    && (!query.period || query.period === "latest" || query.period === data.period));
  return { ...query, docId: data.docId, period: data.period };
}

const series = ["cpi-headline-yoy", "cpi-core-yoy", "cpi-core-core-yoy", "real-gdp-qoq", "real-gdp-annualized",
  "unemployment-rate", "employment"];
const periodPattern = /^(?:latest|20\d{2}-(?:03|06|09|12))$/;
const filingPeriod = /^(?:latest|20\d{2}-(?:0[1-9]|1[0-2]))$/;
const datePattern = /^20\d{2}-\d{2}-\d{2}$/;
const releasePattern = /^[0-9a-f]{32}$/;
const dailyPattern = /^20\d{2}-\d{2}-\d{2}-(?:provisional|final)-[0-9a-f]{16}$/;
const anyReleasePattern = /^(?:[0-9a-f]{32}|20\d{2}-\d{2}-\d{2}-(?:provisional|final)-[0-9a-f]{16})$/;
const statsPeriod = /^20\d{2}-(?:0[1-9]|1[0-2]|Q[1-4])$/;

function validRelease(product, value) {
  return typeof value === "string" && (product === daily ? dailyPattern.test(value) : releasePattern.test(value));
}

function validStatsPeriod(id, value) {
  return typeof value === "string" && statsPeriod.test(value) && value.includes("Q") === id.startsWith("real-gdp-");
}
const fields = {
  code: { ...researchIssuerField, description: researchIssuerField.description + " Use docId for an exact EDINET filing. Q1 reports for 6535 and 6778 cover Aug–Oct 2026. Single guidance and IR feeds cover " + codes.join(", ") + "." },
  codes: { type: "array", items: researchIssuerField, minItems: 1, maxItems: 10, uniqueItems: true,
    description: "For IR announcements choose 1–10 tracked companies. For the guidance batch use 4–10 numeric codes. Omit for all tracked companies." },
  category: { type: "string", enum: irCategories, description: "IR announcement search only. Omit for all categories." },
  since: { type: "string", pattern: datePattern.source, description: "IR announcements from this date in Japan, inclusive." },
  until: { type: "string", pattern: datePattern.source, description: "IR announcements through this date in Japan, inclusive." },
  kind: { type: "string", enum: filingKinds, description: "EDINET filing only. Omit for latest of either kind." },
  period: { type: "string", pattern: "^(?:latest|20\\d{2}-(?:0[1-9]|1[0-2]|Q[1-4]))$",
    description: "Earnings period end YYYY-MM or latest. For japan-official-data-search use YYYY-MM, or YYYY-QN for real GDP. Omit for latest." },
  docId: { type: "string", pattern: "^S[A-Z0-9]{7}$", description: "For japan-ir-evidence use the matching EDINET code and docId from a screen or watchlist." },
  metric: { type: "string", enum: ["revenue", "operating_income", "net_income"], description:
    "japan-ir-evidence only. Use with code instead of question for consolidated YoY changes over the reporting period. Net income is attributable to owners of the parent. For a single quarter use question." },
  question: { type: "string", minLength: 1, maxLength: 280, description:
    "Public URL text in Japanese or English. Choose one yen figure or its YoY change. Revenue, operating income, parent net income (純利益) or capex. No ADR units or currency conversion." },
  series: { type: "string", enum: series, description: "Select one statistic for an official observation or release change. Defaults to cpi-core-yoy." },
};

// Ready-to-call examples use the same allowlist as queryFor / filingQuote.
// Calendar dates stay relative to today in Tokyo.
const quoteExamples = [
  { product: "jgb-curve-change" },
  { product: "jgb-auction-calendar" },
  { product: "japan-fx-reserves" },
  { product: "japan-bond-market-brief" },
  { product: ir, code: "7203", period: "2026-09", question: "What was consolidated revenue?" },
  { product: stats, series: "cpi-core-yoy" },
  { product: guidance, code: "7203" },
  { product: batch },
  { product: filing, code: "7203", kind: "interim" },
  { product: filing, codes: ["7203", "7267"], kind: "interim" },
  { product: daily },
  { product: trends },
  { product: "japan-portfolio-flows" },
  { product: "japan-fx-intervention" },
  { product: wages },
  { product: announcements, codes: ["7203"], category: "earnings" },
  { product: statistics, series: "cpi-core-yoy" },
  { product: monthly },
  { product: "bank-business-day" },
  { product: settlement, days: 2 },
  { product: "bank-month-end" },
];

function quoteOutput(products) {
  return {
    type: "object",
    required: ["product", "releasePrice", "unsigned", "paymentMade", "atomicAmount", "asset", "payTo"],
    properties: {
      product: { type: "string", enum: products },
      releasePrice: { type: "object", required: ["amount", "currency", "network"],
        properties: {
          amount: { type: "string", pattern: "^(0|[1-9][0-9]{0,8})(\\.[0-9]{1,6})?$", description: "Total USDC for the whole request." },
          currency: { type: "string", const: "USDC" }, network: { type: "string", const: network },
        } },
      atomicAmount: { type: "string", pattern: "^[1-9][0-9]*$", description: "Same total in millionths of one USDC." },
      unsigned: { type: "boolean", const: true }, paymentMade: { type: "boolean", const: false },
      asset: { type: "string", const: usdc }, payTo: { type: "string", const: seller },
      releaseId: { type: "string", pattern: anyReleasePattern.source, description: "Report version. Absent for bank calendars and the monthly BOJ snapshot." },
      asOf: { type: "string", pattern: datePattern.source, description: "For a combined bond brief, this is the compilation date in Japan." },
      curveObservationDate: { type: "string", pattern: datePattern.source },
      flowWeekStart: { type: "string", pattern: datePattern.source },
      flowWeekEnd: { type: "string", pattern: datePattern.source },
      auctionCoverage: { type: "array", minItems: 1, maxItems: 2, description: "Remaining scheduled issues in each published month.",
        items: { type: "object", required: ["month", "upcomingCount", "nominalJgbYears", "treasuryBillMonths", "liquidityEnhancementCount", "otherCount"],
          properties: { month: { type: "string", pattern: "^20[0-9]{2}-(0[1-9]|1[0-2])$" }, upcomingCount: { type: "integer", minimum: 0 },
            nominalJgbYears: { type: "array", items: { type: "integer", minimum: 1 } },
            treasuryBillMonths: { type: "array", items: { type: "integer", minimum: 1 } },
            liquidityEnhancementCount: { type: "integer", minimum: 0 }, otherCount: { type: "integer", minimum: 0 } } } },
      summaryOnly: { type: "boolean", const: true },
      purchaseUrl: { type: "string", description: "Exact GET resource for a separate wallet, omitted in summary mode." },
      walletOptions: { type: "object", required: ["requiresBuyerApproval", "chooseOne"],
        properties: { requiresBuyerApproval: { type: "boolean", const: true }, chooseOne: { type: "boolean", const: true } } },
      netIncomeComparison: { type: "object", description: "Year-over-year change in profit attributable to owners, ranked in yen. Only on eligible combined EDINET quotes.",
        required: ["included", "additionalUSDC", "previousPeriodStart", "previousPeriodEnd", "order"],
        properties: { included: { type: "boolean", const: true }, additionalUSDC: { type: "string", const: "0" },
          order: { type: "string", const: "yen_change_desc" },
          previousPeriodStart: { type: "string", pattern: datePattern.source }, previousPeriodEnd: { type: "string", pattern: datePattern.source } } },
      operatingMarginComparison: { type: "object", description: "Only on eligible combined EDINET quotes. No extra fee.",
        required: ["included", "additionalUSDC", "previousPeriodStart", "previousPeriodEnd"],
        properties: { included: { type: "boolean", const: true }, additionalUSDC: { type: "string", const: "0" },
          previousPeriodStart: { type: "string", pattern: datePattern.source }, previousPeriodEnd: { type: "string", pattern: datePattern.source } } },
    },
  };
}

function tool(action, description, products, additional = {}) {
  return {
    name: "japan_finance_" + action, description,
    ...(action === "quote" && { outputSchema: quoteOutput(products) }),
    inputSchema: { type: "object",
      examples: action === "quote" ? quoteExamples : action === "status" ? [
        { product: ir, code: "7203" }, { product: ir, code: "2371", period: "2026-09", docId: "S100ZBT9", metric: "net_income" },
        { product: "jgb-auction-calendar", summaryOnly: true }, { product: "japan-bond-market-brief", summaryOnly: true },
        { product: ir, code: "株式会社キーエンス", summaryOnly: true },
      ] : [{ product: ir }],
      properties: { product: { type: "string", enum: products, description: action === "quote"
        ? "Select one data request. Use disclosure-diff for EDINET, japan-ir-evidence for one cited answer, japan-stat-release-diff for a release change. See examples for all products."
        : "Select one Japanese data product." }, ...additional },
      required: ["product"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  };
}

const tools = [
  tool("sample", "Preview a historical JSON response and its citations for free. To check the current release use japan_finance_status.", reports),
  tool("status", "Find covered releases and source pages for free. For Japan earnings PDFs (日本株の決算資料) use japan-ir-evidence alone to list issuers, code to list periods, then one metric or question. For Japanese company enrichment, match a name or domain to the legal name, corporate number (法人番号) and EDINET code for 34 issuers. Compare filings with japan_finance_watchlist. Check upcoming JGB auction maturities with jgb-auction-calendar or verify yield and securities flow dates with japan-bond-market-brief.", statusProducts, fields),
  tool("quote", "Get an unsigned x402 quote in Base USDC once the product and inputs are known. Pin releaseId when available. For a combined EDINET order supply 2–10 codes and kind. This tool cannot pay. Only a separately approved wallet can sign.", [...statusProducts, monthly, ...calendars], {
    ...fields,
    codes: { ...fields.codes, description: "For IR announcements use 1–10 companies. For disclosure-diff use 2–10 companies and an explicit kind for one payment. For the guidance batch use 4–10 numeric codes." },
    date: { type: "string", pattern: datePattern.source, description: "Bank calendars only. Defaults to today in Tokyo." },
    days: { type: "integer", minimum: 0, maximum: 10, description: "Japan bank settlement date only. Add this many business days after rolling forward. Defaults to 2." },
    releaseId: { type: "string", pattern: anyReleasePattern.source, description: "Optional expected release for reports. Omit for bank calendars and the monthly BOJ snapshot." },
  }),
  {
    name: "japan_finance_watchlist",
    description: "Match 1–10 chosen Japanese stocks to EDINET filings (有価証券報告書・半期報告書). Compare periods and metric coverage, then choose reports for japan_finance_quote. Free one-time lookup. No alerts or saved list.",
    inputSchema: { type: "object", examples: [{ codes: ["7203", "7267"], kind: "interim" },
      { codes: ["8001", "8002", "8031", "8053", "8058"], kind: "interim" }], properties: {
      codes: { type: "array", items: researchIssuerField, minItems: 1, maxItems: maxFilings,
        uniqueItems: true, description: "Issuers to compare. Japan's five trading houses (五大商社) are 8001, 8002, 8031, 8053 and 8058." },
      kind: { type: "string", enum: filingKinds, description: "Annual or interim. Omit for the latest available filing of either kind." },
    }, required: ["codes"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "japan_finance_screen",
    description: "Find Japanese stocks whose revenue and operating or parent net profit rose or fell YoY (増収営業減益・増収最終減益). Free EDINET pilot screen. Supply exact fiscal dates and one filter. Returns matching codes and coverage.",
    inputSchema: { type: "object", examples: [{
      screen: "revenue-up-net-income-down", kind: "interim", periodStart: "2026-04-01", periodEnd: "2026-09-30",
    }], properties: {
      screen: { type: "string", enum: screens, description: "Use profit for operating profit, net-income for profit attributable to owners of the parent. Both comparisons are strict. Flat figures do not match." },
      kind: { type: "string", enum: filingKinds, description: "Choose annual or interim filings for this fiscal period." },
      periodStart: { type: "string", pattern: datePattern.source, description: "First day of the fiscal period, e.g. 2026-04-01." },
      periodEnd: { type: "string", pattern: datePattern.source, description: "Last day of the fiscal period, e.g. 2026-09-30." },
      codes: { type: "array", items: researchIssuerField, minItems: 1, maxItems: maxFilings,
        uniqueItems: true, description: "Optional 1–10 public codes or covered company names. Omit to screen the catalog." },
    }, required: ["screen", "kind", "periodStart", "periodEnd"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
];

for (const spec of tools) {
  spec.inputSchema.properties.summaryOnly = { type: "boolean", description:
    "True returns only verified identifiers, coverage counts and/or indicative prices. Omits free text, URLs, checkout actions and approval files." };
}

class InputError extends Error {}
class ServiceError extends Error {}
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

function validate(input, condition) {
  if (!condition) throw new InputError(input);
}

export function queryFor(action, args) {
  const { product, code, period = "latest", question, docId, date, releaseId } = args;
  const calendar = calendars.includes(product);
  validate("Unknown product", reports.includes(product) || (action !== "sample" && statusProducts.includes(product))
    || (action === "quote" && (calendar || product === monthly)));
  const allowed = ["product"];
  if (action !== "sample") {
    if (product === ir) allowed.push("code", "period", "question", "docId");
    if (product === stats) allowed.push("series");
    if (product === statistics) allowed.push("series", "period");
    if (product === announcements) allowed.push("codes", "since", "until", "category");
    if (product === filing) allowed.push("code", "kind");
    if (product === guidance) allowed.push("code");
    if (product === batch) allowed.push("codes");
    if (product === settlement) allowed.push("days");
    if (calendar) allowed.push("date");
    else if (action === "quote" && product !== monthly) allowed.push("releaseId");
  }
  validate("Unexpected argument for selected product", Object.keys(args).every(key => allowed.includes(key)
    && (key === "days" ? Number.isInteger(args.days) : key === "codes" ? Array.isArray(args.codes) : typeof args[key] === "string")));
  validate("Invalid releaseId", releaseId === undefined || validRelease(product, releaseId));
  if (action === "sample") return new URLSearchParams({ via: "mcp" });
  if (calendar) {
    const day = date ?? new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date());
    const parsed = new Date(day);
    validate("Invalid bank date", datePattern.test(day) && Number.isFinite(+parsed) && parsed.toISOString().startsWith(day));
    const params = new URLSearchParams({ date: day });
    if (product === settlement) {
      const days = args.days ?? 2;
      validate("Business days must be between 0 and 10", days >= 0 && days <= 10);
      params.set("days", String(days));
    }
    return params;
  }
  const params = new URLSearchParams();
  if (product === announcements) {
    if (args.codes !== undefined) {
      validate("Choose 1–10 distinct tracked IR companies.", args.codes.length >= 1 && args.codes.length <= codes.length
        && new Set(args.codes).size === args.codes.length && args.codes.every(id => codes.includes(id)));
      params.set("codes", [...args.codes].sort().join(","));
    }
    for (const field of ["since", "until"]) {
      if (args[field] === undefined) continue;
      validate("Use a valid announcement date in Japan.", reportDay(args[field]));
      params.set(field, args[field]);
    }
    validate("The start date must not follow the end date.", !args.since || !args.until || args.since <= args.until);
    if (args.category !== undefined) {
      validate("Unsupported announcement category.", irCategories.includes(args.category));
      params.set("category", args.category);
    }
  }
  if (product === statistics) {
    const key = args.series ?? "cpi-core-yoy";
    validate("Unknown economic series", series.includes(key));
    params.set("series", key);
    if (args.period !== undefined) {
      validate("Use YYYY-QN for real GDP or YYYY-MM for a monthly statistic.", validStatsPeriod(key, args.period));
      params.set("period", args.period);
    }
  }
  if (otherReleases.includes(product) || product === monthly) return params;
  if (product === filing) {
    validate("EDINET requires one public code and optional filing kind", typeof code === "string" && filingCode.test(code)
      && (args.kind === undefined || filingKinds.includes(args.kind)));
    return new URLSearchParams({ code, ...(args.kind && { kind: args.kind }), via: "watchlist" });
  }
  if (product === guidance) {
    validate("Supply a supported guidance code", codes.includes(code));
    params.set("code", code);
  }
  if (product === batch) {
    const selected = args.codes ?? codes;
    validate("Specify 4–10 distinct supported guidance codes", selected.length >= 4 && selected.length <= codes.length
      && new Set(selected).size === selected.length && selected.every(value => codes.includes(value)));
    params.set("codes", [...selected].sort().join(","));
  }
  if (product === ir) {
    if (action === "status" && Object.keys(args).length === 1) return new URLSearchParams({ browse: "all" });
    if (docId !== undefined) {
      validate("EDINET figures require a code, filing ID and valid reporting month.", typeof code === "string" && filingCode.test(code)
        && /^S[A-Z0-9]{7}$/.test(docId) && filingPeriod.test(period));
    } else if (filingOnlyCodes.includes(code)) {
      validate("Use latest or the reporting month.", filingPeriod.test(period));
    } else validate("Earnings PDFs require a supported code and quarter end", codes.includes(code) && periodPattern.test(period));
    if (action === "status" && question === undefined && docId === undefined && args.period === undefined) {
      return new URLSearchParams({ code });
    }
    const normalized = question?.normalize("NFKC").trim();
    validate("Supply one brief public earnings question", normalized && normalized.length <= 280 && question.length <= 280
      && !/[\x00-\x1f\x7f]/.test(question) && normalized.isWellFormed());
    params.set("code", code);
    params.set("period", period);
    params.set("question", normalized);
    if (docId) params.set("docId", docId);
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

// Keep cheaper single-figure checks separate from the approval for a full
// filing plan. Rebuild the questions locally and ignore remote instructions.
export function singleFigureChecks(entries, preferred) {
  return entries.flatMap(entry => {
    const single = entry.singleFigure;
    if (!single || entry.comparison !== "year_over_year" || !Array.isArray(single.metrics)) return [];
    const { code, docId, periodEnd } = entry;
    const fields = { revenue: "revenue", operating_income: "operatingProfit", net_income: "profitAttributableToOwners" };
    const metrics = Object.keys(fields).filter(id => single.metrics.includes(id) && entry.availableMetrics?.includes(fields[id]));
    if (!metrics.length || (preferred && !metrics.includes(preferred)) || !datePattern.test(periodEnd) || !filingCode.test(code) || !/^S[A-Z0-9]{7}$/.test(docId)) return [];
    const selected = preferred ?? (metrics.includes("operating_income") ? "operating_income" : metrics[0]);
    const metric = selected === "operating_income" ? "operating income"
      : selected === "revenue" ? "revenue" : "net income attributable to owners of the parent";
    const args = { product: ir, code, docId, period: periodEnd.slice(0, 7), question: "How did consolidated " + metric + " change year over year?" };
    const statusUrl = origin + "/api/jp-data/" + ir + "/status?" + queryFor("status", args);
    const amount = atomic(single.releasePrice);
    check(["10000", "100000"].includes(amount));
    return [{ tool: "japan_finance_status", arguments: args, metrics, statusUrl,
      releasePrice: { amount: single.releasePrice.amount, currency: "USDC", network } }];
  });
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

// The separate-purchase plan is a saved approval file. Keep it byte-for-byte
// compatible. Derive the optional one-payment quote from the verified rows.
// The seller never supplies a URL, tool, fee or release to follow unchecked.
function combinedFiling(plan, order) {
  if (!plan?.complete || plan.entries.length < 2 || !plan.sameReportingPeriod ||
      !plan.commonMetrics.length || !order || plan.entries[0].comparison !== "year_over_year") return;
  const { kind, periodStart, periodEnd } = plan.entries[0];
  const { codes } = plan.selection;
  const releases = plan.entries.map(({ code, releaseId }) => ({ code, releaseId }));
  const { price } = order;
  const amount = plan.totalAtomicAmount;
  check(atomic(price) === amount && price.amount === plan.totalUSDC && price.atomicAmount === amount
    && price.asset?.toLowerCase() === usdc && price.payTo?.toLowerCase() === seller);
  const releaseId = createHash("sha256").update(JSON.stringify({
    purpose: "disclosure-diff/combined/v1", kind, releases, network, asset: price.asset, payTo: seller, amount,
  })).digest("hex").slice(0, 32);
  const statusUrl = watchlistUrl({ codes, kind });
  const purchaseUrl = origin + "/api/jp-data/disclosure-watchlist/checkout?"
    + new URLSearchParams({ codes: codes.join(","), kind, releaseId });
  check(order.product === filing && order.mode === "combined" && order.kind === kind
    && order.periodStart === periodStart && order.periodEnd === periodEnd
    && order.unitPriceUSDC === "0.20" && order.quantity === codes.length
    && order.payments === 1 && order.requiresBuyerApproval === true
    && order.statusUrl === statusUrl && order.purchaseUrl === purchaseUrl && order.releaseId === releaseId
    && Array.isArray(order.releases) && order.releases.length === releases.length
    && releases.every((row, i) => order.releases[i]?.releaseId === row.releaseId && order.releases[i].code === row.code)
    && Array.isArray(order.commonMetrics) && order.commonMetrics.length === plan.commonMetrics.length
    && plan.commonMetrics.every(key => order.commonMetrics.includes(key)));
  function comparisonTerms(comparison, requiredMetrics) {
    if (comparison === undefined) return;
    const { previousPeriodStart, previousPeriodEnd } = comparison ?? {};
    const prior = (date, current) => reportDay(date) && reportDay(current)
      && Math.abs((Date.parse(current) - Date.parse(date)) / 86400000 - 365) <= 7;
    check(comparison?.included === true && comparison.additionalUSDC === "0"
      && requiredMetrics.every(metric => plan.commonMetrics.includes(metric))
      && prior(previousPeriodStart, periodStart) && prior(previousPeriodEnd, periodEnd)
      && previousPeriodStart <= previousPeriodEnd);
    return { included: true, additionalUSDC: "0", previousPeriodStart, previousPeriodEnd };
  }
  const operatingMarginComparison = comparisonTerms(order.operatingMarginComparison, ["operatingProfit", "revenue"]);
  const netIncomeComparison = comparisonTerms(order.netIncomeComparison, ["profitAttributableToOwners"]);
  if (netIncomeComparison) {
    check(order.netIncomeComparison.order === "yen_change_desc");
    netIncomeComparison.order = "yen_change_desc";
  }
  return { product: filing, mode: "combined", kind, codes, periodStart, periodEnd, releaseId,
    ...(operatingMarginComparison && { operatingMarginComparison }),
    ...(netIncomeComparison && { netIncomeComparison }),
    filings: plan.entries.map(({ code, docId, releaseId }) => ({ code, docId, releaseId })),
    commonMetrics: plan.commonMetrics, quantity: codes.length, payments: 1, requiresBuyerApproval: true,
    statusUrl, purchaseUrl, releasePrice: { currency: "USDC", network, amount: plan.totalUSDC } };
}

function combinedQuoteFor(plan, order) {
  const combined = combinedFiling(plan, order);
  if (!combined) return;
  const { product, codes, kind, releaseId } = combined;
  return { tool: "japan_finance_quote", arguments: { product, codes, kind, releaseId },
    totalUSDC: plan.totalUSDC, payments: 1, paymentMade: false,
    ...(combined.operatingMarginComparison && { operatingMarginComparison: combined.operatingMarginComparison }),
    ...(combined.netIncomeComparison && { netIncomeComparison: combined.netIncomeComparison }),
    note: "Free check for a single payment covering the selected filings. Choose only one route. Already purchased filings are not credited." };
}

async function filingQuote(args, get) {
  const { codes, kind, releaseId } = args;
  validate("For one EDINET quote use 2–10 distinct codes, kind and an optional combined releaseId.",
    Object.keys(args).every(key => ["product", "codes", "kind", "releaseId"].includes(key))
    && Array.isArray(codes) && codes.length >= 2 && filingKinds.includes(kind)
    && (releaseId === undefined || (typeof releaseId === "string" && releasePattern.test(releaseId))));
  const selection = watchlistQuery({ codes, kind });
  const data = await (await get(watchlistUrl(selection), 200)).json();
  const plan = watchlistPlan(selection, data);
  const result = combinedFiling(plan, data.combinedCheckout);
  if (!result) throw new ServiceError("No complete comparison for these codes and period. Check japan_finance_watchlist. No payment was made.");
  if (releaseId && releaseId !== result.releaseId) throw new ServiceError("Release changed. Refresh the watchlist.");
  return walletQuote(args, { ...result, paymentMade: false,
    note: "One charge for all these filings. Confirm the full amount and wallet limits before approval. Do not buy individual reports as well." }, get, plan);
}

async function filingScreen(args, get) {
  const { screen, kind, periodStart, periodEnd, codes } = args;
  const duration = typeof periodStart === "string" && typeof periodEnd === "string"
    ? (Date.parse(periodEnd) - Date.parse(periodStart)) / 86_400_000 : NaN;
  const [min, max] = kind === "interim" ? [165, 200] : [350, 380];
  validate("Use a supported screen, annual or interim kind, and the exact fiscal period dates.",
    Object.keys(args).every(key => ["screen", "kind", "periodStart", "periodEnd", "codes"].includes(key))
    && screens.includes(screen) && filingKinds.includes(kind) && duration >= min && duration <= max
    && [periodStart, periodEnd].every(date => datePattern.test(date) && new Date(date).toISOString().startsWith(date)));
  const params = new URLSearchParams({ screen, kind, periodStart, periodEnd });
  if (codes !== undefined) params.set("codes", watchlistQuery({ codes }).codes.join(","));
  const statusUrl = origin + "/api/jp-data/disclosure-watchlist?" + params;
  const data = await (await get(statusUrl, 200)).json();
  const s = data?.screen;
  const net = screen.includes("-net-income-");
  const metrics = ["revenue", net ? "profitAttributableToOwners" : "operatingProfit"];
  const count = n => Number.isInteger(n) && n >= 0 && n <= 50;
  check(data?.coverage === "pilot_catalog" && s?.screen === screen && s.kind === kind
    && s.periodStart === periodStart && s.periodEnd === periodEnd && s.comparison === "year_over_year"
    && Array.isArray(s.metrics) && s.metrics.length === metrics.length && metrics.every((key, i) => key === s.metrics[i])
    && s.scope === "latest_cataloged_filing_per_code_and_kind" && isObject(s.excluded)
    && Array.isArray(s.matchedCodes) && Array.isArray(data.entries) && Array.isArray(data.unavailableCodes));
  const { unavailable, otherPeriod, correction, missingMetric } = s.excluded;
  const { considered, evaluated, matched, nonMatches, matchedCodes } = s;
  check([considered, evaluated, matched, nonMatches, unavailable, otherPeriod, correction, missingMetric].every(count)
    && considered === evaluated + unavailable + otherPeriod + correction + missingMetric
    && (codes === undefined || considered === codes.length)
    && evaluated === matched + nonMatches && unavailable === data.unavailableCodes.length
    && matched === data.entries.length && matched === matchedCodes.length
    && new Set([...matchedCodes, ...data.unavailableCodes]).size === matched + unavailable
    && [...matchedCodes, ...data.unavailableCodes].every(code => typeof code === "string"
      && filingCode.test(code) && (!codes || codes.includes(code)))
    && data.entries.every((entry, index) => entry?.code === matchedCodes[index] && entry.kind === kind
      && entry.periodStart === periodStart && entry.periodEnd === periodEnd && entry.comparison === "year_over_year"
      && Array.isArray(entry.availableMetrics) && metrics.every(key => entry.availableMetrics.includes(key))));
  // Only the concrete matching releases can form a quote. Never forward
  // seller-supplied checkout instructions or accept a partial selection.
  let plan = null;
  if (matched > 0 && matched <= maxFilings) {
    plan = watchlistPlan({ codes: matchedCodes, kind }, { entries: data.entries, unavailableCodes: [] });
    check(plan.planId === data.plan?.planId && plan.sameReportingPeriod);
  } else check(data.plan === null);
  return { statusUrl, coverage: "pilot_catalog", screen, kind, periodStart, periodEnd, comparison: "year_over_year",
    metrics, considered, evaluated, matched, nonMatches, matchedCodes,
    excluded: { unavailable, otherPeriod, correction, missingMetric }, unavailableCodes: data.unavailableCodes,
    plan, combinedQuote: combinedQuoteFor(plan, data.combinedCheckout),
    singleFigures: singleFigureChecks(data.entries, net ? "net_income" : "operating_income"), paymentMade: false,
    nextStep: !evaluated ? "No comparable filings in scope. Check coverage and the fiscal dates."
      : !matched ? "No matches within the evaluated catalog."
      : !plan ? "Select 1–10 matching codes and run this screen again. No subset was chosen."
      : "Review exclusions and the matched companies. Save only the plan field as JSON for a free recheck. Approval is required before payment." };
}

function reportDay(value) {
  return typeof value === "string" && datePattern.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
}

// Both full and summary responses use this projection. No issuer label, calendar
// URL or arbitrary field from a remote row belongs in a maturity or date check.
function marketDetails(product, data) {
  const auction = product === "jgb-auction-calendar", brief = product === "japan-bond-market-brief";
  if (!auction && !brief && product !== "jgb-curve-change" && product !== "japan-fx-reserves") return {};
  const { asOf, maxAbsoluteYieldMoveBp, referenceMonth, scheduleId, upcomingCount, auctionCoverage } = data;
  const result = {};
  if (asOf !== undefined) {
    check(reportDay(asOf));
    result.asOf = asOf;
  }
  if (product === "jgb-curve-change" && maxAbsoluteYieldMoveBp !== undefined) {
    check(Number.isFinite(maxAbsoluteYieldMoveBp) && maxAbsoluteYieldMoveBp >= 0);
    result.maxAbsoluteYieldMoveBp = maxAbsoluteYieldMoveBp;
  }
  if (product === "japan-fx-reserves" && referenceMonth !== undefined) {
    check(typeof referenceMonth === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(referenceMonth));
    result.referenceMonth = referenceMonth;
  }
  const count = n => Number.isSafeInteger(n) && n >= 0 && n <= 1000;
  if (auction && (scheduleId !== undefined || upcomingCount !== undefined)) {
    check(validRelease(product, scheduleId) && count(upcomingCount));
    Object.assign(result, { scheduleId, upcomingCount });
  }
  // Older versioned clients and cached HTTP statuses can lack all new fields.
  if ((!auction && !brief) || auctionCoverage === undefined) return result;
  check(asOf && Array.isArray(auctionCoverage) && auctionCoverage.length >= 1 && auctionCoverage.length <= 2);
  const now = new Date(asOf), start = asOf.slice(0, 7);
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString().slice(0, 7);
  function maturities(values) {
    check(Array.isArray(values) && values.length <= 100 && values.every((n, i) =>
      Number.isSafeInteger(n) && n >= 1 && n <= 100 && (!i || n > values[i - 1])));
    return [...values];
  }
  result.auctionCoverage = auctionCoverage.map((row, i) => {
    check(isObject(row));
    const { month, upcomingCount, liquidityEnhancementCount, otherCount } = row;
    check(typeof month === "string" && [start, next].includes(month) && (!i || month > auctionCoverage[i - 1].month));
    const nominalJgbYears = maturities(row.nominalJgbYears), treasuryBillMonths = maturities(row.treasuryBillMonths);
    const terms = nominalJgbYears.length + treasuryBillMonths.length;
    check([upcomingCount, liquidityEnhancementCount, otherCount].every(count)
      && terms + liquidityEnhancementCount + otherCount <= upcomingCount
      && (terms || liquidityEnhancementCount + otherCount === upcomingCount));
    return { month, upcomingCount, nominalJgbYears, treasuryBillMonths, liquidityEnhancementCount, otherCount };
  });
  if (auction) check(auctionCoverage.reduce((sum, row) => sum + row.upcomingCount, 0) === upcomingCount);
  if (brief) {
    const { curveObservationDate, flowWeekStart, flowWeekEnd } = data;
    check([curveObservationDate, flowWeekStart, flowWeekEnd].every(reportDay)
      && curveObservationDate <= asOf && flowWeekStart < flowWeekEnd && flowWeekEnd < asOf);
    Object.assign(result, { curveObservationDate, flowWeekStart, flowWeekEnd });
  }
  return result;
}

// Only locally typed fields may leave this free, pre-selection step. In
// particular a server-provided URL, question or payment request is not a plan.
function earningsDirectory(data) {
  check(data.state === "choose_issuer" && data.coverage === "pilot_catalog" && data.paymentMade === false
    && !data.releaseId && !data.purchaseUrl && !data.code && Array.isArray(data.issuers)
    && data.issuers.length > 0 && data.issuers.length <= issuerAliases.size);
  const seen = new Set();
  const issuers = data.issuers.map(({ code, periodEnds, singleQuarterEnds, netIncomeEnds = [] }) => {
    const aliases = issuerAliases.get(code);
    check(aliases && !seen.has(code)
      && Array.isArray(periodEnds) && periodEnds.length > 0 && periodEnds.length <= 12
      && periodEnds.every(reportDay) && new Set(periodEnds).size === periodEnds.length
      && Array.isArray(singleQuarterEnds) && singleQuarterEnds.length <= 1
      && singleQuarterEnds.every(end => codes.includes(code) && end === "2026-09-30" && periodEnds.includes(end)));
    seen.add(code);
    check(Array.isArray(netIncomeEnds) && netIncomeEnds.length <= 12 && netIncomeEnds.every(reportDay)
      && new Set(netIncomeEnds).size === netIncomeEnds.length);
    return { code, aliases: [...aliases], periodEnds, singleQuarterEnds, ...(netIncomeEnds.length && { netIncomeEnds }) };
  });
  return { product: ir, state: "choose_issuer", coverage: "pilot_catalog", paymentMade: false, issuers };
}

function earningsChoices(code, data) {
  check(data.code === code && data.state === "choose_metric" && data.paymentMade === false
    && data.coverage === "pilot_catalog" && !data.releaseId && !data.purchaseUrl
    && Array.isArray(data.options) && data.options.length > 0 && data.options.length <= 12);
  const fromFiling = filingOnlyCodes.includes(code);
  function choice(item, standalone, netIncome = false) {
    const { period, periodStart, periodEnd, metric, publishedOn, page, prepare, quarterBasis } = item;
    const query = prepare?.query;
    const statement = item.source === "issuer_pdf";
    if (statement) {
      const report = firstQuarterReport(code);
      check(!standalone && report && item.sourcePage === report.url + "#page=" + page
        && matchesFirstQuarter(code, item, page, report.url, publishedOn));
    }
    const needsFiling = (fromFiling || netIncome) && !statement;
    check(prepare?.product === ir && query?.code === code && query.period === period
      && reportDay(periodEnd) && period === periodEnd.slice(0, 7)
      && (periodStart === undefined || (reportDay(periodStart) && periodStart <= periodEnd))
      && reportDay(publishedOn) && publishedOn >= periodEnd
      && (netIncome ? metric === "net_income" && reportDay(periodStart) && periodStart < periodEnd
        : ["operating_income", "revenue"].includes(metric))
      && Number.isSafeInteger(page) && page > 0);
    const { docId } = query;
    check(needsFiling ? typeof docId === "string" && /^S[A-Z0-9]{7}$/.test(docId) : docId === undefined);
    if (standalone) {
      check(!fromFiling && codes.includes(code) && periodStart === "2026-07-01" && periodEnd === "2026-09-30"
        && quarterBasis === (code === "6758" ? "reported" : "interim_minus_first_quarter"));
    } else {
      check(quarterBasis === undefined && (needsFiling || !(periodStart === "2026-07-01" && periodEnd === "2026-09-30")));
    }
    return { period, periodStart, periodEnd, metric, publishedOn, page,
      ...(needsFiling && { docId }), ...(statement && { source: "issuer_pdf" }), ...(standalone && { quarterBasis }) };
  }
  const options = data.options.map(o => choice(o, false));
  const income = data.netIncomeOptions === undefined ? [] : data.netIncomeOptions;
  check(Array.isArray(income) && income.length <= 12);
  const netIncomeOptions = income.map(o => choice(o, false, true));
  check(new Set(netIncomeOptions.map(o => o.docId)).size === netIncomeOptions.length);
  const quarters = data.singleQuarterOptions === undefined ? [] : data.singleQuarterOptions;
  check(Array.isArray(quarters) && quarters.length <= 2);
  const singleQuarterOptions = quarters.map(o => choice(o, true));
  check(new Set(singleQuarterOptions.map(o => o.metric)).size === singleQuarterOptions.length);
  return { product: ir, code, ...companyFields(code), state: "choose_metric", coverage: "pilot_catalog", paymentMade: false,
    releasePrice: { amount: data.releasePrice.amount, currency: "USDC", network }, options,
    ...(netIncomeOptions.length && { netIncomeOptions }),
    ...(singleQuarterOptions.length && { singleQuarterOptions }) };
}

// Only typed, matched metadata may appear in a compact read-only answer.
// The query is rebuilt locally before the seller's exact URL is accepted.
function releaseDetails(args, data) {
  if (args.product === daily) {
    const { observationDate, publishedOn, stage, nextExpectedAt } = data;
    check(reportDay(observationDate) && reportDay(publishedOn) && observationDate <= publishedOn
      && ["provisional", "final"].includes(stage) && data.releaseId.startsWith(observationDate + "-" + stage + "-")
      && (nextExpectedAt === null || (typeof nextExpectedAt === "string" && /^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d\+09:00$/.test(nextExpectedAt)
        && Number.isFinite(Date.parse(nextExpectedAt)))));
    return { observationDate, publishedOn, stage, nextExpectedAt };
  }
  const { asOf } = data;
  check(reportDay(asOf));
  if (args.product === announcements) {
    const expected = [...(args.codes ?? codes)].sort();
    const { matchCount, since, until, category } = data;
    check(data.state === "available" && Number.isSafeInteger(matchCount) && matchCount > 0
      && Array.isArray(data.codes) && data.codes.length === expected.length && data.codes.every((v, i) => v === expected[i])
      && since === (args.since ?? null) && until === (args.until ?? null) && category === (args.category ?? null));
    return { asOf, codes: expected, matchCount, since, until, category };
  }
  if (args.product === statistics) {
    const { series, period } = data;
    check(data.state === "available" && series === (args.series ?? "cpi-core-yoy") && validStatsPeriod(series, period)
      && (args.period === undefined || period === args.period));
    return { asOf, series, period };
  }
  if (args.product === wages) {
    const { edition, referencePeriod, comparisonCount } = data;
    const months = typeof referencePeriod === "string" ? referencePeriod.split("/") : [];
    check(["preliminary_to_final", "correction_notice"].includes(edition)
      && months.length === (edition === "correction_notice" ? 2 : 1)
      && months.every(m => /^20\d{2}-(?:0[1-9]|1[0-2])$/.test(m)) && months[0] <= months.at(-1)
      && Number.isSafeInteger(comparisonCount) && comparisonCount >= 0);
    return { asOf, edition, referencePeriod, comparisonCount };
  }
  return { asOf };
}

async function lookup(action, args, request, metric) {
  const signal = AbortSignal.timeout(30_000);
  const get = async (url, status) => {
    const response = await request(url, {
      method: "GET", headers: { Accept: "application/json" }, redirect: "error", credentials: "omit", signal,
    });
    if (response.status !== status && [404, 422].includes(response.status) && args.product === ir
        && (action === "status" || action === "quote") && args.question && issuerAliases.has(args.code)) {
      // Construct the next read locally. An error body cannot supply tool names, arguments or instructions.
      const retry = { product: ir, code: args.code, summaryOnly: true };
      throw new ServiceError("Seller returned HTTP " + response.status + ". No payment was made. "
        + "Check available periods and metrics for free with japan_finance_status " + JSON.stringify(retry)
        + ". Do not substitute a different question, period or document without approval.");
    }
    if (response.status !== status) throw new ServiceError("Seller returned HTTP " + response.status
      + (response.status === 409 ? ". Check the release again." : ". No payment was made."));
    return response;
  };
  if (action === "screen") return filingScreen(args, get);
  if (action === "watchlist") {
    const selection = watchlistQuery(args);
    const data = await (await get(watchlistUrl(selection), 200)).json();
    const plan = watchlistPlan(selection, data);
    return { ...plan, combinedQuote: combinedQuoteFor(plan, data.combinedCheckout),
      singleFigures: singleFigureChecks(data.entries) };
  }
  if (action === "quote" && args.product === filing && args.codes !== undefined) return filingQuote(args, get);
  let params = queryFor(action, args);
  const base = origin + (bojPaths.get(args.product) ?? ("/api/jp-data/" + args.product));
  if (action === "sample") {
    const sampleUrl = base + "/sample?" + params;
    const data = await (await get(sampleUrl, 200)).json();
    check(data.sample?.product === args.product && data.price?.amount === "0");
    atomic(data.releasePrice);
    const result = { sampleUrl, exampleOnly: true, paymentMade: false, historical: data.historical === true, sample: data.sample,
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
  const result = { product: args.product, paymentMade: false };
  if (args.product === monthly || calendars.includes(args.product)) {
    result.purchaseUrl = params.size ? base + "?" + params : base;
  } else {
    result.statusUrl = base + "/status" + (params.size ? "?" + params : "");
    const data = await (await get(result.statusUrl, 200)).json();
    check(data.product === args.product);
    atomic(data.releasePrice);
    // A compact request is for exactly one consolidated YoY figure. Check the
    // match before following even an unsigned quote and project only safe data.
    if (metric && data.releaseId) {
      // An EDINET page can cover both sales and operating income.
      check(data.code === args.code && Array.isArray(data.availableFacts) && data.availableFacts.length <= 100);
      const matches = data.availableFacts.filter(f => f?.metric === metric && f.scope === "連結 / Consolidated");
      const [fact] = matches;
      check(matches.length === 1 && fact.quarterBasis === undefined
        && fact.comparablePriorYear === true && Number.isSafeInteger(fact.page) && fact.page > 0);
      Object.assign(result, { metric, page: fact.page });
    }
    if (action === "status" && args.product === ir && args.question === undefined) {
      return args.code === undefined ? earningsDirectory(data) : earningsChoices(args.code, data);
    }
    for (const field of ["state", "asOf", "releasePrice", "releaseId", "checkAgainAfterSeconds", "maxAbsoluteYieldMoveBp",
      "upcomingCount", "scheduleId", "referenceMonth", "currentPeriod", "previousPeriod", "currentEdition", "series", "code", "period", "availableFacts",
      "kind", "issuer", "docId", "comparison", "periodStart", "periodEnd", "availableMetrics", "requestedCodes", "minimumMatches", "matches", "issuers"]) {
      if (Object.hasOwn(data, field)) result[field] = data[field];
    }
    if (args.product === ir && action === "status" && data.code === args.code) {
      Object.assign(result, companyFields(args.code));
    }
    if (args.product === filing && action === "status" && data.singleFigure) {
      result.singleFigure = singleFigureChecks([data])[0];
    }
    if (args.product === ir && data.consolidatedPeriods !== undefined) {
      check(data.code === args.code && filingPeriod.test(data.period) && Array.isArray(data.consolidatedPeriods)
        && data.consolidatedPeriods.length <= 100 && data.consolidatedPeriods.every(p => typeof p === "string" && /^20\d{2}-(03|06|09|12)$/.test(p)));
      result.consolidatedPeriods = data.consolidatedPeriods;
    }
    if (args.product === ir && Array.isArray(data.availableFacts) && data.availableFacts.some(f => f?.quarterBasis !== undefined)) {
      const basis = data.availableFacts[0]?.quarterBasis;
      check(!args.docId && data.code === args.code && data.period === "2026-09"
        && data.periodStart === "2026-07-01" && data.periodEnd === "2026-09-30"
        && ["reported", "interim_minus_first_quarter"].includes(basis)
        && data.availableFacts.every(f => f?.quarterBasis === basis));
      result.quarterBasis = basis;
    }
    const pinned = pinFilingQuery(args, data);
    if (pinned !== args) {
      check(data.coverage === "pilot_catalog");
      if (data.source === "issuer_pdf") Object.assign(result, { source: "issuer_pdf", coverage: "pilot_catalog" });
      args = pinned;
      params = queryFor(action, args);
      result.statusUrl = base + "/status?" + params;
    }
    if (args.product === ir && args.docId) {
      check(data.source === "EDINET" && data.code === args.code && data.docId === args.docId
        && datePattern.test(data.periodEnd) && data.period === data.periodEnd.slice(0, 7)
        && (!args.period || args.period === "latest" || args.period === data.period));
      result.source = "EDINET";
      result.coverage = "pilot_catalog";
    }
    if (data.purchaseUrl === null && !data.releaseId) {
      if (action === "status") return { ...result, purchaseUrl: null };
      throw new ServiceError("This release is unavailable. Check status later.");
    }
    check(validRelease(args.product, data.releaseId));
    Object.assign(result, marketDetails(args.product, data));
    if (otherReleases.includes(args.product)) Object.assign(result, releaseDetails(args, data));
    if (args.releaseId && args.releaseId !== data.releaseId) throw new ServiceError("Release changed. Refresh status.");
    // Preserve the seller's parameter order for x402 after checking every field.
    params.set("releaseId", data.releaseId);
    const target = new URL(data.purchaseUrl);
    check(target.href === base + "?" + target.searchParams && target.searchParams.size === params.size
      && [...params].every(([key, value]) => target.searchParams.get(key) === value));
    result.purchaseUrl = target.href;
    if (action === "status") return result;
  }
  return walletQuote(args, result, get);
}

async function walletQuote(args, result, get, combinedPlan) {
  const response = await get(result.purchaseUrl, 402);
  const header = response.headers.get("PAYMENT-REQUIRED");
  check(header);
  const challenge = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  const body = await response.json();
  check(challenge.x402Version === 2 && challenge.resource?.url === result.purchaseUrl
    && Array.isArray(challenge.accepts) && challenge.accepts.length === 1);
  if (bojPaths.has(args.product)) {
    // BOJ challenges predate the product field. Check both the canonical
    // resource and declared operation, including the daily version if present.
    check((body.product === undefined || body.product === args.product) && body.purchase?.method === "GET"
      && body.purchase.path === bojPaths.get(args.product) && body.resource?.url === result.purchaseUrl
      && challenge.resource.serviceName === bojNames.get(args.product)
      && body.resource.serviceName === challenge.resource.serviceName);
  } else check(body.product === args.product);
  if (args.product === statistics || args.product === announcements) {
    check(body.releaseId === result.releaseId && body.purchaseUrl === result.purchaseUrl);
  }
  const terms = challenge.accepts[0];
  const amount = atomic(body.price);
  check(terms.scheme === "exact" && terms.network === network && terms.amount === amount
    && terms.asset?.toLowerCase() === usdc && terms.payTo?.toLowerCase() === seller
    && body.price.atomicAmount === amount && body.price.asset?.toLowerCase() === usdc && body.price.payTo?.toLowerCase() === seller
    && (!result.releasePrice || atomic(result.releasePrice) === amount));
  if (args.product === ir && (result.quarterBasis || body.quarterBasis !== undefined)) {
    check(result.quarterBasis && result.quarterBasis === body.quarterBasis && body.code === args.code
      && body.releaseId === result.releaseId && body.periodStart === result.periodStart && body.periodEnd === result.periodEnd);
  }
  if (args.product === ir && (result.source === "issuer_pdf" || body.source === "issuer_pdf")) {
    const fact = result.availableFacts[0];
    check(result.source === "issuer_pdf" && body.code === args.code && body.releaseId === result.releaseId
      && body.metric === fact.metric && body.purchaseUrl === result.purchaseUrl
      && matchesFirstQuarter(args.code, body, body.page, body.documentUrl, body.publishedOn));
  }
  if (args.product === ir && args.docId) {
    check(body.code === args.code && body.docId === args.docId && body.periodEnd === result.periodEnd
      && body.releaseId === result.releaseId && body.source === "EDINET");
  }
  if (combinedPlan) {
    const confirmed = combinedFiling(combinedPlan, body);
    check(confirmed?.releaseId === result.releaseId && body.purchaseMode === "pinned" && !body.priceTrial
      && JSON.stringify(confirmed.operatingMarginComparison) === JSON.stringify(result.operatingMarginComparison)
      && JSON.stringify(confirmed.netIncomeComparison) === JSON.stringify(result.netIncomeComparison));
  }
  if (body.priceTrial) {
    const { endsAt, regularPriceUSDC } = body.priceTrial;
    check(typeof endsAt === "string" && Number.isFinite(Date.parse(endsAt)));
    atomic({ amount: regularPriceUSDC, currency: "USDC", network });
    result.priceTrial = { endsAt, regularPriceUSDC };
  }
  if (!combinedPlan && [ir, stats, filing, guidance, batch].includes(args.product)) {
    result.directCheckout = {
      packageUrl: origin + "/japan-financial-watch.tgz", command: "japan-finance-buy",
      releasePage: "https://github.com/andoseiryu-atlassupport/japan-financial-watch/releases",
      installation: "Use a reviewed local client. Verify the intended GitHub release asset digest in isolation before installation. Keep credentials out of that environment.",
      quoteInput: "Save structuredContent as quote.json and pass --quote-file quote.json for a free recheck.",
      requiresBuyerApproval: true, requiredPurchaseFlags: ["--buy", "--release-id", "--max-spend-usdc"],
    };
  }
  // Only after validating the exact release URL and challenge. No option
  // invokes a wallet, grants approval, or carries instructions from the server.
  const walletOptions = {
    requiresBuyerApproval: true, chooseOne: true,
    coinbaseWallet: {
      probe: { tool: "probe_x402_response", arguments: { url: result.purchaseUrl, method: "GET" } },
      ceilingUSDC: body.price.amount, scheme: "exact", readLiveSchema: true,
    },
    agentPay402: { inspectOnly: true,
      ...(BigInt(amount) > 200000n && {
        fitsPublishedLimit: false, publishedMaxUSDC: "0.20", source: "https://agentpay.x402jp.com/",
        note: "Above the hosted per-payment limit. Stop if this is the chosen wallet. Never split a purchase to bypass a limit.",
      }),
      probe: { tool: "check_seller", arguments: { url: result.purchaseUrl, method: "GET" } } },
    mcpX402: { server: origin + "/mcp/x402", tool: "japan_finance_buy",
      arguments: { product: args.product, purchaseUrl: result.purchaseUrl, amountAtomic: amount } },
    agentCash: { tool: "fetch", arguments: { url: result.purchaseUrl, method: "GET",
      paymentProtocol: "x402", paymentNetwork: "base", maxAmount: Number(amount) / 1e6 } },
    recovery: args.product === monthly
      ? "Monthly snapshots have no stored receipt. Check the original transaction if delivery is uncertain. Never authorize a second payment automatically."
      : "On an uncertain result, check for settlement before retrying. Reuse only the identical signed request.",
  };
  return { ...result, walletOptions, releasePrice: { amount: body.price.amount, network, currency: "USDC" },
    unsigned: true, paymentMade: false, method: "GET", x402Version: 2, scheme: "exact", atomicAmount: amount, asset: usdc, payTo: seller };
}

// The optional summary is for research agents with no checkout capability.
// Project typed fields after full verification. Do not copy free text, URLs,
// commands, questions, wallet actions or externally supplied instructions.
function summaryFor(action, args, data) {
  const summary = { summaryOnly: true, paymentMade: false };
  if (action === "watchlist" || action === "screen") {
    const plan = action === "watchlist" ? data : data.plan;
    if (action === "screen") {
      const { screen, kind, periodStart, periodEnd, considered, evaluated, matched, matchedCodes, excluded } = data;
      Object.assign(summary, { screen, kind, periodStart, periodEnd, metrics: data.metrics, considered, evaluated, matched, matchedCodes, excluded });
      const figures = data.singleFigures;
      // Keep one-figure prices separate from the optional full-report total.
      // Only copy validated codes and one common price, never a checkout URL.
      if (figures.length && figures.every(x => x.releasePrice.amount === figures[0].releasePrice.amount)) {
        summary.singleFigure = { product: ir, metric: screen.includes("-net-income-") ? "net_income" : "operating_income",
          eligibleCodes: figures.map(x => x.arguments.code), unitPriceUSDC: figures[0].releasePrice.amount };
      }
    }
    if (!plan) return { ...summary, comparison: null };
    // Only use locally validated comparison terms. Preserve combinedReleaseId
    // for existing callers. Neither selection includes a checkout action.
    if (data.combinedQuote) {
      const { arguments: selection, payments, totalUSDC, operatingMarginComparison, netIncomeComparison } = data.combinedQuote;
      summary.combinedReleaseId = selection.releaseId;
      summary.combined = { product: filing, codes: selection.codes, kind: selection.kind, payments, totalUSDC,
        ...(operatingMarginComparison && { operatingMarginComparison }),
        ...(netIncomeComparison && { netIncomeComparison }) };
    }
    const byCode = new Map(data.singleFigures.map(figure => [figure.arguments.code, figure]));
    return { ...summary, complete: plan.complete, unavailableCodes: plan.unavailableCodes,
      sameReportingPeriod: plan.sameReportingPeriod, commonMetrics: plan.commonMetrics,
      totalUSDC: plan.totalUSDC, network, entries: plan.entries.map(item => {
        const { code, kind, periodStart, periodEnd, asOf, docId, comparison, availableMetrics, releaseId } = item;
        const aliases = issuerAliases.get(code);
        const figure = byCode.get(code);
        const supported = figure && figure.arguments.docId === docId && figure.arguments.period === periodEnd.slice(0, 7);
        return { code, ...companyFields(code), ...(aliases && { aliases: [...aliases] }), kind, periodStart, periodEnd, asOf, docId, comparison,
          availableMetrics, releaseId, ...(supported && { singleFigure: {
            product: ir, metrics: figure.metrics, unitPriceUSDC: figure.releasePrice.amount,
          } }) };
      }) };
  }
  const { product, code, series, date, days, docId, codes, kind } = args;
  const context = { product, code, series, date, days, docId, codes, kind };
  if (action === "sample") return { ...summary, product, exampleOnly: true, historical: data.historical,
    releasePrice: { amount: data.releasePrice.amount, currency: "USDC", network } };
  if (action === "status" && product === ir && args.question === undefined) return { ...summary, ...data };
  const available = Boolean(data.purchaseUrl);
  const release = validRelease(product, data.releaseId) ? { releaseId: data.releaseId } : {};
  if (action === "status" && !available) return { ...summary, ...context, available };
  const price = { amount: data.releasePrice.amount, currency: "USDC", network };
  const result = { ...summary, ...context, ...release, available, releasePrice: price };
  Object.assign(result, marketDetails(product, data));
  if (otherReleases.includes(product)) Object.assign(result, releaseDetails(args, data));
  if (product === filing && data.mode === "combined") {
    const { codes, mode, filings, periodStart, periodEnd, commonMetrics, payments, quantity } = data;
    Object.assign(result, { codes, mode, filings, periodStart, periodEnd, commonMetrics, payments, quantity });
    if (data.operatingMarginComparison) result.operatingMarginComparison = data.operatingMarginComparison;
    if (data.netIncomeComparison) result.netIncomeComparison = data.netIncomeComparison;
  }
  if (product === ir) {
    check(data.code === code && reportDay(data.periodEnd) && data.period === data.periodEnd.slice(0, 7)
      && (!args.period || args.period === "latest" || data.period === args.period));
    if (action === "status") Object.assign(result, companyFields(code));
    Object.assign(result, { period: data.period, periodEnd: data.periodEnd });
    if (data.metric) Object.assign(result, { metric: data.metric, page: data.page });
    if (data.quarterBasis) Object.assign(result, { periodStart: data.periodStart, quarterBasis: data.quarterBasis });
  }
  if (product === ir && data.source === "issuer_pdf") {
    const fact = data.availableFacts[0];
    Object.assign(result, { source: "issuer_pdf", coverage: "pilot_catalog", metric: fact.metric, page: fact.page,
      periodStart: data.periodStart, publishedOn: data.asOf });
  }
  if (product === ir && data.source === "EDINET") {
    Object.assign(result, { source: "EDINET", coverage: "pilot_catalog", docId: data.docId });
    if (asksForNetIncome(args.question)) Object.assign(result, { metric: "net_income", periodStart: data.periodStart });
  }
  if (action === "quote") {
    Object.assign(result, { unsigned: true, atomicAmount: data.atomicAmount, asset: usdc, payTo: seller });
    if (data.priceTrial) result.priceTrial = {
      endsAt: new Date(data.priceTrial.endsAt).toISOString(), regularPriceUSDC: data.priceTrial.regularPriceUSDC };
  }
  return result;
}

export const versions = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const failure = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });

// Keep the legacy handshake independent of stateless per-request discovery.
export const modernVersion = "2026-07-28";
export const httpVersions = [modernVersion, ...versions.slice(0, 3)];
export const versionField = "io.modelcontextprotocol/protocolVersion";
const readInfo = { name: "japan-finance-mcp", title: "Japan Financial Watch", version: "1.28.1" };
const readInstructions = "Read-only Japan financial data. Choose sample for examples, status for one release, watchlist for known issuers or screen for filter matches. Use quote for unsigned terms. Never provide credentials or payment signatures.";

export function withDiscovery(handler, serverInfo, instructions, { http = true, checkout = false } = {}) {
  const supported = http ? httpVersions : [modernVersion, ...versions];
  return async message => {
    if (!isObject(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
      return failure(null, -32600, "Invalid request");
    }
    const { id, method, params = {} } = message;
    if (id === undefined) return; // Notifications never execute tools.
    if (typeof id !== "string" && !Number.isSafeInteger(id)) return failure(null, -32600, "Invalid id");
    if (!isObject(params) || (params._meta !== undefined && !isObject(params._meta))) {
      return failure(id, -32602, "Expected object parameters");
    }
    const meta = params._meta ?? {};
    const paid = params.name === "japan_finance_buy" || params.name === "japan_finance_buy_earnings";
    if (meta["x402/payment"] !== undefined && !(checkout && method === "tools/call" && paid)) {
      return failure(id, -32602, "Unexpected payment on a free request");
    }
    const requested = meta[versionField];
    if (requested === undefined && method !== "server/discover") return handler({ id, method, params }, false);
    if (typeof requested !== "string") return failure(id, -32602, "Missing protocol version metadata");
    if (requested !== modernVersion) {
      if (supported.includes(requested)) return failure(id, -32602, "Use initialize for legacy versions");
      return { jsonrpc: "2.0", id, error: { code: -32022, message: "Unsupported protocol version",
        data: { supported, requested } } };
    }
    if (!isObject(meta["io.modelcontextprotocol/clientCapabilities"])) {
      return failure(id, -32602, "Missing client capabilities");
    }
    if (method === "initialize" || method === "ping") return failure(id, -32601, "Use server/discover");
    const reply = method === "server/discover"
      ? { jsonrpc: "2.0", id, result: { supportedVersions: supported,
        capabilities: { tools: {}, ...(!checkout && { resources: {}, prompts: {} }) }, instructions } }
      : await handler({ id, method, params }, true);
    if (!reply?.result) return reply;
    const cache = ["tools/list", "server/discover", "resources/list", "resources/templates/list", "prompts/list"].includes(method)
      ? { ttlMs: 300000, cacheScope: "public" } : {};
    const result = { ...reply.result, ...cache, resultType: "complete",
      _meta: { ...reply.result._meta, "io.modelcontextprotocol/serverInfo": serverInfo } };
    return { ...reply, result };
  };
}

// Only suggest a locally defined, read-only example. It is never executed here.
function inputFailure(id, spec, args, message) {
  const { required, examples } = spec.inputSchema;
  const example = examples.find(item => item.product === args?.product) ?? examples[0];
  const data = {
    tool: spec.name, required, exampleOnly: true, paymentMade: false,
    example: { ...example, summaryOnly: true },
  };
  return { jsonrpc: "2.0", id, error: { code: -32602, message, data } };
}

export function createSession(request = fetch, { stateless = false } = {}) {
  let ready = stateless;
  return withDiscovery(async function handle({ id, method, params }, modern) {
    const reply = result => ({ jsonrpc: "2.0", id, result });
    if (method === "initialize") {
      if (typeof params.protocolVersion !== "string") return failure(id, -32602, "Missing protocolVersion");
      ready = true;
      return reply({
        protocolVersion: (stateless ? httpVersions.slice(1) : versions).includes(params.protocolVersion) ? params.protocolVersion : versions[0],
        capabilities: { tools: { listChanged: false }, resources: { listChanged: false, subscribe: false }, prompts: { listChanged: false } },
        serverInfo: readInfo, instructions: readInstructions,
      });
    }
    if (method === "ping") return reply({});
    if (!ready && !modern) return failure(id, -32002, "Initialize first");
    if (["resources/list", "resources/templates/list", "prompts/list"].includes(method)) {
      if (params.cursor !== undefined) return failure(id, -32602, "No further pages");
      if (method === "prompts/list") return reply({ prompts: researchPrompts });
      return reply(method === "resources/list" ? { resources: [companyResource] } : { resourceTemplates: [] });
    }
    if (method === "resources/read") {
      if (typeof params.uri !== "string") return failure(id, -32602, "Expected a resource URI");
      if (params.uri !== companyResource.uri) return failure(id, modern ? -32602 : -32002, "Resource not found");
      return reply({ contents: [{ uri: companyResource.uri, mimeType: companyResource.mimeType, text: companyDirectory }] });
    }
    if (method === "prompts/get") {
      const text = researchPrompt(params.name, params.arguments === undefined ? {} : params.arguments);
      if (!text) return failure(id, -32602, "Use a listed prompt and its exact arguments");
      return reply({ messages: [{ role: "user", content: { type: "text", text } }] });
    }
    if (method === "tools/list") return reply({ tools });
    if (method !== "tools/call") return failure(id, -32601, "Method not found");
    const spec = tools.find(tool => tool.name === params.name);
    if (!spec) return failure(id, -32602, "Expected a known tool with object arguments");
    if (!isObject(params.arguments)) return inputFailure(id, spec, null, "Expected an object of arguments.");
    try {
      const action = params.name.slice("japan_finance_".length);
      const { summaryOnly = false, metric, ...args } = params.arguments;
      validate("summaryOnly must be a boolean", typeof summaryOnly === "boolean");
      if (metric !== undefined) {
        validate("Select one supported earnings metric and code, without question.",
          (action === "status" || action === "quote") && args.product === ir && typeof args.code === "string"
          && !Object.hasOwn(args, "question") && fields.metric.enum.includes(metric));
        const term = metric === "net_income" ? "net income attributable to owners of the parent" : metric.replaceAll("_", " ");
        args.question = "How did consolidated " + term + " change year over year?";
      }
      if (args.code !== undefined && [ir, filing, guidance].includes(args.product)) {
        args.code = researchIssuer(args.code);
      }
      if (Array.isArray(args.codes) && (action === "watchlist" || action === "screen" || args.product === announcements ||
          (action === "quote" && args.product === filing))) {
        args.codes = args.codes.map(researchIssuer);
      }
      const data = await lookup(action, args, request, metric);
      if (summaryOnly) {
        const details = summaryFor(action, args, data);
        return reply({ content: [{ type: "text", text: JSON.stringify(details) }], structuredContent: details });
      }
      // Existing buyers save the unmodified watchlist plan as a quote file.
      if (params.name === "japan_finance_watchlist") {
        const { singleFigures, combinedQuote, ...plan } = data;
        const content = [{ type: "text", text: JSON.stringify(plan) }];
        if (singleFigures.length) content.push({ type: "text", text: JSON.stringify({ singleFigures }) });
        if (combinedQuote) content.push({ type: "text", text: JSON.stringify({ combinedQuote }) });
        return reply({ content, structuredContent: plan });
      }
      return reply({ content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data });
    } catch (error) {
      if (error instanceof InputError) return inputFailure(id, spec, params.arguments, error.message);
      const text = error instanceof ServiceError ? error.message : "Could not verify the seller response. No payment was made.";
      return reply({ isError: true, content: [{ type: "text", text }] });
    }
  }, readInfo, readInstructions, { http: stateless });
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
