import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LocalFakeBoxStore } from "../src/connectors/box.js";
import { OpenRouterConnectorClient } from "../src/connectors/openrouter.js";
import { createApp } from "../src/server/app.js";

const rootDir = path.resolve(import.meta.dirname, "..");

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe("Server API endpoints", () => {
  it("starts cleanly in an honest empty state without loading any synthetic fixtures", async () => {
    const store = new LocalFakeBoxStore(makeTempDir("small-print-srv-box-"));
    const ai = new OpenRouterConnectorClient({ cacheDir: makeTempDir("small-print-srv-cache-") });
    const app = createApp({ rootDir, store, ai });

    const health = await app.request("/health");
    expect(health.status).toBe(200);
    const healthJson = (await health.json()) as { status: string };
    expect(healthJson.status).toBe("ok");

    const changesRes = await app.request("/api/changes");
    expect(changesRes.status).toBe(200);
    const { changes } = (await changesRes.json()) as { changes: unknown[] };
    expect(changes.length).toBe(0);

    const auditRes = await app.request("/api/security-audit");
    expect(auditRes.status).toBe(200);
    const auditJson = (await auditRes.json()) as {
      envAudit: { zeroSecretsVerified: boolean };
    };
    expect(auditJson.envAudit.zeroSecretsVerified).toBe(true);
  });
});
