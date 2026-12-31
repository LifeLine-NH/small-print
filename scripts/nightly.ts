import path from "node:path";
import { runNightlyWatch } from "../src/agent/runner.js";
import { createEvidenceStore } from "../src/connectors/box.js";
import { DeepgramConnectorClient } from "../src/connectors/deepgram.js";
import { OpenRouterConnectorClient } from "../src/connectors/openrouter.js";
import { PineconeConnectorClient } from "../src/connectors/pinecone.js";

const rootDir = path.resolve(import.meta.dirname, "..");

async function main(): Promise<void> {
  const store = createEvidenceStore();
  const ai = new OpenRouterConnectorClient();
  const pinecone = new PineconeConnectorClient();
  const deepgram = new DeepgramConnectorClient();

  const hooks = {
    indexSnapshot: pinecone.enabled ? async (snap: Parameters<typeof pinecone.indexSnapshot>[0]) => { await pinecone.indexSnapshot(snap); } : undefined,
    generateAudioBriefing: deepgram.enabled ? (script: string) => deepgram.synthesizeBriefingMp3(script) : undefined
  };

  const triggerSource =
    (process.env.TRIGGER_SOURCE as "sprite_automation" | "http_cron" | "manual_ui" | "cli" | undefined) ?? "cli";
  const summary = await runNightlyWatch(rootDir, store, ai, { hooks, triggerSource });

  console.log(JSON.stringify({
    mode: summary.mode,
    storageMode: store.mode,
    pineconeEnabled: pinecone.enabled,
    deepgramEnabled: deepgram.enabled,
    servicesChecked: summary.servicesChecked,
    snapshotsSaved: summary.snapshotsSaved,
    changesDetected: summary.changesDetected,
    worseAlerts: summary.worseAlerts,
    blockedWithOtaFallback: summary.blockedWithOtaFallback,
    digestPath: summary.digest.boxPath,
    audioPath: summary.digest.audioBoxPath ?? null
  }, null, 2));
}

main().catch((err) => {
  console.error("Nightly run failed:", err);
  process.exit(1);
});
