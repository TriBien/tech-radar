# Tech Radar

A mobile-first technology radar that answers a simple question:

> How are real engineering teams using technology to solve real problems?

It crawls engineering blogs, Hacker News, DEV, Reddit, GitHub Trending, the curated
reading list (`reading_urls.txt`) and the curated fintech list (`fintech_urls.txt`, plus
fintech feeds and HN/DEV topic searches) every day,
removes duplicate stories, uses an LLM to extract the **problem → approach → outcome**
behind each story, and plots the technologies on a ThoughtWorks-style radar
(rings × quadrants). It is a fully static site — no backend — deployed to GitHub Pages.

## Features

- **Four rings** — Adopt, Trial, Assess, Hold.
- **Four quadrants** — Techniques, Tools, Platforms, Languages & Frameworks.
- **Problem-first feed** — every story shows the real problem, how the technology was
  used, and the outcome (when stated).
- **System Design tab** — a topic-filtered library of posts and blogs about software
  architecture, distributed systems, scaling, data, caching, messaging, reliability,
  security, observability, APIs and cloud infrastructure, collected from popular
  engineering pages.
- **Fintech tab** — the same library pattern for the fintech domain: blogs, articles,
  system designs and software architecture about payments, core/digital banking,
  risk & fraud, AML/KYC/sanctions, trust & safety, streaming/ML infrastructure, graph
  analytics, data platforms and crypto. It replaces the former standalone `fintech`
  project: its curated list (281 links) was migrated to `fintech_urls.txt` and is
  re-imported on every crawl, alongside dedicated fintech RSS feeds (Stripe, Plaid,
  Grab, Block, Unit21, Kai Waehner, …) and topic searches on Hacker News and DEV.
  New fintech items in the general feeds (InfoQ, AWS, ThoughtWorks, …) are also
  classified into the tab automatically.
- **Historical backfill + unlimited retention** — an optional backfill pulls
  system-design stories from 2020 onward, and the dataset is not capped by default.
- **Deduplication** — canonical URLs plus title-shingle similarity, so the same article
  from HN, Reddit and an RSS feed becomes one story.
- **Delete stories** — permanently delete any story from the feed or system-design
  library (no restore). Deletions are remembered on-device and filtered out after every
  future crawl. Add URLs to `deleted_urls.txt` to exclude them permanently from the
  crawler output for everyone.
- **Daily enrichment** — optional OpenAI-compatible LLM (configure
  `LLM_API_KEY`/`LLM_BASE_URL`/`LLM_MODEL`) with a heuristic fallback otherwise.
- **Mobile-first UX** — interactive SVG radar, list alternative, filter chips, search,
  bottom-sheet details, and on-device bookmarks.
- **Zero backend** — data is generated JSON committed by the crawler and served by
  GitHub Pages.

## Architecture

```
             ┌──────────────────────── GitHub Actions (daily cron) ───────────────────────┐
             │                                                                              │
 RSS/Atom ──▶│  fetch → normalize → dedupe → enrich (LLM + heuristics) → aggregate radar    │
 HN ────────▶│                                         │                                    │
 DEV ───────▶│                                         ▼                                    │
 Reddit ────▶│                          public/data/{articles,radar,meta}.json              │
 GitHub ────▶│                                         │                                    │
             └─────────────────────────────────────────┼────────────────────────────────────┘
                                                       ▼
                                        Vite build (static React app)
                                                       ▼
                                                 GitHub Pages
```

The crawler commits refreshed JSON to `main` and also builds/deploys the site in the same
workflow, so the Pages site updates immediately after each crawl.

## Quick start

Requires Node 20+ locally; GitHub Actions runs use Node 24.

```bash
npm install
npm run crawl   # fetch sources and generate public/data/*.json
npm run dev     # http://localhost:5173
```

If you only want to exercise the pipeline without network calls or an LLM:

```bash
npm run crawl:dry -- --sources=hackernews,devto --no-llm
```

### Crawler options

```bash
npm run crawl -- --sources=rss,hackernews,devto,reddit,github,reading,fintech
npm run crawl -- --no-llm        # heuristic enrichment only
npm run crawl -- --dry-run       # fetch + report, do not write files
npm run crawl -- --since=2020    # keep items published from 2020 onward
npm run crawl:backfill           # historical system-design backfill from 2020
npm run crawl:fintech            # fintech-only crawl (curated list + feeds + HN/DEV search)
npm run crawl:fintech:dry        # same, dry-run without LLM
```

The daily GitHub Actions cron runs the full `npm run crawl`, which includes the
`fintech` source, so the Fintech tab refreshes with the rest of the site — no separate
schedule is needed. `--fintech-only` (or `FINTECH_ONLY=1`) restricts a run to
fintech-classified fetched items, mirroring `--system-design-only`.

`--year=YYYY` is kept as an alias for `--since=YYYY`. The backfill command uses Hacker
News' Algolia archive to discover architecture stories from 2020 onward, then classifies
and keeps only system-design matches. Article retention is unlimited by default, so
backfilled items are not pruned.

Environment knobs:

| Variable | Default | Purpose |
| --- | --- | --- |
| `LLM_API_KEY` (or `GROQ_API_KEY`) | _(unset)_ | Primary provider key; free Groq key works with the defaults |
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` | Primary provider base URL (Groq free tier by default; required to override) |
| `LLM_MODEL` | `openai/gpt-oss-120b` | Primary provider model (free on Groq; required if `LLM_BASE_URL` is overridden) |
| `OPENROUTER_API_KEY` | _(unset)_ | Fallback #1 key (free router at openrouter.ai); `OPENROUTER_BASE_URL`/`OPENROUTER_MODEL` override its endpoint/model |
| `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) | _(unset)_ | Fallback #2 key (free in Google AI Studio); `GEMINI_BASE_URL`/`GEMINI_MODEL` override its endpoint/model |
| `MAX_LLM_ARTICLES` | `40` | Max articles enriched per run (`0` = unlimited) |
| `CRAWL_DAYS` | `3` | Lookback window for new source items |
| `INITIAL_CRAWL_YEAR` | _off_ | Backfill from this year onward (e.g. `2020`) |
| `RETENTION_DAYS` | `0` | Retention for the local dataset (`0` = unlimited) |
| `MAX_ARTICLES` | `0` | Maximum retained articles (`0` = unlimited) |
| `SYSTEM_DESIGN_ONLY` | `0` | Set to `1` to keep only system-design fetched items |
| `FINTECH_ONLY` | `0` | Set to `1` to keep only fintech fetched items |
| `FINTECH_URLS_FILE` | `fintech_urls.txt` | Curated fintech list crawled by the fintech source |
| `REDDIT_CLIENT_ID` / `REDDIT_CLIENT_SECRET` | _(unset)_ | Reddit OAuth app credentials (from reddit.com/prefs/apps); enables authenticated Reddit collection |
| `REDDIT_USER_AGENT` | `tech-radar-crawler:1.0 (by /u/TriBien)` | User-Agent sent to Reddit |
| `READING_URLS_FILE` | `reading_urls.txt` | Curated reading list crawled by the reading source |
| `DELETED_URLS_FILE` | `deleted_urls.txt` | Articles to permanently exclude from crawls |

The LLM is used to produce `summary`, `problem`, `approach`, `outcome`, technologies with
quadrant/ring suggestions, and tags. Providers are tried in a **free fallback chain**,
per batch: **Groq** (`openai/gpt-oss-120b`, ~1,000 requests/day free) → **OpenRouter**
free router (`openrouter/free`, 50 free requests/day) → **Google Gemini**
(`gemini-3.8-flash`, free in AI Studio). This crawler needs ~8 requests/day at the
default cap of 40 articles, so any one free key is normally enough and the others only
kick in when a provider rate-limits or errors. Without any key, a built-in dictionary
extracts technologies and tags so the app still works. (Formerly the crawler defaulted
to GitHub Models with the workflow `GITHUB_TOKEN`; GitHub Models was retired on
2026-07-30 and `models.github.ai` now returns plain-text `OK` to every request, so
that endpoint is explicitly rejected.)

## Deploy to GitHub Pages

1. Push this repository to GitHub.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
3. (Optional) To enable LLM enrichment, add any subset of these free-key repo secrets
   (all issuable without a credit card): `LLM_API_KEY`/`GROQ_API_KEY` from
   <https://console.groq.com>, `OPENROUTER_API_KEY` from <https://openrouter.ai>, and/or
   `GEMINI_API_KEY` from <https://aistudio.google.com/apikey>. They form a fallback
   chain (Groq → OpenRouter → Gemini) tried per batch. No other configuration is
   needed for the defaults. If no key secret is set, the crawler uses heuristic
   enrichment only.
4. Run **Actions → Daily crawl → Run workflow** to populate data on demand.

The deploy workflow computes `BASE_PATH` automatically:

- project site (`owner/tech-radar`) → `/tech-radar/`
- user site (`owner/owner.github.io`) → `/`
- custom domain → create a repository variable `BASE_PATH` with the value `/`
  (Settings → Secrets and variables → Actions → Variables). It overrides the auto-detected path.

The daily crawl runs at **05:17 UTC**. Edit `.github/workflows/crawl.yml` to change it.

### LLM provider fallback chain

The crawler tries providers in order — Groq (default) → OpenRouter free →
Gemini free — skipping any whose key is unset, and falls through to the next
provider when one fails (rate limit, auth/model error, non-JSON response).
A provider that fails fatally is skipped for the rest of the run. Each
provider's endpoint/model can be overridden (`LLM_BASE_URL`/`LLM_MODEL` for
the primary, `OPENROUTER_*`, `GEMINI_*` for the fallbacks); any
OpenAI-compatible endpoint must support
`response_format: { "type": "json_object" }`.

Note free-tier model catalogs churn (e.g. Groq retired
`llama-3.3-70b-versatile` in Aug 2026); if a provider suddenly fails with a
model error, the chain moves on automatically — update its `*_MODEL`
variable to a currently-free model to restore it.

## How the radar is computed

- Each story contributes technology mentions with a recency weight.
- A technology's **ring** is the weighted mode of the ring votes from its stories
  (LLM suggestions, or dictionary defaults in heuristic mode).
- A technology's **quadrant** is the weighted mode of its mentions.
- **Trend** compares mentions in the last 21 days with the previous 21–60 days.
- Items are scored by mention volume, recent velocity, engagement and ring, then capped
  at 20 per quadrant so the radar stays readable.
- **Hold** is only assigned when the model/dictionary explicitly votes for it.

## Deduplication

1. URLs are canonicalized (tracking params removed, `www` stripped, HTTPS, sorted query).
2. Exact canonical URL matches are merged immediately.
3. Title token sets are compared with Jaccard + containment similarity thresholds,
   including a more permissive same-host rule.
4. When duplicates merge, engagement, technologies, tags and the best summary are kept.

## Project structure

```
crawler/
  config.ts               feeds (incl. FINTECH_FEEDS), subreddits, limits
  run.ts                  pipeline entry point
  build-radar.ts          re-exports shared radar aggregation
  store.ts                read/prune/write public/data
  lib/blocklist.ts        permanent deletion list (deleted_urls.txt)
  sources/                rss, hackernews, devto, reddit, github, reading, fintech
  lib/dedupe.ts           canonical URLs + title similarity
  lib/heuristics.ts       technology dictionary + offline enrichment
  lib/llm.ts              batched, validated LLM enrichment
shared/types.ts           data model shared by crawler and UI
shared/build-radar.ts     technology aggregation + ring/trend scoring
shared/text.ts            text/hash helpers shared by crawler and UI
shared/system-design.ts   architecture topic taxonomy + relevance classifier
shared/fintech.ts         fintech topic taxonomy + relevance classifier
src/                      React + Vite mobile-first UI
public/data/              generated JSON (committed)
deleted_urls.txt          permanent article deletion list
fintech_urls.txt          curated fintech articles (URL | Title | Source | Category)
.github/workflows/        deploy.yml + crawl.yml
```

## Customization

- **Add a blog:** edit `FEEDS` in `crawler/config.ts`.
- **Add a fintech blog/feed:** edit `FINTECH_FEEDS` in `crawler/config.ts` (RSS/Atom only —
  blogs without a feed, e.g. Coinbase/Monzo/Feedzai, are covered by the curated list below).
- **Add a fintech article:** add a line `URL | Title | Source | Category` to
  `fintech_urls.txt`; it is imported on the next crawl and mapped to a Fintech-tab topic.
- **Add a reading source:** add the blog URL to `reading_urls.txt`.
- **Add subreddits:** edit `REDDIT.subreddits` in `crawler/config.ts`.
- **Improve offline extraction:** extend `TECH_DICTIONARY` in
  `crawler/lib/heuristics.ts`.
- **Delete articles permanently:** click the trash icon in the app to permanently delete a
  story on this device (no restore), or add its URL (or id) to `deleted_urls.txt` so every
  future crawl drops it from the generated dataset. Lines starting with `#` are ignored.
- **Tune the System Design tab:** edit the topic keywords and relevance rules in
  `shared/system-design.ts`; the crawler stores matching `topics` on each article.
- **Tune the Fintech tab:** edit the topic keywords, core-topic rules and
  `CATEGORY_TOPIC_MAP` in `shared/fintech.ts`; the crawler stores matching
  `fintechTopics` on each article, and curated entries keep the topic implied by
  their category in `fintech_urls.txt`.
- **Change the radar shape:** edit ring/quadrant definitions in `shared/types.ts` and
  the colors/labels in `src/lib/radar.ts`.
- **Retention:** `RETENTION_DAYS` and `MAX_ARTICLES` in `crawler/config.ts`.

## Limitations & next steps

- **Reddit** shut down unauthenticated `.json` access in 2026, so anonymous
  requests return HTTP 403 (always from datacenter IPs such as CI runners).
  To collect Reddit in CI, register an app at <https://www.reddit.com/prefs/apps>
  and set the repo secrets `REDDIT_CLIENT_ID` / `REDDIT_CLIENT_SECRET` — the
  crawler then uses application-only OAuth (`oauth.reddit.com`). Without
  credentials it still tries anonymous access and, if blocked, logs a single
  summary warning and continues without Reddit. RSS, Hacker News, DEV and
  GitHub Trending are unaffected.
- Summaries are based on RSS excerpts, not full article text; adding readability
  extraction would improve `approach`/`outcome` quality.
- Deduping is lexical. Embedding-based near-duplicate detection would catch
  rewrites and syndicated posts better.
- Data is only as fresh as the last daily run (trigger the workflow for an instant refresh).
- Possible extensions: topic subscriptions, weekly digest, per-team radar profiles,
  semantic search, and an editorial override file for ring assignments.
