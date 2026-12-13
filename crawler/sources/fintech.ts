import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Article } from "../../shared/types.js";
import { fintechTopicForCategory } from "../../shared/fintech.js";
import {
  FINTECH_DEVTO_TAGS,
  FINTECH_FEEDS,
  FINTECH_HN_QUERIES,
  FINTECH_URLS_FILE,
  crawlLookbackDays,
  type FeedConfig,
} from "../config.js";
import { fetchJson } from "../lib/http.js";
import { parseDate, sleep, truncate } from "../lib/util.js";
import { createArticle, isHttpUrl } from "./common.js";
import { parseFeed } from "./rss.js";

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function hostnameLabel(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return host.charAt(0).toUpperCase() + host.slice(1);
  } catch {
    return url;
  }
}

/** Derive a readable title from the URL path when the curated line has none. */
function titleFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const segment = parsed.pathname.split("/").filter(Boolean).pop() ?? "";
    const cleaned = segment
      .replace(/\.(html?|php|aspx?)$/i, "")
      .replace(/\.[a-z0-9]{6,}$/i, "")
      .replace(/[-_]+/g, " ")
      .trim();
    if (cleaned.length >= 8) return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  } catch {
    // fall through to hostname label
  }
  return hostnameLabel(url);
}

/**
 * Curated list migrated from the former `fintech` project.
 * Format per line: `URL | Title | Source | Category` — every field after
 * the URL is optional, plain `URL` lines are also accepted, and lines
 * starting with `#` are comments. The category is mapped to a fintech
 * topic (shared/fintech.ts) and stored on the article.
 */
async function fetchCuratedArticles(): Promise<Article[]> {
  let content: string;
  try {
    content = await readFile(path.resolve(process.cwd(), FINTECH_URLS_FILE), "utf8");
  } catch {
    console.warn(`  ! Fintech: no curated list at ${FINTECH_URLS_FILE}`);
    return [];
  }

  const articles: Article[] = [];
  const seen = new Set<string>();
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const [rawUrl, rawTitle, rawSource, rawCategory] = line.split("|").map((part) => part?.trim());
    if (!rawUrl || !isHttpUrl(rawUrl) || seen.has(rawUrl)) continue;
    seen.add(rawUrl);

    const category = rawCategory || undefined;
    const topic = fintechTopicForCategory(category);
    const article = createArticle({
      title: rawTitle || titleFromUrl(rawUrl),
      url: rawUrl,
      source: "fintech",
      sourceName: rawSource || hostnameLabel(rawUrl),
      // Publication dates are not recorded for curated links; the first
      // import stamps "now" and the stored article keeps that date.
      publishedAt: new Date().toISOString(),
      summary: rawTitle ?? "",
      tags: ["fintech", ...(category ? [slugify(category)] : [])],
    });
    if (topic) article.fintechTopics = [topic];
    articles.push(article);
  }
  return articles;
}

async function fetchFintechFeeds(): Promise<Article[]> {
  const results: Article[] = [];
  const groups: FeedConfig[][] = [];
  for (let i = 0; i < FINTECH_FEEDS.length; i += 5) groups.push(FINTECH_FEEDS.slice(i, i + 5));

  for (const group of groups) {
    const settled = await Promise.allSettled(
      group.map((feed) => parseFeed(feed, "fintech", feed.name)),
    );
    for (let i = 0; i < settled.length; i++) {
      const result = settled[i];
      if (result.status === "fulfilled") {
        results.push(...result.value);
      } else {
        console.warn(`  ! Fintech RSS ${group[i].name}: ${(result.reason as Error).message}`);
      }
    }
  }
  return results;
}

interface HnHit {
  objectID: string;
  title?: string;
  url?: string | null;
  story_url?: string | null;
  author?: string;
  created_at?: string;
  points?: number;
  num_comments?: number;
  story_text?: string | null;
}

interface HnResponse {
  hits?: HnHit[];
}

async function fetchFintechHackerNews(): Promise<Article[]> {
  const sinceSec = Math.floor(Date.now() / 1000) - crawlLookbackDays() * 24 * 60 * 60;
  const seen = new Set<string>();
  const articles: Article[] = [];

  for (const query of FINTECH_HN_QUERIES) {
    try {
      const params = new URLSearchParams({
        query,
        tags: "story",
        numericFilters: `created_at_i>${sinceSec},points>3`,
        hitsPerPage: "20",
      });
      const response = await fetchJson<HnResponse>(
        `https://hn.algolia.com/api/v1/search?${params.toString()}`,
        { timeoutMs: 20_000 },
      );
      for (const hit of response.hits ?? []) {
        if (!hit.title || !hit.objectID || seen.has(hit.objectID)) continue;
        seen.add(hit.objectID);
        const discussion = `https://news.ycombinator.com/item?id=${hit.objectID}`;
        const url = isHttpUrl(hit.url) ? hit.url : isHttpUrl(hit.story_url) ? hit.story_url : discussion;
        articles.push(
          createArticle({
            title: hit.title,
            url,
            source: "fintech",
            sourceName: "Hacker News",
            publishedAt: parseDate(hit.created_at, new Date()),
            summary: truncate(hit.story_text || `Hacker News discussion (${query}).`, 300),
            author: hit.author,
            tags: ["fintech", "hackernews"],
            engagement: (hit.points ?? 0) + (hit.num_comments ?? 0) * 2,
          }),
        );
      }
    } catch (error) {
      console.warn(`  ! Fintech HN "${query}": ${(error as Error).message}`);
    }
    await sleep(150);
  }
  return articles;
}

interface DevToArticle {
  id: number;
  title?: string;
  description?: string;
  url?: string;
  canonical_url?: string;
  published_at?: string;
  positive_reactions_count?: number;
  comments_count?: number;
  cover_image?: string | null;
  tag_list?: string[];
  user?: { name?: string };
}

async function fetchFintechDevTo(): Promise<Article[]> {
  const articles: Article[] = [];
  const seen = new Set<string>();

  for (const tag of FINTECH_DEVTO_TAGS) {
    try {
      const items = await fetchJson<DevToArticle[]>(
        `https://dev.to/api/articles?tag=${encodeURIComponent(tag)}&per_page=15`,
        { timeoutMs: 20_000 },
      );
      const cutoff = Date.now() - crawlLookbackDays() * 24 * 60 * 60 * 1000;
      for (const item of items) {
        if (!item.title) continue;
        const url = isHttpUrl(item.canonical_url) ? item.canonical_url : item.url;
        if (!isHttpUrl(url) || seen.has(url)) continue;
        seen.add(url);
        const publishedAt = parseDate(item.published_at, new Date());
        if (new Date(publishedAt).getTime() < cutoff) continue;
        articles.push(
          createArticle({
            title: item.title,
            url,
            source: "fintech",
            sourceName: "DEV Community",
            publishedAt,
            summary: item.description ?? "",
            author: item.user?.name,
            tags: [...(item.tag_list ?? []), "fintech"],
            engagement: (item.positive_reactions_count ?? 0) + (item.comments_count ?? 0) * 2,
            image: item.cover_image ?? undefined,
          }),
        );
      }
    } catch (error) {
      console.warn(`  ! Fintech DEV tag=${tag}: ${(error as Error).message}`);
    }
    await sleep(150);
  }
  return articles;
}

/**
 * Fintech collector: curated migrated list + dedicated fintech RSS feeds +
 * topic searches on Hacker News and DEV.to. Everything is then classified
 * with shared/fintech.ts in run.ts (curated items keep their topic).
 */
export async function fetchFintechArticles(): Promise<Article[]> {
  const [curated, feeds, hackerNews, devto] = await Promise.allSettled([
    fetchCuratedArticles(),
    fetchFintechFeeds(),
    fetchFintechHackerNews(),
    fetchFintechDevTo(),
  ]);

  const all: Article[] = [];
  const parts: [string, PromiseSettledResult<Article[]>][] = [
    ["curated list", curated],
    ["feeds", feeds],
    ["Hacker News search", hackerNews],
    ["DEV.to search", devto],
  ];
  for (const [label, result] of parts) {
    if (result.status === "fulfilled") {
      console.log(`  + Fintech (${label}): ${result.value.length} item(s)`);
      all.push(...result.value);
    } else {
      console.warn(`  ! Fintech ${label}: ${(result.reason as Error).message}`);
    }
  }
  return all;
}
