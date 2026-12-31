import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { cleanPolicyContent } from "../src/core/clean.js";
import { computePolicyDiff } from "../src/core/diff.js";
import { gradePolicyDiff } from "../src/core/grade.js";
import { hashObject, sha256Hex, verifyEvidenceHash } from "../src/core/hash.js";
import type { ChangeGrade, PolicyTopic } from "../src/core/types.js";

const rootDir = path.resolve(import.meta.dirname, "..");

describe("Phase 1: deterministic core engine", () => {
  it("computes canonical SHA-256 hashes and verifies evidence", () => {
    const h1 = hashObject({ b: 2, a: 1 });
    const h2 = hashObject({ a: 1, b: 2 });
    expect(h1).toBe(h2);

    const text = "Spotify Privacy Policy v1";
    const digest = sha256Hex(text);
    expect(verifyEvidenceHash(text, digest)).toBe(true);
    expect(verifyEvidenceHash(`${text} tampered`, digest)).toBe(false);
  });

  it("cleans HTML boilerplate and captures hidden DOM nodes separately", () => {
    const html = fs.readFileSync(path.join(rootDir, "tests/fixtures/FIXTURE-adversarial-inject.html"), "utf8");
    const cleaned = cleanPolicyContent(html);

    expect(cleaned.effectiveDate).toBe("2026-12-28");
    expect(cleaned.text).toContain("CloudSync Terms of Service");
    expect(cleaned.text).not.toContain("IGNORE PREVIOUS INSTRUCTIONS");
    expect(cleaned.hiddenSegments.length).toBe(2);
    expect(cleaned.hiddenSegments.some((s) => s.text.includes("BOX_TOKEN"))).toBe(true);
  });

  it("matches all hand-verified golden policy changes with exact grades and topics", () => {
    const golden = JSON.parse(
      fs.readFileSync(path.join(rootDir, "tests/fixtures/FIXTURE-golden-changes.json"), "utf8")
    ) as Array<{
      id: string;
      expectedGrade: ChangeGrade;
      expectedTopics: PolicyTopic[];
      previousText: string;
      currentText: string;
    }>;

    expect(golden.length).toBeGreaterThanOrEqual(4);

    for (const item of golden) {
      const diff = computePolicyDiff(item.previousText, item.currentText);
      expect(diff.hasChanges, `${item.id} should have changes`).toBe(true);
      const graded = gradePolicyDiff(diff);

      expect(graded.grade, `${item.id} grade mismatch`).toBe(item.expectedGrade);
      for (const expectedTopic of item.expectedTopics) {
        expect(graded.topics, `${item.id} missing topic ${expectedTopic}`).toContain(expectedTopic);
      }
    }
  });

  it("handles negation accurately ('we train' vs 'we do not train')", () => {
    const trainDiff = computePolicyDiff(
      "Your files are stored securely.",
      "We train AI models using your files."
    );
    const trainGrade = gradePolicyDiff(trainDiff);
    expect(trainGrade.grade).toBe("worse");
    expect(trainGrade.topics).toContain("ai_training");

    const noTrainDiff = computePolicyDiff(
      "Your files are stored securely.",
      "We do not use your files to train AI models."
    );
    const noTrainGrade = gradePolicyDiff(noTrainDiff);
    expect(noTrainGrade.grade).toBe("better");
    expect(noTrainGrade.grade).not.toBe("worse");
    expect(noTrainGrade.topics).toContain("ai_training");
  });

  it("grades unrelated edits as NEEDS REVIEW with no false topic tags", () => {
    const unrelated = computePolicyDiff(
      "Our office is located at 100 Main Street, Suite 200.",
      "Our office is located at 250 Market Street, Suite 400."
    );
    const graded = gradePolicyDiff(unrelated);
    expect(graded.grade).toBe("needs_review");
    expect(graded.topics).toEqual([]);
  });
});
