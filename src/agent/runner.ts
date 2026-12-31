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
import { fetchRealOtaCommitPair, validateQuotesExistInVersions } from "../sources/ota.js";
import { buildAudioBriefingScript, buildWeeklyDigest } from "./digest.js";

export interface OptionalPartnerHooks {
  indexSnapshot?: (snapshot: PolicySnapshot) => Promise<void>;
  generateAudioBriefing?: (script: string) => Promise<Buffer | null>;
}

export interface RunSummary {
  mode: "live_watch" | "ota_history";
  servicesChecked: number;
  snapshotsSaved: number;
  changesDetected: number;
  worseAlerts: number;
  blockedWithOtaFallback: number;
  uncoveredServices?: string[];
  rejectedChanges?: Array<{ serviceId: string; reason: string }>;
  digest: DigestRecord;
  changes: ChangeRecord[];
}

export function loadDefaultServices(rootDir: string): ServiceSpec[] {
  const file = path.join(rootDir, "data/services.json");
  return JSON.parse(fs.readFileSync(file, "utf8")) as ServiceSpec[];
}

/**
 * Fetches REAL historical commit pairs from Open Terms Archive public version repos,
 * validates that all quoted removed/added lines exist verbatim in the fetched files,
 * and stores both snapshots + diff bundle + digest in Box.
 */
export async function syncRealOtaHistory(
  rootDir: string,
  store: EvidenceStore,
  ai: OpenRouterConnectorClient,
  options: { fetchImpl?: FetchLike; hooks?: OptionalPartnerHooks; maxChanges?: number } = {}
): Promise<RunSummary> {
  const defaultServices = loadDefaultServices(rootDir);
  const watchlist = await store.readWatchlist(defaultServices);
  const redLines = await store.readRedLines();

  const uncoveredServices = watchlist.filter((s) => !s.otaRepo).map((s) => s.name);
  const covered = watchlist.filter((s) => Boolean(s.otaRepo));

  let snapshotsSaved = 0;
  const changes: ChangeRecord[] = [];
  const rejectedChanges: Array<{ serviceId: string; reason: string }> = [];
  const maxChanges = options.maxChanges ?? 6;

  for (const svc of covered) {
    if (changes.length >= maxChanges) break;

    for (const doc of svc.documents) {
      if (changes.length >= maxChanges) break;
      if (!doc.otaPath) continue;

      const pair = await fetchRealOtaCommitPair(svc, doc.type, { fetchImpl: options.fetchImpl });
      if (!pair) continue;

      const diff = computePolicyDiff(pair.previousRawText, pair.currentRawText);
      if (!diff.hasChanges) continue;

      const removedLines = diff.hunks.flatMap((h) => h.removed);
      const addedLines = diff.hunks.flatMap((h) => h.added);
      const validation = validateQuotesExistInVersions(
        pair.previousRawText,
        pair.currentRawText,
        removedLines,
        addedLines
      );

      if (!validation.valid) {
        rejectedChanges.push({ serviceId: svc.id, reason: validation.reason ?? "Quote validation failed" });
        continue;
      }

      const nowIso = new Date().toISOString();
      const prevSnap: PolicySnapshot = {
        serviceId: svc.id,
        serviceName: svc.name,
        docType: doc.type,
        url: pair.sourceUrl,
        fetchedAt: nowIso,
        effectiveDate: pair.previousDate,
        sourceType: "ota_replay",
        cleanText: pair.previousRawText,
        sha256: pair.previousSha256,
        commitUrl: pair.oldCommitUrl,
        otaRepo: pair.otaRepo,
        otaPath: pair.otaPath
      };
      prevSnap.boxPath = await store.saveSnapshot(prevSnap);
      snapshotsSaved += 1;

      const currSnap: PolicySnapshot = {
        serviceId: svc.id,
        serviceName: svc.name,
        docType: doc.type,
        url: pair.sourceUrl,
        fetchedAt: nowIso,
        effectiveDate: pair.effectiveDate,
        sourceType: "ota_replay",
        cleanText: pair.currentRawText,
        sha256: pair.currentSha256,
        commitUrl: pair.newCommitUrl,
        otaRepo: pair.otaRepo,
        otaPath: pair.otaPath
      };
      currSnap.boxPath = await store.saveSnapshot(currSnap);
      snapshotsSaved += 1;
      if (options.hooks?.indexSnapshot) await options.hooks.indexSnapshot(currSnap);

      const injection = scanForPromptInjection(pair.currentRawText, []);
      const grade = gradePolicyDiff(diff, redLines);
      const explained = await ai.explainChange({
        diffHash: diff.diffHash,
        serviceName: svc.name,
        docType: doc.type,
        grade,
        removedLines: removedLines.slice(0, 5),
        addedLines: addedLines.slice(0, 5)
      });

      let optOut = undefined;
      let boxOptOutPath = undefined;
      if (grade.grade === "worse") {
        const candidate = buildOptOutAction({
          serviceId: svc.id,
          serviceName: svc.name,
          docType: doc.type,
          effectiveDate: pair.effectiveDate,
          sourceUrl: pair.sourceUrl,
          evidenceSha256: pair.currentSha256,
          quotedClause: grade.keyAddedQuote ?? addedLines[0] ?? "",
          fullText: addedLines.join("\n")
        });
        if (candidate.available) {
          optOut = candidate;
          boxOptOutPath = await store.saveOptOutLetter(optOut);
          optOut.boxPath = boxOptOutPath;
        }
      }

      const record: ChangeRecord = {
        id: `${svc.id}-${doc.type}-${pair.effectiveDate}-${diff.diffHash.slice(0, 8)}`,
        serviceId: svc.id,
        serviceName: svc.name,
        docType: doc.type,
        sourceUrl: pair.sourceUrl,
        sourceType: "ota_replay",
        detectedAt: nowIso,
        effectiveDate: pair.effectiveDate,
        previousDate: pair.previousDate,
        previousSha256: pair.previousSha256,
        currentSha256: pair.currentSha256,
        oldCommitUrl: pair.oldCommitUrl,
        newCommitUrl: pair.newCommitUrl,
        otaRepo: pair.otaRepo,
        otaPath: pair.otaPath,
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
    mode: "ota_history",
    servicesChecked: covered.length,
    snapshotsSaved,
    changesDetected: changes.length,
    worseAlerts: changes.filter((c) => c.grade.grade === "worse").length,
    blockedWithOtaFallback: 0,
    uncoveredServices,
    rejectedChanges,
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
