import fs from "node:fs";
import path from "node:path";
import { cleanPolicyContent } from "../core/clean.js";
import { computePolicyDiff } from "../core/diff.js";
import { gradePolicyDiff } from "../core/grade.js";
import { sha256Hex } from "../core/hash.js";
import { scanForPromptInjection } from "../core/injection.js";
import { buildOptOutAction } from "../core/optout.js";
import type {
  ChangeGrade,
  PolicyDocType,
  PolicySnapshot,
  PolicyTopic,
  RedLinesConfig,
  ServiceSpec
} from "../core/types.js";
import type { FetchLike } from "./fetcher.js";

const OTA_RAW_BASE = "https://raw.githubusercontent.com/OpenTermsArchive/contrib-versions/main";

const OTA_DOC_FILENAMES: Record<PolicyDocType, string[]> = {
  terms: ["Terms of Service.md", "Terms of Use.md", "User Agreement.md"],
  privacy: ["Privacy Policy.md", "Privacy Statement.md"]
};

export interface OtaHistoricalPair {
  id: string;
  serviceId: string;
  serviceName: string;
  docType: PolicyDocType;
  sourceUrl: string;
  previousDate: string;
  effectiveDate: string;
  expectedGrade?: ChangeGrade;
  expectedTopics?: PolicyTopic[];
  previousText: string;
  currentText: string;
}

export interface ReplayItemReport {
  id: string;
  serviceId: string;
  serviceName: string;
  docType: PolicyDocType;
  previousDate: string;
  effectiveDate: string;
  changeDetected: boolean;
  grade: ChangeGrade;
  topics: PolicyTopic[];
  redLineTriggered: boolean;
  optOutAvailable: boolean;
  optOutDeadline?: string;
  expectedGradeMatched: boolean;
  previousSha256: string;
  currentSha256: string;
  diffHash: string;
}

export interface ReplaySummary {
  totalRecordedChanges: number;
  detectedChanges: number;
  missedChanges: number;
  gradeMatches: number;
  items: ReplayItemReport[];
}

/**
 * Attempts to fetch a service's latest public Markdown snapshot from Open Terms Archive.
 */
export async function fetchFromOpenTermsArchive(
  service: ServiceSpec,
  docType: PolicyDocType,
  fetchImpl: FetchLike = fetch
): Promise<PolicySnapshot | null> {
  const candidates = OTA_DOC_FILENAMES[docType];
  const doc = service.documents.find((d) => d.type === docType);

  for (const filename of candidates) {
    const url = `${OTA_RAW_BASE}/${encodeURIComponent(service.otaSlug)}/${encodeURIComponent(filename)}`;
    try {
      const res = await fetchImpl(url, {
        headers: { "User-Agent": "SmallPrintAgent/0.1 (OpenTermsArchive fallback)" }
      });
      if (!res.ok) continue;
      const raw = await res.text();
      if (raw.trim().length < 40) continue;

      const cleaned = cleanPolicyContent(raw);
      const fetchedAt = new Date().toISOString();
      return {
        serviceId: service.id,
        serviceName: service.name,
        docType,
        url: doc?.url ?? url,
        fetchedAt,
        effectiveDate: cleaned.effectiveDate ?? fetchedAt.slice(0, 10),
        sourceType: "ota_fallback",
        cleanText: cleaned.text,
        sha256: sha256Hex(cleaned.text),
        hiddenSegments: cleaned.hiddenSegments
      };
    } catch {
      // Try next filename candidate
    }
  }
  return null;
}

/**
 * Loads the recorded 6-month historical change pairs (from golden-changes.json + optional OTA cache).
 */
export function loadRecordedHistoryPairs(rootDir: string): OtaHistoricalPair[] {
  const goldenPath = path.join(rootDir, "data/golden-changes.json");
  if (!fs.existsSync(goldenPath)) return [];
  return JSON.parse(fs.readFileSync(goldenPath, "utf8")) as OtaHistoricalPair[];
}

/**
 * Replays recorded historical policy pairs through the deterministic diff, grading,
 * red-lines, opt-out, and injection pipeline to verify zero missed changes.
 */
export function replayHistoricalChanges(
  pairs: OtaHistoricalPair[],
  redLines?: RedLinesConfig
): ReplaySummary {
  const items: ReplayItemReport[] = [];

  for (const pair of pairs) {
    const prevClean = cleanPolicyContent(pair.previousText);
    const currClean = cleanPolicyContent(pair.currentText);
    const injection = scanForPromptInjection(currClean.text, currClean.hiddenSegments);
    const diff = computePolicyDiff(prevClean.text, injection.sanitizedText);
    const grade = gradePolicyDiff(diff, redLines);
    const currentSha = sha256Hex(currClean.text);
    const optOut =
      grade.grade === "worse"
        ? buildOptOutAction({
            serviceId: pair.serviceId,
            serviceName: pair.serviceName,
            docType: pair.docType,
            effectiveDate: pair.effectiveDate,
            sourceUrl: pair.sourceUrl,
            evidenceSha256: currentSha,
            quotedClause: grade.keyAddedQuote ?? diff.hunks[0]?.added[0] ?? "",
            fullText: injection.sanitizedText
          })
        : undefined;

    items.push({
      id: pair.id,
      serviceId: pair.serviceId,
      serviceName: pair.serviceName,
      docType: pair.docType,
      previousDate: pair.previousDate,
      effectiveDate: pair.effectiveDate,
      changeDetected: diff.hasChanges,
      grade: grade.grade,
      topics: grade.topics,
      redLineTriggered: grade.redLineTriggered,
      optOutAvailable: Boolean(optOut?.available),
      optOutDeadline: optOut?.deadlineDate,
      expectedGradeMatched: pair.expectedGrade ? grade.grade === pair.expectedGrade : true,
      previousSha256: sha256Hex(prevClean.text),
      currentSha256: currentSha,
      diffHash: diff.diffHash
    });
  }

  const detectedChanges = items.filter((i) => i.changeDetected).length;
  const gradeMatches = items.filter((i) => i.expectedGradeMatched).length;

  return {
    totalRecordedChanges: items.length,
    detectedChanges,
    missedChanges: items.length - detectedChanges,
    gradeMatches,
    items
  };
}
