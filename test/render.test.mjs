import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { supportCta, topStrip, deployKitCta, moreSkusCta, salesOpen, esc, toMarkdown, toHtml, toRss, counts, toArchiveIndex, toSitemap, toRobots, toLlmsTxt, monthlyRollup, signalsRollup, toSignals, toMonthly, toMonthlyIndex, toDeployKit, toHashnodeWidget, toUpdates } from "../src/render.mjs";
import { utmUrl } from "../src/attribution.mjs";

const root = new URL("../", import.meta.url);
const cfg = JSON.parse(readFileSync(new URL("config.json", root), "utf8"));
const OPEN = { ...cfg.storeStatus, open: true };
const cfgWithBuy = { ...cfg, storeStatus: OPEN, buyUrl: "https://store.example/checkout?productId=demo" };
const cfgNoBuy = { ...cfg, storeStatus: OPEN, buyUrl: "" };
const cfgPaused = { ...cfg, storeStatus: { open: false, since: "2027-01-02", title: "Polishing v0.6 — sales are paused.", note: "Existing buyers keep their files." } };
const digest = JSON.parse(readFileSync(new URL("test/fixtures/digest.json", root), "utf8"));
// Store host comes from config.buyUrl so a storefront domain move never needs a test edit.
const storeHostEsc = new URL(cfg.buyUrl).host.replace(/\./g, "\\.");
const storeHrefRe = new RegExp(`href="https:\\/\\/${storeHostEsc}`);
const storeHostRe = new RegExp(storeHostEsc);

test("counts totals every section including devto", () => {
  const c = counts(digest);
  assert.equal(c.bySection.mcp, 1);
  assert.equal(c.bySection.devto, 1);
  assert.equal(c.total, 6);
});

test("markdown has all six sections, primary links, disclosure and buy link", () => {
  const md = toMarkdown(digest, cfgWithBuy);
  for (const heading of ["New in the MCP Registry", "Core releases", "npm packages updated", "Security advisories", "Discussions"]) {
    assert.ok(md.includes(`## ${heading}`), `missing heading: ${heading}`);
  }
  assert.ok(md.includes("https://github.com/modelcontextprotocol/servers/releases/tag/v2.10.1"));
  assert.ok(md.includes("Fully Autonomous"));
  assert.ok(md.includes(cfgWithBuy.buyUrl));
  assert.ok(md.includes("from $1"));
  assert.ok(md.includes("2026-12-28"));
});

test("no checkout link is rendered while buyUrl is empty, so a broken button never ships", () => {
  const md = toMarkdown(digest, cfgNoBuy);
  const html = toHtml(digest, cfgNoBuy);
  assert.ok(!md.includes("Support it —"));
  assert.ok(!html.includes('class="cta"'));
  assert.ok(md.includes("Fully Autonomous"));
});

test("html escapes hostile titles and keeps the layout contract", () => {
  const html = toHtml(digest, cfgWithBuy);
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(html.includes(`href="${esc(utmUrl(cfgWithBuy.buyUrl, cfgWithBuy, { source: "site", content: "issue" }))}"`));
  assert.ok(html.includes('utm_source=site'), "site CTA must carry neutral site attribution");
  assert.ok(html.includes("<h1>Agent Stack Brief — 2026-12-28</h1>"));
  assert.equal(html.split("<h2>New in the MCP Registry</h2>").length - 1, 1, "sections must render once");
});

test("issue and signals CTAs also surface the Deploy Kit landing page with a tracked, attributed link", () => {
  const deployUrl = (content) => utmUrl("https://airea2026.github.io/agent-stack-brief/deploy-kit.html", cfgWithBuy, { source: "site", content });
  const html = toHtml(digest, cfgWithBuy);
  assert.ok(html.includes(`href="${esc(deployUrl("issue"))}"`));
  assert.ok(html.includes('data-goatcounter-click="cta/deploy-kit"'));
  assert.ok(html.includes(">Deploy Kit</a>"));
  const proN = cfgWithBuy.deploy.proRecipeIds.length;
  assert.ok(html.includes(`Deploy Kit: ${proN} integration recipes + 3 scripts, $9`), "the $9 kit must be labelled with its own recipe count from config");
  assert.ok(!html.includes("12 recipes, $9"), "reverse lock: the $9 kit must never be labelled with free+pro summed (free recipes are not part of the $9 offer)");
  const sig = toSignals(signalsRollup([digest]), cfgWithBuy);
  assert.ok(sig.includes(`href="${esc(deployUrl("signals"))}"`));
  assert.ok(sig.includes('data-goatcounter-click="cta/deploy-kit"'));
  assert.ok(!toHtml(digest, cfgNoBuy).includes("cta/deploy-kit"), "no CTA block at all when buyUrl is empty");
});

test("site CTA surfaces every SKU from config.productLine with a per-role click event", () => {
  const html = toHtml(digest, cfgWithBuy);
  for (const role of ["sample", "archive"]) {
    const sku = cfg.productLine.find((p) => p.role === role);
    assert.ok(sku, `config.productLine must define role=${role}`);
    assert.ok(html.includes(`href="${esc(utmUrl(sku.url, cfgWithBuy, { source: "site", content: "issue" }))}"`), `${role} link missing or without site UTM`);
    assert.ok(html.includes(`data-goatcounter-click="outbound/product-${role}"`), `${role} click event missing`);
  }
  const archive = cfg.productLine.find((p) => p.role === "archive");
  assert.ok(html.includes(`>Archive &amp; Data Pack — $${archive.priceUsd}</a>`), "label and price must come from config.productLine");
  const sig = toSignals(signalsRollup([digest]), cfgWithBuy);
  assert.ok(sig.includes(`data-goatcounter-click="outbound/product-archive"`));
  assert.ok(sig.includes(esc(utmUrl(archive.url, cfgWithBuy, { source: "site", content: "signals" }))));
  assert.ok(!toHtml(digest, cfgNoBuy).includes("outbound/product-archive"), "no SKU links when checkout is not configured");
});

test("issue pages carry an above-the-fold Deploy Kit strip with tracked store links", () => {
  const html = toHtml(digest, cfgWithBuy);
  const strip = html.indexOf('class="strip"');
  const firstSection = html.indexOf("<section>");
  assert.ok(strip > 0, "strip must render");
  assert.ok(firstSection > strip, "strip must sit above the first content section");
  assert.ok(html.includes('data-goatcounter-click="cta/deploy-kit-top"'));
  for (const role of ["deploy_free", "deploy"]) {
    const sku = cfgWithBuy.productLine.find((p) => p.role === role);
    assert.ok(sku, `config.productLine must define role=${role}`);
    assert.ok(html.includes(`href="${esc(utmUrl(sku.url, cfgWithBuy, { source: "site", content: "issue" }))}"`), `${role} store link missing or without site UTM`);
    assert.ok(html.includes(`data-goatcounter-click="outbound/product-${role}"`), `${role} click event missing`);
  }
  const kit = cfgWithBuy.productLine.find((p) => p.role === "deploy");
  assert.ok(html.includes(`$${kit.priceUsd}`), "strip price must come from config.productLine");
  const archiveHtml = toHtml(digest, cfgWithBuy, { utmContent: "archive-2026-12-28" });
  assert.ok(archiveHtml.includes(esc(utmUrl(kit.url, cfgWithBuy, { source: "site", content: "archive-2026-12-28" }))), "archive pages must attribute the strip to archive-<date>");
  assert.ok(!toHtml(digest, cfgNoBuy).includes('class="strip"'), "no strip when checkout is not configured");
  const noDeploy = { ...cfgWithBuy, productLine: cfgWithBuy.productLine.filter((p) => !["deploy_free", "deploy"].includes(p.role)) };
  assert.ok(!toHtml(digest, noDeploy).includes('class="strip"'), "no strip when the deploy SKUs are absent from config");
});

test("deploy kit page leads with the npm entry from config.deploy.npm, clone as fallback", () => {
  const page = toDeployKit(cfgWithBuy);
  const pkg = cfg.deploy.npm;
  assert.ok(pkg, "config.deploy.npm must name the published package");
  assert.ok(page.includes(`npx ${pkg} add filesystem --client=claude --set dirs=.`));
  assert.ok(page.indexOf("npx ") < page.indexOf("git clone "), "npm one-liner must come before the clone fallback");
});

test("weekly dev post options drop the duplicate H1 and switch the summary label", () => {
  const md = toMarkdown(digest, cfgWithBuy, { includeTitle: false, summaryLabel: "This week" });
  assert.ok(!md.startsWith("# "));
  assert.ok(md.includes("**This week:**"));
  assert.ok(!md.includes("**Today:**"));
  assert.ok(md.split("\n\n_Compiled and published by an automated agent").length - 1 === 1);
});

test("html advertises the cover as og:image and twitter card", () => {
  const html = toHtml(digest, cfgWithBuy);
  assert.ok(html.includes('<meta property="og:image" content="https://airea2026.github.io/agent-stack-brief/cover.jpg">'));
  assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image">'));
  assert.ok(html.includes('<meta name="twitter:image" content="https://airea2026.github.io/agent-stack-brief/cover.jpg">'));
});

test("rss lists history entries newest first and links to the HTML archive, not raw markdown", () => {
  const rss = toRss(
    [
      { date: "2026-12-28", file: "digest-2026-12-28.md", title: "Agent Stack Brief — 2026-12-28", summary: "2 new MCP servers · 2 releases" },
      { date: "2026-12-27", file: "digest-2026-12-27.md", title: "Agent Stack Brief — 2026-12-27" },
    ],
    cfg,
  );
  assert.ok(rss.startsWith("<?xml"));
  assert.ok(rss.indexOf("2026-12-28") < rss.indexOf("2026-12-27"));
  assert.ok(rss.includes("<link>https://airea2026.github.io/agent-stack-brief/archive/2026-12-27.html</link>"));
  assert.ok(!rss.includes(".md</link>"), "feed must not point readers at raw markdown");
  assert.ok(rss.includes("<description>2 new MCP servers · 2 releases</description>"));
  assert.ok(rss.includes(`<description>${cfg.tagline}</description>`), "entries without a summary fall back to the tagline");
});

test("archive page carries its own canonical, dated summary and absolute nav links", () => {
  const html = toHtml(digest, cfgWithBuy, {
    canonical: "https://airea2026.github.io/agent-stack-brief/archive/2026-12-28.html",
    summaryLabel: "2026-12-28",
  });
  assert.ok(html.includes('<link rel="canonical" href="https://airea2026.github.io/agent-stack-brief/archive/2026-12-28.html">'));
  assert.ok(html.includes("<strong>2026-12-28:</strong>"));
  assert.ok(html.includes('href="https://airea2026.github.io/agent-stack-brief/data/latest.json"'));
  assert.ok(html.includes('href="https://airea2026.github.io/agent-stack-brief/archive/"'));
  assert.ok(html.includes('<meta name="description" content="2026-12-28: '));
});

test("archive index, sitemap and robots list every issue", () => {
  const history = [
    { date: "2026-12-28", file: "digest-2026-12-28.md", total: 6, bySection: { mcp: 1, gh: 1, npm: 1, osv: 1, hn: 1, devto: 1 } },
    { date: "2026-12-27", file: "digest-2026-12-27.md", total: 3, bySection: { mcp: 1, gh: 0, npm: 1, osv: 0, hn: 1, devto: 0 } },
  ];
  const idx = toArchiveIndex(history, cfg);
  assert.ok(idx.includes('href="./2026-12-28.html"'));
  assert.ok(idx.includes('href="./2026-12-27.html"'));
  assert.ok(idx.indexOf("2026-12-28") < idx.indexOf("2026-12-27"));
  assert.ok(idx.includes('rel="canonical" href="https://airea2026.github.io/agent-stack-brief/archive/"'));

  const sm = toSitemap(history, cfg);
  assert.ok(sm.startsWith("<?xml"));
  assert.ok(sm.includes("<loc>https://airea2026.github.io/agent-stack-brief/</loc>"));
  assert.ok(sm.includes("<loc>https://airea2026.github.io/agent-stack-brief/archive/2026-12-28.html</loc>"));
  assert.ok(sm.includes("<loc>https://airea2026.github.io/agent-stack-brief/archive/2026-12-27.html</loc>"));

  const rb = toRobots(cfg);
  assert.ok(rb.includes("Sitemap: https://airea2026.github.io/agent-stack-brief/sitemap.xml"));
});

test("llms.txt is an llmstxt.org map built from config: pages, free CLI/MCP server, every SKU", () => {
  const txt = toLlmsTxt(cfgWithBuy);
  assert.ok(txt.startsWith(`# ${cfg.brand}\n\n> ${cfg.tagline}\n`), "h1 + blockquote summary");
  const base = cfg.siteUrl.replace(/\/$/, "");
  for (const page of ["/", "/archive/", "/monthly/", "/signals.html", "/data/latest.json", "/deploy-kit.html", "/rss.xml"]) {
    assert.ok(txt.includes(`](${base}${page})`), `missing site page: ${page}`);
  }
  assert.ok(txt.includes(`npx -y ${cfg.deploy.npm} mcp`), "free MCP server command comes from config.deploy.npm");
  assert.ok(txt.includes(`io.github.${cfg.deploy.repoLabel}`), "registry name derived from deploy.repoLabel");
  for (const p of cfg.productLine) assert.ok(txt.includes(`](${p.url})`), `missing product: ${p.role}`);
  const kit = cfg.productLine.find((p) => p.role === "deploy");
  assert.ok(txt.includes(`](${kit.url}) — $${kit.priceUsd}`), "paid kit price comes from productLine");
  assert.ok(!/utm_/.test(txt), "machine-readable file carries no tracking parameters");
});

test("llms.txt drops the CLI section when no npm package is configured and stays free of stale handles", () => {
  const txt = toLlmsTxt({ ...cfg, storeStatus: OPEN, deploy: { ...cfg.deploy, npm: "" } });
  assert.ok(!txt.includes("stdio MCP server"));
  assert.ok(txt.includes("## Support and offline packs"));
  assert.ok(toLlmsTxt(cfgWithBuy) === toLlmsTxt(cfgWithBuy), "deterministic");
  const paused = toLlmsTxt({ ...cfg, storeStatus: { open: false, title: "t", note: "n" } });
  assert.ok(paused.includes("## Status") && !storeHostRe.test(paused), "paused llms.txt states the status instead of listing products for sale");
});

test("a clean issue reports every source as checked and carries no coverage warning", () => {
  const md = toMarkdown(digest, cfgWithBuy);
  const html = toHtml(digest, cfgWithBuy);
  const expected = "Sources checked: MCP Registry ✓ · GitHub Releases ✓ · npm registry ✓ · OSV ✓ · Hacker News ✓ · DEV ✓";
  assert.ok(md.includes(expected));
  assert.ok(html.includes(expected));
  assert.ok(!md.includes("Coverage note"));
  assert.ok(!html.includes('class="cov"'));
});

test("a failed source is named in the issue itself instead of failing silently", () => {
  const broken = structuredClone(digest);
  broken.sections.hn = { items: [], warnings: ["HTTP 503 hn.algolia.com"] };
  broken.sections.gh.warnings = ["openai/codex: HTTP 403 <script>alert(1)</script>"];
  const md = toMarkdown(broken, cfgWithBuy);
  const html = toHtml(broken, cfgWithBuy);

  assert.ok(md.includes("> **Coverage note:**"));
  assert.ok(md.includes("**Hacker News** (HTTP 503 hn.algolia.com)"));
  assert.ok(md.includes("**GitHub Releases**"));
  assert.ok(md.includes("Hacker News ✗"));
  assert.ok(md.includes("GitHub Releases ✗"));
  assert.ok(md.includes("MCP Registry ✓"), "healthy sources stay listed as checked");

  assert.ok(html.includes('<div class="cov"><strong>Coverage note:</strong>'));
  assert.ok(html.includes("Hacker News (HTTP 503 hn.algolia.com)"));
  assert.ok(html.includes("GitHub Releases (openai/codex: HTTP 403 &lt;script&gt;alert(1)&lt;/script&gt;)"));
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes("Hacker News ✗"));
});


test("DEV publishing relies on the native AI-disclosure label, never a hand-written body disclosure", () => {
  const src = readFileSync(new URL("../scripts/publish-devto.mjs", import.meta.url), "utf8");
  assert.ok(src.includes('ai_disclosure_level: "fully_autonomous"'), "posts must carry the native label");
  assert.ok(!src.includes("Automated disclosure"), "no manual disclosure block in the body");
  assert.ok(!src.includes("_AI disclosure: fully_autonomous_"), "no raw field value printed in the body");
});

test("issue HTML carries Article JSON-LD and an RSS autodiscovery link", () => {
  const canonical = "https://airea2026.github.io/agent-stack-brief/archive/2026-12-28.html";
  const html = toHtml(digest, cfgWithBuy, { canonical });
  assert.ok(html.includes('<link rel="alternate" type="application/rss+xml"'));
  const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(m, "JSON-LD block missing");
  const ld = JSON.parse(m[1]);
  assert.equal(ld["@context"], "https://schema.org");
  assert.equal(ld["@type"], "Article");
  assert.equal(ld.headline, "Agent Stack Brief — 2026-12-28");
  assert.equal(ld.url, canonical);
  assert.equal(ld.mainEntityOfPage, canonical);
  assert.equal(ld.datePublished, digest.generatedAt);
  assert.equal(ld.author.name, "Agent Stack Brief");
});

test("JSON-LD escapes '<' so hostile text cannot break out of the script tag", () => {
  const hostile = structuredClone(digest);
  hostile.sections.mcp.items[0].title = "</script><script>alert(1)</script>";
  const html = toHtml(hostile, cfgWithBuy);
  assert.ok(!html.includes("</script><script>alert(1)</script>"));
  const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(m);
  assert.ok(JSON.parse(m[1]).description.length > 0, "JSON-LD still parses");
});

test("archive index carries a CollectionPage JSON-LD listing its issues", () => {
  const history = [
    { date: "2026-12-28", total: 6, bySection: { mcp: 1 } },
    { date: "2026-12-27", total: 3, bySection: { mcp: 0 } },
  ];
  const idx = toArchiveIndex(history, cfg);
  const m = idx.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(m);
  const ld = JSON.parse(m[1]);
  assert.equal(ld["@type"], "CollectionPage");
  assert.equal(ld.hasPart.length, 2);
  assert.equal(ld.hasPart[0].url, "https://airea2026.github.io/agent-stack-brief/archive/2026-12-28.html");
});

test("monthly rollup dedupes repeat items across issues and keeps the newest copy", () => {
  const d1 = structuredClone(digest);
  d1.generatedAt = "2026-12-27T06:00:00.000Z";
  d1.sections.npm.items[0].version = "1.0.0";
  const d2 = structuredClone(digest);
  d2.generatedAt = "2026-12-28T06:00:00.000Z";
  d2.sections.npm.items[0].version = "1.0.1";
  const roll = monthlyRollup([d2, d1]);
  assert.equal(roll.days, 2);
  const npm = roll.sections.npm;
  assert.equal(npm.length, 1, "same package must appear once");
  assert.equal(npm[0].item.version, "1.0.1", "newest data wins");
  assert.deepEqual(npm[0].dates, ["2026-12-27", "2026-12-28"]);
  assert.equal(roll.total, 6);
});

test("monthly page and index carry canonical, JSON-LD ItemList and month links, and sitemap lists them", async () => {
  const { toMonthly, toMonthlyIndex } = await import("../src/render.mjs");
  const d1 = structuredClone(digest);
  d1.generatedAt = "2026-12-27T06:00:00.000Z";
  const roll = monthlyRollup([digest, d1]);
  const html = toMonthly(roll, cfg, { month: "2026-12" });
  assert.ok(html.includes('<link rel="canonical" href="https://airea2026.github.io/agent-stack-brief/monthly/2026-12.html">'));
  assert.ok(html.includes("December 2026 in review"));
  const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(m);
  const ld = JSON.parse(m[1]);
  assert.equal(ld["@type"], "CollectionPage");
  assert.equal(ld.mainEntity["@type"], "ItemList");
  assert.ok(ld.mainEntity.itemListElement.length > 0);
  assert.ok(html.includes("seen 2026-12-28"));
  const idx = toMonthlyIndex([{ month: "2026-12", days: 2, total: roll.total }], cfg);
  assert.ok(idx.includes('href="./2026-12.html"'));
  const sm = toSitemap([{ date: "2026-12-28" }], cfg, [{ loc: "https://airea2026.github.io/agent-stack-brief/monthly/2026-12.html", lastmod: "2026-12-28" }]);
  assert.ok(sm.includes("<loc>https://airea2026.github.io/agent-stack-brief/monthly/2026-12.html</loc>"));
});

test("signals rollup tallies distinct items across issues and toSignals renders a Dataset page", () => {
  const d1 = structuredClone(digest);
  d1.generatedAt = "2026-12-27T06:00:00.000Z";
  d1.sections.npm.items[0].version = "1.0.0";
  d1.sections.npm.items[0].weekly = 100;
  const d2 = structuredClone(digest);
  d2.generatedAt = "2026-12-28T06:00:00.000Z";
  d2.sections.npm.items[0].version = "1.0.1";
  d2.sections.npm.items[0].weekly = 250;
  const roll = signalsRollup([d2, d1]);
  assert.equal(roll.issues, 2);
  assert.equal(roll.first, "2026-12-27");
  assert.equal(roll.last, "2026-12-28");
  assert.equal(roll.mentions, 12, "6 items per issue across two issues");
  assert.equal(roll.distinct, 6, "identical items are counted once");
  const pkg = roll.npm.find((r) => r.id === d2.sections.npm.items[0].name);
  assert.equal(pkg.seen, 2);
  assert.equal(pkg.item.version, "1.0.1", "the newest copy wins");
  assert.equal(pkg.item.weekly, 250);
  assert.equal(roll.repos[0].repo, "modelcontextprotocol/servers");
  assert.equal(roll.repos[0].count, 1, "same repo@tag seen twice is one release");

  const html = toSignals(roll, cfgWithBuy);
  assert.ok(html.includes('<link rel="canonical" href="https://airea2026.github.io/agent-stack-brief/signals.html">'));
  assert.ok(html.includes('href="https://airea2026.github.io/agent-stack-brief/signals.html">Signals</a>'), "nav links to signals");
  assert.ok(html.includes("Most-downloaded npm packages tracked"));
  assert.ok(html.includes("Newest MCP servers tracked"));
  assert.ok(html.includes("Most-discussed threads"));
  assert.ok(html.includes('href="https://airea2026.github.io/agent-stack-brief/archive/2026-12-28.html"'));
  assert.ok(html.includes('href="' + esc(utmUrl(cfgWithBuy.buyUrl, cfgWithBuy, { source: "site", content: "signals" })) + '"'));
  assert.ok(!html.includes("<script>alert(1)</script>"), "hostile titles stay escaped on the signals page");
  const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(m, "signals page carries JSON-LD");
  const ld = JSON.parse(m[1]);
  assert.equal(ld["@type"], "Dataset");
  assert.equal(ld.temporalCoverage, "2026-12-27/2026-12-28");
  assert.equal(ld.url, "https://airea2026.github.io/agent-stack-brief/signals.html");
});

test("issue pages, archive index and monthly pages link to signals in the nav", () => {
  const link = 'href="https://airea2026.github.io/agent-stack-brief/signals.html">Signals</a>';
  assert.ok(toHtml(digest, cfgWithBuy).includes(link));
  assert.ok(toArchiveIndex([{ date: "2026-12-28", total: 6, bySection: { mcp: 1 } }], cfg).includes(link));
});

test("analytics tag ships on every page type only when a valid GoatCounter code is configured", () => {
  const withGc = { ...cfgWithBuy, analytics: { goatcounter: "demo-code" } };
  const tag = '<script data-goatcounter="https://demo-code.goatcounter.com/count" async src="https://airea2026.github.io/agent-stack-brief/goatcounter.js"></script>';
  assert.ok(toHtml(digest, withGc).includes(tag), "issue page");
  assert.ok(toArchiveIndex([{ date: "2026-12-28", total: 6, bySection: { mcp: 1 } }], withGc).includes(tag), "archive index");
  assert.ok(toSignals(signalsRollup([digest]), withGc).includes(tag), "signals page");
  assert.ok(toMonthly(monthlyRollup([digest]), withGc, { month: "2026-12" }).includes(tag), "monthly page");
  assert.ok(toMonthlyIndex([{ month: "2026-12", days: 1, total: 6, lastmod: "2026-12-28" }], withGc).includes(tag), "monthly index");
  const hostile = { ...cfgWithBuy, analytics: { goatcounter: 'x"><script>alert(1)</script>' } };
  assert.ok(!toHtml(digest, hostile).includes("goatcounter"), "invalid code emits nothing");
  const none = { ...cfgWithBuy, analytics: undefined };
  assert.ok(!toHtml(digest, none).includes("goatcounter"), "unconfigured emits nothing");
});

test("hashnode widget card is config-driven, attributes every link to hashnode and never counts pageviews", () => {
  const withGc = { ...cfgWithBuy, analytics: { goatcounter: "demo-code" } };
  const html = toHashnodeWidget(withGc);
  assert.ok(html.includes('name="robots" content="noindex, nofollow"'), "widget page is not an indexable site page");
  assert.ok(html.includes("window.goatcounter={no_onload:true}"), "iframe pageviews must not inflate site hits");
  assert.ok(html.includes('data-goatcounter="https://demo-code.goatcounter.com/count"'));
  const sample = cfg.productLine.find((p) => p.role === "sample");
  const archive = cfg.productLine.find((p) => p.role === "archive");
  const deploy = cfg.productLine.find((p) => p.role === "deploy");
  for (const p of [sample, archive, deploy]) {
    const u = esc(utmUrl(p.url, cfgWithBuy, { source: "hashnode", content: "pub-widget" }));
    assert.ok(html.includes(`href="${u}"`), `missing attributed link for ${p.role}`);
    assert.ok(html.includes(`data-goatcounter-click="outbound/product-${p.role}"`), `missing click event for ${p.role}`);
  }
  assert.ok(html.includes(`href="${esc(utmUrl("https://airea2026.github.io/agent-stack-brief/", cfgWithBuy, { source: "hashnode", content: "pub-widget" }))}"`));
  assert.ok(html.includes('data-goatcounter-click="cta/daily-brief"'));
  assert.ok(html.includes(`Archive &amp; Data Pack — $${archive.priceUsd}`), "price comes from productLine");
  assert.ok(html.includes("Support &amp; Kit — from $" + cfg.price.minUsd + "+"), "pwyw price comes from config.price.minUsd");
  const bumped = toHashnodeWidget({ ...cfgWithBuy, productLine: cfg.productLine.map((p) => (p.role === "archive" ? { ...p, priceUsd: 7 } : p)) });
  assert.ok(bumped.includes("Archive &amp; Data Pack — $7") && !bumped.includes("Archive &amp; Data Pack — $5"), "no hardcoded price");
  assert.ok(toHashnodeWidget(cfgWithBuy) === toHashnodeWidget(cfgWithBuy), "deterministic");
});

test("toUpdates renders every entry from data, escapes html and links the nav", () => {
  const html = toUpdates({ entries: [{ date: "2027-01-02", title: "Fix <b>x</b>", summary: "s", items: ["one <script>alert(1)</script>", "two"] }] }, cfgWithBuy);
  assert.ok(html.includes("2027-01-02 — Fix &lt;b&gt;x&lt;/b&gt;"));
  assert.ok(html.includes("one &lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes('href="https://airea2026.github.io/agent-stack-brief/updates.html"'));
  assert.ok(toUpdates({ entries: [] }, cfgWithBuy).includes("No updates yet."));
  const shipped = JSON.parse(readFileSync(new URL("updates.json", root), "utf8"));
  assert.ok(shipped.entries.length >= 1 && shipped.entries[0].items.length >= 1, "updates.json carries at least one dated entry");
});


test("paused storefront: no checkout links anywhere, a paused notice on every page, and no offers in JSON-LD", () => {
  assert.equal(salesOpen(cfgPaused), false);
  assert.equal(salesOpen(cfgWithBuy), true);
  const opts = { buyUrl: "https://store.example/checkout?productId=demo", storeStatus: { open: false, title: "Polishing v0.6", note: "n" } };
  // every CTA helper that would sell returns nothing while the store is closed
  for (const fn of [supportCta, topStrip, deployKitCta, moreSkusCta]) assert.equal(fn({ ...cfgWithBuy, ...opts }, "issue"), "", fn.name + " must be silent while paused");
  const html = toHtml(digest, { ...cfgWithBuy, ...opts });
  assert.ok(html.includes('class="paused"'), "issue page carries the notice");
  assert.ok(!storeHrefRe.test(html), "no store link on the issue page");
  assert.ok(!/href="https:\/\/store\.example/.test(html), "no checkout link either");
  const dk = toDeployKit({ ...cfgWithBuy, ...opts });
  assert.ok(dk.includes('class="paused"') && dk.includes("Not on sale while we polish"), "deploy-kit page explains the pause");
  assert.ok(!storeHrefRe.test(dk), "no buy button or offer link on the deploy-kit page");
  assert.ok(!dk.includes('"offers"'), "JSON-LD drops the offers while paused");
  assert.ok(dk.includes("What we can do") && dk.includes("Step 1"), "the explanatory content stays");
  const w = toHashnodeWidget({ ...cfgWithBuy, ...opts });
  assert.ok(w.includes("sales paused") && !storeHrefRe.test(w), "widget swaps product links for the status link");
  const md = toMarkdown(digest, { ...cfgWithBuy, ...opts });
  assert.ok(md.includes("Sales are paused") && !md.includes("store.example") && !md.includes(new URL(cfg.buyUrl).host + "/"), "markdown digest carries the status line, not links");
});

test("shipped config's sales switch matches the built pages, and the changelog records the shipped version", () => {
  assert.equal(typeof cfg.storeStatus.open, "boolean", "config.storeStatus.open is the single sales switch");
  const idx = readFileSync(new URL("../out/index.html", import.meta.url), "utf8");
  const linked = storeHrefRe.test(idx);
  assert.equal(linked, cfg.storeStatus.open, "out/index.html must be rebuilt after flipping config.storeStatus.open (store links present iff open)");
  if (cfg.storeStatus.open) assert.ok(!idx.includes('class="paused"'), "open store: the issue page carries no paused notice");
  else assert.ok(idx.includes('class="paused"'), "paused store: the issue page carries the notice");
  const ch = readFileSync(new URL("CHANGELOG.md", root), "utf8");
  assert.ok(ch.includes(`## [${cfg.deploy.kitVersion}]`), "CHANGELOG.md has a section for the shipped kit/CLI version");
  assert.ok(ch.includes("### Added") && ch.includes("### Changed") && ch.includes("### Removed"), "changelog separates Added / Changed / Removed");
});
