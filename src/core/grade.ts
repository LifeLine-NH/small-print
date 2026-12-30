import { TOPIC_RULES } from "./topics.js";
import type { ChangeGrade, DiffResult, GradeResult, PolicyTopic, RedLinesConfig } from "./types.js";

/**
 * Deterministic policy change grader. Never invokes an LLM.
 * Evaluates added vs removed lines across fixed topics + optional personal red-lines.
 */
export function gradePolicyDiff(diff: DiffResult, redLines?: RedLinesConfig): GradeResult {
  if (!diff.hasChanges) {
    return {
      grade: "wording_only",
      score: 0,
      topics: [],
      reasons: ["No textual differences detected."],
      redLineTriggered: false,
      redLineMatches: []
    };
  }

  let score = 0;
  const reasons: string[] = [];
  const activeTopics = new Set<PolicyTopic>(diff.topics);
  const redLineMatches: string[] = [];

  const addedText = diff.hunks.flatMap((h) => h.added).join("\n");
  const removedText = diff.hunks.flatMap((h) => h.removed).join("\n");

  const ignored = new Set<PolicyTopic>(redLines?.ignoreTopics ?? []);
  const critical = new Set<PolicyTopic>(redLines?.criticalTopics ?? []);

  for (const rule of TOPIC_RULES) {
    if (!activeTopics.has(rule.topic)) continue;
    if (ignored.has(rule.topic)) continue;

    const addedWorse = rule.worseSignals.some((p) => p.test(addedText));
    const removedWorse = rule.worseSignals.some((p) => p.test(removedText));
    const addedBetter = rule.betterSignals.some((p) => p.test(addedText));
    const removedBetter = rule.betterSignals.some((p) => p.test(removedText));

    if (addedWorse && !removedWorse) {
      score -= 2;
      reasons.push(`${rule.label}: added restrictive or user-unfriendly clause.`);
    }
    if (removedBetter && !addedBetter) {
      score -= 2;
      reasons.push(`${rule.label}: removed an existing user protection.`);
    }
    if (addedBetter && !removedBetter && !addedWorse) {
      score += 2;
      reasons.push(`${rule.label}: added stronger user protection or clearer opt-in.`);
    }
    if (removedWorse && !addedWorse) {
      score += 2;
      reasons.push(`${rule.label}: removed a restrictive clause.`);
    }

    // Personal red-line escalation
    if (critical.has(rule.topic) && (addedWorse || removedBetter || score < 0)) {
      redLineMatches.push(`CRITICAL topic matched: ${rule.label}`);
    }
  }

  // Custom keyword red-lines from Box my-red-lines.md
  if (redLines && redLines.customKeywords.length > 0) {
    const lowerAdded = addedText.toLowerCase();
    for (const kw of redLines.customKeywords) {
      if (kw && lowerAdded.includes(kw.toLowerCase())) {
        redLineMatches.push(`Keyword matched: "${kw}"`);
      }
    }
  }

  // Check if effective-date-only or minor wording edits happened
  const nonDateAdded = diff.hunks
    .flatMap((h) => h.added)
    .filter((l) => !/^effective\s+date\s*:/i.test(l) && !/^last\s+updated\s*:/i.test(l));
  const nonDateRemoved = diff.hunks
    .flatMap((h) => h.removed)
    .filter((l) => !/^effective\s+date\s*:/i.test(l) && !/^last\s+updated\s*:/i.test(l));

  const redLineTriggered = redLineMatches.length > 0;
  let grade: ChangeGrade = "wording_only";

  if (redLineTriggered && score <= 0) {
    grade = "worse";
    if (score === 0) score = -2;
    reasons.push(`Escalated by your personal my-red-lines.md (${redLineMatches.join("; ")}).`);
  } else if (score < 0) {
    grade = "worse";
  } else if (score > 0) {
    grade = "better";
  } else {
    grade = "wording_only";
    reasons.push("Formatting, date, or non-material wording change.");
  }

  return {
    grade,
    score,
    topics: Array.from(activeTopics),
    reasons,
    redLineTriggered,
    redLineMatches,
    keyRemovedQuote: nonDateRemoved[0] ?? diff.hunks[0]?.removed[0],
    keyAddedQuote: nonDateAdded[0] ?? diff.hunks[0]?.added[0]
  };
}
