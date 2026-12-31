import { describe, expect, it } from "vitest";
import path from "node:path";
import { DEFAULT_RED_LINES_MD, parseRedLinesMarkdown } from "../src/core/redlines.js";
import type { ServiceSpec } from "../src/core/types.js";
import { fetchServicePolicy } from "../src/sources/fetcher.js";
import {
  fetchRealOtaCommitPair,
  loadRecordedHistoryPairsFromFile,
  replayHistoricalChanges,
  validateQuotesExistInVersions
} from "../src/sources/ota.js";

const rootDir = path.resolve(import.meta.dirname, "..");

const sampleService: ServiceSpec = {
  id: "github",
  name: "GitHub",
  category: "developer",
  otaRepo: "OpenTermsArchive/contrib-versions",
  otaSlug: "GitHub",
  documents: [
    {
      type: "privacy",
      url: "https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement",
      otaPath: "GitHub/Privacy Policy.md"
    }
  ]
};

describe("Live fetcher, real OpenTermsArchive commits, and verbatim quote validation", () => {
  it("falls back to verified Open Terms Archive repo path when direct site returns 403/Cloudflare block", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("docs.github.com")) {
        return new Response("Attention Required! | Cloudflare", { status: 403 });
      }
      if (url.includes("raw.githubusercontent.com/OpenTermsArchive/contrib-versions")) {
        return new Response(
          "# GitHub Privacy Statement\nEffective Date: 2026-10-07\nWe explain how we collect and process personal data.",
          { status: 200 }
        );
      }
      return new Response("Not Found", { status: 404 });
    };

    const result = await fetchServicePolicy(sampleService, "privacy", { fetchImpl: mockFetch });
    expect(result.status).toBe("ok");
    expect(result.fallbackUsed).toBe(true);
    expect(result.snapshot?.sourceType).toBe("ota_fallback");
    expect(result.snapshot?.otaRepo).toBe("OpenTermsArchive/contrib-versions");
  });

  it("fetches two real commits with commit URLs, dates, and SHA-256 of raw files", async () => {
    const oldFile = "# GitHub Privacy\nOld line one.\nShared line.";
    const newFile = "# GitHub Privacy\nNew line one.\nShared line.";

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/commits?")) {
        return new Response(
          JSON.stringify([
            {
              sha: "newsha111",
              html_url: "https://github.com/OpenTermsArchive/contrib-versions/commit/newsha111",
              commit: { message: "Update", committer: { date: "2026-10-07T00:00:00Z" } }
            },
            {
              sha: "oldsha000",
              html_url: "https://github.com/OpenTermsArchive/contrib-versions/commit/oldsha000",
              commit: { message: "Prev", committer: { date: "2026-07-01T00:00:00Z" } }
            }
          ]),
          { status: 200 }
        );
      }
      if (url.includes("/oldsha000/")) return new Response(oldFile, { status: 200 });
      if (url.includes("/newsha111/")) return new Response(newFile, { status: 200 });
      return new Response("Not Found", { status: 404 });
    };

    const pair = await fetchRealOtaCommitPair(sampleService, "privacy", { fetchImpl: mockFetch });
    expect(pair).not.toBeNull();
    expect(pair!.oldCommitUrl).toContain("oldsha000");
    expect(pair!.newCommitUrl).toContain("newsha111");
    expect(pair!.previousDate).toBe("2026-07-01");
    expect(pair!.effectiveDate).toBe("2026-10-07");
    expect(pair!.previousSha256).not.toBe(pair!.currentSha256);
  });

  it("rejects any record whose quoted lines are not verbatim in the fetched versions", () => {
    const oldText = "We retain logs for 30 days.";
    const newText = "We retain logs for 90 days.";

    expect(validateQuotesExistInVersions(oldText, newText, ["We retain logs for 30 days."], ["We retain logs for 90 days."]).valid).toBe(true);
    expect(validateQuotesExistInVersions(oldText, newText, ["Paraphrased line not in file"], []).valid).toBe(false);
    expect(validateQuotesExistInVersions(oldText, newText, [], ["Invented quote not in new file"]).valid).toBe(false);
  });

  it("replays FIXTURE golden changes strictly inside test suite", () => {
    const pairs = loadRecordedHistoryPairsFromFile(path.join(rootDir, "tests/fixtures/FIXTURE-golden-changes.json"));
    const summary = replayHistoricalChanges(pairs, parseRedLinesMarkdown(DEFAULT_RED_LINES_MD));
    expect(summary.missedChanges).toBe(0);
  });
});
