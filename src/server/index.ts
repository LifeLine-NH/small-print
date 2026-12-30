import path from "node:path";
import { serve } from "@hono/node-server";
import { createApp } from "./app.js";

const rootDir = path.resolve(import.meta.dirname, "../..");
const port = Number.parseInt(process.env.PORT ?? "8080", 10);

const app = createApp({ rootDir });

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Small Print Sprite server listening on http://0.0.0.0:${info.port}`);
});
