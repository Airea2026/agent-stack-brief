import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readZip } from "./zip.mjs";
import { kitFiles, isGeneratedKitFile } from "../src/kitfiles.mjs";
import { issueDate, salesOpen, whatsNew } from "../src/render.mjs";
import { storeCopy } from "../src/storecopy.mjs";

// Product truth checker — "multi-angle product review" as a command.
//
//   node scripts/check-product.mjs            local checks (artifacts, copy, cross-artifact invariants)
//   node scripts/check-product.mjs --live     also checks Pocketsflow (attached files, prices, copy) and npm
//   node scripts/check-product.mjs --json     machine-readable report
//
// Local checks need only the working tree (dist/ zips must be rebuilt first: npm run pack:all).
// Live checks need PF_API_KEY (or .workbuddy/pf_key.txt) and network. Exit code 1 on any FAIL.
// Every check id is stable so STATE / CI logs can be diffed between patrols.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// role -> file in dist/ that must be attached to that SKU on Pocketsflow
export const ROLE_ZIP = {
  primary: "agent-stack-brief-kit.zip",
  sample: "agent-stack-brief-sample.zip",
  archive: "agent-stack-brief-archive.zip",
  deploy_free: "agent-stack-deploy-starter.zip",
  deploy: "agent-stack-deploy-kit.zip",
};

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const json = (buf) => JSON.parse(buf.toString("utf8"));
const pick = (cfg, role) => (cfg.productLine || []).find((p) => p.role === role);

export function checkLocal({ rootDir = root, cfg } = {}) {
  const results = [];
  const add = (level, id, msg) => results.push({ level, id, msg });
  const dist = (f) => path.join(rootDir, "dist", f);
  const need = (f) => existsSync(dist(f));
  const read = (f) => readZip(dist(f));
  // Store host is derived from config.buyUrl (single source), never hardcoded here.
  const storeHost = new URL(cfg.buyUrl).host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const storeHrefRe = new RegExp(`href="https:\\/\\/${storeHost}[^"]*"`, "g");

  // --- artifacts exist -------------------------------------------------------
  for (const f of Object.values(ROLE_ZIP)) {
    if (need(f)) add("PASS", "zip.exists", `${f} (${readFileSync(dist(f)).length} bytes)`);
    else add("FAIL", "zip.exists", `${f} is missing — run: npm run pack:all`);
  }
  if (results.some((r) => r.level === "FAIL")) return results;

  const freeIds = cfg.deploy?.freeRecipeIds || [];
  const proIds = cfg.deploy?.proRecipeIds || [];
  const timing = cfg.deploy?.timing || null;
  const latest = json(readFileSync(path.join(rootDir, "out", "data", "latest.json")));
  const latestDate = issueDate(latest.generatedAt);
  const issueFiles = readdirSync(path.join(rootDir, "out", "data")).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n));

  // --- sample -----------------------------------------------------------------
  {
    const z = read(ROLE_ZIP.sample);
    const names = [...z.keys()];
    const ok = names.length === 3 && names.includes("agent-stack-brief-sample/README.md") && names.includes("agent-stack-brief-sample/sample/latest-issue.md") && names.includes("agent-stack-brief-sample/sample/latest-issue.json");
    if (!ok) add("FAIL", "sample.files", `expected README + sample/latest-issue.md/json, got: ${names.join(", ")}`);
    else add("PASS", "sample.files", "README + latest-issue.md/json");
    const packed = z.get("agent-stack-brief-sample/sample/latest-issue.json");
    if (packed && issueDate(json(packed).generatedAt) === latestDate) add("PASS", "sample.latest", `carries the current latest issue (${latestDate})`);
    else add("FAIL", "sample.latest", `bundled issue is stale — expected the ${latestDate} issue (site has ${latest.generatedAt})`);
    const readme = z.get("agent-stack-brief-sample/README.md")?.toString("utf8") || "";
    if (readme.includes(latestDate)) add("PASS", "sample.readme-date", `README names ${latestDate}`);
    else add("FAIL", "sample.readme-date", `README does not name the latest issue date ${latestDate}`);
  }

  // --- archive ----------------------------------------------------------------
  {
    const z = read(ROLE_ZIP.archive);
    const packedIssues = [...z.keys()].filter((n) => /^agent-stack-brief-archive\/data\/\d{4}-\d{2}-\d{2}\.json$/.test(n));
    if (packedIssues.length === issueFiles.length) add("PASS", "archive.count", `${packedIssues.length} issues == site (${issueFiles.length})`);
    else add("FAIL", "archive.count", `zip has ${packedIssues.length} issues, site has ${issueFiles.length}`);
    const readme = z.get("agent-stack-brief-archive/README.md")?.toString("utf8") || "";
    if (readme.includes(`(${issueFiles.length} issues)`) && readme.includes(latestDate)) add("PASS", "archive.readme", `README names (${issueFiles.length} issues) up to ${latestDate}`);
    else add("FAIL", "archive.readme", `README must state "(${issueFiles.length} issues)" and the date ${latestDate}`);
    const latestPacked = z.get("agent-stack-brief-archive/data/latest.json");
    if (latestPacked && issueDate(json(latestPacked).generatedAt) === latestDate) add("PASS", "archive.latest", `latest.json is the ${latestDate} issue`);
    else add("FAIL", "archive.latest", "archive latest.json is not the site's latest issue date");
  }

  // --- support kit: every file the repo says belongs in it, byte-identical ------
  {
    const z = read(ROLE_ZIP.primary);
    const expected = kitFiles(rootDir);
    const packed = new Map();
    for (const [n, buf] of z) packed.set(n.replace(/^agent-stack-brief-kit\//, ""), buf);
    const missing = expected.filter((f) => !packed.has(f));
    const extra = [...packed.keys()].filter((f) => !expected.includes(f));
    // Generated out/ pages carry live data the CI digest job refreshes on every push, so the
    // bundle only has to contain them (same set); every source file must be byte-identical.
    const generated = expected.filter(isGeneratedKitFile);
    const different = expected.filter((f) => !isGeneratedKitFile(f) && packed.has(f) && sha256(packed.get(f)) !== sha256(readFileSync(path.join(rootDir, f))));
    if (!missing.length && !extra.length && !different.length) add("PASS", "kit.snapshot", `all ${expected.length} repo files present — ${expected.length - generated.length} source files byte-identical, ${generated.length} generated out/ files present`);
    else add("FAIL", "kit.snapshot", `stale bundle: missing ${missing.length} [${missing.slice(0, 6).join(", ")}], different ${different.length} [${different.slice(0, 6).join(", ")}], extra ${extra.length} [${extra.slice(0, 4).join(", ")}]`);
  }

  // --- free starter & paid deploy kit: versions, boundaries, pins ---------------
  const recipePkgs = [];
  let starterVersion = null;
  {
    const z = read(ROLE_ZIP.deploy_free);
    const pkg = json(z.get("agent-stack-deploy-starter/package.json"));
    const verSrc = z.get("agent-stack-deploy-starter/src/version.mjs")?.toString("utf8") || "";
    starterVersion = pkg.version;
    if (verSrc.includes(`"${pkg.version}"`)) add("PASS", "starter.version", `package.json == src/version.mjs == ${pkg.version}`);
    else add("FAIL", "starter.version", `package.json ${pkg.version} != src/version.mjs (${verSrc.trim()})`);
    const ids = [...z.keys()].filter((n) => /^agent-stack-deploy-starter\/recipes\/.*\.json$/.test(n)).map((n) => n.split("/").pop().replace(/\.json$/, "")).sort();
    if (JSON.stringify(ids) === JSON.stringify([...freeIds].sort())) add("PASS", "starter.recipes", `${ids.length} recipes == config freeRecipeIds`);
    else add("FAIL", "starter.recipes", `zip has [${ids.join(", ")}], config freeRecipeIds is [${freeIds.join(", ")}]`);
    for (const n of z.keys()) if (/^agent-stack-deploy-starter\/recipes\/.*\.json$/.test(n)) {
      const r = json(z.get(n));
      recipePkgs.push({ tier: "free", id: r.id, spec: (r.args || []).find((a) => typeof a === "string" && !a.startsWith("-") && a.includes("@")) });
    }
  }
  {
    const z = read(ROLE_ZIP.deploy);
    const pkg = json(z.get("agent-stack-deploy-kit/package.json"));
    if (pkg.version === starterVersion) add("PASS", "kit.cli-version", `deploy kit CLI == starter CLI == ${pkg.version}`);
    else add("FAIL", "kit.cli-version", `deploy kit CLI ${pkg.version} != starter CLI ${starterVersion}`);
    const kv = z.get("agent-stack-deploy-kit/kit/VERSION")?.toString("utf8").trim();
    if (kv && kv === String(cfg.deploy?.kitVersion || "")) add("PASS", "kit.version", `kit/VERSION == config.deploy.kitVersion == ${kv}`);
    else add("FAIL", "kit.version", `kit/VERSION is "${kv}", config.deploy.kitVersion is "${cfg.deploy?.kitVersion}"`);
    const pf = json(z.get("agent-stack-deploy-kit/preflight.json"));
    const pfPro = Object.entries(pf.packages).filter(([, v]) => v.tier === "pro").map(([k]) => k).sort();
    const pfFree = Object.entries(pf.packages).filter(([, v]) => v.tier === "free").map(([k]) => k).sort();
    if (JSON.stringify(pfPro) === JSON.stringify([...proIds].sort())) add("PASS", "kit.preflight-pro", `preflight.json pro recipes == config (${pfPro.length})`);
    else add("FAIL", "kit.preflight-pro", `preflight.json pro [${pfPro.join(", ")}] != config [${proIds.join(", ")}]`);
    if (JSON.stringify(pfFree) === JSON.stringify([...freeIds].sort())) add("PASS", "kit.preflight-free", `preflight.json free recipes == config (${pfFree.length})`);
    else add("FAIL", "kit.preflight-free", `preflight.json free [${pfFree.join(", ")}] != config [${freeIds.join(", ")}]`);
    for (const f of ["kit/SOLUTIONS.md", "kit/scripts/preflight.mjs", "kit/scripts/up.mjs", "kit/scripts/fix.mjs", "kit/CREDITS-KIT.md"]) {
      if (z.has(`agent-stack-deploy-kit/${f}`)) add("PASS", "kit.files", f);
      else add("FAIL", "kit.files", `missing ${f}`);
    }
    for (const n of z.keys()) if (/^agent-stack-deploy-kit\/kit\/recipes\/.*\.json$/.test(n)) {
      const r = json(z.get(n));
      recipePkgs.push({ tier: "pro", id: r.id, spec: (r.args || []).find((a) => typeof a === "string" && !a.startsWith("-") && a.includes("@")) });
    }
    const deprecated = ["@modelcontextprotocol/server-github", "@modelcontextprotocol/server-postgres", "@modelcontextprotocol/server-slack", "@modelcontextprotocol/server-brave-search"];
    const recipeSpecs = [...z.keys()].filter((n) => /^agent-stack-deploy-kit\/kit\/recipes\/.*\.json$/.test(n)).map((n) => json(z.get(n)));
    const bad = recipeSpecs.filter((r) => (r.args || []).some((a) => deprecated.some((d) => String(a).startsWith(d)))).map((r) => r.id);
    if (!bad.length) add("PASS", "kit.no-deprecated", `no integration recipe uses an archived upstream package (${recipeSpecs.length} recipes checked)`);
    else add("FAIL", "kit.no-deprecated", `integration recipes still using deprecated packages: ${bad.join(", ")}`);
    const credits = z.get("agent-stack-deploy-kit/kit/CREDITS-KIT.md")?.toString("utf8") || "";
    const missingCredit = recipeSpecs.filter((r) => {
      const spec = (r.args || []).find((a) => typeof a === "string" && !a.startsWith("-") && a.includes("@"));
      return !spec || !credits.includes(spec) || !credits.includes(r.credit?.repo || "");
    }).map((r) => r.id);
    if (!missingCredit.length) add("PASS", "kit.credits", `CREDITS-KIT.md names the package and upstream repo of all ${recipeSpecs.length} integration recipes`);
    else add("FAIL", "kit.credits", `CREDITS-KIT.md is missing the package or upstream repo of: ${missingCredit.join(", ")}`);
    // Measured onboarding time: the kit README must carry the same cold/warm pairs as config
    // (config.json → deploy.timing is the single source; the site page is rendered from it).
    const kitReadme = z.get("agent-stack-deploy-kit/kit/README.md")?.toString("utf8") || "";
    if (timing && Array.isArray(timing.modes) && timing.modes.length) {
      const drift = timing.modes.filter((m) => !kitReadme.includes(`| ${m.cold}s | ${m.warm}s |`)).map((m) => m.key);
      const noRerun = !kitReadme.includes("npm run time:onboarding");
      const fail = timing.failureCheck;
      const noFailure = fail && !kitReadme.includes(`${fail.seconds}s`);
      if (!drift.length && !noRerun && !noFailure) add("PASS", "kit.timing", `kit README carries all ${timing.modes.length} measured cold/warm pairs from config, the rerun command and the failure-path number`);
      else add("FAIL", "kit.timing", `kit README is out of sync with config.deploy.timing (rows: ${drift.join(", ") || "ok"}; rerun command: ${noRerun ? "missing" : "ok"}; failure path: ${noFailure ? "missing" : "ok"})`);
    } else add("FAIL", "kit.timing", "config.deploy.timing.modes is missing — the measured onboarding numbers need a single source");
  }

  // --- version records: every shipped bundle says what changed in its version ----
  {
    const kv = String(cfg.deploy?.kitVersion || "");
    const product = readFileSync(path.join(rootDir, "CHANGELOG.md"), "utf8");
    if (product.includes(`## [${kv}]`)) add("PASS", "changelog.product", `CHANGELOG.md records v${kv}`);
    else add("FAIL", "changelog.product", `CHANGELOG.md has no "## [${kv}]" section`);
    const zs = read(ROLE_ZIP.deploy_free);
    const cli = zs.get("agent-stack-deploy-starter/CHANGELOG.md")?.toString("utf8") || "";
    if (cli.includes(`## [${starterVersion}]`)) add("PASS", "changelog.cli", `starter zip ships CHANGELOG.md with [${starterVersion}]`);
    else add("FAIL", "changelog.cli", `starter zip CHANGELOG.md missing or has no [${starterVersion}] section`);
    const zk = read(ROLE_ZIP.deploy);
    const kitCh = zk.get("agent-stack-deploy-kit/kit/CHANGELOG.md")?.toString("utf8") || "";
    const cliCh = zk.get("agent-stack-deploy-kit/CHANGELOG.md")?.toString("utf8") || "";
    if (kitCh.includes(`## [${kv}]`) && cliCh.includes(`## [${starterVersion}]`)) add("PASS", "changelog.kit", `deploy kit zip records kit [${kv}] and CLI [${starterVersion}]`);
    else add("FAIL", "changelog.kit", `deploy kit zip missing version records (kit=${kitCh.includes(`## [${kv}]`)}, cli=${cliCh.includes(`## [${starterVersion}]`)})`);
  }

  // --- every shipped recipe pins an explicit version -----------------------------
  {
    const bad = recipePkgs.filter((r) => !r.spec || !/@\d/.test(r.spec));
    const total = recipePkgs.length;
    if (total === freeIds.length + proIds.length && !bad.length) add("PASS", "recipes.pinned", `${total} recipes all pin an explicit package version`);
    else add("FAIL", "recipes.pinned", `${total} recipes found (expected ${freeIds.length + proIds.length}); unpinned: ${bad.map((b) => b.id).join(", ") || "none"}`);
  }

  // --- site copy vs config -------------------------------------------------------
  {
    const idx = readFileSync(path.join(rootDir, "out", "index.html"), "utf8");
    const dk = readFileSync(path.join(rootDir, "out", "deploy-kit.html"), "utf8");
    const kit = pick(cfg, "deploy");
    const label = `Deploy Kit: ${proIds.length} integration recipes + 3 scripts, $${kit.priceUsd}`;
    if (!salesOpen(cfg)) add("SKIP", "copy.cta-count", "sales paused — checkout CTA is intentionally not rendered");
    else if (idx.includes(label)) add("PASS", "copy.cta-count", `issue CTA labels the $${kit.priceUsd} kit with its own ${proIds.length} recipes`);
    else add("FAIL", "copy.cta-count", `issue CTA must contain "${label}"`);
    if (!/\b12 recipes/.test(idx)) add("PASS", "copy.no-summed-count", "issue page has no summed free+pro recipe label");
    else add("FAIL", "copy.no-summed-count", "issue page labels the kit with a summed recipe count");
    const missingIds = [...freeIds, ...proIds].filter((id) => !dk.includes(id));
    if (!missingIds.length) add("PASS", "copy.recipe-ids", `deploy-kit.html names all ${freeIds.length + proIds.length} recipes from config`);
    else add("FAIL", "copy.recipe-ids", `deploy-kit.html is missing recipe ids: ${missingIds.join(", ")}`);
    if (dk.includes(`${freeIds.length + proIds.length} recipes total`)) add("PASS", "copy.total", `deploy-kit.html states ${freeIds.length + proIds.length} recipes total`);
    else add("FAIL", "copy.total", `deploy-kit.html must state "${freeIds.length + proIds.length} recipes total"`);
    const deprecatedCopy = ["server-github", "server-postgres", "server-slack", "server-brave-search", "6 integration recipes"].filter((s) => dk.includes(s) || idx.includes(s));
    if (!deprecatedCopy.length) add("PASS", "copy.no-stale", "no deprecated package or old recipe count in the pages");
    else add("FAIL", "copy.no-stale", `stale copy on the pages: ${deprecatedCopy.join(", ")}`);
    if (timing?.modes?.length) {
      const missing = timing.modes.filter((m) => !dk.includes(`>${m.cold}s</td><td>${m.warm}s<`)).map((m) => m.key);
      const noCaveat = timing.caveat ? !dk.includes("What the stopwatch does not count") : false;
      const fail = timing.failureCheck;
      const noFail = fail && !(dk.includes(`${fail.seconds}s`) && dk.includes(`exit ${fail.exit}`));
      if (!missing.length && !noCaveat && !noFail) add("PASS", "copy.timing", `deploy-kit.html shows all ${timing.modes.length} measured cold/warm pairs from config, the failure path and the lower-bound caveat`);
      else add("FAIL", "copy.timing", `deploy-kit.html timing section out of sync with config (rows: ${missing.join(", ") || "ok"}; caveat: ${noCaveat ? "missing" : "ok"}; failure path: ${noFail ? "missing" : "ok"})`);
    }
    const badUtm = [];
    for (const [page, html] of [["index.html", idx], ["deploy-kit.html", dk]]) {
      for (const m of html.matchAll(storeHrefRe)) {
        const rawHref = m[0].slice('href="'.length, -1);
        const u = new URL(rawHref.replace(/&amp;/g, "&"));
        if (u.searchParams.get("utm_source") !== "site" || u.searchParams.get("utm_medium") !== "referral" || u.searchParams.get("utm_campaign") !== "agent-stack-brief") badUtm.push(`${page}: ${rawHref.slice(0, 90)}`);
      }
    }
    if (!badUtm.length) add("PASS", "copy.utm", "every store link on the two pages carries site/referral/agent-stack-brief UTM");
    else add("FAIL", "copy.utm", `store links missing neutral UTM: ${badUtm.slice(0, 3).join(" | ")}`);
    if (!salesOpen(cfg)) {
      const pages = ["index.html", "deploy-kit.html", "signals.html", "archive/index.html", "monthly/index.html", "updates.html"];
      const leaks = [];
      const noNotice = [];
      for (const p of pages) {
        const html = readFileSync(path.join(rootDir, "out", p), "utf8");
        if (!html.includes('class="paused"')) noNotice.push(p);
        const m = html.match(storeHrefRe);
        if (m) leaks.push(`${p}: ${m[0].slice(0, 50)}`);
      }
      if (!noNotice.length) add("PASS", "closed.notice", `${pages.length} pages carry the paused-sales notice`);
      else add("FAIL", "closed.notice", `paused store but no notice on: ${noNotice.join(", ")}`);
      if (!leaks.length) add("PASS", "closed.no-checkout", `paused store: none of the ${pages.length} pages links to checkout`);
      else add("FAIL", "closed.no-checkout", `paused store but pages still link to checkout: ${leaks.join(" | ")}`);
    }
  }

  // --- terms, store copy generator and the shipped kit README --------------------
  // config.terms is the single source for the refund window, the support window and the
  // support link; storeCopy() is the single source for the five Pocketsflow listings.
  const terms = cfg.terms || {};
  const updatesPath = path.join(rootDir, "updates.json");
  const updates = existsSync(updatesPath) ? json(readFileSync(updatesPath)) : { entries: [] };
  {
    const missing = [];
    if (!Number(terms.refundDays)) missing.push("config.terms.refundDays");
    if (!Number(terms.supportHours)) missing.push("config.terms.supportHours");
    if (!terms.refundText?.includes(`${terms.refundDays}-day`)) missing.push(`terms.refundText must state "${terms.refundDays}-day"`);
    if (!terms.supportText?.includes(`${terms.supportHours} hours`)) missing.push(`terms.supportText must state "${terms.supportHours} hours"`);
    if (!terms.supportUrl?.includes("github.com/Airea2026/agent-stack-brief/issues")) missing.push("terms.supportUrl");
    if (!missing.length) add("PASS", "copy.terms-config", `config.terms: ${terms.refundDays}-day refund, ${terms.supportHours}-hour first reply, support issue link`);
    else add("FAIL", "copy.terms-config", `config.terms is incomplete: ${missing.join("; ")}`);
  }
  {
    const dk = readFileSync(path.join(rootDir, "out", "deploy-kit.html"), "utf8");
    const wn = whatsNew(cfg, updates);
    const miss = [];
    if (!dk.includes(`${terms.refundDays}-day`)) miss.push(`${terms.refundDays}-day refund`);
    if (!dk.includes(`${terms.supportHours} hours`)) miss.push(`${terms.supportHours} hours support`);
    if (!dk.includes("github.com/Airea2026/agent-stack-brief/issues")) miss.push("support issue link");
    if (!wn) miss.push("a What's new entry for the shipped version in updates.json");
    else if (!dk.includes(`What's new in v${cfg.deploy.kitVersion}`) || !dk.includes(wn.summary)) miss.push(`What's new in v${cfg.deploy.kitVersion} block`);
    if (!miss.length) add("PASS", "copy.terms", `deploy-kit.html states the refund (${terms.refundDays}-day), support (${terms.supportHours}h + issue link) and What's new in v${cfg.deploy.kitVersion}`);
    else add("FAIL", "copy.terms", `deploy-kit.html is missing: ${miss.join(", ")}`);
  }
  {
    const copy = storeCopy(cfg, updates);
    const proIds = cfg.deploy?.proRecipeIds || [];
    const freeIds = cfg.deploy?.freeRecipeIds || [];
    const bad = [];
    const stale = ["6 integration recipes", "server-github", "server-postgres", "server-slack", "server-brave-search", "GITHUB_PERSONAL_ACCESS_TOKEN", "SLACK_BOT_TOKEN", "SLACK_TEAM_ID", "v0.4.", "kit v0.4"];
    for (const [role, c] of Object.entries(copy)) {
      const text = [c.subtitle, c.description, c.checkoutText, c.thankYouText].join("\n");
      for (const s of stale) if (text.includes(s)) bad.push(`${role}: stale "${s}"`);
      if (!text.includes("github.com/Airea2026/agent-stack-brief/issues")) bad.push(`${role}: support link missing`);
      if (!text.includes(`${terms.supportHours} hours`)) bad.push(`${role}: support window missing`);
    }
    for (const role of ["primary", "archive", "deploy"]) if (!copy[role].description.includes(`${terms.refundDays}-day`)) bad.push(`${role}: refund window missing`);
    if (!/^<p><strong>This is a tip, not a purchase\.<\/strong>/.test(copy.primary.description)) bad.push("primary: must open with 'This is a tip, not a purchase'");
    if (!copy.deploy.description.includes(`${proIds.length} integration recipes`) || !proIds.every((id) => copy.deploy.description.includes(id))) bad.push("deploy: integration recipe count/ids not from config");
    if (copy.deploy.description.includes(`${freeIds.length + proIds.length} integration recipes`)) bad.push("deploy: sums starter and integration recipes");
    if (!copy.deploy_free.description.includes(`${freeIds.length} starter recipes`)) bad.push("deploy_free: starter count missing");
    if (!copy.deploy.description.includes(`What's new in v${cfg.deploy.kitVersion}`)) bad.push("deploy: What's new block missing");
    if (!bad.length) add("PASS", "copy.store", `storeCopy(cfg, updates) produces all 5 listings with current terms, counts, ids and What's new; no stale package or count`);
    else add("FAIL", "copy.store", `generated store copy problems: ${bad.slice(0, 6).join("; ")}`);
  }
  {
    const z = read(ROLE_ZIP.deploy);
    const kitReadme = z.get("agent-stack-deploy-kit/kit/README.md")?.toString("utf8") || "";
    const miss = [];
    if (!kitReadme.includes(`${terms.refundDays}-day refund`)) miss.push(`${terms.refundDays}-day refund`);
    if (!kitReadme.includes(`${terms.supportHours} hours`)) miss.push(`${terms.supportHours} hours`);
    if (!kitReadme.includes("github.com/Airea2026/agent-stack-brief/issues")) miss.push("support issue link");
    if (!kitReadme.includes(`What's new in ${cfg.deploy.kitVersion}`)) miss.push(`What's new in ${cfg.deploy.kitVersion}`);
    if (!miss.length) add("PASS", "kit.terms", `kit README states the ${terms.refundDays}-day refund, ${terms.supportHours}-hour support, issue link and What's new in ${cfg.deploy.kitVersion}`);
    else add("FAIL", "kit.terms", `kit README is missing: ${miss.join(", ")}`);
    const sol = z.get("agent-stack-deploy-kit/kit/SOLUTIONS.md")?.toString("utf8") || "";
    if (sol.includes("Unauthorized: Invalid token") && sol.includes("fetch failed") && sol.includes("not reproduced")) add("PASS", "kit.error-strings", "SOLUTIONS.md quotes the reproduced firecrawl 401 and brave fetch failed strings and marks 402 as not reproduced");
    else add("FAIL", "kit.error-strings", "SOLUTIONS.md must quote the reproduced firecrawl/brave errors and mark unreproduced ones");
  }

  // --- config sanity -------------------------------------------------------------
  {
    const roles = (cfg.productLine || []).map((p) => p.role).join(",");
    if (roles === "primary,sample,archive,deploy_free,deploy") add("PASS", "config.skus", "5 SKUs: 3 paid + 2 free");
    else add("FAIL", "config.skus", `unexpected productLine roles: ${roles}`);
    const overlap = freeIds.filter((id) => proIds.includes(id));
    if (freeIds.length && proIds.length && !overlap.length) add("PASS", "config.boundary", `${freeIds.length} free + ${proIds.length} pro recipes, no overlap`);
    else add("FAIL", "config.boundary", `free/pro recipe ids overlap or are empty: ${overlap.join(", ")}`);
  }

  return results;
}

export async function checkLive({ rootDir = root, cfg, pfKey, fetchImpl = fetch } = {}) {
  const results = [];
  const add = (level, id, msg) => results.push({ level, id, msg });
  if (!pfKey) { add("SKIP", "live.key", "no Pocketsflow key (PF_API_KEY / .workbuddy/pf_key.txt) — live checks skipped"); return results; }

  const api = async (url, opts = {}) => {
    const r = await fetchImpl(url, { ...opts, headers: { Authorization: `Bearer ${pfKey}`, ...(opts.headers || {}) }, signal: AbortSignal.timeout(45000) });
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
    return r;
  };

  const plain = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
  const updatesLive = json(readFileSync(path.join(rootDir, "updates.json")));
  const generatedCopy = salesOpen(cfg) ? storeCopy(cfg, updatesLive) : null;

  // --- each SKU: price/name match config, attached file == local dist zip ---------
  for (const [role, zipName] of Object.entries(ROLE_ZIP)) {
    const sku = pick(cfg, role);
    try {
      const body = await (await api(`https://api.pocketsflow.com/products/${sku.id}`)).json();
      const p = body.product || body;
      if (!salesOpen(cfg)) {
        if (p.published === false) add("PASS", "live.paused", `${role}: unpublished in the store (not purchasable)`);
        else add("FAIL", "live.paused", `${role}: still published in the store while sales are closed`);
        continue;
      }
      const priceOk = Number(p.price) === Number(sku.priceUsd) && (sku.model !== "pwyw" || Number(p.minPrice) === Number(sku.priceUsd));
      if (priceOk) add("PASS", "live.price", `${role}: $${p.price}${sku.model === "pwyw" ? ` (min $${p.minPrice})` : ""}`);
      else add("FAIL", "live.price", `${role}: store price $${p.price} / min $${p.minPrice} != config $${sku.priceUsd}`);
      const pname = String(p.name || "");
      if (pname && pname === sku.name) add("PASS", "live.name", `${role}: ${pname}`);
      else add("FAIL", "live.name", `${role}: store name "${pname}" != config "${sku.name}"`);
      const fileUrl = typeof p.file === "string" ? p.file : p.file?.url;
      if (!fileUrl) { add("FAIL", "live.file", `${role}: no attached file on the product`); continue; }
      const local = readFileSync(path.join(rootDir, "dist", zipName));
      const remote = Buffer.from(await (await fetchImpl(fileUrl, { signal: AbortSignal.timeout(90000) })).arrayBuffer());
      if (sha256(remote) === sha256(local)) add("PASS", "live.file", `${role}: attached file sha256 == dist/${zipName}`);
      else add("FAIL", "live.file", `${role}: attached file (${remote.length} B) differs from dist/${zipName} (${local.length} B) — re-upload needed`);
      // Copy must not promise retired packages or old counts (checked on every text field).
      const text = [p.subtitle, p.description, p.checkoutText, p.thankYouText].map((x) => String(x || "")).join("\n");
      const stale = [];
      if (/\b6 integration recipes\b/.test(text)) stale.push("6 integration recipes");
      for (const dep of ["server-github", "server-postgres", "server-slack", "server-brave-search"]) if (text.includes(dep)) stale.push(dep);
      for (const env of ["GITHUB_PERSONAL_ACCESS_TOKEN", "SLACK_BOT_TOKEN", "SLACK_TEAM_ID"]) if (text.includes(env)) stale.push(env);
      if (!stale.length) add("PASS", "live.copy", `${role}: no retired package, env var or old count in the store copy`);
      else add("FAIL", "live.copy", `${role}: store copy still mentions ${stale.join(", ")}`);
      // The live listing must be the generated copy (src/storecopy.mjs from config + updates),
      // compared as plain text so HTML whitespace/formatting cannot hide a drift.
      if (generatedCopy) {
        const fields = ["subtitle", "description", "checkoutText", "thankYouText"];
        const diff = fields.filter((f) => plain(p[f]) !== plain(generatedCopy[role][f]));
        if (!diff.length) add("PASS", "live.copy-current", `${role}: listing matches the generated copy (config + updates, v${cfg.deploy.kitVersion})`);
        else add("FAIL", "live.copy-current", `${role}: live listing differs from src/storecopy.mjs in ${diff.join(", ")} — regenerate and upload the store copy`);
      }
    } catch (e) {
      add("FAIL", "live.product", `${role}: ${e.message}`);
    }
  }

  // --- store pages reachable ------------------------------------------------------
  for (const sku of cfg.productLine || []) {
    if (!salesOpen(cfg)) { add("SKIP", "live.url", `${sku.role}: sales paused — storefront intentionally unpublished`); continue; }
    try {
      const r = await fetchImpl(sku.url, { redirect: "follow", signal: AbortSignal.timeout(30000) });
      if (r.ok) add("PASS", "live.url", `${sku.role} page ${r.status}`);
      else add("FAIL", "live.url", `${sku.role} page ${r.status} (${sku.url})`);
    } catch (e) { add("FAIL", "live.url", `${sku.role} page error: ${e.message}`); }
  }

  // --- npm health of every shipped recipe package ---------------------------------
  const specs = new Map();
  for (const [zipName, prefix] of [[ROLE_ZIP.deploy_free, "agent-stack-deploy-starter"], [ROLE_ZIP.deploy, "agent-stack-deploy-kit"]]) {
    for (const [n, buf] of readZip(path.join(rootDir, "dist", zipName))) {
      if (!n.startsWith(`${prefix}/recipes/`) && !n.startsWith(`${prefix}/kit/recipes/`)) continue;
      const r = json(buf);
      const spec = (r.args || []).find((a) => typeof a === "string" && !a.startsWith("-") && a.includes("@"));
      if (spec) specs.set(`${r.id}`, { spec, node: r.node || null });
    }
  }
  for (const [id, { spec, node: recipeNode }] of specs) {
    const at = spec.lastIndexOf("@");
    const pkg = at > 0 ? spec.slice(0, at) : spec;
    const pin = at > 0 ? spec.slice(at + 1) : "";
    try {
      const j = await (await fetchImpl("https://registry.npmjs.org/" + encodeURIComponent(pkg), { signal: AbortSignal.timeout(30000) })).json();
      const latest = j["dist-tags"]?.latest;
      const v = j.versions?.[latest] || {};
      if (v.deprecated) { add("FAIL", "live.npm-deprecated", `${id}: ${pkg}@${latest} is deprecated — ${String(v.deprecated).slice(0, 80)}`); continue; }
      const declared = j.versions?.[pin]?.engines?.node || null;
      if ((declared || null) === (recipeNode || null)) add("PASS", "live.npm-engines", `${id}: recipe node "${recipeNode || "(none)"}" == npm engines "${declared || "(none)"}"`);
      else add("FAIL", "live.npm-engines", `${id}: recipe node "${recipeNode || ""}" != npm engines "${declared || ""}" for ${pkg}@${pin} — the declared runtime drifted`);
      if (latest === pin) add("PASS", "live.npm-pin", `${id}: ${pkg}@${pin} is latest and maintained`);
      else add("WARN", "live.npm-drift", `${id}: pinned ${pin}, latest ${latest} (maintained, newer available)`);
    } catch (e) { add("WARN", "live.npm", `${id}: registry lookup failed (${e.message})`); }
  }

  return results;
}

function report(results, { jsonMode = false } = {}) {
  const counts = { PASS: 0, WARN: 0, FAIL: 0, SKIP: 0 };
  for (const r of results) counts[r.level] = (counts[r.level] || 0) + 1;
  if (jsonMode) { console.log(JSON.stringify({ counts, results }, null, 2)); }
  else {
    for (const r of results) console.log(`${r.level.padEnd(4)} ${r.id.padEnd(24)} ${r.msg}`);
    console.log(`\n${counts.PASS} pass · ${counts.WARN} warn · ${counts.SKIP} skip · ${counts.FAIL} fail`);
  }
  return counts.FAIL ? 1 : 0;
}

async function main() {
  const args = process.argv.slice(2);
  const cfg = JSON.parse(readFileSync(path.join(root, "config.json"), "utf8"));
  const results = checkLocal({ rootDir: root, cfg });
  if (args.includes("--live")) {
    let key = process.env.PF_API_KEY || "";
    const keyFile = path.join(root, ".workbuddy", "pf_key.txt");
    if (!key && existsSync(keyFile)) key = readFileSync(keyFile, "utf8").trim();
    results.push(...(await checkLive({ rootDir: root, cfg, pfKey: key })));
  }
  process.exitCode = report(results, { jsonMode: args.includes("--json") });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
