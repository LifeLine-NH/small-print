import { diffLines } from "diff";
import { hashObject } from "./hash.js";
import { classifyTopics } from "./topics.js";
import type { DiffHunk, DiffResult, PolicyTopic } from "./types.js";

function splitNonEmptyLines(value: string): string[] {
  return value
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}

const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const DATE_PATTERNS = [
  new RegExp(`\\b(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b`, "gi"),
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS})\\.?,?\\s+\\d{4}\\b`, "gi"),
  /\b\d{4}-\d{2}-\d{2}\b/g,
  /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g
];

/** Reduces a line to its wording: link targets, markdown, dates, punctuation and case removed. */
export function wordingOf(text: string): string {
  let t = text
    .replace(/\\([\[\]()*_#`])/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[*_#`>|]/g, " ");
  for (const re of DATE_PATTERNS) t = t.replace(re, " date ");
  return t
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * A hunk is cosmetic when the old and new lines use the same set of words once
 * link targets, link text, formatting, dates and repeated words are ignored.
 */
export function isCosmeticHunk(removed: string[], added: string[]): boolean {
  const words = (lines: string[]) =>
    new Set(
      lines
        .map((l) => (l.trim().startsWith("|") ? l.replace(/[\d.,%]+/g, " ") : l))
        .flatMap((l) => wordingOf(l).split(" "))
        .filter(Boolean)
    );
  const before = words(removed);
  const after = words(added);
  // Headings, menu items and empty table cells: too few words to carry a policy change.
  if (new Set([...before, ...after]).size < 4) return true;
  if (before.size !== after.size) return false;
  for (const w of before) if (!after.has(w)) return false;
  return true;
}

/**
 * Computes a deterministic line-level diff with context windows and topic tags.
 */
export function computePolicyDiff(previousText: string, currentText: string): DiffResult {
  const parts = diffLines(previousText.trim(), currentText.trim());
  const hunks: DiffHunk[] = [];

  let i = 0;
  let totalAdded = 0;
  let totalRemoved = 0;
  const cosmetic: Array<{ removed: string[]; added: string[] }> = [];

  while (i < parts.length) {
    const part = parts[i];
    if (!part.added && !part.removed) {
      i += 1;
      continue;
    }

    const prevContext =
      i > 0 && !parts[i - 1].added && !parts[i - 1].removed
        ? splitNonEmptyLines(parts[i - 1].value).slice(-2)
        : [];

    const removed: string[] = [];
    const added: string[] = [];

    while (i < parts.length && (parts[i].added || parts[i].removed)) {
      const lines = splitNonEmptyLines(parts[i].value);
      if (parts[i].removed) {
        removed.push(...lines);
        totalRemoved += lines.length;
      } else if (parts[i].added) {
        added.push(...lines);
        totalAdded += lines.length;
      }
      i += 1;
    }

    const nextContext =
      i < parts.length && !parts[i].added && !parts[i].removed
        ? splitNonEmptyLines(parts[i].value).slice(0, 2)
        : [];

    const combined = [...removed, ...added].join("\n");
    const topics = classifyTopics(combined);

    if (removed.length > 0 || added.length > 0) {
      if (isCosmeticHunk(removed, added)) {
        cosmetic.push({ removed, added });
        continue;
      }
      hunks.push({
        removed,
        added,
        contextBefore: prevContext,
        contextAfter: nextContext,
        topics
      });
    }
  }

  // Moved text (reordered sections or contents lists) is not a change in meaning.
  const addedWording = new Set(hunks.flatMap((h) => h.added.map(wordingOf)));
  const removedWording = new Set(hunks.flatMap((h) => h.removed.map(wordingOf)));
  for (let k = hunks.length - 1; k >= 0; k -= 1) {
    const h = hunks[k];
    if (h.removed.every((l) => addedWording.has(wordingOf(l))) && h.added.every((l) => removedWording.has(wordingOf(l)))) {
      cosmetic.push({ removed: h.removed, added: h.added });
      hunks.splice(k, 1);
    }
  }

  const allTopics = Array.from(new Set<PolicyTopic>(hunks.flatMap((h) => h.topics)));
  const hasChanges = hunks.length > 0;
  const diffHash = hashObject({
    hunks: hunks.map((h) => ({ removed: h.removed, added: h.added }))
  });

  return {
    hasChanges,
    diffHash,
    addedCount: totalAdded,
    removedCount: totalRemoved,
    hunks,
    topics: allTopics,
    cosmeticCount: cosmetic.length
  };
}
