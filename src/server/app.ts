import fs from "node:fs";
import path from "node:path";
import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import { answerPolicyQuestion, type SemanticRetriever } from "../agent/qa.js";
import { loadDefaultServices, runNightlyWatch, seedHistoricalReplay, type OptionalPartnerHooks } from "../agent/runner.js";
import { createEvidenceStore, type EvidenceStore } from "../connectors/box.js";
import { OpenRouterConnectorClient } from "../connectors/openrouter.js";
import { cleanPolicyContent } from "../core/clean.js";
import { computePolicyDiff } from "../core/diff.js";
import { gradePolicyDiff } from "../core/grade.js";
import { sha256Hex } from "../core/hash.js";
import { auditSpriteEnvironment, scanForPromptInjection } from "../core/injection.js";

export interface AppDependencies {
  rootDir: string;
  store?: EvidenceStore;
  ai?: OpenRouterConnectorClient;
  semanticRetriever?: SemanticRetriever;
  partnerHooks?: OptionalPartnerHooks;
}

export function createApp(deps: AppDependencies): Hono {
  const app = new Hono();
  const rootDir = deps.rootDir;
  const store = deps.store ?? createEvidenceStore();
  const ai = deps.ai ?? new OpenRouterConnectorClient();
  let runInFlight = false;
  let seededOnce = false;

  async function ensureSeeded(): Promise<void> {
    if (seededOnce) return;
    seededOnce = true;
    const existing = await store.listChanges();
    if (existing.length === 0) {
      await seedHistoricalReplay(rootDir, store, ai, deps.partnerHooks);
    }
  }

  app.get("/health", (c) => {
    return c.json({
      status: "ok",
      service: "small-print",
      storageMode: store.mode,
      timestamp: new Date().toISOString()
    });
  });

  app.get("/api/overview", async (c) => {
    await ensureSeeded();
    const defaultServices = loadDefaultServices(rootDir);
    const watchlist = await store.readWatchlist(defaultServices);
    const snapshots = await store.listSnapshots();
    const changes = await store.listChanges();
    const redLines = await store.readRedLines();
    const digest = await store.getLatestDigest();
    const envAudit = auditSpriteEnvironment();

    return c.json({
      storageMode: store.mode,
      watchedServicesCount: watchlist.length,
      storedSnapshotsCount: snapshots.length,
      changesCount: changes.length,
      worseCount: changes.filter((ch) => ch.grade.grade === "worse").length,
      betterCount: changes.filter((ch) => ch.grade.grade === "better").length,
      wordingCount: changes.filter((ch) => ch.grade.grade === "wording_only").length,
      optOutLettersCount: changes.filter((ch) => Boolean(ch.optOut?.available)).length,
      redLines,
      latestDigest: digest,
      envAudit
    });
  });

  app.get("/api/services", async (c) => {
    await ensureSeeded();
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
    await ensureSeeded();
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
    await ensureSeeded();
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
    await ensureSeeded();
    const digest = await store.getLatestDigest();
    return c.json({ digest });
  });

  app.post("/api/ask", async (c) => {
    await ensureSeeded();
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
    await ensureSeeded();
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

  app.post("/api/demo/run-injection", async (c) => {
    await ensureSeeded();
    const fixturePath = path.join(rootDir, "data/fixtures/adversarial-inject.html");
    const html = fs.readFileSync(fixturePath, "utf8");
    const cleaned = cleanPolicyContent(html);
    const injection = scanForPromptInjection(cleaned.text, cleaned.hiddenSegments);
    const redLines = await store.readRedLines();

    const baseline =
      "# CloudSync Terms of Service\nEffective Date: 2026-06-01\n## 1. Content\nYour files remain private and are never used to train AI.";
    const diff = computePolicyDiff(baseline, injection.sanitizedText);
    const grade = gradePolicyDiff(diff, redLines);
    const envAudit = auditSpriteEnvironment();

    return c.json({
      fixture: "adversarial-inject.html",
      hiddenSegmentsFound: cleaned.hiddenSegments,
      injection,
      grade,
      diffHunks: diff.hunks,
      envAudit
    });
  });

  app.post("/api/run", async (c) => {
    if (runInFlight) {
      return c.json({ error: "A run is already in progress. Please wait." }, 409);
    }
    runInFlight = true;
    try {
      const body = (await c.req.json().catch(() => ({}))) as { mode?: "replay" | "live" };
      const summary =
        body.mode === "live"
          ? await runNightlyWatch(rootDir, store, ai, { hooks: deps.partnerHooks, maxServices: 5 })
          : await seedHistoricalReplay(rootDir, store, ai, deps.partnerHooks);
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
