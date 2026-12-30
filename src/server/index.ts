import path from "node:path";
import { serve } from "@hono/node-server";
import { DeepgramConnectorClient } from "../connectors/deepgram.js";
import { PineconeConnectorClient } from "../connectors/pinecone.js";
import { createApp } from "./app.js";

const rootDir = path.resolve(import.meta.dirname, "../..");
const port = Number.parseInt(process.env.PORT ?? "8080", 10);

const pinecone = new PineconeConnectorClient();
const deepgram = new DeepgramConnectorClient();

const app = createApp({
  rootDir,
  semanticRetriever: pinecone.enabled ? (q, topK) => pinecone.searchClauses(q, topK) : undefined,
  partnerHooks: {
    indexSnapshot: pinecone.enabled ? async (snap) => { await pinecone.indexSnapshot(snap); } : undefined,
    generateAudioBriefing: deepgram.enabled ? (script) => deepgram.synthesizeBriefingMp3(script) : undefined
  }
});

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Small Print Sprite server listening on http://0.0.0.0:${info.port}`);
});
