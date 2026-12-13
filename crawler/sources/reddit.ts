import type { Article } from "../../shared/types.js";
import { REDDIT } from "../config.js";
import { fetchJson, postForm } from "../lib/http.js";
import { parseDate, sleep, summarizeText } from "../lib/util.js";
import { createArticle, isHttpUrl } from "./common.js";

interface RedditChild {
  data?: {
    title?: string;
    url?: string;
    permalink?: string;
    selftext?: string;
    author?: string;
    created_utc?: number;
    score?: number;
    num_comments?: number;
    subreddit?: string;
    thumbnail?: string;
    link_flair_text?: string;
    is_self?: boolean;
  };
}

interface RedditListing {
  data?: { children?: RedditChild[] };
}

interface RedditToken {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
}

let cachedToken: { value: string; expiresAt: number } | null = null;

/**
 * Application-only OAuth token (`client_credentials` grant). Reddit shut
 * down unauthenticated .json access in 2026 — anonymous requests 403,
 * especially from datacenter IPs such as GitHub Actions runners — so
 * authenticated access via oauth.reddit.com is the reliable path.
 * Requires REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET from an app registered
 * at https://www.reddit.com/prefs/apps.
 */
async function fetchAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken.value;
  }

  const basic = Buffer.from(`${REDDIT.clientId}:${REDDIT.clientSecret}`).toString("base64");
  const token = await postForm<RedditToken>(
    REDDIT.tokenUrl,
    { grant_type: "client_credentials" },
    {
      timeoutMs: 20_000,
      retries: 0,
      headers: {
        authorization: `Basic ${basic}`,
        "user-agent": REDDIT.userAgent,
      },
    },
  );
  if (!token.access_token) {
    throw new Error("Reddit token response contained no access_token");
  }

  cachedToken = {
    value: token.access_token,
    expiresAt: Date.now() + (token.expires_in ?? 3600) * 1000,
  };
  return cachedToken.value;
}

function listingRequest(subreddit: string, token: string | null): { url: string; headers: Record<string, string> } {
  const query = `t=${REDDIT.timeframe}&limit=${REDDIT.limit}&raw_json=1`;
  const headers: Record<string, string> = {
    accept: "application/json",
    "user-agent": REDDIT.userAgent,
  };
  if (token) {
    headers.authorization = `Bearer ${token}`;
    return { url: `${REDDIT.oauthBaseUrl}/r/${subreddit}/top?${query}`, headers };
  }
  return {
    url: `${REDDIT.anonymousBaseUrl}/r/${subreddit}/top.json?${query}`,
    headers,
  };
}

async function fetchSubreddit(subreddit: string, token: string | null): Promise<Article[]> {
  const { url, headers } = listingRequest(subreddit, token);
  const listing = await fetchJson<RedditListing>(url, {
    timeoutMs: 20_000,
    // 403/401 responses are policy blocks, not transients — don't retry.
    retries: 0,
    headers,
  });

  const articles: Article[] = [];
  for (const child of listing.data?.children ?? []) {
    const data = child.data;
    if (!data?.title) continue;
    const permalink = data.permalink ? `https://www.reddit.com${data.permalink}` : "";
    const postUrl = data.is_self || !isHttpUrl(data.url) ? permalink : data.url;
    if (!isHttpUrl(postUrl)) continue;

    const thumbnail = data.thumbnail?.startsWith("http") ? data.thumbnail : undefined;
    articles.push(
      createArticle({
        title: data.title,
        url: postUrl,
        source: "reddit",
        sourceName: `r/${data.subreddit ?? subreddit}`,
        publishedAt: parseDate(
          data.created_utc ? new Date(data.created_utc * 1000).toISOString() : undefined,
          new Date(),
        ),
        summary: summarizeText(data.selftext || "", 500) || data.title,
        author: data.author,
        tags: [data.subreddit ?? subreddit, data.link_flair_text].filter(Boolean) as string[],
        engagement: (data.score ?? 0) + (data.num_comments ?? 0) * 2,
        image: thumbnail,
      }),
    );
  }
  return articles;
}

export async function fetchReddit(): Promise<Article[]> {
  const hasCredentials = Boolean(REDDIT.clientId && REDDIT.clientSecret);
  let token: string | null = null;

  if (hasCredentials) {
    try {
      token = await fetchAccessToken();
    } catch (error) {
      // Bad/expired credentials will fail every subreddit identically —
      // warn once instead of once per subreddit.
      console.warn(
        `  ! Reddit OAuth token request failed: ${(error as Error).message} ` +
          "(check REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET); skipping Reddit.",
      );
      return [];
    }
  }

  const results: Article[] = [];
  let blocked = 0;

  for (const subreddit of REDDIT.subreddits) {
    try {
      results.push(...(await fetchSubreddit(subreddit, token)));
    } catch (error) {
      const message = (error as Error).message;
      if (/HTTP 403\b/.test(message)) {
        blocked++;
      } else {
        console.warn(`  ! Reddit r/${subreddit}: ${message}`);
      }
    }
    // Respect Reddit's request-rate guidance between listings.
    await sleep(250);
  }

  if (blocked > 0) {
    console.warn(
      token
        ? `  ! Reddit blocked authenticated requests (HTTP 403) for ${blocked} subreddit(s); ` +
            "check the registered app's permissions/access. Continuing without Reddit."
        : `  ! Reddit anonymous access blocked (HTTP 403) for ${blocked} subreddit(s) — ` +
            "unauthenticated .json access was shut down by Reddit and datacenter IPs " +
            "are rejected. Set REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET (app at " +
            "reddit.com/prefs/apps) to collect via OAuth. Continuing without Reddit.",
    );
  }
  return results;
}
