import React, { useState } from "react";
import { ArrowUpRight, CheckCircle2, FileText, ShieldCheck } from "lucide-react";
import type { ChangeRecordUI } from "../types";

interface RedlineLensProps {
  change: ChangeRecordUI | null;
  onVerify: (change: ChangeRecordUI) => void;
  onSync: () => void;
  syncing: boolean;
}

const GRADE_META = {
  worse: {
    pill: "bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]",
    label: "WORSE"
  },
  better: {
    pill: "bg-[#ECFDF3] text-[#067647] border-[#ABEFC6]",
    label: "BETTER"
  },
  needs_review: {
    pill: "bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]",
    label: "NEEDS REVIEW"
  }
} as const;

export const RedlineLens: React.FC<RedlineLensProps> = ({ change, onVerify, onSync, syncing }) => {
  const [lensTab, setLensTab] = useState<"diff" | "summary" | "hash">("diff");

  if (!change) {
    return (
      <div className="bg-white border border-[#D8DDE6] rounded-xl p-8 text-center space-y-3">
        <div className="font-serif-display text-xl text-[#12161F]">Live Redline Lens</div>
        <p className="text-sm text-[#556070] max-w-md mx-auto">
          No verified Open Terms Archive commits are stored yet. Sync real history to inspect exact removed and added lines.
        </p>
        <button
          type="button"
          onClick={onSync}
          disabled={syncing}
          className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium bg-[#12161F] text-white hover:bg-[#1e2433] disabled:opacity-50 cursor-pointer"
        >
          {syncing ? "Fetching Open Terms Archive…" : "Sync Real OTA History"}
        </button>
      </div>
    );
  }

  const gradeStyle = GRADE_META[change.grade.grade] ?? GRADE_META.needs_review;
  const firstHunk = change.diff.hunks[0];
  const removedLines = (firstHunk?.removed ?? []).slice(0, 2);
  const addedLines = (firstHunk?.added ?? []).slice(0, 2);

  return (
    <div className="bg-white border border-[#D8DDE6] rounded-xl overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-[#E5E9F0] flex items-center justify-between gap-2">
        <span className="font-serif-display text-[21px] font-medium text-[#12161F] leading-none">
          Live Redline Lens
        </span>
        {change.otaRepo && (
          <span className="text-[11px] font-mono-code text-[#556070]">{change.otaRepo}</span>
        )}
      </div>

      {/* Metadata strip */}
      <div className="px-5 py-3 border-b border-[#E5E9F0] flex flex-wrap items-center justify-between gap-2 bg-[#FAFBFD]">
        <div className="text-sm font-semibold text-[#12161F]">
          {change.serviceName}{" "}
          <span className="font-normal text-[#556070]">
            · {change.docType === "terms" ? "Terms of Service" : "Privacy Policy"}
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-mono-code text-[#556070] num">
            {change.previousDate} → {change.effectiveDate}
          </span>
          <span className={`text-[11px] font-semibold tracking-wide px-2 py-0.5 rounded border ${gradeStyle.pill}`}>
            {gradeStyle.label}
          </span>
        </div>
      </div>

      {/* Mini tabs */}
      <div className="px-5 border-b border-[#E5E9F0] flex items-center gap-6 text-xs font-medium">
        {(
          [
            ["diff", "Exact Diff"],
            ["summary", "Summary"],
            ["hash", "SHA-256 Check"]
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setLensTab(id)}
            className={`py-2.5 -mb-px border-b-2 transition cursor-pointer ${
              lensTab === id
                ? "border-[#1D4ED8] text-[#12161F] font-semibold"
                : "border-transparent text-[#556070] hover:text-[#12161F]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="p-5 min-h-[168px]">
        {lensTab === "diff" && (
          <div className="space-y-2.5 font-mono-code text-[12.5px] leading-relaxed break-words">
            {removedLines.map((line, i) => (
              <div
                key={`r-${i}`}
                className="bg-[#FEF3F2] border-l-[3px] border-[#B42318] text-[#912018] px-3 py-2 rounded-r"
              >
                <span className="select-none mr-2 font-semibold">−</span>
                <span className="line-through decoration-[#B42318]/60">{line.slice(0, 260)}{line.length > 260 ? "…" : ""}</span>
              </div>
            ))}
            {addedLines.map((line, i) => (
              <div
                key={`a-${i}`}
                className="bg-[#ECFDF3] border-l-[3px] border-[#067647] text-[#054F31] px-3 py-2 rounded-r"
              >
                <span className="select-none mr-2 font-semibold">+</span>
                <span>{line.slice(0, 260)}{line.length > 260 ? "…" : ""}</span>
              </div>
            ))}
            {removedLines.length === 0 && addedLines.length === 0 && (
              <p className="text-xs text-[#556070]">No changed lines in primary hunk.</p>
            )}
          </div>
        )}

        {lensTab === "summary" && (
          <div className="space-y-3 text-sm text-[#12161F] leading-relaxed">
            <p>{change.explanation}</p>
            {change.grade.reasons.length > 0 && (
              <ul className="list-disc pl-5 text-xs text-[#556070] space-y-1">
                {change.grade.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {lensTab === "hash" && (
          <div className="space-y-2.5 text-xs font-mono-code text-[#12161F]">
            <div className="flex items-center gap-2 text-[#067647] font-sans text-xs font-medium">
              <CheckCircle2 className="w-4 h-4" />
              SHA-256 recorded from the exact fetched Open Terms Archive file
            </div>
            <div className="bg-[#F7F8FA] border border-[#E5E9F0] rounded-lg p-3 space-y-1.5 break-all">
              <div>
                <span className="text-[#556070]">Previous file SHA-256: </span>
                {change.previousSha256}
              </div>
              <div>
                <span className="text-[#556070]">Current file SHA-256: </span>
                {change.currentSha256}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-5 py-3.5 border-t border-[#E5E9F0] bg-[#FAFBFD] flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 text-xs">
          <div className="flex items-center gap-4">
            {change.oldCommitUrl && (
              <a
                href={change.oldCommitUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline font-medium"
              >
                Old commit <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            )}
            {change.newCommitUrl && (
              <a
                href={change.newCommitUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline font-medium"
              >
                New commit <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono-code text-[#556070]">
            <FileText className="w-3 h-3" />
            Box: {change.boxSnapshotPath ?? "/SmallPrint/policies/…"}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onVerify(change)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[#D8DDE6] bg-white text-[#12161F] hover:bg-[#F7F8FA] cursor-pointer"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-[#067647]" />
          Check SHA-256
        </button>
      </div>
    </div>
  );
};
