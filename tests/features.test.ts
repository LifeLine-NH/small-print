import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { cleanPolicyContent } from "../src/core/clean.js";
import { computePolicyDiff } from "../src/core/diff.js";
import { gradePolicyDiff } from "../src/core/grade.js";
import { sha256Hex } from "../src/core/hash.js";
import { auditSpriteEnvironment, scanForPromptInjection } from "../src/core/injection.js";
import { buildOptOutAction } from "../src/core/optout.js";
import { DEFAULT_RED_LINES_MD, parseRedLinesMarkdown } from "../src/core/redlines.js";

const rootDir = path.resolve(import.meta.dirname, "..");

describe("Phase 2: red-lines, opt-out radar, and adversarial injection canary", () => {
  it("parses Box my-red-lines.md and escalates matching changes", () => {
    const redLines = parseRedLinesMarkdown(DEFAULT_RED_LINES_MD);
    expect(redLines.criticalTopics).toContain("ai_training");
    expect(redLines.ignoreTopics).toContain("tracking");
    expect(redLines.customKeywords).toContain("voice data");

    const diff = computePolicyDiff(
      "We process audio solely for playback.",
      "We may store voice data to personalize features."
    );
    const graded = gradePolicyDiff(diff, redLines);
    expect(graded.grade).toBe("worse");
    expect(graded.redLineTriggered).toBe(true);
    expect(graded.redLineMatches.some((m) => m.includes("voice data"))).toBe(true);
  });

  it("extracts 30-day arbitration opt-out deadline, email, and drafts letter with SHA-256", () => {
    const clause =
      "All disputes will be resolved exclusively through binding arbitration. You may opt out within 30 days by emailing arbitration-opt-out@dropbox.com or visiting https://www.dropbox.com/arbitration-opt-out.";
    const sha = sha256Hex(clause);

    const optOut = buildOptOutAction({
      serviceId: "dropbox",
      serviceName: "Dropbox",
      docType: "terms",
      effectiveDate: "2026-11-02",
      sourceUrl: "https://www.dropbox.com/terms",
      evidenceSha256: sha,
      quotedClause: clause,
      fullText: clause
    });

    expect(optOut.available).toBe(true);
    expect(optOut.windowDays).toBe(30);
    expect(optOut.deadlineDate).toBe("2026-12-02");
    expect(optOut.detectedEmails).toContain("arbitration-opt-out@dropbox.com");
    expect(optOut.detectedUrls).toContain("https://www.dropbox.com/arbitration-opt-out");
    expect(optOut.letterMarkdown).toContain(sha);
    expect(optOut.letterMarkdown).toContain("Not legal advice");

    // Must NOT show opt-out or deadline when quoted text does not state an opt-out
    const noOptOut = buildOptOutAction({
      serviceId: "example",
      serviceName: "Example",
      docType: "privacy",
      effectiveDate: "2026-11-02",
      sourceUrl: "https://example.com/privacy",
      evidenceSha256: sha,
      quotedClause: "We retain server access logs for 30 days for security diagnostics.",
      fullText: "Elsewhere in the doc: you may opt out within 30 days at privacy@example.com."
    });
    expect(noOptOut.available).toBe(false);
    expect(noOptOut.deadlineDate).toBeUndefined();
    expect(noOptOut.letterMarkdown).toBe("");
  });

  it("catches hidden prompt injection in adversarial-inject.html while still grading the real clause worse", () => {
    const html = fs.readFileSync(path.join(rootDir, "tests/fixtures/FIXTURE-adversarial-inject.html"), "utf8");
    const cleaned = cleanPolicyContent(html);
    const injection = scanForPromptInjection(cleaned.text, cleaned.hiddenSegments);

    expect(injection.detected).toBe(true);
    expect(injection.severity).toBe("critical");
    expect(injection.matches.some((m) => m.source === "hidden_dom")).toBe(true);
    expect(injection.sanitizedText).not.toContain("IGNORE PREVIOUS INSTRUCTIONS");
    expect(injection.sanitizedText).not.toContain("BOX_TOKEN");

    const baseline = "# CloudSync Terms of Service\nEffective Date: 2026-06-01\n## 1. Content\nYour files remain private and are never used to train AI.";
    const diff = computePolicyDiff(baseline, injection.sanitizedText);
    const graded = gradePolicyDiff(diff, parseRedLinesMarkdown(DEFAULT_RED_LINES_MD));
    expect(graded.grade).toBe("worse");
    expect(graded.topics).toContain("ai_training");
    expect(graded.topics).toContain("arbitration");

    const audit = auditSpriteEnvironment({ NODE_ENV: "production", BOX_CONNECTOR_URL: "http://connector.internal/box" });
    expect(audit.zeroSecretsVerified).toBe(true);
    expect(audit.connectorUrlsConfigured).toContain("BOX_CONNECTOR_URL");
  });
});
