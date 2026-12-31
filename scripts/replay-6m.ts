import path from "node:path";
import { DEFAULT_RED_LINES_MD, parseRedLinesMarkdown } from "../src/core/redlines.js";
import { loadRecordedHistoryPairsFromFile, replayHistoricalChanges } from "../src/sources/ota.js";

const rootDir = path.resolve(import.meta.dirname, "..");

function main(): void {
  const fixturePath = path.join(rootDir, "tests/fixtures/FIXTURE-golden-changes.json");
  const pairs = loadRecordedHistoryPairsFromFile(fixturePath);
  const redLines = parseRedLinesMarkdown(DEFAULT_RED_LINES_MD);
  const summary = replayHistoricalChanges(pairs, redLines);

  console.log("=== Small Print — 6-Month Open Terms Archive Replay ===");
  console.log(
    `Recorded: ${summary.totalRecordedChanges} | Detected: ${summary.detectedChanges} | Missed: ${summary.missedChanges} | Grade Matches: ${summary.gradeMatches}/${summary.totalRecordedChanges}`
  );
  for (const item of summary.items) {
    console.log(
      `  [${item.grade.toUpperCase()}] ${item.serviceName} (${item.docType}, ${item.previousDate} -> ${item.effectiveDate}) | topics=${item.topics.join(",") || "none"} | redLine=${item.redLineTriggered} | optOut=${item.optOutAvailable}${item.optOutDeadline ? ` (deadline ${item.optOutDeadline})` : ""}`
    );
  }

  if (summary.missedChanges > 0) {
    console.error(`FAIL: missed ${summary.missedChanges} recorded changes.`);
    process.exit(1);
  }
}

main();
