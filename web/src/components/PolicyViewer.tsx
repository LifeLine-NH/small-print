import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  FileText,
  Info,
  Mail,
  ShieldCheck
} from "lucide-react";
import type { ChangeRecordUI } from "../types";
import { ServiceIcon } from "./ServiceIcon";
import { WordDiff } from "./WordDiff";
import { accountLinksFor } from "../accountLinks";

interface PolicyViewerProps {
  change: ChangeRecordUI | null;
  onVerify: (change: ChangeRecordUI) => void;
  onOpenOptOut: (change: ChangeRecordUI) => void;
  onSync: () => void;
  syncing: boolean;
}

const STATUS_META = {
  worse: {
    badge: "bg-[#FEF2F2] text-[#C62E24] border-[#FECACA]",
    dot: "bg-[#C62E24]",
    label: "Worse for you",
    reasonBg: "bg-[#FEF2F2]/60 border-[#FECACA] text-[#7F1D1D]"
  },
  better: {
    badge: "bg-[#EFF4FC] text-[#1D55B8] border-[#C3D4F0]",
    dot: "bg-[#1D55B8]",
    label: "Better for you",
    reasonBg: "bg-[#EFF4FC]/60 border-[#C3D4F0] text-[#173F86]"
  },
  minor: {
    badge: "bg-[#F4F4F5] text-[#52525B] border-[#E4E4E7]",
    dot: "bg-[#A1A1AA]",
    label: "Minor change",
    reasonBg: "bg-[#F4F4F5]/70 border-[#E4E4E7] text-[#3F3F46]"
  },
  needs_review: {
    badge: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
    dot: "bg-[#D97706]",
    label: "Needs Review",
    reasonBg: "bg-[#FFFBEB]/70 border-[#FDE68A] text-[#78350F]"
  }
} as const;

export const PolicyViewer: React.FC<PolicyViewerProps> = ({
  change,
  onVerify,
  onOpenOptOut,
  onSync,
  syncing
}) => {
  const [evidenceOpen, setEvidenceOpen] = useState(false);

  if (!change) {
    return (
      <section className="bg-white border border-transparent rounded-md shadow-[0_1px_0_#D9DCE1] p-10 text-center space-y-3">
        <div className="font-serif-display text-2xl text-[#141519]">No policy change selected</div>
        <p className="text-sm text-[#5C5F66] max-w-md mx-auto">
          Small Print never displays synthetic placeholder changes. Sync real Open Terms Archive commits to inspect exact word-level diffs.
        </p>
        <button
          type="button"
          onClick={onSync}
          disabled={syncing}
          className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-medium bg-[#17181C] text-white hover:bg-[#2E3036] disabled:opacity-50 cursor-pointer"
        >
          {syncing ? "Syncing Open Terms Archive…" : "Sync Real Policy History"}
        </button>
      </section>
    );
  }

  const meta = STATUS_META[change.grade.grade] ?? STATUS_META.needs_review;

  return (
    <article className="bg-white border border-transparent rounded-md shadow-[0_1px_0_#D9DCE1] overflow-hidden">
      {/* Header */}
      <div className="px-6 py-5 border-b border-[#ECEAE4] flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <ServiceIcon serviceId={change.serviceId} serviceName={change.serviceName} size="md" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-serif-display text-2xl font-medium tracking-[-0.02em] text-[#141519] leading-tight">
                {change.serviceName}
              </h2>
              <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[#F5F4F0] text-[#5C5F66] border border-[#E5E3DD]">
                {change.docType === "terms" ? "Terms of Service" : "Privacy Policy"}
              </span>
            </div>
            <p className="text-xs text-[#5C5F66] mt-1 num font-mono-code">
              Version {change.previousDate} → {change.effectiveDate}
              {change.otaRepo ? ` · ${change.otaRepo}` : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {change.grade.redLineTriggered && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-[#C62E24] text-white">
              <AlertTriangle className="w-3.5 h-3.5" />
              Crosses your red line
            </span>
          )}
          {change.grade.source === "model_verified" && (
            <span
              title="The verdict came from the model, and the quote it gave was found word for word in this change."
              className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-white text-[#17181C] border border-[#C9CCD2]"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Quote checked
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full border ${meta.badge}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
            {meta.label}
          </span>
        </div>
      </div>

      {/* Main reading body */}
      <div className="p-6 space-y-6">
        {(() => {
          const links = accountLinksFor(change.serviceId);
          const btn =
            "inline-flex items-center px-4 py-2.5 rounded-lg text-sm no-underline cursor-pointer transition";
          return (
            <section className="space-y-2">
              <h3 className="text-base font-semibold text-[#17181C]">What you can do</h3>
              <div className="flex flex-wrap gap-2">
                {links.settings && (
                  <a href={links.settings.url} target="_blank" rel="noreferrer" className={`${btn} bg-[#17181C] text-white font-semibold hover:bg-[#2E3036]`}>
                    {links.settings.label}
                  </a>
                )}
                {links.download && (
                  <a href={links.download} target="_blank" rel="noreferrer" className={`${btn} border border-[#C9CCD2] bg-white text-[#17181C] hover:border-[#17181C]`}>
                    Download your {change.serviceName} data
                  </a>
                )}
                {change.optOut?.available && (
                  <button type="button" onClick={() => onOpenOptOut(change)} className={`${btn} border border-[#C9CCD2] bg-white text-[#17181C] hover:border-[#17181C]`}>
                    {change.optOut.deadlineDate
                      ? `Write an opt out letter (${change.optOut.windowDays} days left)`
                      : "Write an opt out letter"}
                  </button>
                )}
                <a href={change.sourceUrl} target="_blank" rel="noreferrer" className={`${btn} text-[#3E4148] underline hover:text-[#17181C]`}>
                  Read the full policy
                </a>
              </div>
            </section>
          );
        })()}
        {/* Short plain-English explanation */}
        <section className="space-y-1.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5C5F66]">
            What changed, in plain words
          </h3>
          <p className="text-[15px] leading-[1.65] text-[#141519]">
            {change.explanation}
          </p>
        </section>

        {/* Classification rationale */}
        <section className={`rounded-xl border px-4 py-3.5 space-y-2 ${meta.reasonBg}`}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold">
              {change.grade.grade === "better" ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Info className="w-4 h-4" />
              )}
              Why this was classified as {meta.label}
            </div>
            {change.grade.topics.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {change.grade.topics.map((topic) => (
                  <span
                    key={topic}
                    className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white/80 border border-current/15"
                  >
                    {topic.replace("_", " ")}
                  </span>
                ))}
              </div>
            )}
          </div>
          <ul className="text-xs leading-relaxed space-y-1 list-disc pl-4">
            {change.grade.reasons.map((reason, idx) => (
              <li key={idx}>{reason}</li>
            ))}
          </ul>
        </section>

        {/* Word-level diff hunks */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5C5F66]">
              Exact changed wording
            </h3>
            <span className="text-xs font-mono-code text-[#5C5F66] num">
              −{change.diff.removedCount} / +{change.diff.addedCount} lines
              {change.diff.cosmeticCount ? ` · ${change.diff.cosmeticCount} cosmetic edits hidden` : ""}
            </span>
          </div>

          <div className="space-y-3">
            {change.diff.hunks.slice(0, 5).map((hunk, idx) => (
              <WordDiff key={idx} removed={hunk.removed} added={hunk.added} />
            ))}
            {change.diff.hunks.length > 5 && (
              <p className="text-xs text-[#5C5F66]">
                Showing first 5 of {change.diff.hunks.length} changed sections. Inspect the full diff in the commit links below.
              </p>
            )}
          </div>
        </section>

        {/* Expandable Evidence & Verification Panel */}
        <section className="border border-[#E5E3DD] rounded-xl overflow-hidden bg-[#FDFCFA]">
          <button
            type="button"
            onClick={() => setEvidenceOpen((v) => !v)}
            aria-expanded={evidenceOpen}
            className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#F5F4F0]/70 transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#141519]">
              <ShieldCheck className="w-4 h-4 text-[#17181C]" />
              Evidence &amp; Verification
              <span className="font-normal text-[#5C5F66]">
                (commit links, SHA-256 checksums, Box storage)
              </span>
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[#5C5F66] transition-transform ${evidenceOpen ? "rotate-180" : ""}`}
            />
          </button>

          {evidenceOpen && (
            <div className="px-4 pb-4 pt-3 border-t border-[#ECEAE4] space-y-3.5 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                {change.oldCommitUrl && (
                  <a
                    href={change.oldCommitUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#17181C] hover:underline font-medium"
                  >
                    Previous commit ({change.previousDate}) <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                )}
                {change.newCommitUrl && (
                  <a
                    href={change.newCommitUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#17181C] hover:underline font-medium"
                  >
                    Current commit ({change.effectiveDate}) <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                )}
                <a
                  href={change.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#5C5F66] hover:text-[#141519] underline underline-offset-2"
                >
                  Original policy page <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono-code text-[11.5px] bg-white border border-[#ECEAE4] rounded-lg p-3 break-all">
                <div>
                  <span className="text-[#5C5F66] block font-sans text-[11px] font-medium mb-0.5">
                    Previous file SHA-256
                  </span>
                  <span className="text-[#141519]">{change.previousSha256}</span>
                </div>
                <div>
                  <span className="text-[#5C5F66] block font-sans text-[11px] font-medium mb-0.5">
                    Current file SHA-256
                  </span>
                  <span className="text-[#141519]">{change.currentSha256}</span>
                </div>
                <div className="sm:col-span-2 pt-1.5 border-t border-[#F0EEE9] flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[#5C5F66]">
                    <FileText className="w-3.5 h-3.5" />
                    Box copy: {change.boxSnapshotPath ?? "/SmallPrint/policies/…"}
                  </span>
                  <button
                    type="button"
                    onClick={() => onVerify(change)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-sans text-xs font-medium border border-[#D8D5CD] bg-[#EEF0F3] text-[#141519] hover:bg-[#F0EEE9] cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-[#1D55B8]" />
                    Check SHA-256 in Browser
                  </button>
                </div>
              </div>

              <p className="text-[11.5px] text-[#5C5F66] leading-relaxed">
                Checksums verify that your stored Box file matches the exact file fetched from Open Terms Archive. Files are not cryptographically signed and this is not legal advice.
              </p>
            </div>
          )}
        </section>
      </div>
    </article>
  );
};
