import path from "node:path";
import { loadDefaultServices } from "../src/agent/runner.js";
import { computePolicyDiff } from "../src/core/diff.js";
import { fetchRealOtaCommitPair, validateQuotesExistInVersions } from "../src/sources/ota.js";

const rootDir = path.resolve(import.meta.dirname, "..");

async function main(): Promise<void> {
  const services = loadDefaultServices(rootDir);
  const covered = services.filter((s) => Boolean(s.otaRepo));
  const uncovered = services.filter((s) => !s.otaRepo).map((s) => s.name);

  console.log("=== Small Print — Real Open Terms Archive History Check ===");
  console.log(`Covered in OpenTermsArchive (${covered.length}): ${covered.map((s) => s.name).join(", ")}`);
  console.log(`NOT covered in OpenTermsArchive (${uncovered.length}): ${uncovered.join(", ")}`);

  let verifiedCount = 0;
  for (const svc of covered) {
    for (const doc of svc.documents) {
      if (!doc.otaPath) continue;
      const pair = await fetchRealOtaCommitPair(svc, doc.type);
      if (!pair) continue;

      const diff = computePolicyDiff(pair.previousRawText, pair.currentRawText);
      if (!diff.hasChanges) continue;

      const removed = diff.hunks.flatMap((h) => h.removed);
      const added = diff.hunks.flatMap((h) => h.added);
      const check = validateQuotesExistInVersions(pair.previousRawText, pair.currentRawText, removed, added);
      if (!check.valid) {
        console.warn(`  [REJECTED] ${svc.name} (${doc.type}): ${check.reason}`);
        continue;
      }

      verifiedCount += 1;
      console.log(`\n[${verifiedCount}] ${svc.name} — ${doc.type} (${pair.otaRepo}/${pair.otaPath})`);
      console.log(`    Old: ${pair.previousDate} | ${pair.oldCommitUrl} | sha256=${pair.previousSha256.slice(0, 16)}...`);
      console.log(`    New: ${pair.effectiveDate} | ${pair.newCommitUrl} | sha256=${pair.currentSha256.slice(0, 16)}...`);
      console.log(`    Diff: -${diff.removedCount} / +${diff.addedCount} lines (verified verbatim)`);
      if (verifiedCount >= 4) break;
    }
    if (verifiedCount >= 4) break;
  }

  if (verifiedCount < 3) {
    console.error(`Expected at least 3 verified real changes, got ${verifiedCount}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
