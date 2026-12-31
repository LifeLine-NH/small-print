import { describe, expect, it } from "vitest";
import path from "node:path";
import { DEFAULT_RED_LINES_MD, parseRedLinesMarkdown } from "../src/core/redlines.js";
import type { ServiceSpec } from "../src/core/types.js";
import { fetchServicePolicy } from "../src/sources/fetcher.js";
import { loadRecordedHistoryPairsFromFile, replayHistoricalChanges } from "../src/sources/ota.js";

const rootDir = path.resolve(import.meta.dirname, "..");

const sampleService: ServiceSpec = {
  id: "spotify",
  name: "Spotify",
  category: "media",
  otaSlug: "Spotify",
  documents: [
    { type: "privacy", url: "https://www.spotify.com/us/legal/privacy-policy/" }
  ]
};

describe("Phase 3: live fetcher with OTA fallback and 6-month replay", () => {
  it("falls back to Open Terms Archive when direct site returns 403/Cloudflare block", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("spotify.com")) {
        return new Response("Attention Required! | Cloudflare", { status: 403 });
      }
      if (url.includes("OpenTermsArchive")) {
        return new Response(
          "# Spotify Privacy Policy\nEffective Date: 2026-10-14\nWe process your voice data to execute requests.",
          { status: 200 }
        );
      }
      return new Response("Not Found", { status: 404 });
    };

    const result = await fetchServicePolicy(sampleService, "privacy", { fetchImpl: mockFetch });
    expect(result.status).toBe("ok");
    expect(result.fallbackUsed).toBe(true);
    expect(result.snapshot?.sourceType).toBe("ota_fallback");
    expect(result.snapshot?.effectiveDate).toBe("2026-10-14");
  });

  it("replays all recorded historical changes with zero missed changes", () => {
    const pairs = loadRecordedHistoryPairsFromFile(path.join(rootDir, "tests/fixtures/FIXTURE-golden-changes.json"));
    const summary = replayHistoricalChanges(pairs, parseRedLinesMarkdown(DEFAULT_RED_LINES_MD));

    expect(summary.totalRecordedChanges).toBeGreaterThanOrEqual(4);
    expect(summary.missedChanges).toBe(0);
    expect(summary.gradeMatches).toBe(summary.totalRecordedChanges);
    expect(summary.items.some((i) => i.optOutAvailable && Boolean(i.optOutDeadline))).toBe(true);
  });
});
