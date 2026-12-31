import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { answerPolicyQuestion } from "../src/agent/qa.js";
import { LocalFakeBoxStore } from "../src/connectors/box.js";
import { OpenRouterConnectorClient } from "../src/connectors/openrouter.js";
import { sha256Hex } from "../src/core/hash.js";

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
          choices: [
            {
              message: {
                content: JSON.stringify({
                  summary: "Spotify now retains voice clips to train AI models. Review your privacy settings.",
                  verdict: "worse",
                  quote: "Retains voice recordings to train AI models."
                })
              }
            }
          ]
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
    expect(third.text).toContain("worse for you");
    expect(fetchCalls).toBe(1);
  });

  it("answers strictly from stored snapshots with quote, date, and link, or says Not found in the stored policy", async () => {
    const boxDir = makeTempDir("small-print-box-");
    const cacheDir = makeTempDir("small-print-cache-");
    const store = new LocalFakeBoxStore(boxDir);
    const ai = new OpenRouterConnectorClient({ cacheDir });

    // Empty store -> Not found in the stored policy
    const emptyQa = await answerPolicyQuestion("Which of my apps force binding arbitration?", store, ai);
    expect(emptyQa.citations.length).toBe(0);
    expect(emptyQa.answer).toContain("Not found in the stored policy");

    const text = "# Discord Terms\nAll disputes will be resolved exclusively through binding arbitration.";
    await store.saveSnapshot({
      serviceId: "discord",
      serviceName: "Discord",
      docType: "terms",
      url: "https://discord.com/terms",
      commitUrl: "https://github.com/OpenTermsArchive/contrib-versions/commit/abc123",
      fetchedAt: "2026-12-31T00:00:00Z",
      effectiveDate: "2026-11-25",
      sourceType: "ota_replay",
      cleanText: text,
      sha256: sha256Hex(text)
    });

    // Supported question -> quote + date + link
    const qa = await answerPolicyQuestion("Does Discord require binding arbitration?", store, ai);
    expect(qa.citations.length).toBeGreaterThan(0);
    expect(qa.citations[0].quote).toContain("binding arbitration");
    expect(qa.citations[0].effectiveDate).toBe("2026-11-25");
    expect(qa.citations[0].sourceUrl).toBe("https://discord.com/terms");

    // Asking about an unstored service -> Not found in the stored policy (must NOT cite Discord)
    const missingServiceQa = await answerPolicyQuestion("Does Dropbox require binding arbitration?", store, ai);
    expect(missingServiceQa.citations.length).toBe(0);
    expect(missingServiceQa.answer).toContain("Not found in the stored policy");

    // Asking about an unsupported topic -> Not found in the stored policy
    const unsupportedTopicQa = await answerPolicyQuestion("Does Discord sell nuclear submarines?", store, ai);
    expect(unsupportedTopicQa.citations.length).toBe(0);
    expect(unsupportedTopicQa.answer).toContain("Not found in the stored policy");
  });
});
