import React from "react";
import { ArrowUpRight, FileText, Mail, ShieldCheck } from "lucide-react";
import type { ChangeRecordUI } from "../types";

interface DocketSectionProps {
  changes: ChangeRecordUI[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  gradeFilter: string;
  onFilterChange: (grade: string) => void;
  storedServicesCount: number;
  configuredServicesCount: number;
  failuresCount: number;
  rawKeysCount: number;
  uncoveredServices: string[];
  onVerify: (change: ChangeRecordUI) => void;
  onOpenOptOut: (change: ChangeRecordUI) => void;
}

const DOT_COLOR = {
  worse: "bg-[#B42318]",
  better: "bg-[#067647]",
  needs_review: "bg-[#B54708]"
} as const;

const PILL_STYLE = {
  worse: "bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]",
  better: "bg-[#ECFDF3] text-[#067647] border-[#ABEFC6]",
  needs_review: "bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]"
} as const;

export const DocketSection: React.FC<DocketSectionProps> = ({
  changes,
  selectedId,
  onSelect,
  gradeFilter,
  onFilterChange,
  storedServicesCount,
  configuredServicesCount,
  failuresCount,
  rawKeysCount,
  uncoveredServices,
  onVerify,
  onOpenOptOut
}) => {
  const selected = changes.find((c) => c.id === selectedId) ?? changes[0] ?? null;

  return (
    <section id="changes" className="scroll-mt-24 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-serif-display text-2xl sm:text-[28px] font-medium tracking-[-0.02em] text-[#12161F]">
          Policy Change Docket
        </h2>
        <div className="text-xs text-[#556070] num flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>
            <strong className="text-[#12161F] font-semibold">{storedServicesCount}</strong> services stored / {configuredServicesCount} configured
          </span>
          <span className="text-[#CBD2DC]">|</span>
          <span className={failuresCount > 0 ? "text-[#B42318] font-medium" : ""}>
            Last run: {failuresCount} failures
          </span>
          <span className="text-[#CBD2DC]">|</span>
          <span>{rawKeysCount} raw keys in Sprite</span>
        </div>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-[#D8DDE6] bg-white p-0.5">
          {(
            [
              ["all", "All"],
              ["worse", "Worse"],
              ["better", "Better"],
              ["needs_review", "Needs Review"]
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onFilterChange(id)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                gradeFilter === id
                  ? "bg-[#12161F] text-white"
                  : "text-[#556070] hover:text-[#12161F]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-xs text-[#556070]">
          Not legal advice. Every quote is verified verbatim against the fetched commit.
        </span>
      </div>

      {changes.length === 0 ? (
        <div className="bg-white border border-dashed border-[#CBD2DC] rounded-xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-[#12161F]">No verified policy changes match this filter.</p>
          <p className="text-xs text-[#556070] max-w-md mx-auto">
            Small Print never loads synthetic placeholders in production. Use <strong>Sync OTA</strong> in the header to fetch real Open Terms Archive commits.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#D8DDE6] rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left rail — Master list */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#E5E9F0] divide-y divide-[#EEF1F6]">
            {changes.map((ch) => {
              const isSelected = selected?.id === ch.id;
              const pill = PILL_STYLE[ch.grade.grade] ?? PILL_STYLE.needs_review;
              const dot = DOT_COLOR[ch.grade.grade] ?? DOT_COLOR.needs_review;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onSelect(ch.id)}
                  className={`w-full text-left px-4 py-3.5 transition flex items-start justify-between gap-2 cursor-pointer ${
                    isSelected ? "bg-[#F3F6FC] border-l-[3px] border-l-[#1D4ED8]" : "hover:bg-[#FAFBFD] border-l-[3px] border-l-transparent"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${dot}`} />
                      <span className="text-sm font-semibold text-[#12161F] truncate">
                        {ch.serviceName} {ch.docType === "terms" ? "Terms" : "Privacy"}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono-code text-[#556070] mt-1 pl-4 num">
                      {ch.previousDate} → {ch.effectiveDate}
                    </div>
                  </div>
                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${pill}`}>
                    {ch.grade.grade.replace("_", " ").toUpperCase()}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right reading pane — Full verbatim diff */}
          {selected && (
            <div className="lg:col-span-8 p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-[#12161F]">
                    {selected.serviceName}{" "}
                    <span className="font-normal text-[#556070]">
                      · {selected.docType === "terms" ? "Terms of Service" : "Privacy Policy"}
                    </span>
                  </h3>
                  <p className="text-xs font-mono-code text-[#556070] mt-1 num">
                    {selected.previousDate} → {selected.effectiveDate} · SHA-256 {selected.currentSha256.slice(0, 14)}…
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onVerify(selected)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[#D8DDE6] bg-white text-[#12161F] hover:bg-[#F7F8FA] cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-[#067647]" />
                    Check SHA-256
                  </button>
                  {selected.optOut?.available && (
                    <button
                      type="button"
                      onClick={() => onOpenOptOut(selected)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#12161F] text-white hover:bg-[#1e2433] cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      {selected.optOut.deadlineDate ? `Opt-Out (${selected.optOut.windowDays}d)` : "Opt-Out Draft"}
                    </button>
                  )}
                </div>
              </div>

              <p className="text-sm text-[#12161F] leading-relaxed">{selected.explanation}</p>

              {/* Verbatim diff hunks */}
              <div className="space-y-3">
                {selected.diff.hunks.slice(0, 4).map((hunk, hIdx) => (
                  <div
                    key={hIdx}
                    className="rounded-lg border border-[#E5E9F0] bg-[#FAFBFD] p-3.5 space-y-2 font-mono-code text-xs leading-relaxed break-words"
                  >
                    {hunk.removed.slice(0, 4).map((line, i) => (
                      <div
                        key={`r-${i}`}
                        className="bg-[#FEF3F2] border-l-[3px] border-[#B42318] text-[#912018] px-2.5 py-1.5 rounded-r"
                      >
                        <span className="select-none mr-2 font-semibold">−</span>
                        <span className="line-through decoration-[#B42318]/60">{line}</span>
                      </div>
                    ))}
                    {hunk.added.slice(0, 4).map((line, i) => (
                      <div
                        key={`a-${i}`}
                        className="bg-[#ECFDF3] border-l-[3px] border-[#067647] text-[#054F31] px-2.5 py-1.5 rounded-r"
                      >
                        <span className="select-none mr-2 font-semibold">+</span>
                        <span>{line}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              {selected.grade.topics.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selected.grade.topics.map((t) => (
                    <span
                      key={t}
                      className="text-[11px] font-mono-code px-2 py-0.5 rounded bg-[#F7F8FA] text-[#556070] border border-[#E5E9F0]"
                    >
                      #{t}
                    </span>
                  ))}
                </div>
              )}

              <div className="pt-4 border-t border-[#EEF1F6] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  {selected.oldCommitUrl && (
                    <a
                      href={selected.oldCommitUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline font-medium"
                    >
                      Old commit <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {selected.newCommitUrl && (
                    <a
                      href={selected.newCommitUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline font-medium"
                    >
                      New commit <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <a
                    href={selected.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#556070] hover:text-[#12161F] underline underline-offset-2"
                  >
                    Original page <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                </div>
                <span className="inline-flex items-center gap-1.5 font-mono-code text-[11px] text-[#556070]">
                  <FileText className="w-3 h-3" />
                  Box: {selected.boxSnapshotPath ?? "/SmallPrint/policies/…"}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {uncoveredServices.length > 0 && (
        <p className="text-xs text-[#556070]">
          <strong className="text-[#12161F]">Not covered in Open Terms Archive ({uncoveredServices.length}):</strong>{" "}
          {uncoveredServices.join(", ")}. These rely on direct nightly fetches and are counted only after a version is stored.
        </p>
      )}
    </section>
  );
};
