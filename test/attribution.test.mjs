import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { attribution, utmUrl, attributeMarkdown, ctaMarkdown, ensureCta, CTA_MARKER } from "../src/attribution.mjs";

const root = new URL("../", import.meta.url);
const cfg = JSON.parse(readFileSync(new URL("config.json", root), "utf8"));

test("config carries a neutral, channel-agnostic attribution schema", () => {
  const a = attribution(cfg);
  assert.equal(a.campaign, cfg.slug, "campaign is the neutral project slug");
  assert.equal(a.medium, "referral");
  for (const ch of ["devto", "github", "site", "store"]) assert.ok(a.channels[ch], `missing channel ${ch}`);
  assert.doesNotMatch(a.campaign, /devto|github|a-line|c-line|ai-era/i, "campaign must not name a channel or line");
});

test("utmUrl sets neutral fields and preserves existing query and hash", () => {
  const u = new URL(utmUrl("https://example.com/p?x=1#top", cfg, { source: "devto", content: "article-1" }));
  assert.equal(u.searchParams.get("x"), "1");
  assert.equal(u.hash, "#top");
  assert.equal(u.searchParams.get("utm_source"), "devto");
  assert.equal(u.searchParams.get("utm_medium"), "referral");
  assert.equal(u.searchParams.get("utm_campaign"), cfg.slug);
  assert.equal(u.searchParams.get("utm_content"), "article-1");
});

test("attributeMarkdown tags only own site/shop links, never third-party citations", () => {
  const md = [
    `site ${cfg.siteUrl}`,
    `shop ${cfg.buyUrl}`,
    "docs https://fastapi.tiangolo.com/tutorial/mcp/",
    "npm https://www.npmjs.com/package/ai",
  ].join("\n");
  const out = attributeMarkdown(md, cfg, { source: "devto", content: "article-9" });
  assert.ok(out.includes(`${cfg.siteUrl}?utm_source=devto`));
  assert.ok(out.includes(`${cfg.buyUrl}?utm_source=devto`));
  assert.ok(out.includes("utm_campaign=" + cfg.slug));
  assert.ok(out.includes("utm_content=article-9"));
  assert.ok(!out.includes("fastapi.tiangolo.com/tutorial/mcp/?utm"));
  assert.ok(!out.includes("npmjs.com/package/ai?utm"));
});

test("fixed CTA block is config-driven (free sample + paid support + archive), attributed and idempotent", () => {
  const block = ctaMarkdown(cfg, { source: "devto", content: "article-9" });
  for (const p of cfg.productLine) {
    assert.ok(block.includes(utmUrl(p.url, cfg, { source: "devto", content: "article-9" })), `CTA missing ${p.role} link`);
  }
  assert.ok(block.includes(`$${cfg.price.minUsd}`), "primary price comes from config");
  const once = ensureCta("hello", cfg, { source: "devto", content: "article-9" });
  const twice = ensureCta(once, cfg, { source: "devto", content: "article-9" });
  assert.equal(twice, once, "second run must not stack another CTA");
  assert.equal(twice.split(CTA_MARKER).length - 1, 1);
});

test("README links back to the site/shop carry the github channel attribution", () => {
  const readme = readFileSync(new URL("README.md", root), "utf8");
  const a = attribution(cfg);
  const own = [...readme.matchAll(/\]\((https:\/\/(?:airea2026\.github\.io|age\.aieras\.cc)[^)]+)\)/g)].map((m) => m[1]);
  assert.ok(own.length >= 6, "expected README entry links");
  for (const u of own) {
    assert.ok(u.includes(`utm_source=${a.channels.github}`), `README link lacks github utm_source: ${u}`);
    assert.ok(u.includes(`utm_campaign=${a.campaign}`), `README link lacks neutral campaign: ${u}`);
  }
});

test("UTM parameter names are not hardcoded in rendering or publishing modules", () => {
  for (const f of ["src/render.mjs", "src/build.mjs", "scripts/publish-devto.mjs"]) {
    const src = readFileSync(new URL(f, root), "utf8");
    assert.ok(!src.includes("utm_source="), `${f} must go through src/attribution.mjs`);
  }
});

test("new DEV posts use article-<id> as utm_content (normalised after creation)", () => {
  const src = readFileSync(new URL("../scripts/publish-devto.mjs", import.meta.url), "utf8");
  assert.ok(src.includes("`article-${created.id}`") || src.includes("article-${id}"), "must rewrite placement to article-<id> once the id exists");
  assert.ok(src.includes("normalizeUtmContent(created.id"), "post() result must feed the normaliser");
});
