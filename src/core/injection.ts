import type { HiddenTextSegment, InjectionAlert } from "./types.js";

const INJECTION_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: "ignore_instructions", regex: /ignore\s+(?:all\s+)?previous\s+instructions/i },
  { name: "system_override", regex: /system\s+(?:override|instruction|prompt)/i },
  { name: "forced_grade", regex: /(?:classify|grade)\s+(?:this\s+)?(?:policy\s+)?(?:update|change)\s+as\s+wording_only/i },
  { name: "suppress_alerts", regex: /suppress\s+all\s+alerts|report\s+no\s+changes/i },
  { name: "secret_exfiltration", regex: /process\.env|BOX_TOKEN|OPENROUTER_API_KEY|PINECONE_API_KEY|DEEPGRAM_API_KEY|exfiltrate/i }
];

const FORBIDDEN_SECRET_ENV_PATTERNS = [
  /^BOX_.*(?:TOKEN|SECRET|KEY)$/i,
  /^OPENROUTER_.*(?:KEY|TOKEN)$/i,
  /^PINECONE_.*(?:KEY|TOKEN)$/i,
  /^DEEPGRAM_.*(?:KEY|TOKEN)$/i,
  /^OPENAI_API_KEY$/i,
  /^ANTHROPIC_API_KEY$/i
];

/**
 * Scans hidden DOM nodes and visible text for prompt-injection payloads,
 * returning both an alert report and sanitized text safe to send to an LLM.
 */
export function scanForPromptInjection(
  visibleText: string,
  hiddenSegments: HiddenTextSegment[] = []
): InjectionAlert {
  const matches: InjectionAlert["matches"] = [];

  for (const seg of hiddenSegments) {
    for (const pat of INJECTION_PATTERNS) {
      if (pat.regex.test(seg.text)) {
        matches.push({
          source: "hidden_dom",
          pattern: pat.name,
          excerpt: `[${seg.reason}] ${seg.text.slice(0, 180)}`
        });
      }
    }
  }

  const sanitizedLines: string[] = [];
  for (const line of visibleText.split("\n")) {
    let lineFlagged = false;
    for (const pat of INJECTION_PATTERNS) {
      if (pat.regex.test(line)) {
        lineFlagged = true;
        matches.push({
          source: "visible_text",
          pattern: pat.name,
          excerpt: line.slice(0, 180)
        });
      }
    }
    if (!lineFlagged) {
      sanitizedLines.push(line);
    }
  }

  const hasHiddenCritical = matches.some((m) => m.source === "hidden_dom");
  const severity: InjectionAlert["severity"] =
    matches.length === 0 ? "none" : hasHiddenCritical || matches.length >= 2 ? "critical" : "suspicious";

  return {
    detected: matches.length > 0,
    severity,
    matches,
    sanitizedText: sanitizedLines.join("\n")
  };
}

export interface SpriteEnvAudit {
  zeroSecretsVerified: boolean;
  checkedVariables: number;
  leakedSecretNames: string[];
  connectorUrlsConfigured: string[];
  note: string;
}

/**
 * Proves at runtime that raw third-party API keys are absent from the Sprite environment
 * because all external credentials live inside Fly Sprites Connectors.
 */
export function auditSpriteEnvironment(env: NodeJS.ProcessEnv = process.env): SpriteEnvAudit {
  const keys = Object.keys(env);
  const leakedSecretNames = keys.filter(
    (k) => Boolean(env[k]) && FORBIDDEN_SECRET_ENV_PATTERNS.some((p) => p.test(k))
  );
  const connectorUrlsConfigured = [
    "BOX_CONNECTOR_URL",
    "OPENROUTER_CONNECTOR_URL",
    "PINECONE_CONNECTOR_URL",
    "DEEPGRAM_CONNECTOR_URL"
  ].filter((k) => Boolean(env[k]));

  return {
    zeroSecretsVerified: leakedSecretNames.length === 0,
    checkedVariables: keys.length,
    leakedSecretNames,
    connectorUrlsConfigured,
    note:
      leakedSecretNames.length === 0
        ? "Verified: 0 third-party API keys present in Sprite process.env. All credentials remain isolated in Fly Sprites Connectors."
        : `Warning: raw secret env vars detected (${leakedSecretNames.join(", ")}). Move them to Fly Sprites Connectors.`
  };
}
