import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { answerPolicyQuestion } from "../src/agent/qa.js";
import { seedHistoricalReplay } from "../src/agent/runner.js";
import { LocalFakeBoxStore } from "../src/connectors/box.js";
import { OpenRouterConnectorClient } from "../src/connectors/openrouter.js";

const rootDir = path.resolve(import.meta.dirname, "..");

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe("Phase 5: cached OpenRouter AI, quoted Q&A, digest, and nightly runner", () => {
  it("caches OpenRouter explanations by diffHash and falls back gracefully when budget is exhausted", async () => {
    const cacheDir = makeTempDir("small-print-cache-");
    let fetchCalls = 0;

    const mockFetch: typeof fetch = async () => {
      fetchCalls += 1;
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "Spotify now retains voice clips to train AI models. Review your privacy settings." } }]
        }),
        { status: 200 }
      );
    };

    const ai = new OpenRouterConnectorClient({
      connectorUrl: "http://openrouter.connector.internal",
      dailyBudget: 1,
      cacheDir,
      fetchImpl: mockFetch
    });

    const input = {
      diffHash: "abc12345",
      serviceName: "Spotify",
      docType: "privacy" as const,
      grade: {
        grade: "worse" as const,
        score: -4,
        topics: ["ai_training" as const],
        reasons: ["AI Training: added restrictive clause."],
        redLineTriggered: true,
        redLineMatches: ["CRITICAL topic matched: AI Training"]
      },
      removedLines: ["Deletes audio clips immediately."],
      addedLines: ["Retains voice recordings to train AI models."]
    };

    const first = await ai.explainChange(input);
    expect(first.source).toBe("openrouter_live");
    expect(first.text).toContain("Not legal advice");
    expect(fetchCalls).toBe(1);

    // Second call with same diffHash hits disk cache -> 0 network calls
    const second = await ai.explainChange(input);
    expect(second.source).toBe("openrouter_cache");
    expect(fetchCalls).toBe(1);

    // Different diffHash after budget=1 is exhausted -> deterministic fallback
    const third = await ai.explainChange({ ...input, diffHash: "zzz99999" });
    expect(third.source).toBe("deterministic_fallback");
    expect(third.text).toContain("WORSE");
    expect(fetchCalls).toBe(1);
  });

  it("runs historical replay end-to-end into LocalFakeBoxStore and answers quoted Q&A accurately", async () => {
    const boxDir = makeTempDir("small-print-box-");
    const cacheDir = makeTempDir("small-print-cache-");
    const store = new LocalFakeBoxStore(boxDir);
    const ai = new OpenRouterConnectorClient({ cacheDir });

    const summary = await seedHistoricalReplay(rootDir, store, ai);
    expect(summary.changesDetected).toBeGreaterThanOrEqual(4);
    expect(summary.worseAlerts).toBeGreaterThanOrEqual(2);
    expect(summary.digest.boxPath).toContain("/SmallPrint/digests/");

    const qa = await answerPolicyQuestion("Which of my apps force binding arbitration?", store, ai);
    expect(qa.citations.length).toBeGreaterThan(0);
    expect(qa.citations.some((c) => /arbitration/i.test(c.quote))).toBe(true);
    expect(qa.answer).toContain("Not legal advice");
  });
});
