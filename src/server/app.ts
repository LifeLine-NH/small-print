import { buildAudioBriefingScript } from "../agent/digest.js";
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
  /** Public runs allowed per window, and the window length. Defaults: 1 run per 3 hours. */
  runLimit?: { maxRuns: number; windowHours: number; file?: string };
}

/** Rolling limit on public runs, kept on disk so a restart does not reset it. */
export function createRunLimiter(opts: { maxRuns: number; windowHours: number; file: string }) {
  const windowMs = opts.windowHours * 3600_000;
  const read = (): number[] => {
    try {
      const list = JSON.parse(fs.readFileSync(opts.file, "utf8")) as number[];
      return Array.isArray(list) ? list.filter((t) => typeof t === "number") : [];
    } catch {
      return [];
    }
  };
  const recent = (now: number) => read().filter((t) => now - t < windowMs);
  return {
    status(now = Date.now()) {
      const runs = recent(now).sort((a, b) => a - b);
      const remaining = Math.max(0, opts.maxRuns - runs.length);
      const nextRunAt = remaining > 0 ? null : new Date(runs[runs.length - opts.maxRuns] + windowMs).toISOString();
      return { maxRuns: opts.maxRuns, windowHours: opts.windowHours, remaining, nextRunAt };
    },
    record(now = Date.now()) {
      fs.mkdirSync(path.dirname(opts.file), { recursive: true });
      fs.writeFileSync(opts.file, JSON.stringify([...recent(now), now]));
    }
  };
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
  const limiter = createRunLimiter({
    maxRuns: deps.runLimit?.maxRuns ?? Number.parseInt(process.env.PUBLIC_RUNS_PER_WINDOW ?? "1", 10),
    windowHours: deps.runLimit?.windowHours ?? Number.parseFloat(process.env.PUBLIC_RUN_WINDOW_HOURS ?? "3"),
    file:
      deps.runLimit?.file ?? path.join(path.resolve(process.env.CACHE_DIR ?? ".smallprint-cache"), "public-runs.json")
  });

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
    if (!digest) return c.json({ digest: null });
    const [changes, audio] = await Promise.all([store.listChanges(), store.readDigestAudio(digest.weekId)]);
    return c.json({ digest, briefing: buildAudioBriefingScript(digest, changes), hasAudio: Boolean(audio) });
  });

  app.get("/api/digests/latest/markdown", async (c) => {
    const digest = await store.getLatestDigest();
    if (!digest) return c.json({ error: "No digest yet" }, 404);
    return c.body(digest.markdown, 200, {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="small-print-${digest.weekId}.md"`
    });
  });

  app.get("/api/digests/latest/audio", async (c) => {
    const digest = await store.getLatestDigest();
    const audio = digest ? await store.readDigestAudio(digest.weekId) : null;
    if (!audio) return c.json({ error: "No audio briefing yet" }, 404);
    return c.body(new Uint8Array(audio), 200, { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" });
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

  app.get("/api/run/status", (c) => c.json({ inFlight: runInFlight, ...limiter.status() }));

  app.post("/api/run", async (c) => {
    if (runInFlight) {
      return c.json({ error: "A run is already in progress. Please wait." }, 409);
    }
    const limit = limiter.status();
    if (limit.remaining === 0) {
      return c.json(
        {
          error: `Public runs are limited to ${limit.maxRuns} every ${limit.windowHours} hours. The next one opens at ${limit.nextRunAt}.`,
          ...limit
        },
        429
      );
    }
    limiter.record();
    runInFlight = true;
    const body = (await c.req.json().catch(() => ({}))) as { mode?: "ota_history" | "live_watch" };
    const job =
      body.mode === "live_watch"
        ? runNightlyWatch(rootDir, store, ai, { hooks: deps.partnerHooks, triggerSource: "manual_ui" })
        : syncRealOtaHistory(rootDir, store, ai, { hooks: deps.partnerHooks, triggerSource: "manual_ui" });
    // Runs take minutes, longer than the proxy waits, so answer now and let the page poll /api/run/status.
    job
      .catch((err) => console.error("manual run failed", err))
      .finally(() => {
        runInFlight = false;
      });
    return c.json({ ok: true, started: true, ...limiter.status() }, 202);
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
