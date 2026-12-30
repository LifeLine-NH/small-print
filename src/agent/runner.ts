import fs from "node:fs";
import path from "node:path";
import { cleanPolicyContent } from "../core/clean.js";
import { computePolicyDiff } from "../core/diff.js";
import { gradePolicyDiff } from "../core/grade.js";
import { sha256Hex } from "../core/hash.js";
import { scanForPromptInjection } from "../core/injection.js";
import { buildOptOutAction } from "../core/optout.js";
import type {
  ChangeRecord,
  DigestRecord,
  PolicySnapshot,
  ServiceSpec
} from "../core/types.js";
import type { EvidenceStore } from "../connectors/box.js";
import type { OpenRouterConnectorClient } from "../connectors/openrouter.js";
import { fetchServicePolicy, type FetchLike } from "../sources/fetcher.js";
import { loadRecordedHistoryPairs } from "../sources/ota.js";
import { buildAudioBriefingScript, buildWeeklyDigest } from "./digest.js";

export interface OptionalPartnerHooks {
  indexSnapshot?: (snapshot: PolicySnapshot) => Promise<void>;
  generateAudioBriefing?: (script: string) => Promise<Buffer | null>;
}

export interface RunSummary {
  mode: "live_watch" | "historical_replay";
  servicesChecked: number;
  snapshotsSaved: number;
  changesDetected: number;
  worseAlerts: number;
  blockedWithOtaFallback: number;
  digest: DigestRecord;
  changes: ChangeRecord[];
}

export function loadDefaultServices(rootDir: string): ServiceSpec[] {
  const file = path.join(rootDir, "data/services.json");
  return JSON.parse(fs.readFileSync(file, "utf8")) as ServiceSpec[];
}

/**
 * Seeds the EvidenceStore with real recorded historical changes (from Open Terms Archive golden pairs)
 * plus baseline fixtures so judges and users immediately see verifiable history, Receipt Cards,
 * opt-out letters, and Q&A evidence without waiting for a company to edit its ToS overnight.
 */
export async function seedHistoricalReplay(
  rootDir: string,
  store: EvidenceStore,
  ai: OpenRouterConnectorClient,
  hooks: OptionalPartnerHooks = {}
): Promise<RunSummary> {
  const defaultServices = loadDefaultServices(rootDir);
  await store.readWatchlist(defaultServices);
  const redLines = await store.readRedLines();
  const pairs = loadRecordedHistoryPairs(rootDir);

  let snapshotsSaved = 0;
  const changes: ChangeRecord[] = [];

  // Also seed the 5 local baseline fixtures so Q&A can cite Discord, GitHub, Dropbox, Spotify, Notion
  const fixtureMappings: Array<{
    file: string;
    serviceId: string;
    serviceName: string;
    docType: "terms" | "privacy";
    url: string;
  }> = [
    { file: "discord-terms-v1.html", serviceId: "discord", serviceName: "Discord", docType: "terms", url: "https://discord.com/terms" },
    { file: "github-terms-v1.html", serviceId: "github", serviceName: "GitHub", docType: "terms", url: "https://docs.github.com/en/site-policy/github-terms/github-terms-of-service" }
  ];

  for (const fx of fixtureMappings) {
    const full = path.join(rootDir, "data/fixtures", fx.file);
    if (!fs.existsSync(full)) continue;
    const cleaned = cleanPolicyContent(fs.readFileSync(full, "utf8"));
    const snap: PolicySnapshot = {
      serviceId: fx.serviceId,
      serviceName: fx.serviceName,
      docType: fx.docType,
      url: fx.url,
      fetchedAt: new Date().toISOString(),
      effectiveDate: cleaned.effectiveDate ?? "2026-09-01",
      sourceType: "ota_replay",
      cleanText: cleaned.text,
      sha256: sha256Hex(cleaned.text)
    };
    snap.boxPath = await store.saveSnapshot(snap);
    snapshotsSaved += 1;
    if (hooks.indexSnapshot) await hooks.indexSnapshot(snap);
  }

  for (const pair of pairs) {
    const prevClean = cleanPolicyContent(pair.previousText);
    const currClean = cleanPolicyContent(pair.currentText);
    const nowIso = new Date().toISOString();

    const prevSnap: PolicySnapshot = {
      serviceId: pair.serviceId,
      serviceName: pair.serviceName,
      docType: pair.docType,
      url: pair.sourceUrl,
      fetchedAt: nowIso,
      effectiveDate: pair.previousDate,
      sourceType: "ota_replay",
      cleanText: prevClean.text,
      sha256: sha256Hex(prevClean.text)
    };
    prevSnap.boxPath = await store.saveSnapshot(prevSnap);
    snapshotsSaved += 1;

    const currSnap: PolicySnapshot = {
      serviceId: pair.serviceId,
      serviceName: pair.serviceName,
      docType: pair.docType,
      url: pair.sourceUrl,
      fetchedAt: nowIso,
      effectiveDate: pair.effectiveDate,
      sourceType: "ota_replay",
      cleanText: currClean.text,
      sha256: sha256Hex(currClean.text)
    };
    currSnap.boxPath = await store.saveSnapshot(currSnap);
    snapshotsSaved += 1;
    if (hooks.indexSnapshot) await hooks.indexSnapshot(currSnap);

    const injection = scanForPromptInjection(currClean.text, currClean.hiddenSegments);
    const diff = computePolicyDiff(prevClean.text, injection.sanitizedText);
    if (!diff.hasChanges) continue;

    const grade = gradePolicyDiff(diff, redLines);
    const explained = await ai.explainChange({
      diffHash: diff.diffHash,
      serviceName: pair.serviceName,
      docType: pair.docType,
      grade,
      removedLines: diff.hunks.flatMap((h) => h.removed),
      addedLines: diff.hunks.flatMap((h) => h.added)
    });

    let optOut = undefined;
    let boxOptOutPath = undefined;
    if (grade.grade === "worse") {
      optOut = buildOptOutAction({
        serviceId: pair.serviceId,
        serviceName: pair.serviceName,
        docType: pair.docType,
        effectiveDate: pair.effectiveDate,
        sourceUrl: pair.sourceUrl,
        evidenceSha256: currSnap.sha256,
        quotedClause: grade.keyAddedQuote ?? diff.hunks[0]?.added[0] ?? "",
        fullText: injection.sanitizedText
      });
      boxOptOutPath = await store.saveOptOutLetter(optOut);
      optOut.boxPath = boxOptOutPath;
    }

    const record: ChangeRecord = {
      id: `${pair.serviceId}-${pair.docType}-${pair.effectiveDate}-${diff.diffHash.slice(0, 8)}`,
      serviceId: pair.serviceId,
      serviceName: pair.serviceName,
      docType: pair.docType,
      sourceUrl: pair.sourceUrl,
      sourceType: "ota_replay",
      detectedAt: nowIso,
      effectiveDate: pair.effectiveDate,
      previousDate: pair.previousDate,
      previousSha256: prevSnap.sha256,
      currentSha256: currSnap.sha256,
      diffHash: diff.diffHash,
      diff,
      grade,
      injection,
      optOut,
      explanation: explained.text,
      explanationSource: explained.source,
      boxSnapshotPath: currSnap.boxPath,
      boxOptOutPath
    };

    record.boxDiffPath = await store.saveDiffBundle(record);
    changes.push(record);
  }

  const digest = buildWeeklyDigest(changes);
  const audioBuffer = hooks.generateAudioBriefing
    ? await hooks.generateAudioBriefing(buildAudioBriefingScript(digest, changes))
    : null;
  const savedDigest = await store.saveDigest(digest, audioBuffer ?? undefined);
  digest.boxPath = savedDigest.markdownPath;
  digest.audioBoxPath = savedDigest.audioPath;

  return {
    mode: "historical_replay",
    servicesChecked: defaultServices.length,
    snapshotsSaved,
    changesDetected: changes.length,
    worseAlerts: changes.filter((c) => c.grade.grade === "worse").length,
    blockedWithOtaFallback: 0,
    digest,
    changes
  };
}

/**
 * Executes the full 8-step nightly watch run across all watched services.
 */
export async function runNightlyWatch(
  rootDir: string,
  store: EvidenceStore,
  ai: OpenRouterConnectorClient,
  options: { fetchImpl?: FetchLike; hooks?: OptionalPartnerHooks; maxServices?: number } = {}
): Promise<RunSummary> {
  const defaultServices = loadDefaultServices(rootDir);
  const watchlist = await store.readWatchlist(defaultServices);
  const redLines = await store.readRedLines();
  const targets = options.maxServices ? watchlist.slice(0, options.maxServices) : watchlist;

  let snapshotsSaved = 0;
  let blockedWithOtaFallback = 0;
  const newChanges: ChangeRecord[] = [];

  for (const svc of targets) {
    for (const doc of svc.documents) {
      const fetched = await fetchServicePolicy(svc, doc.type, {
        fetchImpl: options.fetchImpl,
        allowOtaFallback: true
      });
      if (fetched.status !== "ok" || !fetched.snapshot) continue;
      if (fetched.fallbackUsed) blockedWithOtaFallback += 1;

      const current = fetched.snapshot;
      const previous = await store.getLatestSnapshot(svc.id, doc.type);

      if (previous && previous.sha256 === current.sha256) {
        continue; // Unchanged — stop here
      }

      current.boxPath = await store.saveSnapshot(current);
      snapshotsSaved += 1;
      if (options.hooks?.indexSnapshot) {
        await options.hooks.indexSnapshot(current);
      }

      if (!previous) continue;

      const injection = scanForPromptInjection(current.cleanText, current.hiddenSegments ?? []);
      const diff = computePolicyDiff(previous.cleanText, injection.sanitizedText);
      if (!diff.hasChanges) continue;

      const grade = gradePolicyDiff(diff, redLines);
      const explained = await ai.explainChange({
        diffHash: diff.diffHash,
        serviceName: svc.name,
        docType: doc.type,
        grade,
        removedLines: diff.hunks.flatMap((h) => h.removed),
        addedLines: diff.hunks.flatMap((h) => h.added)
      });

      let optOut = undefined;
      let boxOptOutPath = undefined;
      if (grade.grade === "worse") {
        optOut = buildOptOutAction({
          serviceId: svc.id,
          serviceName: svc.name,
          docType: doc.type,
          effectiveDate: current.effectiveDate,
          sourceUrl: current.url,
          evidenceSha256: current.sha256,
          quotedClause: grade.keyAddedQuote ?? diff.hunks[0]?.added[0] ?? "",
          fullText: injection.sanitizedText
        });
        boxOptOutPath = await store.saveOptOutLetter(optOut);
        optOut.boxPath = boxOptOutPath;
      }

      const record: ChangeRecord = {
        id: `${svc.id}-${doc.type}-${current.effectiveDate}-${diff.diffHash.slice(0, 8)}`,
        serviceId: svc.id,
        serviceName: svc.name,
        docType: doc.type,
        sourceUrl: current.url,
        sourceType: current.sourceType,
        detectedAt: new Date().toISOString(),
        effectiveDate: current.effectiveDate,
        previousDate: previous.effectiveDate,
        previousSha256: previous.sha256,
        currentSha256: current.sha256,
        diffHash: diff.diffHash,
        diff,
        grade,
        injection,
        optOut,
        explanation: explained.text,
        explanationSource: explained.source,
        boxSnapshotPath: current.boxPath,
        boxOptOutPath
      };

      record.boxDiffPath = await store.saveDiffBundle(record);
      newChanges.push(record);
    }
  }

  const allChanges = await store.listChanges();
  const digest = buildWeeklyDigest(allChanges);
  const audioBuffer = options.hooks?.generateAudioBriefing
    ? await options.hooks.generateAudioBriefing(buildAudioBriefingScript(digest, allChanges))
    : null;
  const savedDigest = await store.saveDigest(digest, audioBuffer ?? undefined);
  digest.boxPath = savedDigest.markdownPath;
  digest.audioBoxPath = savedDigest.audioPath;

  return {
    mode: "live_watch",
    servicesChecked: targets.length,
    snapshotsSaved,
    changesDetected: newChanges.length,
    worseAlerts: newChanges.filter((c) => c.grade.grade === "worse").length,
    blockedWithOtaFallback,
    digest,
    changes: newChanges
  };
}
