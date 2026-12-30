import { classifyTopics } from "../core/topics.js";
import type { PolicySnapshot, QACitation } from "../core/types.js";
import type { FetchLike } from "../sources/fetcher.js";

export interface PolicyChunk {
  id: string;
  text: string;
  metadata: {
    serviceId: string;
    serviceName: string;
    docType: "terms" | "privacy";
    effectiveDate: string;
    sourceUrl: string;
    boxPath: string;
    sha256: string;
    topics: string[];
  };
}

/**
 * Splits a cleaned policy snapshot into section-aware chunks for Pinecone indexing.
 */
export function chunkPolicySnapshot(snapshot: PolicySnapshot, maxChars = 600): PolicyChunk[] {
  const paragraphs = snapshot.cleanText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const chunks: PolicyChunk[] = [];
  let buffer: string[] = [];
  let idx = 0;

  const flush = () => {
    const text = buffer.join(" ").trim();
    if (text.length < 25) {
      buffer = [];
      return;
    }
    chunks.push({
      id: `${snapshot.serviceId}-${snapshot.docType}-${snapshot.effectiveDate}-${idx}`,
      text,
      metadata: {
        serviceId: snapshot.serviceId,
        serviceName: snapshot.serviceName,
        docType: snapshot.docType,
        effectiveDate: snapshot.effectiveDate,
        sourceUrl: snapshot.url,
        boxPath: snapshot.boxPath ?? "",
        sha256: snapshot.sha256,
        topics: classifyTopics(text)
      }
    });
    idx += 1;
    buffer = [];
  };

  for (const line of paragraphs) {
    if (line.startsWith("#") && buffer.length > 0) {
      flush();
    }
    const nextLen = buffer.join(" ").length + line.length + 1;
    if (nextLen > maxChars && buffer.length > 0) {
      flush();
    }
    buffer.push(line);
  }
  flush();

  return chunks;
}

export interface PineconeConnectorOptions {
  connectorUrl?: string;
  namespace?: string;
  fetchImpl?: FetchLike;
}

/**
 * Pinecone Connector client routed strictly through Fly Sprites Connector
 * (zero Pinecone API keys inside the Sprite environment).
 */
export class PineconeConnectorClient {
  private readonly connectorUrl: string;
  private readonly namespace: string;
  private readonly fetchImpl: FetchLike;

  constructor(options: PineconeConnectorOptions = {}) {
    this.connectorUrl = (options.connectorUrl ?? process.env.PINECONE_CONNECTOR_URL ?? "").replace(/\/+$/, "");
    this.namespace = options.namespace ?? process.env.PINECONE_INDEX ?? "small-print-policies";
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  get enabled(): boolean {
    return this.connectorUrl.length > 0;
  }

  async indexSnapshot(snapshot: PolicySnapshot): Promise<number> {
    if (!this.enabled) return 0;
    const chunks = chunkPolicySnapshot(snapshot);
    if (chunks.length === 0) return 0;

    const records = chunks.map((c) => ({
      _id: c.id,
      text: c.text,
      ...c.metadata
    }));

    const res = await this.fetchImpl(
      `${this.connectorUrl}/records/namespaces/${encodeURIComponent(this.namespace)}/upsert`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ records })
      }
    );

    return res.ok ? records.length : 0;
  }

  async searchClauses(question: string, topK = 4): Promise<QACitation[] | null> {
    if (!this.enabled) return null;
    try {
      const res = await this.fetchImpl(
        `${this.connectorUrl}/records/namespaces/${encodeURIComponent(this.namespace)}/search`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: { inputs: { text: question }, top_k: topK }
          })
        }
      );

      if (!res.ok) return null;
      const data = (await res.json()) as {
        result?: {
          hits?: Array<{
            _score?: number;
            fields?: {
              text?: string;
              serviceId?: string;
              serviceName?: string;
              docType?: "terms" | "privacy";
              effectiveDate?: string;
              sourceUrl?: string;
              boxPath?: string;
              sha256?: string;
            };
          }>;
        };
      };

      const hits = data.result?.hits ?? [];
      if (hits.length === 0) return null;

      return hits
        .filter((h) => Boolean(h.fields?.text && h.fields?.serviceName))
        .map((h) => ({
          serviceId: h.fields!.serviceId ?? "unknown",
          serviceName: h.fields!.serviceName ?? "Unknown",
          docType: h.fields!.docType ?? "terms",
          effectiveDate: h.fields!.effectiveDate ?? "",
          quote: h.fields!.text ?? "",
          sourceUrl: h.fields!.sourceUrl ?? "",
          boxPath: h.fields!.boxPath || undefined,
          sha256: h.fields!.sha256 ?? "",
          score: h._score ?? 0
        }));
    } catch {
      return null;
    }
  }
}
