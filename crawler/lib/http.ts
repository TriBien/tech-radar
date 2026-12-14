import { USER_AGENT } from "../config.js";
import { sleep } from "./util.js";

export interface FetchOptions {
  timeoutMs?: number;
  retries?: number;
  headers?: Record<string, string>;
}

export async function fetchText(url: string, options: FetchOptions = {}): Promise<string> {
  const { timeoutMs = 20_000, retries = 2, headers = {} } = options;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          "user-agent": USER_AGENT,
          accept: "application/json, application/rss+xml, application/atom+xml, text/xml, text/html;q=0.9, */*;q=0.8",
          ...headers,
        },
        redirect: "follow",
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} for ${url}`);
      }
      return await response.text();
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await sleep(700 * (attempt + 1));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export async function fetchJson<T>(url: string, options: FetchOptions = {}): Promise<T> {
  const text = await fetchText(url, {
    ...options,
    headers: { accept: "application/json", ...options.headers },
  });
  return JSON.parse(text) as T;
}

/** POST an application/x-www-form-urlencoded body and parse a JSON response. */
export async function postForm<T>(
  url: string,
  form: Record<string, string>,
  options: FetchOptions = {},
): Promise<T> {
  const { timeoutMs = 30_000, retries = 0, headers = {} } = options;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "user-agent": USER_AGENT,
          ...headers,
        },
        body: new URLSearchParams(form).toString(),
      });
      const text = await response.text();
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
      }
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new Error(
          `Non-JSON response from ${url} (HTTP ${response.status}, ` +
            `content-type: ${response.headers.get("content-type") ?? "unknown"}): ` +
            `${JSON.stringify(text.slice(0, 120))}`,
        );
      }
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await sleep(1500 * (attempt + 1));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export async function postJson<T>(
  url: string,
  body: unknown,
  options: FetchOptions = {},
): Promise<T> {
  const { timeoutMs = 60_000, retries = 1, headers = {} } = options;
  let lastError: unknown;
  let retryAfterMs: number | null = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    retryAfterMs = null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          "user-agent": USER_AGENT,
          ...headers,
        },
        body: JSON.stringify(body),
      });
      const text = await response.text();
      if (!response.ok) {
        if (response.status === 429) {
          // Free tiers rate-limit aggressively (e.g. tokens/minute): honour
          // Retry-After instead of hammering with a fixed short backoff.
          const seconds = Number(response.headers.get("retry-after"));
          retryAfterMs =
            Number.isFinite(seconds) && seconds >= 0
              ? Math.min(seconds * 1000, 30_000)
              : Math.min(5000 * (attempt + 1), 30_000);
        }
        throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
      }
      try {
        return JSON.parse(text) as T;
      } catch {
        // A 200 with a non-JSON body (e.g. GitHub Models' post-retirement
        // plain-text "OK") is a dead/misconfigured endpoint, not a transient
        // failure — say so plainly and don't retry it.
        throw new Error(
          `Non-JSON response from ${url} (HTTP ${response.status}, ` +
            `content-type: ${response.headers.get("content-type") ?? "unknown"}): ` +
            `${JSON.stringify(text.slice(0, 120))} — check the provider base URL and model`,
        );
      }
    } catch (error) {
      lastError = error;
      // Non-JSON bodies and auth/not-found errors won't fix themselves on a
      // retry — fail fast so callers can fall through to the next provider.
      const nonRetryable =
        error instanceof Error &&
        (error.message.startsWith("Non-JSON response") || /^HTTP (400|401|403|404)\b/.test(error.message));
      if (!nonRetryable && attempt < retries) {
        await sleep(retryAfterMs ?? 1500 * (attempt + 1));
      } else if (nonRetryable) {
        break;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
