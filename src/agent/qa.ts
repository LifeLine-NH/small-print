import { sha256Hex } from "../core/hash.js";
import type { PolicySnapshot, QACitation, QAResponse } from "../core/types.js";
import type { EvidenceStore } from "../connectors/box.js";
import type { OpenRouterConnectorClient } from "../connectors/openrouter.js";

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "your", "their", "about",
  "can", "does", "use", "using", "what", "which", "how", "are", "was", "were",
  "have", "has", "will", "would", "into", "they", "them", "our", "you", "my"
]);

export type SemanticRetriever = (question: string, topK: number) => Promise<QACitation[] | null>;

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

function searchSnapshotsLocally(question: string, snapshots: PolicySnapshot[], topK = 4): QACitation[] {
  const qLower = question.toLowerCase();
  const tokens = tokenize(question);

  // Deduplicate to latest snapshot per service + docType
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
    const serviceMentioned =
      qLower.includes(snap.serviceId.toLowerCase()) ||
      qLower.includes(snap.serviceName.toLowerCase());

    const lines = snap.cleanText
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 20 && !l.startsWith("#"));

    let bestLine = "";
    let bestScore = 0;

    for (const line of lines) {
      const lower = line.toLowerCase();
      let score = serviceMentioned ? 3 : 0;
      for (const tok of tokens) {
        if (lower.includes(tok)) score += 2;
      }
      // Boost AI training & arbitration phrases when asked
      if (qLower.includes("ai") && /\bai\b|train|generative|machine learning/i.test(lower)) score += 4;
      if (qLower.includes("arbitration") && /arbitration|class action/i.test(lower)) score += 4;
      if (qLower.includes("refund") && /refund|non-refundable/i.test(lower)) score += 4;
      if (qLower.includes("voice") && /voice|audio/i.test(lower)) score += 4;

      if (score > bestScore) {
        bestScore = score;
        bestLine = line;
      }
    }

    if (bestScore >= 3 && bestLine) {
      scored.push({
        serviceId: snap.serviceId,
        serviceName: snap.serviceName,
        docType: snap.docType,
        effectiveDate: snap.effectiveDate,
        quote: bestLine,
        sourceUrl: snap.url,
        boxPath: snap.boxPath,
        sha256: snap.sha256,
        score: bestScore
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}

/**
 * Answers natural-language questions across all stored policies with exact quotes & dates.
 * Uses Pinecone semantic retrieval if configured (Phase 7A), with seamless local fallback.
 */
export async function answerPolicyQuestion(
  question: string,
  store: EvidenceStore,
  ai: OpenRouterConnectorClient,
  semanticRetriever?: SemanticRetriever
): Promise<QAResponse> {
  const disclaimer = "Not legal advice. Always verify against the linked source and stored Box version.";
  let retrievalMode: "pinecone" | "local" = "local";
  let citations: QACitation[] = [];

  if (semanticRetriever) {
    const semantic = await semanticRetriever(question, 4);
    if (semantic && semantic.length > 0) {
      citations = semantic;
      retrievalMode = "pinecone";
    }
  }

  if (citations.length === 0) {
    const snapshots = await store.listSnapshots();
    citations = searchSnapshotsLocally(question, snapshots, 4);
    retrievalMode = "local";
  }

  if (citations.length === 0) {
    return {
      question,
      answer: `No matching clauses were found in your stored policies yet. Try running a watch or replay cycle first. ${disclaimer}`,
      source: "deterministic_fallback",
      retrievalMode,
      citations: [],
      disclaimer
    };
  }

  const top = citations[0];
  const deterministicAnswer =
    citations.length === 1
      ? `According to ${top.serviceName}'s ${top.docType} (effective ${top.effectiveDate}): "${top.quote}"`
      : `Found ${citations.length} relevant policies. Most relevant — ${top.serviceName} (${top.docType}, effective ${top.effectiveDate}): "${top.quote}"`;

  const snippets = citations.map(
    (c) => `[${c.serviceName} ${c.docType} | Effective ${c.effectiveDate}] "${c.quote}"`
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
