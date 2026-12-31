export interface ChangeRecordUI {
  id: string;
  serviceId: string;
  serviceName: string;
  docType: "terms" | "privacy";
  sourceUrl: string;
  sourceType: "live" | "ota_fallback" | "ota_replay" | "fixture";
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
  diff: {
    addedCount: number;
    removedCount: number;
    hunks: Array<{
      removed: string[];
      added: string[];
      topics: string[];
    }>;
    cosmeticCount?: number;
  };
  grade: {
    grade: "worse" | "better" | "minor" | "needs_review";
    score: number;
    topics: string[];
    reasons: string[];
    redLineTriggered: boolean;
    redLineMatches: string[];
    keyRemovedQuote?: string;
    keyAddedQuote?: string;
    source?: "rules" | "model_verified";
  };
  optOut?: {
    available: boolean;
    serviceName: string;
    docType: string;
    detectedUrls: string[];
    detectedEmails: string[];
    windowDays?: number;
    effectiveDate: string;
    deadlineDate?: string;
    letterMarkdown: string;
    boxPath?: string;
  };
  explanation: string;
  explanationSource: string;
  boxSnapshotPath?: string;
  boxDiffPath?: string;
  boxOptOutPath?: string;
}

export interface RunLogUI {
  id: string;
  mode: "live_watch" | "ota_history";
  triggerSource: string;
  startedAt: string;
  finishedAt: string;
  servicesChecked: number;
  documentsChecked: number;
  succeededCount: number;
  unchangedCount: number;
  changesDetected: number;
  boxUploads: number;
  failures: Array<{
    serviceId: string;
    serviceName: string;
    docType: string;
    url: string;
    reason: string;
  }>;
}

export interface OverviewUI {
  storageMode: string;
  configuredServicesCount: number;
  storedServicesCount: number;
  storedSnapshotsCount: number;
  changesCount: number;
  worseCount: number;
  betterCount: number;
  needsReviewCount: number;
  optOutLettersCount: number;
  uncoveredOtaServices: string[];
  redLines: {
    persona: string;
    criticalTopics: string[];
    ignoreTopics: string[];
    customKeywords: string[];
    rawMarkdown: string;
  };
  latestDigest: {
    weekId: string;
    generatedAt: string;
    markdown: string;
    worseCount: number;
    betterCount: number;
    needsReviewCount: number;
    boxPath?: string;
    audioBoxPath?: string;
  } | null;
  latestRun: RunLogUI | null;
  envAudit: {
    zeroSecretsVerified: boolean;
    checkedVariables: number;
    leakedSecretNames: string[];
    connectorUrlsConfigured: string[];
    note: string;
  };
}
