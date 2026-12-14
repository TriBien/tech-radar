export const FINTECH_TOPICS = [
  "payments",
  "banking-core",
  "risk-fraud",
  "aml-kyc",
  "trust-safety",
  "streaming-ml",
  "graph-analytics",
  "data-platform",
  "crypto-web3",
  "system-design",
] as const;

export type FintechTopic = (typeof FINTECH_TOPICS)[number];

export interface FintechInput {
  title?: string;
  summary?: string;
  problem?: string;
  approach?: string;
  outcome?: string;
  tags?: string[];
  technologies?: { name: string }[];
  topics?: string[];
  fintechTopics?: string[];
  sourceName?: string;
}

export interface FintechMatch {
  isFintech: boolean;
  topics: FintechTopic[];
  score: number;
}

interface TopicMeta {
  label: string;
  description: string;
  color: string;
  keywords: string[];
}

/**
 * Fintech taxonomy, derived from the categories used by the former
 * `fintech` project (Risk/Fraud/AML, payments, banking, streaming/ML,
 * graph analytics, banking architecture, system design, digital banks).
 * `system-design` and `streaming-ml` are supporting topics: on their own
 * they do not make an article fintech — a core money/risk topic must also
 * match (see classifyFintech).
 */
export const FINTECH_TOPIC_META: Record<FintechTopic, TopicMeta> = {
  payments: {
    label: "Payments",
    description: "Payments processing, ledgers, money movement and reconciliation",
    color: "#0ea5e9",
    keywords: [
      "payment processor", "payments platform", "payment processing", "payments infrastructure",
      "card payment", "card payments", "credit card", "debit card", "checkout", "acquiring",
      "issuing", "payout", "money movement", "payment ledger", "ledger", "double-entry",
      "double entry", "reconciliation", "billing system", "invoicing", "payment gateway",
      "payment switch", "settlement", "clearing", "real-time payments", "instant payments",
      "pix ", " sepa", "ach payments", "wire transfer", "remittance", "merchant payments",
    ],
  },
  "banking-core": {
    label: "Banking & core banking",
    description: "Core banking platforms, digital banks and banking architecture",
    color: "#6366f1",
    keywords: [
      "core banking", "banking platform", "banking architecture", "digital bank", "digital banking",
      "neobank", "neo-bank", "challenger bank", "bank modernization", "bank modernisation",
      "banking transformation", "banking system", "banking infrastructure", "card processor",
      "accounts platform", "deposit platform", "lending platform", "loan origination",
      "mortgage platform", "open banking", "banking-as-a-service", "baas",
    ],
  },
  "risk-fraud": {
    label: "Risk & fraud",
    description: "Fraud detection/prevention, risk engines and risk scoring",
    color: "#ef4444",
    keywords: [
      "fraud detection", "fraud prevention", "fraudulent transaction", "fraudulent transactions",
      "risk engine", "risk scoring", "risk score", "risk decisioning", "chargeback",
      "account takeover", "payment fraud", "transaction fraud", "card fraud", "friendly fraud",
      "risk platform", "rules engine", "risk model", "credit risk", "underwriting",
      "identity fraud", "synthetic identity", "device fingerprinting", "velocity checks",
    ],
  },
  "aml-kyc": {
    label: "AML, KYC & compliance",
    description: "Anti-money laundering, transaction monitoring, KYC and sanctions",
    color: "#f59e0b",
    keywords: [
      "anti-money laundering", "anti money laundering", "aml", "transaction monitoring",
      "kyc", "know your customer", "identity verification", "sanctions screening",
      "sanctions list", "suspicious activity", "sar filing", "suspicious activity report",
      "financial crime", "money laundering", "customer due diligence", "enhanced due diligence",
      "compliance architecture", "compliance platform", "screening engine", "watchlist screening",
      "pep screening", "transaction surveillance",
    ],
  },
  "trust-safety": {
    label: "Trust & safety / abuse",
    description: "Anti-abuse, spam/bot defence and platform integrity",
    color: "#8b5cf6",
    keywords: [
      "trust and safety", "trust & safety", "anti-abuse", "abuse detection", "spam detection",
      "bot detection", "bot management", "fake account", "inauthentic", "platform integrity",
      "anomaly detection", "fraud syndicate", "promo abuse", "referral abuse", "account abuse",
    ],
  },
  "streaming-ml": {
    label: "Streaming & ML infra",
    description: "Real-time streaming and ML infrastructure for risk decisioning",
    color: "#ec4899",
    keywords: [
      "real-time fraud", "real time fraud", "streaming fraud", "feature store", "feature serving",
      "feature engineering", "ml platform", "machine learning platform", "mlops", "model serving",
      "online inference", "real-time scoring", "real-time decisioning", "low latency", "sub-100",
      "kafka", "flink", "ksql", "stream processing", "event streaming",
    ],
  },
  "graph-analytics": {
    label: "Graph analytics & GNN",
    description: "Graph databases, graph ML and network analysis for financial crime",
    color: "#10b981",
    keywords: [
      "graph neural network", "graph neural networks", "gnn", "graph analytics", "graph database",
      "graph ml", "link analysis", "network analysis", "entity resolution", "relationship graph",
      "graph anomaly", "neo4j", "neptune", "tigergraph",
    ],
  },
  "data-platform": {
    label: "Data platforms",
    description: "Data engineering, lakehouses and analytics for financial systems",
    color: "#06b6d4",
    keywords: [
      "data pipeline", "data engineering", "lakehouse", "data lake", "data warehouse",
      "financial data", "transaction data", "ledger data", "regulatory reporting",
      "data platform", "etl", "change data capture", "cdc",
    ],
  },
  "crypto-web3": {
    label: "Crypto & digital assets",
    description: "Crypto exchanges, custody, stablecoins and on-chain systems",
    color: "#f97316",
    keywords: [
      "crypto exchange", "cryptocurrency", "digital asset", "stablecoin", "custody", "wallet infrastructure",
      "blockchain", "on-chain", "tokenization", "tokenisation", "cbdc", "central bank digital currency",
      "crypto payments", "digital assets platform",
    ],
  },
  "system-design": {
    label: "System design & architecture",
    description: "Architecture and system-design write-ups of financial systems",
    color: "#64748b",
    keywords: [
      "system design", "software architecture", "system architecture", "architecture blueprint",
      "reference architecture", "distributed system", "microservices", "event-driven architecture",
      "event sourcing", "cqrs", "scaling", "high availability", "idempotency", "exactly-once",
      "consistency", "resilient financial", "resilient payment", "financial software platform",
    ],
  },
};

const CORE_TOPICS: ReadonlySet<FintechTopic> = new Set([
  "payments",
  "banking-core",
  "risk-fraud",
  "aml-kyc",
  "crypto-web3",
]);

/**
 * Map a curated category label from fintech_urls.txt (e.g. the former
 * fintech project's categories) to a fintech topic id.
 */
const CATEGORY_TOPIC_MAP: Record<string, FintechTopic> = {
  "real-time fraud detection": "risk-fraud",
  "aml & transaction monitoring": "aml-kyc",
  "aml, sanctions & kyc": "aml-kyc",
  "graph analytics & gnn": "graph-analytics",
  "risk scoring & platform architecture": "risk-fraud",
  "payments & fintech": "payments",
  "marketplaces & consumer platforms": "trust-safety",
  "digital banks & crypto": "banking-core",
  "streaming & feature infrastructure": "streaming-ml",
  "cloud architectures": "data-platform",
  "system design": "system-design",
  "vendor engineering & applied ml": "risk-fraud",
  "talks & case studies": "system-design",
  "research & open source": "graph-analytics",
  "research & other": "system-design",
  "banking architecture": "banking-core",
  "banking videos & talks": "banking-core",
  "blog hubs & indexes": "payments",
};

export function fintechTopicForCategory(category: string | undefined): FintechTopic | undefined {
  if (!category) return undefined;
  return CATEGORY_TOPIC_MAP[category.trim().toLowerCase()];
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * One alternation regex per topic instead of one regex per keyword: the
 * classifier runs over thousands of articles on every collection build, and
 * this keeps it to a single test per field. Keywords are ordered longest
 * first so multi-word phrases win over their shorter prefixes.
 */
const COMPILED: { id: FintechTopic; pattern: RegExp }[] = FINTECH_TOPICS.map((id) => ({
  id,
  pattern: new RegExp(
    `(^|[^a-z0-9])(?:${[...FINTECH_TOPIC_META[id].keywords]
      .sort((a, b) => b.length - a.length)
      .map(escapeRegex)
      .join("|")})([^a-z0-9]|$)`,
    "i",
  ),
}));

function normalize(value: string | undefined): string {
  return (value ?? "").toLowerCase().trim();
}

export function classifyFintech(input: FintechInput): FintechMatch {
  const title = normalize(input.title);
  const body = normalize(
    [input.summary, input.problem, input.approach, input.outcome].filter(Boolean).join(" "),
  );
  const tags = (input.tags ?? []).map(normalize).filter(Boolean);
  const technologies = (input.technologies ?? []).map((tech) => normalize(tech.name)).filter(Boolean);
  const sourceName = normalize(input.sourceName);

  const storedTopics = (input.fintechTopics ?? []).filter((topic): topic is FintechTopic =>
    (FINTECH_TOPICS as readonly string[]).includes(topic),
  );

  const scores = new Map<FintechTopic, number>();
  let hasCoreStrongSignal = false;
  let total = 0;

  for (const { id, pattern } of COMPILED) {
    let score = 0;
    const inTitle = title.length > 0 && pattern.test(title);
    const inTags = tags.some((tag) => pattern.test(tag));

    if (inTitle) score += 3;
    if (body.length > 0 && pattern.test(body)) score += 1;
    if (inTags) score += 2.5;
    if (technologies.some((technology) => pattern.test(technology))) score += 2.5;

    // Curated fintech sources are fintech by definition.
    if (id === "payments" && (tags.includes("fintech") || sourceName.includes("fintech"))) {
      score += 1;
    }

    if (score > 0) {
      scores.set(id, score);
      total += score;
      if (CORE_TOPICS.has(id) && (inTitle || inTags)) hasCoreStrongSignal = true;
    }
  }

  const ranked = [...scores.entries()]
    .filter(([, score]) => score >= 1.5)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);

  const coreRanked = ranked.filter((id) => CORE_TOPICS.has(id));
  const isFintech =
    storedTopics.length > 0 ||
    (hasCoreStrongSignal && ranked.length >= 1) ||
    coreRanked.length >= 2 ||
    (coreRanked.length >= 1 && total >= 4);

  const topics = [...new Set([...storedTopics, ...ranked])].slice(0, 5);
  return {
    isFintech,
    topics: isFintech ? topics : [],
    score: Math.round(total * 10) / 10,
  };
}

/**
 * Single definition of "this post belongs to the Fintech collection", shared
 * by the Fintech and System Design views so the two tabs can never disagree.
 * Posts from a curated fintech source are fintech by definition; every other
 * post must carry stored fintech topics or match the classifier.
 *
 * Results are memoized per article object: a collection build classifies
 * thousands of posts, and the dataset is immutable in the app, so a cache hit
 * is always valid.
 */
const MEMBERSHIP_CACHE = new WeakMap<FintechInput, FintechMatch>();

export function fintechMembership(input: FintechInput & { source?: string }): FintechMatch {
  const cached = MEMBERSHIP_CACHE.get(input);
  if (cached) return cached;
  const match = classifyFintech(input);
  const result: FintechMatch = {
    ...match,
    isFintech: input.source === "fintech" || match.isFintech,
  };
  MEMBERSHIP_CACHE.set(input, result);
  return result;
}
