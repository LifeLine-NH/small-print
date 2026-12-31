export type PolicyDocType = "terms" | "privacy";

export type PolicyTopic =
  | "data_sharing"
  | "ai_training"
  | "tracking"
  | "refunds"
  | "arbitration"
  | "account_deletion"
  | "price";

export type ChangeGrade = "worse" | "better" | "minor" | "needs_review";

export type SourceType = "live" | "ota_fallback" | "ota_replay" | "fixture";

export interface ServiceDocumentSpec {
  type: PolicyDocType;
  url: string;
  otaPath?: string | null;
}

export interface ServiceSpec {
  id: string;
  name: string;
  category: string;
  otaRepo?: string | null;
  otaSlug: string;
  documents: ServiceDocumentSpec[];
}

export interface HiddenTextSegment {
  reason: string;
  text: string;
}

export interface CleanedPolicy {
  text: string;
  lines: string[];
  hiddenSegments: HiddenTextSegment[];
  effectiveDate?: string;
}

export interface PolicySnapshot {
  serviceId: string;
  serviceName: string;
  docType: PolicyDocType;
  url: string;
  fetchedAt: string; // ISO timestamp
  effectiveDate: string; // YYYY-MM-DD
  sourceType: SourceType;
  cleanText: string;
  sha256: string;
  commitUrl?: string;
  otaRepo?: string;
  otaPath?: string;
  hiddenSegments?: HiddenTextSegment[];
  boxPath?: string;
}

export interface DiffHunk {
  removed: string[];
  added: string[];
  contextBefore: string[];
  contextAfter: string[];
  topics: PolicyTopic[];
}

export interface DiffResult {
  hasChanges: boolean;
  diffHash: string;
  addedCount: number;
  removedCount: number;
  hunks: DiffHunk[];
  topics: PolicyTopic[];
  /** Edits hidden because only dates, links, formatting or repeated words changed. */
  cosmeticCount?: number;
}

export interface RedLinesConfig {
  persona: string;
  criticalTopics: PolicyTopic[];
  ignoreTopics: PolicyTopic[];
  customKeywords: string[];
  rawMarkdown: string;
}

export interface GradeResult {
  grade: ChangeGrade;
  score: number; // negative = worse, positive = better, 0 = wording_only
  topics: PolicyTopic[];
  reasons: string[];
  redLineTriggered: boolean;
  redLineMatches: string[];
  keyRemovedQuote?: string;
  keyAddedQuote?: string;
  /** "model_verified" when the verdict came from the model and its quote matched the change word for word. */
  source?: "rules" | "model_verified";
}

export interface InjectionAlert {
  detected: boolean;
  severity: "none" | "suspicious" | "critical";
  matches: Array<{
    source: "hidden_dom" | "visible_text";
    pattern: string;
    excerpt: string;
  }>;
  sanitizedText: string;
}

export interface OptOutAction {
  available: boolean;
  serviceId: string;
  serviceName: string;
  docType: PolicyDocType;
  detectedUrls: string[];
  detectedEmails: string[];
  windowDays?: number;
  effectiveDate: string;
  deadlineDate?: string; // YYYY-MM-DD
  letterMarkdown: string;
  boxPath?: string;
}

export interface ChangeRecord {
  id: string;
  serviceId: string;
  serviceName: string;
  docType: PolicyDocType;
  sourceUrl: string;
  sourceType: SourceType;
  detectedAt: string;
  effectiveDate: string;
  previousDate: string;
  previousSha256: string;
  currentSha256: string;
  oldCommitUrl?: string;
  newCommitUrl?: string;
  otaRepo?: string;
  otaPath?: string;
  diffHash: string;
  diff: DiffResult;
  grade: GradeResult;
  injection: InjectionAlert;
  optOut?: OptOutAction;
  explanation: string;
  explanationSource: "openrouter_live" | "openrouter_cache" | "deterministic_fallback";
  boxSnapshotPath?: string;
  boxDiffPath?: string;
  boxOptOutPath?: string;
}

export interface DigestRecord {
  weekId: string;
  generatedAt: string;
  markdown: string;
  worseCount: number;
  betterCount: number;
  needsReviewCount: number;
  boxPath?: string;
  audioBoxPath?: string;
}

export interface QACitation {
  serviceId: string;
  serviceName: string;
  docType: PolicyDocType;
  effectiveDate: string;
  quote: string;
  sourceUrl: string;
  commitUrl?: string;
  boxPath?: string;
  sha256: string;
  score: number;
}

export interface QAResponse {
  question: string;
  answer: string;
  source: "openrouter_live" | "openrouter_cache" | "deterministic_fallback";
  retrievalMode: "pinecone" | "local";
  citations: QACitation[];
  disclaimer: string;
}

export type TriggerSource = "sprite_automation" | "http_cron" | "manual_ui" | "cli";

export interface RunFailure {
  serviceId: string;
  serviceName: string;
  docType: PolicyDocType;
  url: string;
  reason: string;
}

export interface RunLogEntry {
  id: string;
  mode: "live_watch" | "ota_history";
  triggerSource: TriggerSource;
  startedAt: string;
  finishedAt: string;
  servicesChecked: number;
  documentsChecked: number;
  succeededCount: number;
  unchangedCount: number;
  changesDetected: number;
  boxUploads: number;
  failures: RunFailure[];
}
