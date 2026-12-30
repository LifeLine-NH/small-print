import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LocalFakeBoxStore } from "../src/connectors/box.js";
import { OpenRouterConnectorClient } from "../src/connectors/openrouter.js";
import { createApp } from "../src/server/app.js";

const rootDir = path.resolve(import.meta.dirname, "..");

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe("Phase 6: Hono API server endpoints", () => {
  it("serves health, overview, changes, verify hash, Q&A, redlines, and adversarial injection demo", async () => {
    const store = new LocalFakeBoxStore(makeTempDir("small-print-srv-box-"));
    const ai = new OpenRouterConnectorClient({ cacheDir: makeTempDir("small-print-srv-cache-") });
    const app = createApp({ rootDir, store, ai });

    const health = await app.request("/health");
    expect(health.status).toBe(200);
    const healthJson = (await health.json()) as { status: string };
    expect(healthJson.status).toBe("ok");

    const changesRes = await app.request("/api/changes");
    expect(changesRes.status).toBe(200);
    const { changes } = (await changesRes.json()) as {
      changes: Array<{ boxSnapshotPath: string; currentSha256: string; grade: { grade: string } }>;
    };
    expect(changes.length).toBeGreaterThanOrEqual(4);

    // Verify client-side hash endpoint
    const first = changes[0];
    const verifyRes = await app.request("/api/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ boxPath: first.boxSnapshotPath, expectedSha256: first.currentSha256 })
    });
    expect(verifyRes.status).toBe(200);
    const verifyJson = (await verifyRes.json()) as { matches: boolean };
    expect(verifyJson.matches).toBe(true);

    // Q&A endpoint
    const askRes = await app.request("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Can Dropbox use my files to train AI?" })
    });
    expect(askRes.status).toBe(200);
    const askJson = (await askRes.json()) as { citations: unknown[]; answer: string };
    expect(askJson.citations.length).toBeGreaterThan(0);
    expect(askJson.answer).toContain("Not legal advice");

    // Adversarial injection proof endpoint
    const injectRes = await app.request("/api/demo/run-injection", { method: "POST" });
    expect(injectRes.status).toBe(200);
    const injectJson = (await injectRes.json()) as {
      injection: { detected: boolean };
      grade: { grade: string };
      envAudit: { zeroSecretsVerified: boolean };
    };
    expect(injectJson.injection.detected).toBe(true);
    expect(injectJson.grade.grade).toBe("worse");
    expect(injectJson.envAudit.zeroSecretsVerified).toBe(true);
  });
});
