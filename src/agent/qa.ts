import { sha256Hex } from "../core/hash.js";
import type { PolicySnapshot, QACitation, QAResponse } from "../core/types.js";
import type { EvidenceStore } from "../connectors/box.js";
import type { OpenRouterConnectorClient } from "../connectors/openrouter.js";

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "your", "their", "about",
  "can", "does", "use", "using", "what", "which", "how", "are", "was", "were",
  "have", "has", "will", "would", "into", "they", "them", "our", "you", "my",
  "apps", "app", "service", "services", "policy", "policies", "terms", "say", "says"
]);

const KNOWN_SERVICES = [
  "spotify", "dropbox", "notion", "figma", "github", "discord", "reddit", "openai",
  "anthropic", "slack", "zoom", "adobe", "canva", "stripe", "linkedin", "substack",
  "linear", "vercel", "cloudflare"
];

export type SemanticRetriever = (question: string, topK: number) => Promise<QACitation[] | null>;

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

function detectMentionedServices(question: string, snapshots: PolicySnapshot[]): Set<string> {
  const qLower = question.toLowerCase();
  const mentioned = new Set<string>();
  const candidates = new Set<string>([
    ...KNOWN_SERVICES,
    ...snapshots.map((s) => s.serviceId.toLowerCase()),
    ...snapshots.map((s) => s.serviceName.toLowerCase())
  ]);
  for (const name of candidates) {
    if (name.length >= 2 && new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(qLower)) {
      mentioned.add(name);
    }
  }
  return mentioned;
}

function searchSnapshotsLocally(question: string, snapshots: PolicySnapshot[], topK = 4): QACitation[] {
  const mentioned = detectMentionedServices(question, snapshots);
  const contentTokens = tokenize(question).filter((t) => !mentioned.has(t));
  if (contentTokens.length === 0) return [];

  // Deduplicate to latest stored snapshot per service + docType
  const latestMap = new Map<string, PolicySnapshot>();
  for (const snap of snapshots) {
    const k = `${snap.serviceId}:${snap.docType}`;
    const prev = latestMap.get(k);
    if (!prev || snap.effectiveDate >= prev.effectiveDate) {
      latestMap.set(k, snap);
    }
  }

  const scored: QACitation[] = [];

  for (const snap of latestMap.values()) {
    // If the user explicitly asked about a specific service, NEVER answer using a different service
    if (mentioned.size > 0) {
      const matchesService =
        mentioned.has(snap.serviceId.toLowerCase()) ||
        mentioned.has(snap.serviceName.toLowerCase());
      if (!matchesService) continue;
    }

    const lines = snap.cleanText
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 20 && !l.startsWith("#"));

    let bestLine = "";
    let bestScore = 0;
    let bestMatches = 0;

    for (const line of lines) {
      const lower = line.toLowerCase();
      let matchedTokens = 0;
      let score = 0;
      for (const tok of contentTokens) {
        if (lower.includes(tok)) {
          matchedTokens += 1;
          score += 2;
        }
      }
      if (matchedTokens === 0) continue;

      if (score > bestScore) {
        bestScore = score;
        bestMatches = matchedTokens;
        bestLine = line;
      }
    }

    // Require meaningful keyword support from the stored policy line itself
    const minRequiredMatches = contentTokens.length >= 2 ? 2 : 1;
    if (bestMatches >= minRequiredMatches && bestLine) {
      scored.push({
        serviceId: snap.serviceId,
        serviceName: snap.serviceName,
        docType: snap.docType,
        effectiveDate: snap.effectiveDate,
        quote: bestLine,
        sourceUrl: snap.url,
        commitUrl: snap.commitUrl,
        boxPath: snap.boxPath,
        sha256: snap.sha256,
        score: bestScore
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}

/**
 * Answers questions strictly from stored policy versions, always returning
 * the verbatim quote, version date, and source/commit link.
 * Returns "Not found in the stored policy" whenever nothing stored supports an answer.
 */
export async function answerPolicyQuestion(
  question: string,
  store: EvidenceStore,
  ai: OpenRouterConnectorClient,
  semanticRetriever?: SemanticRetriever
): Promise<QAResponse> {
  const disclaimer = "Not legal advice. Verify against the linked source and stored version.";
  const snapshots = await store.listSnapshots();

  if (snapshots.length === 0) {
    return {
      question,
      answer: "Not found in the stored policy.",
      source: "deterministic_fallback",
      retrievalMode: "local",
      citations: [],
      disclaimer
    };
  }

  let retrievalMode: "pinecone" | "local" = "local";
  let citations: QACitation[] = [];

  if (semanticRetriever) {
    const semantic = await semanticRetriever(question, 4);
    if (semantic && semantic.length > 0) {
      // Only accept semantic citations whose quote actually exists in a stored snapshot
      const storedHashes = new Set(snapshots.map((s) => s.sha256));
      const grounded = semantic.filter((c) => storedHashes.has(c.sha256));
      if (grounded.length > 0) {
        citations = grounded;
        retrievalMode = "pinecone";
      }
    }
  }

  if (citations.length === 0) {
    citations = searchSnapshotsLocally(question, snapshots, 4);
    retrievalMode = "local";
  }

  if (citations.length === 0) {
    return {
      question,
      answer: "Not found in the stored policy.",
      source: "deterministic_fallback",
      retrievalMode,
      citations: [],
      disclaimer
    };
  }

  const top = citations[0];
  const link = top.commitUrl ?? top.sourceUrl;
  const deterministicAnswer = `In ${top.serviceName}'s stored ${top.docType} (${top.effectiveDate}, ${link}): "${top.quote}"`;

  const snippets = citations.map(
    (c) => `[${c.serviceName} ${c.docType} | Date ${c.effectiveDate} | Link ${c.commitUrl ?? c.sourceUrl}] "${c.quote}"`
  );
  const cacheKey = sha256Hex(`${question.toLowerCase().trim()}|${citations.map((c) => c.sha256).join(",")}`);
  const synth = await ai.synthesizeAnswer(cacheKey, question, snippets, deterministicAnswer);

  return {
    question,
    answer: synth.text,
    source: synth.source,
    retrievalMode,
    citations,
    disclaimer
  };
}
