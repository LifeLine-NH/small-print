import path from "node:path";
import { runNightlyWatch, seedHistoricalReplay } from "../src/agent/runner.js";
import { createEvidenceStore } from "../src/connectors/box.js";
import { OpenRouterConnectorClient } from "../src/connectors/openrouter.js";

const rootDir = path.resolve(import.meta.dirname, "..");

async function main(): Promise<void> {
  const store = createEvidenceStore();
  const ai = new OpenRouterConnectorClient();
  const isSeed = process.argv.includes("--seed");

  const summary = isSeed
    ? await seedHistoricalReplay(rootDir, store, ai)
    : await runNightlyWatch(rootDir, store, ai);

  console.log(JSON.stringify({
    mode: summary.mode,
    storageMode: store.mode,
    servicesChecked: summary.servicesChecked,
    snapshotsSaved: summary.snapshotsSaved,
    changesDetected: summary.changesDetected,
    worseAlerts: summary.worseAlerts,
    blockedWithOtaFallback: summary.blockedWithOtaFallback,
    digestPath: summary.digest.boxPath
  }, null, 2));
}

main().catch((err) => {
  console.error("Nightly run failed:", err);
  process.exit(1);
});
