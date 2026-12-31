import type { OptOutAction, PolicyDocType } from "./types.js";

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const URL_REGEX = /https?:\/\/[^\s)>"',]+/g;
// Only match a deadline window when directly tied to opting out in the quoted changed text
const OPTOUT_WINDOW_DAYS_REGEX =
  /(?:opt[- ]?out|withdraw\s+consent|object\s+to)[^.]{0,80}?within\s+(\d{1,3})\s+days|within\s+(\d{1,3})\s+days[^.]{0,80}?(?:opt[- ]?out|withdraw\s+consent)/i;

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
  fullText?: string; // Ignored for opt-out availability: only quoted changed text counts
  userName?: string;
}

/**
 * Deterministically detects opt-out channels (emails, URLs, opt-out deadlines)
 * STRICTLY from the quoted changed text. Never invents opt-out buttons or deadlines
 * unless the quoted changed text explicitly states them.
 */
export function buildOptOutAction(input: BuildOptOutInput): OptOutAction {
  const quoted = input.quotedClause.trim();
  const hasOptOutLanguage = /\bopt[- ]?out\b|\bwithdraw\s+consent\b|\bobject\s+to\b/i.test(quoted);

  const rawEmails = hasOptOutLanguage ? Array.from(new Set(quoted.match(EMAIL_REGEX) ?? [])) : [];
  const rawUrls = hasOptOutLanguage
    ? Array.from(new Set((quoted.match(URL_REGEX) ?? []).map((u) => u.replace(/[.,;]+$/, "")))).filter((u) =>
        /opt[-_]?out|privacy|arbitration|account|settings|legal/i.test(u)
      )
    : [];

  const windowMatch = hasOptOutLanguage ? quoted.match(OPTOUT_WINDOW_DAYS_REGEX) : null;
  const daysStr = windowMatch?.[1] ?? windowMatch?.[2];
  const windowDays = daysStr ? Number.parseInt(daysStr, 10) : undefined;
  const deadlineDate = windowDays ? addDaysIso(input.effectiveDate, windowDays) : undefined;

  // Opt-out button is ONLY available if the quoted changed text states an opt-out
  const available = hasOptOutLanguage && (rawEmails.length > 0 || rawUrls.length > 0 || Boolean(windowDays));

  const recipient = rawEmails[0] ?? `${input.serviceName} Privacy / Legal Team`;
  const signer = input.userName ?? "[Your Full Name]";
  const docLabel = input.docType === "terms" ? "Terms of Service" : "Privacy Policy";

  const letterMarkdown = available
    ? [
        `# Opt-Out Notice — ${input.serviceName} (${docLabel})`,
        "",
        `> **Not legal advice.** Review and send this notice yourself using the official channel stated in the quoted clause below.`,
        "",
        `- **To:** ${recipient}`,
        ...(rawUrls.length > 0 ? [`- **Official Opt-Out Link:** ${rawUrls[0]}`] : []),
        `- **Policy Version Date:** ${input.effectiveDate}`,
        ...(deadlineDate
          ? [`- **Stated Opt-Out Deadline:** **${deadlineDate}** (${windowDays}-day window)`]
          : []),
        `- **Source URL:** ${input.sourceUrl}`,
        `- **Stored File SHA-256:** \`${input.evidenceSha256}\``,
        "",
        "---",
        "",
        `**Subject:** Notice of Opt-Out — ${input.serviceName} ${docLabel} (${input.effectiveDate})`,
        "",
        `Dear ${input.serviceName} Legal & Privacy Team,`,
        "",
        `I am writing to exercise my opt-out option stated in the ${input.serviceName} ${docLabel} (${input.effectiveDate}), specifically regarding:`,
        "",
        `> "${quoted}"`,
        "",
        `Account Identifier: [Your Account Email / Username]`,
        `Date: ${new Date().toISOString().slice(0, 10)}`,
        `File SHA-256: ${input.evidenceSha256}`,
        "",
        `Sincerely,`,
        `${signer}`
      ].join("\n")
    : "";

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
