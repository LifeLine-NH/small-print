import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runNightlyWatch } from "../src/agent/runner.js";
import { LocalFakeBoxStore } from "../src/connectors/box.js";
import { OpenRouterConnectorClient } from "../src/connectors/openrouter.js";
import { createApp } from "../src/server/app.js";

const rootDir = path.resolve(import.meta.dirname, "..");

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe("Server API, secret-protected cron wake, and failure-aware run logging", () => {
  it("starts cleanly in an honest empty state without loading any synthetic fixtures", async () => {
    const store = new LocalFakeBoxStore(makeTempDir("small-print-srv-box-"));
    const ai = new OpenRouterConnectorClient({ cacheDir: makeTempDir("small-print-srv-cache-") });
    const app = createApp({ rootDir, store, ai, cronSecret: "test-cron-secret-123" });

    const health = await app.request("/health");
    expect(health.status).toBe(200);

    const overviewRes = await app.request("/api/overview");
    const overview = (await overviewRes.json()) as {
      storedServicesCount: number;
      changesCount: number;
    };
    expect(overview.storedServicesCount).toBe(0);
    expect(overview.changesCount).toBe(0);

    // Protected cron endpoint rejects missing or wrong secret
    const noSecret = await app.request("/api/cron/run", { method: "POST" });
    expect(noSecret.status).toBe(401);

    const badSecret = await app.request("/api/cron/run", {
      method: "POST",
      headers: { Authorization: "Bearer wrong-secret" }
    });
    expect(badSecret.status).toBe(401);
  });

  it("logs failed fetches explicitly in RunLogEntry and never counts a failure as unchanged", async () => {
    const store = new LocalFakeBoxStore(makeTempDir("small-print-fail-box-"));
    const ai = new OpenRouterConnectorClient({ cacheDir: makeTempDir("small-print-fail-cache-") });

    const alwaysFailFetch: typeof fetch = async () => new Response("Forbidden", { status: 403 });

    const summary = await runNightlyWatch(rootDir, store, ai, {
      fetchImpl: alwaysFailFetch,
      maxServices: 2,
      triggerSource: "sprite_automation"
    });

    expect(summary.runLog.triggerSource).toBe("sprite_automation");
    expect(summary.runLog.failures.length).toBeGreaterThan(0);
    expect(summary.runLog.unchangedCount).toBe(0);
    expect(summary.runLog.succeededCount).toBe(0);

    const persisted = await store.getLatestRunLog();
    expect(persisted).not.toBeNull();
    expect(persisted!.failures.length).toBe(summary.runLog.failures.length);
  });
});
