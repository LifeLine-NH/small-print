import fs from "node:fs";
import path from "node:path";
import { cleanPolicyContent } from "../core/clean.js";
import { computePolicyDiff } from "../core/diff.js";
import { applyVerifiedVerdict, gradePolicyDiff } from "../core/grade.js";
import { sha256Hex } from "../core/hash.js";
import { scanForPromptInjection } from "../core/injection.js";
import { buildOptOutAction } from "../core/optout.js";
import type {
  ChangeRecord,
  DigestRecord,
  PolicySnapshot,
  RunFailure,
  RunLogEntry,
  ServiceSpec,
  TriggerSource,
} from "../core/types.js";
import type { EvidenceStore } from "../connectors/box.js";
import type { OpenRouterConnectorClient } from "../connectors/openrouter.js";
import { fetchServicePolicy, type FetchLike } from "../sources/fetcher.js";
import {
  fetchRealOtaHistory,
  validateQuotesExistInVersions,
} from "../sources/ota.js";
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
  runLog: RunLogEntry;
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
  options: {
    fetchImpl?: FetchLike;
    hooks?: OptionalPartnerHooks;
    maxChanges?: number;
    changesPerDocument?: number;
    triggerSource?: TriggerSource;
  } = {},
): Promise<RunSummary> {
  const startedAt = new Date().toISOString();
  const triggerSource: TriggerSource = options.triggerSource ?? "manual_ui";
  const defaultServices = loadDefaultServices(rootDir);
  const watchlist = await store.readWatchlist(defaultServices);
  const redLines = await store.readRedLines();

  const uncoveredServices = watchlist
    .filter((s) => !s.otaRepo)
    .map((s) => s.name);
  const covered = watchlist.filter((s) => Boolean(s.otaRepo));

  let snapshotsSaved = 0;
  let documentsChecked = 0;
  let succeededCount = 0;
  let boxUploads = 0;
  const failures: RunFailure[] = [];
  const changes: ChangeRecord[] = [];
  const rejectedChanges: Array<{ serviceId: string; reason: string }> = [];
  const maxChanges = options.maxChanges ?? 30;

  for (const svc of covered) {
    if (changes.length >= maxChanges) break;

    for (const doc of svc.documents) {
      if (changes.length >= maxChanges) break;
      if (!doc.otaPath) continue;
      documentsChecked += 1;

      const pairs = await fetchRealOtaHistory(svc, doc.type, {
        fetchImpl: options.fetchImpl,
        maxChanges: options.changesPerDocument ?? 3,
      });
      if (pairs.length === 0) {
        failures.push({
          serviceId: svc.id,
          serviceName: svc.name,
          docType: doc.type,
          url: doc.url,
          reason: `No real change found in recent commits of ${svc.otaRepo}/${doc.otaPath}, or the archive could not be reached`,
        });
        continue;
      }

      succeededCount += 1;
      for (const pair of pairs) {
        if (changes.length >= maxChanges) break;
        const diff = computePolicyDiff(
          pair.previousRawText,
          pair.currentRawText,
        );
        if (!diff.hasChanges) continue;

        const removedLines = diff.hunks.flatMap((h) => h.removed);
        const addedLines = diff.hunks.flatMap((h) => h.added);
        const validation = validateQuotesExistInVersions(
          pair.previousRawText,
          pair.currentRawText,
          removedLines,
          addedLines,
        );

        if (!validation.valid) {
          rejectedChanges.push({
            serviceId: svc.id,
            reason: validation.reason ?? "Quote validation failed",
          });
          failures.push({
            serviceId: svc.id,
            serviceName: svc.name,
            docType: doc.type,
            url: doc.url,
            reason: validation.reason ?? "Quote validation failed",
          });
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
          otaPath: pair.otaPath,
        };
        prevSnap.boxPath = await store.saveSnapshot(prevSnap);
        snapshotsSaved += 1;
        boxUploads += 1;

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
          otaPath: pair.otaPath,
        };
        currSnap.boxPath = await store.saveSnapshot(currSnap);
        snapshotsSaved += 1;
        boxUploads += 1;
        if (options.hooks?.indexSnapshot)
          await options.hooks.indexSnapshot(currSnap);

        const injection = scanForPromptInjection(pair.currentRawText, []);
        const ruleGrade = gradePolicyDiff(diff, redLines);
        const explained = await ai.explainChange({
          diffHash: diff.diffHash,
          serviceName: svc.name,
          docType: doc.type,
          grade: ruleGrade,
          removedLines,
          addedLines,
        });
        const grade = applyVerifiedVerdict(ruleGrade, explained);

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
            quotedClause: addedLines.join("\n"),
          });
          if (candidate.available) {
            optOut = candidate;
            boxOptOutPath = await store.saveOptOutLetter(optOut);
            optOut.boxPath = boxOptOutPath;
            boxUploads += 1;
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
          boxOptOutPath,
        };

        record.boxDiffPath = await store.saveDiffBundle(record);
        boxUploads += 1;
        changes.push(record);
      }
    }
  }

  const allChanges = await store.listChanges();
  const digest = buildWeeklyDigest(allChanges);
  const audioBuffer = options.hooks?.generateAudioBriefing
    ? await options.hooks.generateAudioBriefing(
        buildAudioBriefingScript(digest, allChanges),
      )
    : null;
  const savedDigest = await store.saveDigest(digest, audioBuffer ?? undefined);
  digest.boxPath = savedDigest.markdownPath;
  digest.audioBoxPath = savedDigest.audioPath;
  boxUploads += audioBuffer ? 2 : 1;

  const runLog: RunLogEntry = {
    id: `run-${Date.now()}`,
    mode: "ota_history",
    triggerSource,
    startedAt,
    finishedAt: new Date().toISOString(),
    servicesChecked: covered.length,
    documentsChecked,
    succeededCount,
    unchangedCount: Math.max(0, succeededCount - changes.length),
    changesDetected: changes.length,
    boxUploads,
    failures,
  };
  await store.saveRunLog(runLog);

  return {
    mode: "ota_history",
    servicesChecked: covered.length,
    snapshotsSaved,
    changesDetected: changes.length,
    worseAlerts: changes.filter((c) => c.grade.grade === "worse").length,
    blockedWithOtaFallback: 0,
    uncoveredServices,
    rejectedChanges,
    runLog,
    digest,
    changes,
  };
}

/**
 * Executes the full nightly watch run across all watched services.
 * Records every fetch failure explicitly so a failed fetch NEVER reads as "no change".
 */
export async function runNightlyWatch(
  rootDir: string,
  store: EvidenceStore,
  ai: OpenRouterConnectorClient,
  options: {
    fetchImpl?: FetchLike;
    hooks?: OptionalPartnerHooks;
    maxServices?: number;
    triggerSource?: TriggerSource;
  } = {},
): Promise<RunSummary> {
  const startedAt = new Date().toISOString();
  const triggerSource: TriggerSource = options.triggerSource ?? "cli";
  const defaultServices = loadDefaultServices(rootDir);
  const watchlist = await store.readWatchlist(defaultServices);
  const redLines = await store.readRedLines();
  const targets = options.maxServices
    ? watchlist.slice(0, options.maxServices)
    : watchlist;

  let snapshotsSaved = 0;
  let documentsChecked = 0;
  let succeededCount = 0;
  let unchangedCount = 0;
  let boxUploads = 0;
  let blockedWithOtaFallback = 0;
  const failures: RunFailure[] = [];
  const newChanges: ChangeRecord[] = [];

  for (const svc of targets) {
    for (const doc of svc.documents) {
      documentsChecked += 1;
      const fetched = await fetchServicePolicy(svc, doc.type, {
        fetchImpl: options.fetchImpl,
        allowOtaFallback: true,
      });
      if (fetched.status !== "ok" || !fetched.snapshot) {
        failures.push({
          serviceId: svc.id,
          serviceName: svc.name,
          docType: doc.type,
          url: doc.url,
          reason: fetched.reason ?? `Fetch failed (${fetched.status})`,
        });
        continue;
      }
      succeededCount += 1;
      if (fetched.fallbackUsed) blockedWithOtaFallback += 1;

      const current = fetched.snapshot;
      const previous = await store.getLatestSnapshot(svc.id, doc.type);

      if (previous && previous.sha256 === current.sha256) {
        unchangedCount += 1;
        continue;
      }

      current.boxPath = await store.saveSnapshot(current);
      snapshotsSaved += 1;
      boxUploads += 1;
      if (options.hooks?.indexSnapshot) {
        await options.hooks.indexSnapshot(current);
      }

      if (!previous) continue;

      const injection = scanForPromptInjection(
        current.cleanText,
        current.hiddenSegments ?? [],
      );
      const diff = computePolicyDiff(
        previous.cleanText,
        injection.sanitizedText,
      );
      if (!diff.hasChanges) {
        unchangedCount += 1;
        continue;
      }

      const ruleGrade = gradePolicyDiff(diff, redLines);
      const addedLines = diff.hunks.flatMap((h) => h.added);
      const explained = await ai.explainChange({
        diffHash: diff.diffHash,
        serviceName: svc.name,
        docType: doc.type,
        grade: ruleGrade,
        removedLines: diff.hunks.flatMap((h) => h.removed),
        addedLines,
      });
      const grade = applyVerifiedVerdict(ruleGrade, explained);

      let optOut = undefined;
      let boxOptOutPath = undefined;
      if (grade.grade === "worse") {
        const candidate = buildOptOutAction({
          serviceId: svc.id,
          serviceName: svc.name,
          docType: doc.type,
          effectiveDate: current.effectiveDate,
          sourceUrl: current.url,
          evidenceSha256: current.sha256,
          quotedClause: addedLines.join("\n"),
        });
        if (candidate.available) {
          optOut = candidate;
          boxOptOutPath = await store.saveOptOutLetter(optOut);
          optOut.boxPath = boxOptOutPath;
          boxUploads += 1;
        }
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
        boxOptOutPath,
      };

      record.boxDiffPath = await store.saveDiffBundle(record);
      boxUploads += 1;
      newChanges.push(record);
    }
  }

  const allChanges = await store.listChanges();
  const digest = buildWeeklyDigest(allChanges);
  const audioBuffer = options.hooks?.generateAudioBriefing
    ? await options.hooks.generateAudioBriefing(
        buildAudioBriefingScript(digest, allChanges),
      )
    : null;
  const savedDigest = await store.saveDigest(digest, audioBuffer ?? undefined);
  digest.boxPath = savedDigest.markdownPath;
  digest.audioBoxPath = savedDigest.audioPath;
  boxUploads += audioBuffer ? 2 : 1;

  const runLog: RunLogEntry = {
    id: `run-${Date.now()}`,
    mode: "live_watch",
    triggerSource,
    startedAt,
    finishedAt: new Date().toISOString(),
    servicesChecked: targets.length,
    documentsChecked,
    succeededCount,
    unchangedCount,
    changesDetected: newChanges.length,
    boxUploads,
    failures,
  };
  await store.saveRunLog(runLog);

  return {
    mode: "live_watch",
    servicesChecked: targets.length,
    snapshotsSaved,
    changesDetected: newChanges.length,
    worseAlerts: newChanges.filter((c) => c.grade.grade === "worse").length,
    blockedWithOtaFallback,
    runLog,
    digest,
    changes: newChanges,
  };
}
