import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BoxConnectorStore, LocalFakeBoxStore } from "../src/connectors/box.js";
import { sha256Hex, verifyEvidenceHash } from "../src/core/hash.js";
import { buildOptOutAction } from "../src/core/optout.js";
import type { PolicySnapshot } from "../src/core/types.js";

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "small-print-box-"));
}

describe("Phase 4: Box connector evidence locker and local fake store", () => {
  it("stores versioned snapshots, verifies SHA-256 round-trip, reads my-red-lines.md, and saves opt-out letters", async () => {
    const dir = makeTempDir();
    const store = new LocalFakeBoxStore(dir);

    const redLines = await store.readRedLines();
    expect(redLines.criticalTopics).toContain("ai_training");

    const text = "# Spotify Privacy Policy\nEffective Date: 2026-10-14\nVoice data clause.";
    const snapshot: PolicySnapshot = {
      serviceId: "spotify",
      serviceName: "Spotify",
      docType: "privacy",
      url: "https://www.spotify.com/us/legal/privacy-policy/",
      fetchedAt: "2026-12-30T21:00:00.000Z",
      effectiveDate: "2026-10-14",
      sourceType: "live",
      cleanText: text,
      sha256: sha256Hex(text)
    };

    const boxPath = await store.saveSnapshot(snapshot);
    expect(boxPath).toContain("/SmallPrint/policies/spotify/privacy/2026-10-14_");

    const latest = await store.getLatestSnapshot("spotify", "privacy");
    expect(latest).not.toBeNull();
    expect(verifyEvidenceHash(latest!.cleanText, latest!.sha256)).toBe(true);

    const optOut = buildOptOutAction({
      serviceId: "spotify",
      serviceName: "Spotify",
      docType: "privacy",
      effectiveDate: "2026-10-14",
      sourceUrl: snapshot.url,
      evidenceSha256: snapshot.sha256,
      quotedClause: "You may opt out within 30 days by emailing privacy@spotify.com.",
      fullText: "You may opt out within 30 days by emailing privacy@spotify.com."
    });
    const letterPath = await store.saveOptOutLetter(optOut);
    expect(letterPath).toContain("/SmallPrint/Action-Required/");
    const storedLetter = await store.readStoredFile(letterPath);
    expect(storedLetter).toContain(snapshot.sha256);
  });

  it("routes BoxConnectorStore uploads through the Fly Connector URL without any Authorization header", async () => {
    const dir = makeTempDir();
    const calls: Array<{ url: string; method: string; hasAuthHeader: boolean }> = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      calls.push({
        url,
        method: init?.method ?? "GET",
        hasAuthHeader: headers.has("authorization")
      });

      if (url.includes("/items")) {
        return new Response(JSON.stringify({ entries: [] }), { status: 200 });
      }
      if (url.endsWith("/2.0/folders")) {
        return new Response(JSON.stringify({ id: "folder-123" }), { status: 201 });
      }
      if (url.includes("/files/content")) {
        return new Response(JSON.stringify({ entries: [{ id: "file-999" }] }), { status: 201 });
      }
      return new Response("ok", { status: 200 });
    };

    const store = new BoxConnectorStore("http://box.connector.internal", dir, mockFetch);
    const text = "Dropbox Terms v2";
    await store.saveSnapshot({
      serviceId: "dropbox",
      serviceName: "Dropbox",
      docType: "terms",
      url: "https://www.dropbox.com/terms",
      fetchedAt: "2026-12-30T21:00:00.000Z",
      effectiveDate: "2026-11-02",
      sourceType: "live",
      cleanText: text,
      sha256: sha256Hex(text)
    });

    expect(calls.some((c) => c.url.startsWith("http://box.connector.internal/api/2.0/files/content"))).toBe(true);
    expect(calls.every((c) => !c.hasAuthHeader)).toBe(true);
  });
});
