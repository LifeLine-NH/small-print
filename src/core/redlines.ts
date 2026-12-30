import type { PolicyTopic, RedLinesConfig } from "./types.js";

const VALID_TOPICS = new Set<PolicyTopic>([
  "data_sharing",
  "ai_training",
  "tracking",
  "refunds",
  "arbitration",
  "account_deletion",
  "price"
]);

export const DEFAULT_RED_LINES_MD = `# My Red Lines (Small Print Control Plane)

Persona: Independent builder & creator using 20+ cloud apps daily.

## CRITICAL
- ai_training
- arbitration
- data_sharing

## IGNORE
- tracking

## KEYWORDS
- voice data
- perpetual, irrevocable
- non-refundable
- class action waiver
`;

function normalizeTopicToken(raw: string): PolicyTopic | undefined {
  const token = raw.toLowerCase().replace(/^[-*]\s*/, "").replace(/\s+/g, "_").trim() as PolicyTopic;
  return VALID_TOPICS.has(token) ? token : undefined;
}

/**
 * Parses a user-editable `my-red-lines.md` file stored in Box.
 */
export function parseRedLinesMarkdown(markdown: string): RedLinesConfig {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let persona = "Personal user";
  const criticalTopics: PolicyTopic[] = [];
  const ignoreTopics: PolicyTopic[] = [];
  const customKeywords: string[] = [];

  let section: "none" | "critical" | "ignore" | "keywords" = "none";

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const personaMatch = line.match(/^persona\s*:\s*(.+)$/i);
    if (personaMatch) {
      persona = personaMatch[1].trim();
      continue;
    }

    if (/^##\s+critical/i.test(line)) {
      section = "critical";
      continue;
    }
    if (/^##\s+ignore/i.test(line)) {
      section = "ignore";
      continue;
    }
    if (/^##\s+keywords/i.test(line)) {
      section = "keywords";
      continue;
    }
    if (/^##\s+/.test(line)) {
      section = "none";
      continue;
    }

    if (line.startsWith("-") || line.startsWith("*")) {
      const value = line.replace(/^[-*]\s*/, "").trim();
      if (!value) continue;

      if (section === "critical") {
        const topic = normalizeTopicToken(value);
        if (topic && !criticalTopics.includes(topic)) criticalTopics.push(topic);
      } else if (section === "ignore") {
        const topic = normalizeTopicToken(value);
        if (topic && !ignoreTopics.includes(topic)) ignoreTopics.push(topic);
      } else if (section === "keywords") {
        if (!customKeywords.includes(value)) customKeywords.push(value);
      }
    }
  }

  return {
    persona,
    criticalTopics,
    ignoreTopics,
    customKeywords,
    rawMarkdown: markdown
  };
}
