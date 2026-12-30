import { describe, expect, it } from "vitest";
import { DeepgramConnectorClient } from "../src/connectors/deepgram.js";
import { chunkPolicySnapshot, PineconeConnectorClient } from "../src/connectors/pinecone.js";
import { sha256Hex } from "../src/core/hash.js";
import type { PolicySnapshot } from "../src/core/types.js";

describe("Phase 7A & 7B: Pinecone semantic Q&A and Deepgram audio briefing connectors", () => {
  it("chunks snapshots, upserts to Pinecone connector without Authorization header, and returns citations", async () => {
    const calls: Array<{ url: string; hasAuth: boolean }> = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      calls.push({ url: String(input), hasAuth: headers.has("authorization") });

      if (String(input).endsWith("/upsert")) {
        return new Response(JSON.stringify({ upsertedCount: 2 }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          result: {
            hits: [
              {
                _score: 0.94,
                fields: {
                  serviceId: "dropbox",
                  serviceName: "Dropbox",
                  docType: "terms",
                  effectiveDate: "2026-11-02",
                  text: "All disputes will be resolved exclusively through binding arbitration.",
                  sourceUrl: "https://www.dropbox.com/terms",
                  boxPath: "/SmallPrint/policies/dropbox/terms/2026-11-02_abc.md",
                  sha256: "abc123"
                }
              }
            ]
          }
        }),
        { status: 200 }
      );
    };

    const text = "# Dropbox Terms\n## 1. Refunds\nAll payments are non-refundable.\n## 2. Arbitration\nAll disputes will be resolved exclusively through binding arbitration.";
    const snap: PolicySnapshot = {
      serviceId: "dropbox",
      serviceName: "Dropbox",
      docType: "terms",
      url: "https://www.dropbox.com/terms",
      fetchedAt: "2026-12-30T22:00:00Z",
      effectiveDate: "2026-11-02",
      sourceType: "ota_replay",
      cleanText: text,
      sha256: sha256Hex(text),
      boxPath: "/SmallPrint/policies/dropbox/terms/2026-11-02_abc.md"
    };

    const chunks = chunkPolicySnapshot(snap, 120);
    expect(chunks.length).toBeGreaterThanOrEqual(2);

    const pc = new PineconeConnectorClient({
      connectorUrl: "http://pinecone.connector.internal",
      fetchImpl: mockFetch
    });

    const count = await pc.indexSnapshot(snap);
    expect(count).toBeGreaterThan(0);

    const hits = await pc.searchClauses("Which apps force binding arbitration?");
    expect(hits).not.toBeNull();
    expect(hits![0].serviceName).toBe("Dropbox");
    expect(calls.every((c) => !c.hasAuth)).toBe(true);
  });

  it("synthesizes a 60-second audio briefing MP3 via Deepgram connector without Authorization header", async () => {
    let sawAuth = false;
    const fakeMp3 = Buffer.from("ID3-mock-mp3-bytes");

    const mockFetch: typeof fetch = async (_input, init) => {
      sawAuth = new Headers(init?.headers).has("authorization");
      return new Response(new Uint8Array(fakeMp3), {
        status: 200,
        headers: { "Content-Type": "audio/mpeg" }
      });
    };

    const dg = new DeepgramConnectorClient({
      connectorUrl: "http://deepgram.connector.internal",
      fetchImpl: mockFetch
    });

    const audio = await dg.synthesizeBriefingMp3("Small Print weekly briefing. Spotify changed its voice data policy.");
    expect(audio).not.toBeNull();
    expect(audio!.equals(fakeMp3)).toBe(true);
    expect(sawAuth).toBe(false);
  });
});
