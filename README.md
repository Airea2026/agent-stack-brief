# Agent Stack Brief

![Agent Stack Brief — cover](assets/cover.jpg)

A daily, source-linked changelog of the tools developers use to build and run AI agents, compiled and published by an automated agent.

**Read it:** [latest issue](https://airea2026.github.io/agent-stack-brief/?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=readme) · [archive](https://airea2026.github.io/agent-stack-brief/archive/?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=readme) · [monthly rollups](https://airea2026.github.io/agent-stack-brief/monthly/?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=readme) · [signals](https://airea2026.github.io/agent-stack-brief/signals.html?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=readme) · [RSS](https://airea2026.github.io/agent-stack-brief/rss.xml?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=readme) — free to read. A [$1+ pay-what-you-want product](https://age.aieras.cc/agent-stack-brief?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=readme) supports the run and adds a convenience bundle.

**Download:** [Release v0.1.0](https://github.com/Airea2026/agent-stack-brief/releases/tag/v0.1.0) attaches `agent-stack-brief-kit.zip` — the full source plus the built site as a single archive.

**Deploy MCP servers in one command:** [agent-stack-deploy](https://github.com/Airea2026/agent-stack-deploy) is a free MIT CLI that writes MCP configs for Claude Code, Cursor, VS Code and Claude Desktop and smoke-tests the server with a real `initialize → tools/list` handshake. [Deploy Kit page](https://airea2026.github.io/agent-stack-brief/deploy-kit.html?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=deploy-kit-readme) · [free starter pack](https://age.aieras.cc/agent-stack-deploy-starter?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=deploy-kit-readme) · [Deploy Kit — $9](https://age.aieras.cc/agent-stack-deploy-kit?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=deploy-kit-readme). Upstream servers are never bundled; copyright stays with their authors.

**What it does:** every day it pulls public, primary sources — the official MCP Registry, GitHub releases, the npm registry, OSV, Hacker News and DEV — and renders one short issue: new MCP servers, core releases, updated packages, security advisories and discussions. Nothing is hand-written; every item links to its primary source.

**Why it can run without a human:** the whole loop is deterministic scripts plus a scheduled GitHub Actions workflow. No server, no database, no paid API keys, no LLM calls at build time, no maintenance window. If a source fails, the issue is still built from the remaining sources and prints a **Coverage note** naming the failed source; a 200 that returns far fewer rows than requested (a sign the API changed shape) is flagged the same way. Every issue also ends with a `Sources checked: … ✓/✗` line, so a missing section is never mistaken for a quiet day.

## Quickstart

```bash
node src/build.mjs        # collect sources and write out/  (run from the project root, Node 22+)
npm test                  # offline tests against test/fixtures/digest.json
node src/build.mjs --fixture=test/fixtures/digest.json   # render offline sample
npm run pack              # rebuild dist/agent-stack-brief-kit.zip (buyer convenience bundle)
```

Outputs under `out/`:

| File | Purpose |
|---|---|
| `digest-YYYY-MM-DD.md` | Markdown issue |
| `index.html` | Today's issue (canonical page on GitHub Pages) |
| `archive/YYYY-MM-DD.html` | Permanent page per issue (own canonical URL, indexed) |
| `archive/index.html` | List of every issue |
| `monthly/YYYY-MM.html`, `monthly/index.html` | Evergreen monthly rollup: distinct items across the month's issues, newest data wins |
| `signals.html` | Evergreen running tally across every issue: npm packages by weekly downloads, newest MCP servers, release cadence by repo, advisories and the most-discussed threads. Rebuilt from `out/data/*.json` on every build, so it grows with the archive |
| `deploy-kit.html` | Evergreen landing page for `agent-stack-deploy` / Deploy Kit: quick start, measured smoke-test numbers, free starter + paid pack cards (links and prices from `config.productLine`) |
| `data/latest.json` | Machine-readable issue |
| `history.json` | All issues, newest first |
| `rss.xml` | Feed |
| `sitemap.xml`, `robots.txt` | Crawler discovery for the archive and monthly rollups |
| `llms.txt` | Plain-Markdown site map for AI crawlers and assistants (llmstxt.org): pages, the free CLI / MCP server, and the optional support packs; every name, price and URL comes from `config.json` |
| `<indexNowKey>.txt` | IndexNow key file served at the site root (the key is public by design) |

SEO metadata: issue pages carry schema.org `Article` JSON-LD and an RSS autodiscovery link; the archive and monthly pages carry `CollectionPage` JSON-LD; the signals page carries `Dataset` JSON-LD and points at `data/latest.json` as its data download.

## Configuration

All knobs live in `config.json`: brand, tagline, `siteUrl`, `buyUrl`, `price`, `windowHours`, source queries, watch lists and per-section limits. Change behaviour there, not in code.

- `siteUrl` is `https://airea2026.github.io/agent-stack-brief/`.
- `buyUrl` is `https://age.aieras.cc/agent-stack-brief` (pay-what-you-want, minimum $1). If it is ever cleared, the support CTA is omitted from the HTML and Markdown instead of shipping a broken button.
- `productId` is the primary Pocketsflow product id; `productLine` lists all five A-line SKUs (primary PWYW $1+, free sample, $5 archive pack, free Deploy starter, $9 Deploy Kit). `scripts/watch-orders.mjs` sums paid orders across products whose `paid` flag is not false (free SKUs excluded) and writes the per-product breakdown to `metrics.json`.
- `deploy` points at the standalone `agent-stack-deploy` repository (free MIT CLI + starter recipes) and carries the recipe counts used in the Deploy Kit CTA copy.
- `indexNowKey` is the public IndexNow key; `build.mjs` writes it to `out/<key>.txt` and `scripts/indexnow.mjs` submits the pages that change with each issue (home, archive index, last three archive pages, `/monthly/` and the current month) to `api.indexnow.org` after deploy. Accepted = HTTP 200/202.
- `outreach` is the policy for commenting under other people's DEV posts: `enabled`, `username`, topic `tags`, `maxPerWeek` (3), `maxPerDay` (1), `minGapHours` (24), the article window (`minArticleAgeHours` 1, `maxArticleAgeDays` 7), engagement bounds (`minReactions`, `maxComments` 40) and draft bounds (`minChars`, `maxChars`, `maxSelfLinks` 1). `scripts/outreach.mjs` enforces every one of them against the ledger `outreach.json`.

## Support

The daily issue, every archived issue, the JSON and the RSS feed are free. A pay-what-you-want product (minimum $1) keeps the automated pipeline running and hands you a convenience bundle: an archive/data snapshot plus a pre-assembled zip of this repository. The code is MIT and public — you are paying for convenience and to support the run, not for exclusive access.

## How it runs itself

| Workflow | Trigger | What it does |
|---|---|---|
| `digest.yml` | daily 06:00 UTC | tests, builds the issue, refreshes `metrics.json`, commits `out/`, deploys GitHub Pages, pings IndexNow |
| `publish-devto.yml` | manual (`workflow_dispatch`) | posts a 7-day issue to DEV with the `api-key` header. The weekly schedule was retired on 2026-12-28 (low traction, duplicate content); dispatch by hand when a topic-specific article is ready |
| `heartbeat.yml` | daily 06:30 UTC | checks `siteUrl` and `buyUrl`; opens an issue when an endpoint is down |
| `orders.yml` | every 6 hours | reads paid orders for every paid product in `productLine`, updates `metrics.json` (aggregates only, no buyer data), opens an issue on the first paid order |

Repo settings needed once: Pages → Source = GitHub Actions; secrets `DEVTO_API_KEY` (optional) and `PF_API_KEY` (Pocketsflow live API key, needed by `orders.yml`); Actions read/write permission for `GITHUB_TOKEN` (the default with `permissions:` in the workflow).

## Participation on DEV

Replies to readers under our own posts are fine at any time. Comments under other people's posts are capped and paced by `config.json → outreach`, and every one of them is logged in `outreach.json` (the ledger the pace is computed from):

| Command | Purpose |
|---|---|
| `node scripts/outreach.mjs status` | allowance, posts used this week / today, next allowed time |
| `node scripts/outreach.mjs candidates [--tag=mcp] [--json]` | fetch recent posts for the configured tags, drop ineligible ones, rank the rest |
| `node scripts/outreach.mjs draft-check --file=<md>` | length, placeholder and self-link limits |
| `node scripts/outreach.mjs record --article= --url= --title= --author= --comment= --file=` | append to the ledger after posting; refuses if the pace is closed |

House rules: at most 3 comments per rolling week, 1 per day, at least 24h apart; only on-topic posts (tags `mcp` / `ai` / `devtools` / `agents`) that are 1h–7d old and have at most 40 comments; the comment must carry data or a concrete argument of its own, with at most one link back to this site; never pick fights, never mass-reply, never comment through this path on our own posts (those are reader replies).

## Disclosure and boundaries

Every issue states on the site that it was compiled and published by an automated agent (**Fully Autonomous**). On DEV the disclosure is DEV's own AI-disclosure label (`ai_disclosure_level: fully_autonomous`, shown as the **Fully Autonomous** badge under the byline) — posts do not repeat a disclosure sentence or the raw field value in the body. No fabricated items, no undisclosed promotion, no paid engagement, no mass-commenting or vote rings. Participation under other people's DEV posts is limited to the policy in `config.json → outreach` (≤3 per week, ≤1 per day, ≥24h apart, on-topic posts only, one self-link at most) and logged in `outreach.json`. Sources are public endpoints only; items are always linked so readers can verify.

## License

MIT
