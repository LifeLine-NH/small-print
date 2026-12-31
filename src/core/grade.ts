import { matchesUnnegated, TOPIC_RULES } from "./topics.js";
import type { ChangeGrade, DiffResult, GradeResult, PolicyTopic, RedLinesConfig } from "./types.js";

/**
 * Deterministic policy change grader. Never invokes an LLM.
 * Grades WORSE or BETTER only when a clear directional rule matches (with negation awareness).
 * Otherwise grades NEEDS REVIEW so ambiguous or unrelated edits are never misclassified.
 */
export function gradePolicyDiff(diff: DiffResult, redLines?: RedLinesConfig): GradeResult {
  if (!diff.hasChanges) {
    return {
      grade: "needs_review",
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

    // Negation-aware matching: "we do not train" will NOT trigger worseSignals
    const addedWorse = rule.worseSignals.some((p) => matchesUnnegated(addedText, p));
    const removedWorse = rule.worseSignals.some((p) => matchesUnnegated(removedText, p));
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
      reasons.push(`${rule.label}: added stronger user protection or explicit opt-in.`);
    }
    if (removedWorse && !addedWorse) {
      score += 2;
      reasons.push(`${rule.label}: removed a restrictive clause.`);
    }

    if (critical.has(rule.topic) && (addedWorse || removedBetter)) {
      redLineMatches.push(`CRITICAL topic matched: ${rule.label}`);
    }
  }

  // Custom keyword red-lines from Box my-red-lines.md (only when added text is not negated)
  if (redLines && redLines.customKeywords.length > 0) {
    for (const kw of redLines.customKeywords) {
      if (!kw) continue;
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (matchesUnnegated(addedText, new RegExp(escaped, "i"))) {
        redLineMatches.push(`Keyword matched: "${kw}"`);
      }
    }
  }

  const nonDateAdded = diff.hunks
    .flatMap((h) => h.added)
    .filter((l) => !/^effective\s+date\s*:/i.test(l) && !/^last\s+updated\s*:/i.test(l));
  const nonDateRemoved = diff.hunks
    .flatMap((h) => h.removed)
    .filter((l) => !/^effective\s+date\s*:/i.test(l) && !/^last\s+updated\s*:/i.test(l));

  const redLineTriggered = redLineMatches.length > 0;
  let grade: ChangeGrade = "needs_review";

  if (redLineTriggered && score <= 0) {
    grade = "worse";
    if (score === 0) score = -2;
    reasons.push(`Escalated by your personal my-red-lines.md (${redLineMatches.join("; ")}).`);
  } else if (score < 0) {
    grade = "worse";
  } else if (score > 0) {
    grade = "better";
  } else {
    grade = "needs_review";
    reasons.push("No clear WORSE or BETTER rule matched the changed lines; marked NEEDS REVIEW.");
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
