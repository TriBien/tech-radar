import type { Article, Quadrant, Ring, TechnologyMention } from "../../shared/types.js";
import { QUADRANTS, RINGS } from "../../shared/types.js";
import { postJson } from "./http.js";
import {
  canonicalTech,
  extractTechnologies,
  inferTags,
  normalizeTechName,
} from "./heuristics.js";
import { mapLimit, stripHtml, truncate } from "./util.js";

// Free-provider fallback chain (all OpenAI-compatible chat-completions APIs;
// only keys — no credit cards — are required):
//   1. Groq (default): LLM_API_KEY or GROQ_API_KEY, model openai/gpt-oss-120b.
//      LLM_BASE_URL / LLM_MODEL override this primary provider (a custom
//      LLM_BASE_URL without LLM_MODEL leaves the primary unconfigured).
//   2. OpenRouter free router: OPENROUTER_API_KEY, model openrouter/free
//      (auto-selects a free model supporting response_format).
//   3. Google Gemini: GEMINI_API_KEY (or GOOGLE_API_KEY), model
//      gemini-3.8-flash via the OpenAI-compatible endpoint.
// Optional per-provider overrides: OPENROUTER_BASE_URL / OPENROUTER_MODEL,
// GEMINI_BASE_URL / GEMINI_MODEL. A batch that fails on one provider is
// retried on the next configured provider.
//
// There is deliberately no GITHUB_TOKEN fallback: the former default, GitHub
// Models (models.github.ai), was retired on 2026-07-30 and now answers every
// request with HTTP 200 + plain-text "OK", which used to surface as a cryptic
// `Unexpected token 'O', "OK" is not valid JSON` per batch. That endpoint is
// explicitly rejected below.
const DEFAULT_BASE_URL = "https://api.groq.com/openai/v1";
const DEFAULT_MODEL = "openai/gpt-oss-120b";
const OPENROUTER_DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
const OPENROUTER_DEFAULT_MODEL = "openrouter/free";
const GEMINI_DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai";
const GEMINI_DEFAULT_MODEL = "gemini-3.8-flash";

const BATCH_SIZE = 5;
const MAX_EXCERPT = 1100;

interface LlmProvider {
  name: string;
  baseUrl: string;
  model: string;
  apiKey: string;
}

function envTrim(name: string): string {
  return (process.env[name] || "").trim();
}

function normalizeBaseUrl(value: string): string {
  return value.replace(/\/$/, "");
}

function isRetiredGithubModelsEndpoint(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname === "models.github.ai";
  } catch {
    return false;
  }
}

function buildProviders(): LlmProvider[] {
  const providers: LlmProvider[] = [];

  const customBaseUrl = normalizeBaseUrl(envTrim("LLM_BASE_URL"));
  providers.push({
    name: customBaseUrl ? "custom" : "Groq (free)",
    baseUrl: customBaseUrl || DEFAULT_BASE_URL,
    model: envTrim("LLM_MODEL") || (customBaseUrl ? "" : DEFAULT_MODEL),
    apiKey: envTrim("LLM_API_KEY") || envTrim("GROQ_API_KEY"),
  });

  const openRouterKey = envTrim("OPENROUTER_API_KEY");
  if (openRouterKey) {
    providers.push({
      name: "OpenRouter (free)",
      baseUrl: normalizeBaseUrl(envTrim("OPENROUTER_BASE_URL")) || OPENROUTER_DEFAULT_BASE_URL,
      model: envTrim("OPENROUTER_MODEL") || OPENROUTER_DEFAULT_MODEL,
      apiKey: openRouterKey,
    });
  }

  const geminiKey = envTrim("GEMINI_API_KEY") || envTrim("GOOGLE_API_KEY");
  if (geminiKey) {
    providers.push({
      name: "Gemini (free)",
      baseUrl: normalizeBaseUrl(envTrim("GEMINI_BASE_URL")) || GEMINI_DEFAULT_BASE_URL,
      model: envTrim("GEMINI_MODEL") || GEMINI_DEFAULT_MODEL,
      apiKey: geminiKey,
    });
  }

  return providers.filter(
    (provider) =>
      Boolean(provider.apiKey && provider.baseUrl && provider.model) &&
      !isRetiredGithubModelsEndpoint(provider.baseUrl),
  );
}

const PROVIDERS: LlmProvider[] = buildProviders();
const primaryBaseUrl = normalizeBaseUrl(envTrim("LLM_BASE_URL")) || DEFAULT_BASE_URL;

export function llmAvailable(): boolean {
  return PROVIDERS.length > 0;
}

/** Configured provider names, for run logging/diagnostics. */
export function llmProviderNames(): string[] {
  return PROVIDERS.map((provider) => provider.name);
}

/** Human-readable reason the LLM is disabled, for run logging. */
export function llmUnavailableReason(): string {
  if (llmAvailable()) return "";
  if (isRetiredGithubModelsEndpoint(primaryBaseUrl)) {
    return (
      "LLM_BASE_URL points at models.github.ai, but GitHub Models was retired on " +
      "2026-07-30 and the endpoint now returns plain-text \"OK\" for every request. " +
      "Unset LLM_BASE_URL/LLM_MODEL to use the free Groq default, or point them at " +
      "another OpenAI-compatible provider; using heuristic enrichment."
    );
  }
  return (
    "No LLM API key configured — set any free key: LLM_API_KEY/GROQ_API_KEY (Groq, " +
    "console.groq.com), OPENROUTER_API_KEY (openrouter.ai) or GEMINI_API_KEY " +
    "(Google AI Studio); using heuristic enrichment."
  );
}

export interface Enrichment {
  summary: string;
  problem?: string;
  approach?: string;
  outcome?: string;
  technologies: TechnologyMention[];
  tags: string[];
}

interface LlmArticle {
  id?: string;
  summary?: string;
  problem?: string;
  approach?: string;
  outcome?: string;
  technologies?: { name?: string; quadrant?: string; ring?: string }[];
  tags?: string[];
}

interface ChatResponse {
  choices?: { message?: { content?: string } }[];
}

const SYSTEM_PROMPT = `You are an analyst building a technology radar for solution architects.
For each engineering article, extract:
- summary: 2-3 crisp sentences on what was done and the result.
- problem: the concrete real-world problem the team faced (1 sentence).
- approach: how they used the technology to solve it (1-2 sentences).
- outcome: the measurable/qualitative result (1 sentence). Use "Not stated" if absent.
- technologies: 1-5 specific technologies central to the work.
- tags: 2-4 lowercase topical tags.

For each technology choose a quadrant from exactly: ${QUADRANTS.join(", ")}.
Choose a ring from exactly: ${RINGS.join(", ")}. Rings mean:
Adopt = proven, use with confidence; Trial = worth pursuing in low-risk projects;
Assess = worth exploring/keeping an eye on; Hold = avoid for new work.

Only use facts supported by the provided text. Do not invent metrics.
Respond with JSON only, matching:
{"articles":[{"id":"...","summary":"...","problem":"...","approach":"...","outcome":"...","technologies":[{"name":"...","quadrant":"...","ring":"..."}],"tags":["..."]}]}`;

function buildUserPrompt(articles: Article[]): string {
  const items = articles.map((article) => ({
    id: article.id,
    title: article.title,
    source: article.sourceName,
    url: article.url,
    excerpt: truncate(stripHtml(article.summary), MAX_EXCERPT),
  }));
  return `Analyse these ${items.length} article(s):\n${JSON.stringify(items, null, 2)}`;
}

function extractJson(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("No JSON object found in LLM response");
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

function asQuadrant(value: string | undefined): Quadrant | undefined {
  if (!value) return undefined;
  return QUADRANTS.find((q) => q.toLowerCase() === value.trim().toLowerCase());
}

function asRing(value: string | undefined): Ring | undefined {
  if (!value) return undefined;
  return RINGS.find((r) => r.toLowerCase() === value.trim().toLowerCase());
}

function normaliseTechnologies(
  raw: LlmArticle["technologies"],
  fallbackText: string,
): TechnologyMention[] {
  const result = new Map<string, TechnologyMention>();

  for (const item of raw ?? []) {
    if (!item?.name) continue;
    const known = normalizeTechName(item.name);
    const quadrant = asQuadrant(item.quadrant) ?? known?.quadrant ?? "Tools";
    const ring = asRing(item.ring) ?? known?.ring ?? "Assess";
    const tech = canonicalTech(item.name, quadrant, ring);
    if (!tech.name) continue;
    result.set(tech.name.toLowerCase(), {
      name: tech.name,
      quadrant: known?.quadrant ?? quadrant,
      ring,
    });
  }

  for (const tech of extractTechnologies(fallbackText, 5)) {
    if (!result.has(tech.name.toLowerCase())) {
      result.set(tech.name.toLowerCase(), tech);
    }
  }

  return [...result.values()].slice(0, 6);
}

function cleanText(value: string | undefined, max: number): string | undefined {
  if (!value || typeof value !== "string") return undefined;
  const text = stripHtml(value).trim();
  if (!text || text.toLowerCase() === "not stated") return undefined;
  return truncate(text, max);
}

function toEnrichment(raw: LlmArticle, article: Article): Enrichment {
  const fallbackText = `${article.title}. ${stripHtml(article.summary)}`;
  const summary =
    cleanText(raw.summary, 500) ||
    truncate(stripHtml(article.summary) || article.title, 300);
  const tags = Array.isArray(raw.tags)
    ? raw.tags
        .filter((tag): tag is string => typeof tag === "string")
        .map((tag) => tag.toLowerCase().trim())
        .filter(Boolean)
        .slice(0, 5)
    : [];

  return {
    summary,
    problem: cleanText(raw.problem, 320),
    approach: cleanText(raw.approach, 380),
    outcome: cleanText(raw.outcome, 280),
    technologies: normaliseTechnologies(raw.technologies, fallbackText),
    tags: tags.length ? tags : inferTags(fallbackText, 4),
  };
}

async function requestBatch(
  articles: Article[],
  provider: LlmProvider,
): Promise<Map<string, Enrichment>> {
  const body = {
    model: provider.model,
    temperature: 0.2,
    max_tokens: 3000,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: buildUserPrompt(articles) },
    ],
  };

  const response = await postJson<ChatResponse>(`${provider.baseUrl}/chat/completions`, body, {
    timeoutMs: 90_000,
    // Free tiers 429 on tokens/minute — retry (Retry-After aware), then let
    // enrichWithLlm fall through to the next provider in the chain.
    retries: 2,
    headers: { authorization: `Bearer ${provider.apiKey}` },
  });

  const content = response.choices?.[0]?.message?.content;
  if (!content || content.trim() === "OK") {
    throw new Error("LLM returned no usable content");
  }

  const parsed = extractJson(content) as { articles?: LlmArticle[] };
  const list = Array.isArray(parsed.articles) ? parsed.articles : [];
  if (list.length === 0) {
    throw new Error(`${provider.name} returned no articles`);
  }
  const byId = new Map(articles.map((article) => [article.id, article]));
  const result = new Map<string, Enrichment>();

  for (let index = 0; index < list.length; index++) {
    const raw = list[index];
    const article = (raw.id ? byId.get(raw.id) : undefined) ?? articles[index];
    if (!article) continue;
    result.set(article.id, toEnrichment(raw, article));
  }

  return result;
}

/**
 * Enrich articles with an OpenAI-compatible chat model. Returns only the
 * articles that were successfully processed; callers should fall back to
 * heuristics for the rest.
 */
/** Errors that will fail identically for the rest of the run on this provider. */
function isProviderFatal(message: string): boolean {
  // 400 included: e.g. Gemini reports an invalid key as HTTP 400
  // INVALID_ARGUMENT, and a shape the provider rejects fails every batch.
  return (
    message.startsWith("Non-JSON response") ||
    /HTTP (400|401|403|404|429)\b/.test(message)
  );
}

export async function enrichWithLlm(articles: Article[]): Promise<Map<string, Enrichment>> {
  if (!llmAvailable() || articles.length === 0) return new Map();

  const batches: Article[][] = [];
  for (let i = 0; i < articles.length; i += BATCH_SIZE) {
    batches.push(articles.slice(i, i + BATCH_SIZE));
  }

  // Try providers in order per batch. A provider that fails fatally (bad key,
  // model gone, rate-limited after retries, non-JSON body) is skipped for the
  // rest of the run; when every configured provider is dead, remaining
  // batches are skipped instead of repeating identical warnings.
  const deadProviders = new Set<string>();
  let fallbackLogged = false;
  let allDeadLogged = false;

  async function requestBatchWithFallback(
    batch: Article[],
  ): Promise<Map<string, Enrichment>> {
    for (const [index, provider] of PROVIDERS.entries()) {
      if (deadProviders.has(provider.name)) continue;
      try {
        const result = await requestBatch(batch, provider);
        if (index > 0 && !fallbackLogged) {
          fallbackLogged = true;
          console.log(`  LLM fallback succeeded via ${provider.name}.`);
        }
        return result;
      } catch (error) {
        const message = (error as Error).message;
        if (isProviderFatal(message)) deadProviders.add(provider.name);
        const moreProviders = PROVIDERS.some(
          (candidate) => !deadProviders.has(candidate.name),
        );
        console.warn(
          `  ! LLM ${provider.name} batch failed: ${message}` +
            (moreProviders ? " — trying next provider" : ""),
        );
      }
    }
    if (deadProviders.size >= PROVIDERS.length && !allDeadLogged) {
      allDeadLogged = true;
      console.warn(
        "  ! All configured LLM providers unavailable; skipping remaining LLM batches.",
      );
    }
    return new Map<string, Enrichment>();
  }

  const results = await mapLimit(batches, 2, async (batch) => {
    if (deadProviders.size >= PROVIDERS.length) return new Map<string, Enrichment>();
    return requestBatchWithFallback(batch);
  });

  const merged = new Map<string, Enrichment>();
  for (const map of results) {
    for (const [id, value] of map) merged.set(id, value);
  }
  return merged;
}
