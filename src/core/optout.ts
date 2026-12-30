import type { OptOutAction, PolicyDocType } from "./types.js";

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const URL_REGEX = /https?:\/\/[^\s)>"',]+/g;
const WINDOW_DAYS_REGEX = /within\s+(\d{1,3})\s+days/i;

function addDaysIso(isoDate: string, days: number): string | undefined {
  const base = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return undefined;
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export interface BuildOptOutInput {
  serviceId: string;
  serviceName: string;
  docType: PolicyDocType;
  effectiveDate: string;
  sourceUrl: string;
  evidenceSha256: string;
  quotedClause: string;
  fullText: string;
  userName?: string;
}

/**
 * Deterministically detects opt-out channels (emails, URLs, 30-day windows)
 * and drafts a ready-to-send opt-out letter saved to Box `/SmallPrint/Action-Required/`.
 */
export function buildOptOutAction(input: BuildOptOutInput): OptOutAction {
  const combined = `${input.quotedClause}\n${input.fullText}`;
  const rawEmails = Array.from(new Set(combined.match(EMAIL_REGEX) ?? []));
  const rawUrls = Array.from(
    new Set(
      (combined.match(URL_REGEX) ?? []).map((u) => u.replace(/[.,;]+$/, ""))
    )
  ).filter((u) => /opt[-_]?out|privacy|arbitration|account|settings|legal/i.test(u));

  const windowMatch = combined.match(WINDOW_DAYS_REGEX);
  const windowDays = windowMatch ? Number.parseInt(windowMatch[1], 10) : undefined;
  const deadlineDate = windowDays ? addDaysIso(input.effectiveDate, windowDays) : undefined;

  const hasOptOutLanguage = /\bopt[- ]?out\b|\bwithdraw\s+consent\b|\bobject\s+to\b/i.test(combined);
  const available = hasOptOutLanguage || rawEmails.length > 0 || rawUrls.length > 0;

  const recipient = rawEmails[0] ?? `${input.serviceName} Privacy / Legal Team`;
  const signer = input.userName ?? "[Your Full Name]";
  const docLabel = input.docType === "terms" ? "Terms of Service" : "Privacy Policy";

  const letterMarkdown = [
    `# Opt-Out Notice — ${input.serviceName} (${docLabel})`,
    "",
    `> **Not legal advice.** Review and send this notice yourself using the official channel listed below.`,
    "",
    `- **To:** ${recipient}`,
    ...(rawUrls.length > 0 ? [`- **Official Opt-Out Link:** ${rawUrls[0]}`] : []),
    `- **Policy Effective Date:** ${input.effectiveDate}`,
    ...(deadlineDate
      ? [`- **Detected Opt-Out Deadline:** **${deadlineDate}** (${windowDays}-day window)`]
      : []),
    `- **Source URL:** ${input.sourceUrl}`,
    `- **Box Evidence SHA-256:** \`${input.evidenceSha256}\``,
    "",
    "---",
    "",
    `**Subject:** Formal Notice of Opt-Out — ${input.serviceName} ${docLabel} (${input.effectiveDate})`,
    "",
    `Dear ${input.serviceName} Legal & Privacy Team,`,
    "",
    `I am writing to formally exercise my right to opt out of the updated provisions in the ${input.serviceName} ${docLabel} effective ${input.effectiveDate}, specifically the clause reading:`,
    "",
    `> "${input.quotedClause}"`,
    "",
    `Please confirm in writing that my account is opted out of binding arbitration, AI training on my personal content/voice data, and non-essential third-party data sharing as applicable under these updated terms.`,
    "",
    `Account Identifier: [Your Account Email / Username]`,
    `Date: ${new Date().toISOString().slice(0, 10)}`,
    `Evidence Digest (SHA-256): ${input.evidenceSha256}`,
    "",
    `Sincerely,`,
    `${signer}`
  ].join("\n");

  return {
    available,
    serviceId: input.serviceId,
    serviceName: input.serviceName,
    docType: input.docType,
    detectedUrls: rawUrls,
    detectedEmails: rawEmails,
    windowDays,
    effectiveDate: input.effectiveDate,
    deadlineDate,
    letterMarkdown
  };
}
