import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import { answerPolicyQuestion, type SemanticRetriever } from "../agent/qa.js";
import { loadDefaultServices, runNightlyWatch, syncRealOtaHistory, type OptionalPartnerHooks } from "../agent/runner.js";
import { createEvidenceStore, type EvidenceStore } from "../connectors/box.js";
import { OpenRouterConnectorClient } from "../connectors/openrouter.js";
import { sha256Hex } from "../core/hash.js";
import { auditSpriteEnvironment } from "../core/injection.js";

export interface AppDependencies {
  rootDir: string;
  store?: EvidenceStore;
  ai?: OpenRouterConnectorClient;
  semanticRetriever?: SemanticRetriever;
  partnerHooks?: OptionalPartnerHooks;
  cronSecret?: string;
}

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createApp(deps: AppDependencies): Hono {
  const app = new Hono();
  const rootDir = deps.rootDir;
  const store = deps.store ?? createEvidenceStore();
  const ai = deps.ai ?? new OpenRouterConnectorClient();
  let runInFlight = false;

  app.get("/health", (c) => {
    return c.json({
      status: "ok",
      service: "small-print",
      storageMode: store.mode,
      timestamp: new Date().toISOString()
    });
  });

  app.get("/api/overview", async (c) => {
    const defaultServices = loadDefaultServices(rootDir);
    const watchlist = await store.readWatchlist(defaultServices);
    const snapshots = await store.listSnapshots();
    const changes = await store.listChanges();
    const redLines = await store.readRedLines();
    const digest = await store.getLatestDigest();
    const latestRun = await store.getLatestRunLog();
    const envAudit = auditSpriteEnvironment();

    // Count ONLY services that have at least one successfully stored version
    const storedServiceIds = new Set(snapshots.map((s) => s.serviceId));

    return c.json({
      storageMode: store.mode,
      configuredServicesCount: watchlist.length,
      storedServicesCount: storedServiceIds.size,
      storedSnapshotsCount: snapshots.length,
      changesCount: changes.length,
      worseCount: changes.filter((ch) => ch.grade.grade === "worse").length,
      betterCount: changes.filter((ch) => ch.grade.grade === "better").length,
      needsReviewCount: changes.filter((ch) => ch.grade.grade === "needs_review").length,
      optOutLettersCount: changes.filter((ch) => Boolean(ch.optOut?.available)).length,
      uncoveredOtaServices: watchlist.filter((s) => !s.otaRepo).map((s) => s.name),
      redLines,
      latestDigest: digest,
      latestRun,
      envAudit
    });
  });

  app.get("/api/services", async (c) => {
    const defaultServices = loadDefaultServices(rootDir);
    const watchlist = await store.readWatchlist(defaultServices);
    const snapshots = await store.listSnapshots();
    const changes = await store.listChanges();

    const items = watchlist.map((svc) => {
      const svcSnaps = snapshots.filter((s) => s.serviceId === svc.id);
      const svcChanges = changes.filter((ch) => ch.serviceId === svc.id);
      const latestSnap = svcSnaps.sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
      return {
        ...svc,
        snapshotCount: svcSnaps.length,
        latestEffectiveDate: latestSnap?.effectiveDate ?? null,
        latestBoxPath: latestSnap?.boxPath ?? null,
        latestGrade: svcChanges[0]?.grade.grade ?? null
      };
    });

    return c.json({ services: items });
  });

  app.get("/api/changes", async (c) => {
    const gradeFilter = c.req.query("grade");
    const topicFilter = c.req.query("topic");
    const redLineOnly = c.req.query("redLine") === "true";

    let changes = await store.listChanges();
    if (gradeFilter && gradeFilter !== "all") {
      changes = changes.filter((ch) => ch.grade.grade === gradeFilter);
    }
    if (topicFilter && topicFilter !== "all") {
      changes = changes.filter((ch) => ch.grade.topics.includes(topicFilter as never));
    }
    if (redLineOnly) {
      changes = changes.filter((ch) => ch.grade.redLineTriggered);
    }

    return c.json({ changes });
  });

  app.get("/api/redlines", async (c) => {
    const redLines = await store.readRedLines();
    return c.json({ redLines, boxPath: "/SmallPrint/my-red-lines.md" });
  });

  app.put("/api/redlines", async (c) => {
    const body = (await c.req.json()) as { markdown?: string };
    if (!body.markdown || typeof body.markdown !== "string") {
      return c.json({ error: "markdown field is required" }, 400);
    }
    const boxPath = await store.writeRedLines(body.markdown);
    const redLines = await store.readRedLines();
    return c.json({ saved: true, boxPath, redLines });
  });

  app.get("/api/digests/latest", async (c) => {
    const digest = await store.getLatestDigest();
    return c.json({ digest });
  });

  app.post("/api/ask", async (c) => {
    const body = (await c.req.json()) as { question?: string };
    if (!body.question || !body.question.trim()) {
      return c.json({ error: "question is required" }, 400);
    }
    const response = await answerPolicyQuestion(
      body.question.trim(),
      store,
      ai,
      deps.semanticRetriever
    );
    return c.json(response);
  });

  app.post("/api/verify", async (c) => {
    const body = (await c.req.json()) as { boxPath?: string; expectedSha256?: string };
    if (!body.boxPath) {
      return c.json({ error: "boxPath is required" }, 400);
    }
    const raw = await store.readStoredFile(body.boxPath);
    if (!raw) {
      return c.json({ error: "Stored evidence file not found" }, 404);
    }
    // Extract clean text body after frontmatter for client-side SHA-256 verification
    const match = raw.match(/^---\n[\s\S]*?\n---\n\n?([\s\S]*)$/);
    const cleanText = match ? match[1] : raw;
    const serverSha256 = sha256Hex(cleanText);
    return c.json({
      boxPath: body.boxPath,
      cleanText,
      serverSha256,
      expectedSha256: body.expectedSha256 ?? serverSha256,
      matches: body.expectedSha256 ? serverSha256 === body.expectedSha256 : true
    });
  });

  app.get("/api/security-audit", async (c) => {
    const envAudit = auditSpriteEnvironment();
    const changes = await store.listChanges();
    const injectionAlerts = changes
      .filter((ch) => ch.injection?.detected)
      .map((ch) => ({
        serviceName: ch.serviceName,
        docType: ch.docType,
        effectiveDate: ch.effectiveDate,
        severity: ch.injection.severity,
        matches: ch.injection.matches
      }));
    return c.json({ envAudit, injectionAlerts });
  });

  app.get("/api/runs/latest", async (c) => {
    const latestRun = await store.getLatestRunLog();
    const runs = await store.listRunLogs();
    return c.json({ latestRun, recentRuns: runs.slice(0, 10) });
  });

  app.post("/api/cron/run", async (c) => {
    const expectedSecret = deps.cronSecret ?? process.env.CRON_SECRET ?? "";
    if (!expectedSecret) {
      return c.json({ error: "CRON_SECRET is not configured on this Sprite." }, 503);
    }
    const authHeader = c.req.header("authorization") ?? "";
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const headerSecret = c.req.header("x-cron-secret") ?? "";
    const provided = bearer || headerSecret;

    if (!provided || !timingSafeEquals(provided, expectedSecret)) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    if (runInFlight) {
      return c.json({ error: "A run is already in progress." }, 409);
    }
    runInFlight = true;
    try {
      const body = (await c.req.json().catch(() => ({}))) as { mode?: "ota_history" | "live_watch" };
      const summary =
        body.mode === "ota_history"
          ? await syncRealOtaHistory(rootDir, store, ai, { hooks: deps.partnerHooks, triggerSource: "http_cron" })
          : await runNightlyWatch(rootDir, store, ai, { hooks: deps.partnerHooks, triggerSource: "http_cron" });
      return c.json({ ok: true, runLog: summary.runLog });
    } finally {
      runInFlight = false;
    }
  });

  app.post("/api/run", async (c) => {
    if (runInFlight) {
      return c.json({ error: "A run is already in progress. Please wait." }, 409);
    }
    runInFlight = true;
    try {
      const body = (await c.req.json().catch(() => ({}))) as { mode?: "ota_history" | "live_watch" };
      const summary =
        body.mode === "live_watch"
          ? await runNightlyWatch(rootDir, store, ai, { hooks: deps.partnerHooks, triggerSource: "manual_ui" })
          : await syncRealOtaHistory(rootDir, store, ai, { hooks: deps.partnerHooks, triggerSource: "manual_ui" });
      return c.json({ ok: true, summary });
    } finally {
      runInFlight = false;
    }
  });

  // Serve built frontend static files when present
  const webDist = path.join(rootDir, "web/dist");
  if (fs.existsSync(webDist)) {
    app.use("/*", serveStatic({ root: "./web/dist" }));
    app.get("*", (c) => {
      const indexHtml = fs.readFileSync(path.join(webDist, "index.html"), "utf8");
      return c.html(indexHtml);
    });
  }

  return app;
}
