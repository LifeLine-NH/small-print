import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApp, createRunLimiter } from "../src/server/app.js";
import { LocalFakeBoxStore } from "../src/connectors/box.js";
import { OpenRouterConnectorClient } from "../src/connectors/openrouter.js";

const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));

describe("public run limit", () => {
  it("allows one run per window and says when the next one opens", () => {
    const file = path.join(tmp("sp-limit-"), "runs.json");
    const limiter = createRunLimiter({ maxRuns: 1, windowHours: 3, file });
    const t0 = Date.parse("2026-12-31T10:00:00Z");
    expect(limiter.status(t0).remaining).toBe(1);
    limiter.record(t0);
    expect(limiter.status(t0 + 60_000)).toMatchObject({ remaining: 0, nextRunAt: "2026-12-31T13:00:00.000Z" });
    expect(limiter.status(t0 + 3 * 3600_000).remaining).toBe(1);
    // survives a restart because it lives on disk
    expect(createRunLimiter({ maxRuns: 1, windowHours: 3, file }).status(t0 + 1000).remaining).toBe(0);
  });

  it("refuses a public run with 429 once the window is used", async () => {
    const dir = tmp("sp-limit-app-");
    const file = path.join(dir, "runs.json");
    fs.writeFileSync(file, JSON.stringify([Date.now()]));
    const app = createApp({
      rootDir: path.resolve(import.meta.dirname, ".."),
      store: new LocalFakeBoxStore(tmp("sp-box-")),
      ai: new OpenRouterConnectorClient({ cacheDir: tmp("sp-cache-") }),
      runLimit: { maxRuns: 1, windowHours: 3, file }
    });
    const res = await app.request("/api/run", { method: "POST" });
    expect(res.status).toBe(429);
    const status = (await (await app.request("/api/run/status")).json()) as { remaining: number; nextRunAt: string };
    expect(status.remaining).toBe(0);
    expect(status.nextRunAt).toBeTruthy();
  });
});
