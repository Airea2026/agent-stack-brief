import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sampleGuide } from "../src/packs.mjs";

const root = new URL("../", import.meta.url);
const cfg = JSON.parse(readFileSync(new URL("config.json", root), "utf8"));

test("sample README states the free/paid line and guides to every optional SKU from config", () => {
  const md = sampleGuide(cfg, "2027-01-01");
  assert.match(md, /What is free, what is paid — the line/);
  assert.match(md, /Free, forever, no account/);
  assert.match(md, /Sample issue: 2027-01-01/);
  for (const role of ["primary", "archive", "deploy", "deploy_free"]) {
    const p = cfg.productLine.find((x) => x.role === role);
    assert.ok(md.includes(p.url), `missing ${role} product link`);
    assert.ok(md.includes(`utm_content=sample-readme-${role}`), `missing content id for ${role}`);
  }
  // Free site links stay present and attributed to the store channel.
  for (const rel of ["archive/", "monthly/", "rss.xml", "data/latest.json"]) {
    assert.ok(md.includes(rel), `missing free link ${rel}`);
  }
});

test("every link in the sample README carries the neutral attribution schema (no bare store URL)", () => {
  const md = sampleGuide(cfg, "2027-01-01");
  const urls = md.match(/https?:\/\/[^\s)]+/g) || [];
  assert.ok(urls.length >= 9, "expected free + paid links");
  for (const u of urls) {
    const parsed = new URL(u);
    assert.equal(parsed.searchParams.get("utm_source"), "pocketsflow");
    assert.equal(parsed.searchParams.get("utm_medium"), "referral");
    assert.equal(parsed.searchParams.get("utm_campaign"), cfg.slug);
    assert.match(parsed.searchParams.get("utm_content") || "", /^sample-readme-/);
  }
});

test("sample README copy is config-driven (prices and names change with config, nothing hardcoded)", () => {
  const clone = JSON.parse(JSON.stringify(cfg));
  const archive = clone.productLine.find((p) => p.role === "archive");
  const primary = clone.productLine.find((p) => p.role === "primary");
  const deploy = clone.productLine.find((p) => p.role === "deploy");
  archive.priceUsd = 42;
  primary.priceUsd = 7;
  clone.price.minUsd = 7;
  deploy.priceUsd = 19;
  const md = sampleGuide(clone, "2027-01-01");
  assert.ok(md.includes("$42"));
  assert.ok(md.includes("from $7"));
  assert.ok(md.includes("$19"));

  // reverse lock: the pack script must not hardcode the shop URL or price copy again
  const src = readFileSync(new URL("scripts/pack-products.mjs", root), "utf8");
  assert.doesNotMatch(src, /agent\.pocketsflow\.com/);
  assert.doesNotMatch(src, new RegExp(new URL(cfg.buyUrl).host.replace(/\./g, "\\.")));
  assert.doesNotMatch(src, /support the run from \$1/i);
});
