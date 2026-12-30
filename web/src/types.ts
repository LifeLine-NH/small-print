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
  diffHash: string;
  diff: {
    addedCount: number;
    removedCount: number;
    hunks: Array<{
      removed: string[];
      added: string[];
      topics: string[];
    }>;
  };
  grade: {
    grade: "worse" | "better" | "wording_only";
    score: number;
    topics: string[];
    reasons: string[];
    redLineTriggered: boolean;
    redLineMatches: string[];
    keyRemovedQuote?: string;
    keyAddedQuote?: string;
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

export interface OverviewUI {
  storageMode: string;
  watchedServicesCount: number;
  storedSnapshotsCount: number;
  changesCount: number;
  worseCount: number;
  betterCount: number;
  wordingCount: number;
  optOutLettersCount: number;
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
    wordingCount: number;
    boxPath?: string;
    audioBoxPath?: string;
  } | null;
  envAudit: {
    zeroSecretsVerified: boolean;
    checkedVariables: number;
    leakedSecretNames: string[];
    connectorUrlsConfigured: string[];
    note: string;
  };
}
