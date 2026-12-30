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

/**
 * Computes a deterministic line-level diff with context windows and topic tags.
 */
export function computePolicyDiff(previousText: string, currentText: string): DiffResult {
  const parts = diffLines(previousText.trim(), currentText.trim());
  const hunks: DiffHunk[] = [];

  let i = 0;
  let totalAdded = 0;
  let totalRemoved = 0;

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
      hunks.push({
        removed,
        added,
        contextBefore: prevContext,
        contextAfter: nextContext,
        topics
      });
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
    topics: allTopics
  };
}
