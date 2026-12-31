import fs from "node:fs";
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

export interface OtaHistoricalPair {
  id: string;
  serviceId: string;
  serviceName: string;
  docType: PolicyDocType;
  sourceUrl: string;
  otaRepo?: string;
  otaPath?: string;
  oldCommitUrl?: string;
  newCommitUrl?: string;
  previousDate: string;
  effectiveDate: string;
  expectedGrade?: ChangeGrade;
  expectedTopics?: PolicyTopic[];
  previousText: string;
  currentText: string;
}

export interface RealOtaVersionPair {
  serviceId: string;
  serviceName: string;
  docType: PolicyDocType;
  sourceUrl: string;
  otaRepo: string;
  otaPath: string;
  oldCommitSha: string;
  newCommitSha: string;
  oldCommitUrl: string;
  newCommitUrl: string;
  previousDate: string;
  effectiveDate: string;
  previousRawText: string;
  currentRawText: string;
  previousSha256: string;
  currentSha256: string;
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

function getGithubApiBase(): string {
  const connector = process.env.GITHUB_CONNECTOR_URL?.replace(/\/+$/, "");
  return connector || "https://api.github.com";
}

function encodeRepoPath(filePath: string): string {
  return filePath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

/**
 * Verifies that every quoted removed line appears verbatim in oldText
 * and every quoted added line appears verbatim in newText.
 * Rejects any record whose quoted lines cannot be verified against the fetched files.
 */
export function validateQuotesExistInVersions(
  oldText: string,
  newText: string,
  removedLines: string[],
  addedLines: string[]
): { valid: boolean; reason?: string } {
  const normalize = (s: string) => s.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ");
  const normOld = normalize(oldText);
  const normNew = normalize(newText);

  for (const line of removedLines) {
    const target = normalize(line).trim();
    if (target.length > 0 && !normOld.includes(target)) {
      return { valid: false, reason: `Removed quote not found in previous version: "${target.slice(0, 80)}"` };
    }
  }
  for (const line of addedLines) {
    const target = normalize(line).trim();
    if (target.length > 0 && !normNew.includes(target)) {
      return { valid: false, reason: `Added quote not found in new version: "${target.slice(0, 80)}"` };
    }
  }
  return { valid: true };
}

/**
 * Fetches a service's latest public Markdown snapshot from its exact verified
 * Open Terms Archive repository and file path.
 */
export async function fetchFromOpenTermsArchive(
  service: ServiceSpec,
  docType: PolicyDocType,
  fetchImpl: FetchLike = fetch
): Promise<PolicySnapshot | null> {
  const doc = service.documents.find((d) => d.type === docType);
  if (!service.otaRepo || !doc?.otaPath) {
    return null;
  }

  const rawUrl = `https://raw.githubusercontent.com/${service.otaRepo}/main/${encodeRepoPath(doc.otaPath)}`;
  try {
    const res = await fetchImpl(rawUrl, {
      headers: { "User-Agent": "SmallPrintAgent/0.1 (OpenTermsArchive)" }
    });
    if (!res.ok) return null;
    const raw = await res.text();
    if (raw.trim().length < 40) return null;

    const cleaned = cleanPolicyContent(raw);
    const fetchedAt = new Date().toISOString();
    return {
      serviceId: service.id,
      serviceName: service.name,
      docType,
      url: doc.url,
      fetchedAt,
      effectiveDate: cleaned.effectiveDate ?? fetchedAt.slice(0, 10),
      sourceType: "ota_fallback",
      cleanText: raw,
      sha256: sha256Hex(raw),
      otaRepo: service.otaRepo,
      otaPath: doc.otaPath
    };
  } catch {
    return null;
  }
}

/**
 * Fetches the latest two real Git commits and exact raw file contents from
 * Open Terms Archive's public version repositories.
 */
export async function fetchRealOtaCommitPair(
  service: ServiceSpec,
  docType: PolicyDocType,
  options: { fetchImpl?: FetchLike; githubApiBase?: string } = {}
): Promise<RealOtaVersionPair | null> {
  const doc = service.documents.find((d) => d.type === docType);
  if (!service.otaRepo || !doc?.otaPath) {
    return null;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const apiBase = (options.githubApiBase ?? getGithubApiBase()).replace(/\/+$/, "");
  const commitsUrl = `${apiBase}/repos/${service.otaRepo}/commits?path=${encodeURIComponent(doc.otaPath)}&per_page=5`;

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "SmallPrintAgent/0.1 (OpenTermsArchive)"
  };

  const commitsRes = await fetchImpl(commitsUrl, { headers });
  if (!commitsRes.ok) {
    return null;
  }

  const commits = (await commitsRes.json()) as Array<{
    sha: string;
    html_url?: string;
    commit: {
      message: string;
      committer?: { date?: string };
      author?: { date?: string };
    };
  }>;

  // Need at least 2 real commits to compare
  if (!Array.isArray(commits) || commits.length < 2) {
    return null;
  }

  const newCommit = commits[0];
  const oldCommit = commits[1];

  const oldRawUrl = `https://raw.githubusercontent.com/${service.otaRepo}/${oldCommit.sha}/${encodeRepoPath(doc.otaPath)}`;
  const newRawUrl = `https://raw.githubusercontent.com/${service.otaRepo}/${newCommit.sha}/${encodeRepoPath(doc.otaPath)}`;

  const [oldRes, newRes] = await Promise.all([
    fetchImpl(oldRawUrl, { headers: { "User-Agent": "SmallPrintAgent/0.1" } }),
    fetchImpl(newRawUrl, { headers: { "User-Agent": "SmallPrintAgent/0.1" } })
  ]);

  if (!oldRes.ok || !newRes.ok) {
    return null;
  }

  const previousRawText = await oldRes.text();
  const currentRawText = await newRes.text();

  if (previousRawText.trim() === currentRawText.trim()) {
    return null;
  }

  const previousDate = (oldCommit.commit.committer?.date ?? oldCommit.commit.author?.date ?? "").slice(0, 10);
  const effectiveDate = (newCommit.commit.committer?.date ?? newCommit.commit.author?.date ?? "").slice(0, 10);

  return {
    serviceId: service.id,
    serviceName: service.name,
    docType,
    sourceUrl: doc.url,
    otaRepo: service.otaRepo,
    otaPath: doc.otaPath,
    oldCommitSha: oldCommit.sha,
    newCommitSha: newCommit.sha,
    oldCommitUrl: oldCommit.html_url ?? `https://github.com/${service.otaRepo}/commit/${oldCommit.sha}`,
    newCommitUrl: newCommit.html_url ?? `https://github.com/${service.otaRepo}/commit/${newCommit.sha}`,
    previousDate,
    effectiveDate,
    previousRawText,
    currentRawText,
    previousSha256: sha256Hex(previousRawText),
    currentSha256: sha256Hex(currentRawText)
  };
}

/**
 * Walks back through up to `maxCommits` real commits of one document and returns
 * the newest `maxChanges` consecutive pairs whose difference is more than cosmetic.
 */
export async function fetchRealOtaHistory(
  service: ServiceSpec,
  docType: PolicyDocType,
  options: { fetchImpl?: FetchLike; githubApiBase?: string; maxCommits?: number; maxChanges?: number } = {}
): Promise<RealOtaVersionPair[]> {
  const doc = service.documents.find((d) => d.type === docType);
  if (!service.otaRepo || !doc?.otaPath) return [];

  const fetchImpl = options.fetchImpl ?? fetch;
  const apiBase = (options.githubApiBase ?? getGithubApiBase()).replace(/\/+$/, "");
  const maxCommits = options.maxCommits ?? 12;
  const maxChanges = options.maxChanges ?? 3;
  const res = await fetchImpl(
    `${apiBase}/repos/${service.otaRepo}/commits?path=${encodeURIComponent(doc.otaPath)}&per_page=${maxCommits}`,
    { headers: { Accept: "application/vnd.github+json", "User-Agent": "SmallPrintAgent/0.1 (OpenTermsArchive)" } }
  );
  if (!res.ok) return [];
  const commits = (await res.json()) as Array<{
    sha: string;
    html_url?: string;
    commit: { committer?: { date?: string }; author?: { date?: string } };
  }>;
  if (!Array.isArray(commits) || commits.length < 2) return [];

  const textCache = new Map<string, string | null>();
  const load = async (sha: string): Promise<string | null> => {
    if (textCache.has(sha)) return textCache.get(sha)!;
    const r = await fetchImpl(
      `https://raw.githubusercontent.com/${service.otaRepo}/${sha}/${encodeRepoPath(doc.otaPath!)}`,
      { headers: { "User-Agent": "SmallPrintAgent/0.1" } }
    );
    const text = r.ok ? await r.text() : null;
    textCache.set(sha, text);
    return text;
  };
  const dateOf = (c: (typeof commits)[number]) => (c.commit.committer?.date ?? c.commit.author?.date ?? "").slice(0, 10);
  const urlOf = (c: (typeof commits)[number]) => c.html_url ?? `https://github.com/${service.otaRepo}/commit/${c.sha}`;

  const pairs: RealOtaVersionPair[] = [];
  for (let i = 0; i + 1 < commits.length && pairs.length < maxChanges; i += 1) {
    const newCommit = commits[i];
    const oldCommit = commits[i + 1];
    const [currentRawText, previousRawText] = [await load(newCommit.sha), await load(oldCommit.sha)];
    if (currentRawText == null || previousRawText == null) continue;
    if (!computePolicyDiff(previousRawText, currentRawText).hasChanges) continue;
    pairs.push({
      serviceId: service.id,
      serviceName: service.name,
      docType,
      sourceUrl: doc.url,
      otaRepo: service.otaRepo,
      otaPath: doc.otaPath,
      oldCommitSha: oldCommit.sha,
      newCommitSha: newCommit.sha,
      oldCommitUrl: urlOf(oldCommit),
      newCommitUrl: urlOf(newCommit),
      previousDate: dateOf(oldCommit),
      effectiveDate: dateOf(newCommit),
      previousRawText,
      currentRawText,
      previousSha256: sha256Hex(previousRawText),
      currentSha256: sha256Hex(currentRawText)
    });
  }
  return pairs;
}

/**
 * Loads historical pairs from an explicit JSON file path (used strictly in tests).
 * Production code must NEVER load synthetic fixtures.
 */
export function loadRecordedHistoryPairsFromFile(filePath: string): OtaHistoricalPair[] {
  if (!fs.existsSync(filePath)) return [];
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as OtaHistoricalPair[];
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
