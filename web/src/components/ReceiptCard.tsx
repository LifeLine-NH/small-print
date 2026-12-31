import React from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, FileText, GitCommitHorizontal, Mail, ShieldCheck } from "lucide-react";
import type { ChangeRecordUI } from "../types";

interface ReceiptCardProps {
  change: ChangeRecordUI;
  onVerify: (change: ChangeRecordUI) => void;
  onOpenOptOut: (change: ChangeRecordUI) => void;
}

const GRADE_STYLES = {
  worse: {
    badge: "bg-red-50 text-red-800 border-red-200",
    label: "WORSE FOR YOU",
    accent: "border-t-4 border-t-red-700"
  },
  better: {
    badge: "bg-emerald-50 text-emerald-800 border-emerald-200",
    label: "BETTER FOR YOU",
    accent: "border-t-4 border-t-emerald-700"
  },
  needs_review: {
    badge: "bg-amber-50 text-amber-900 border-amber-200",
    label: "NEEDS REVIEW",
    accent: "border-t-4 border-t-amber-500"
  }
} as const;

export const ReceiptCard: React.FC<ReceiptCardProps> = ({ change, onVerify, onOpenOptOut }) => {
  const style = GRADE_STYLES[change.grade.grade] ?? GRADE_STYLES.needs_review;
  const primaryHunk = change.diff.hunks[0];
  const removedLine = change.grade.keyRemovedQuote ?? primaryHunk?.removed[0];
  const addedLine = change.grade.keyAddedQuote ?? primaryHunk?.added[0];

  return (
    <article
      className={`bg-white border border-stone-200/90 rounded-xl shadow-[0_2px_10px_rgba(20,22,26,0.04)] overflow-hidden transition hover:shadow-[0_6px_20px_rgba(20,22,26,0.07)] ${style.accent}`}
    >
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xl font-semibold tracking-tight text-stone-900">
                {change.serviceName}
              </h3>
              <span className="text-xs uppercase tracking-wider font-mono-code px-2 py-0.5 rounded bg-stone-100 text-stone-600">
                {change.docType === "terms" ? "Terms of Service" : "Privacy Policy"}
              </span>
              {change.otaRepo && (
                <span className="text-[11px] font-mono-code px-2 py-0.5 rounded bg-stone-100 text-stone-700 border border-stone-200">
                  {change.otaRepo}
                </span>
              )}
            </div>
            <p className="text-xs text-stone-500 font-mono-code mt-1">
              {change.previousDate} → {change.effectiveDate} · SHA-256 {change.currentSha256.slice(0, 12)}…
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {change.grade.redLineTriggered && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-red-700 text-white">
                <AlertTriangle className="w-3.5 h-3.5" />
                RED LINE HIT
              </span>
            )}
            <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full border ${style.badge}`}>
              {change.grade.grade === "better" && <CheckCircle2 className="w-3.5 h-3.5" />}
              {style.label}
            </span>
          </div>
        </div>

        <p className="mt-4 text-sm sm:text-[15px] leading-relaxed text-stone-800">
          {change.explanation}
        </p>

        {(removedLine || addedLine) && (
          <div className="mt-4 rounded-lg border border-stone-200 bg-[#FAF8F4] p-3.5 space-y-2 text-xs sm:text-[13px] font-mono-code leading-relaxed break-words">
            {removedLine && (
              <div className="text-red-800/90 line-through decoration-red-400/80 bg-red-50/70 px-2.5 py-1.5 rounded">
                − {removedLine}
              </div>
            )}
            {addedLine && (
              <div className="text-stone-900 bg-amber-50/90 border-l-2 border-amber-600 px-2.5 py-1.5 rounded">
                + {addedLine}
              </div>
            )}
          </div>
        )}

        {change.grade.topics.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {change.grade.topics.map((topic) => (
              <span
                key={topic}
                className="text-[11px] font-mono-code px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 border border-stone-200"
              >
                #{topic}
              </span>
            ))}
          </div>
        )}

        <div className="mt-5 pt-4 border-t border-dashed border-stone-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500 font-mono-code">
            <span className="inline-flex items-center gap-1">
              <FileText className="w-3.5 h-3.5 text-stone-400" />
              Box: {change.boxSnapshotPath ?? "/SmallPrint/policies/…"}
            </span>
            {change.oldCommitUrl && (
              <a
                href={change.oldCommitUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-stone-700 hover:text-stone-950 underline underline-offset-2"
              >
                <GitCommitHorizontal className="w-3.5 h-3.5" /> Old commit
              </a>
            )}
            {change.newCommitUrl && (
              <a
                href={change.newCommitUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-stone-700 hover:text-stone-950 underline underline-offset-2"
              >
                <GitCommitHorizontal className="w-3.5 h-3.5" /> New commit
              </a>
            )}
            <a
              href={change.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-stone-700 hover:text-stone-950 underline underline-offset-2"
            >
              Source <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onVerify(change)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-stone-300 bg-white text-stone-800 hover:bg-stone-50 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              Check SHA-256
            </button>

            {change.optOut?.available && (
              <button
                type="button"
                onClick={() => onOpenOptOut(change)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-stone-900 text-white hover:bg-stone-800 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                {change.optOut.deadlineDate ? `Opt-Out (${change.optOut.windowDays}d)` : "Opt-Out Draft"}
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};
