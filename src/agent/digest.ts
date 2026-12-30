import type { ChangeRecord, DigestRecord } from "../core/types.js";

export function getIsoWeekId(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86_400_000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export function buildWeeklyDigest(changes: ChangeRecord[], date: Date = new Date()): DigestRecord {
  const weekId = getIsoWeekId(date);
  const worse = changes.filter((c) => c.grade.grade === "worse");
  const better = changes.filter((c) => c.grade.grade === "better");
  const wording = changes.filter((c) => c.grade.grade === "wording_only");

  const lines: string[] = [
    `# Small Print Weekly Digest — ${weekId}`,
    "",
    `Generated: ${date.toISOString()}`,
    `Summary: **${worse.length} worse for you** · **${better.length} better** · **${wording.length} wording only**`,
    "",
    "> **Not legal advice.** Every alert below links to the exact source and SHA-256 verified Box evidence.",
    ""
  ];

  if (worse.length > 0) {
    lines.push("## Action Required — Worse For You", "");
    for (const c of worse) {
      lines.push(`### ${c.serviceName} (${c.docType}) — Effective ${c.effectiveDate}${c.grade.redLineTriggered ? " [RED LINE]" : ""}`);
      lines.push(`- **Plain English:** ${c.explanation}`);
      if (c.grade.keyAddedQuote) lines.push(`- **Quoted Change:** "${c.grade.keyAddedQuote}"`);
      if (c.optOut?.available) {
        lines.push(
          `- **Opt-Out Action:** ${c.optOut.deadlineDate ? `Deadline **${c.optOut.deadlineDate}** (${c.optOut.windowDays}-day window) · ` : ""}Draft letter saved to \`${c.boxOptOutPath ?? "/SmallPrint/Action-Required/"}\``
        );
      }
      lines.push(`- **Box Evidence:** \`${c.boxSnapshotPath ?? "stored"}\` (SHA-256: \`${c.currentSha256.slice(0, 16)}...\`)`);
      lines.push(`- **Source:** ${c.sourceUrl}`, "");
    }
  }

  if (better.length > 0) {
    lines.push("## Improvements — Better For You", "");
    for (const c of better) {
      lines.push(`- **${c.serviceName} (${c.docType}, ${c.effectiveDate}):** ${c.explanation}`);
    }
    lines.push("");
  }

  if (wording.length > 0) {
    lines.push("## Wording Only (No Action Needed)", "");
    for (const c of wording) {
      lines.push(`- **${c.serviceName} (${c.docType}, ${c.effectiveDate}):** Minor wording or date update.`);
    }
    lines.push("");
  }

  if (changes.length === 0) {
    lines.push("All watched services stayed clean with no policy changes detected this week.");
  }

  return {
    weekId,
    generatedAt: date.toISOString(),
    markdown: lines.join("\n"),
    worseCount: worse.length,
    betterCount: better.length,
    wordingCount: wording.length
  };
}

export function buildAudioBriefingScript(digest: DigestRecord, changes: ChangeRecord[]): string {
  const worse = changes.filter((c) => c.grade.grade === "worse");
  if (worse.length === 0) {
    return `Small Print weekly briefing for ${digest.weekId}. Good news: none of your watched apps made unfavorable terms or privacy changes this week. All policy snapshots are archived in your Box locker.`;
  }
  const topLines = worse.slice(0, 3).map((c) => {
    const optOutNote = c.optOut?.deadlineDate
      ? ` You have until ${c.optOut.deadlineDate} to opt out, and a draft letter is waiting in your Box Action Required folder.`
      : "";
    return `${c.serviceName} changed its ${c.docType === "terms" ? "terms of service" : "privacy policy"} on ${c.effectiveDate}. ${c.grade.reasons[0] ?? ""}${optOutNote}`;
  });
  return `Small Print briefing for ${digest.weekId}. ${worse.length} of your apps made changes graded worse for you. ${topLines.join(" ")} Check your Small Print dashboard for exact quotes and SHA-256 verified Box evidence.`;
}
