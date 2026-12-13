import Parser from "rss-parser";
import type { Article, SourceKind } from "../../shared/types.js";
import { FEEDS, type FeedConfig, crawlLookbackDays } from "../config.js";
import { fetchText } from "../lib/http.js";
import { daysAgo, parseDate } from "../lib/util.js";
import { createArticle, isHttpUrl } from "./common.js";

interface RssItem {
  title?: string;
  link?: string;
  guid?: string;
  pubDate?: string;
  isoDate?: string;
  creator?: string;
  author?: string;
  content?: string;
  contentSnippet?: string;
  summary?: string;
  categories?: string[];
  enclosure?: { url?: string };
  "dc:creator"?: string;
}

const parser: Parser<unknown, RssItem> = new Parser();

/**
 * Some feed URLs now return an HTML app shell with HTTP 200 (SPA fallback,
 * bot wall, moved feed — e.g. cursor.com/rss.xml). Feeding that to the XML
 * parser surfaces a cryptic SAX error ("Invalid character in entity name …
 * Char: &" from inline JavaScript). Detect it up front and fail with a
 * message that names the actual problem.
 */
function assertLooksLikeFeed(xml: string, feed: FeedConfig): void {
  const head = xml.replace(/^\uFEFF/, "").trimStart().slice(0, 512).toLowerCase();
  const looksLikeFeed =
    head.startsWith("<?xml") ||
    head.startsWith("<rss") ||
    head.startsWith("<feed") ||
    head.startsWith("<rdf");
  if (!looksLikeFeed) {
    const kind = head.startsWith("<!doctype") || head.startsWith("<html") ? "HTML" : "non-XML";
    throw new Error(
      `Not an XML feed — ${feed.url} returned ${kind} instead of RSS/Atom (feed moved or removed?)`,
    );
  }
}

export async function parseFeed(
  feed: FeedConfig,
  source: SourceKind = "rss",
  sourceName: string = feed.name,
): Promise<Article[]> {
  const xml = await fetchText(feed.url, { timeoutMs: 25_000, retries: 1 });
  assertLooksLikeFeed(xml, feed);
  const parsed = await parser.parseString(xml);
  const cutoff = daysAgo(crawlLookbackDays() + 1).getTime();
  const articles: Article[] = [];

  for (const item of parsed.items ?? []) {
    const link = item.link || item.guid;
    if (!isHttpUrl(link) || !item.title) continue;

    const publishedAt = parseDate(item.isoDate || item.pubDate, new Date());
    // Feeds sometimes omit dates; keep those, but drop clearly old items.
    if ((item.isoDate || item.pubDate) && new Date(publishedAt).getTime() < cutoff) continue;

    const summary = item.contentSnippet || item.summary || item.content || "";
    const categories = (item.categories ?? []).filter(
      (category): category is string => typeof category === "string",
    );

    articles.push(
      createArticle({
        title: item.title,
        url: link,
        source,
        sourceName,
        publishedAt,
        summary,
        author: item.creator || item["dc:creator"] || item.author,
        tags: [...(feed.tags ?? []), ...categories].slice(0, 6),
        engagement: 0,
        image: item.enclosure?.url,
      }),
    );
  }

  return articles;
}

export async function fetchRss(): Promise<Article[]> {
  const results: Article[] = [];
  const groups = chunk(FEEDS, 5);

  for (const group of groups) {
    const settled = await Promise.allSettled(group.map((feed) => parseFeed(feed)));
    for (let i = 0; i < settled.length; i++) {
      const result = settled[i];
      if (result.status === "fulfilled") {
        results.push(...result.value);
      } else {
        console.warn(`  ! RSS ${group[i].name}: ${(result.reason as Error).message}`);
      }
    }
  }

  return results;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
