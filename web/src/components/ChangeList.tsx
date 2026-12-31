import React from "react";
import { ArrowDownUp, Search } from "lucide-react";
import type { ChangeRecordUI } from "../types";
import { ServiceIcon } from "./ServiceIcon";

export type SortMode = "date_desc" | "impact_desc" | "date_asc";

interface ChangeListProps {
  allChanges: ChangeRecordUI[];
  visibleChanges: ChangeRecordUI[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  gradeFilter: string;
  onFilterChange: (grade: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  sortMode: SortMode;
  onSortChange: (mode: SortMode) => void;
}

const BADGE_STYLE = {
  worse: {
    pill: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]",
    dot: "bg-[#DC2626]",
    label: "Worse"
  },
  better: {
    pill: "bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]",
    dot: "bg-[#16A34A]",
    label: "Better"
  },
  minor: {
    pill: "bg-[#F4F4F5] text-[#52525B] border-[#E4E4E7]",
    dot: "bg-[#A1A1AA]",
    label: "Minor"
  },
  needs_review: {
    pill: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
    dot: "bg-[#D97706]",
    label: "Needs Review"
  }
} as const;

export const ChangeList: React.FC<ChangeListProps> = ({
  allChanges,
  visibleChanges,
  selectedId,
  onSelect,
  gradeFilter,
  onFilterChange,
  searchQuery,
  onSearchChange,
  sortMode,
  onSortChange
}) => {
  const counts = {
    all: allChanges.length,
    worse: allChanges.filter((c) => c.grade.grade === "worse").length,
    better: allChanges.filter((c) => c.grade.grade === "better").length,
    needs_review: allChanges.filter((c) => c.grade.grade === "needs_review").length,
    minor: allChanges.filter((c) => c.grade.grade === "minor").length
  };

  return (
    <aside className="bg-white border border-[#E5E3DD] rounded-2xl shadow-[0_1px_2px_rgba(17,19,24,0.04)] overflow-hidden flex flex-col">
      {/* Search + Sort controls */}
      <div className="p-3.5 border-b border-[#ECEAE4] space-y-2.5 bg-[#FDFCFA]">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#8A8D95] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search services or clauses…"
              aria-label="Search policy changes"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#E5E3DD] bg-white text-[#141519] placeholder:text-[#8A8D95] focus:border-[#3730A3] transition"
            />
          </div>
          <div className="relative">
            <ArrowDownUp className="w-3 h-3 text-[#5C5F66] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={sortMode}
              onChange={(e) => onSortChange(e.target.value as SortMode)}
              aria-label="Sort policy changes"
              className="pl-7 pr-2.5 py-1.5 text-xs rounded-lg border border-[#E5E3DD] bg-white text-[#141519] font-medium cursor-pointer"
            >
              <option value="date_desc">Newest</option>
              <option value="impact_desc">Impact</option>
              <option value="date_asc">Oldest</option>
            </select>
          </div>
        </div>

        {/* Filter chips with counts */}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by impact">
          {(
            [
              ["all", "All", counts.all],
              ["worse", "Worse", counts.worse],
              ["better", "Better", counts.better],
              ["needs_review", "Needs Review", counts.needs_review],
              ["minor", "Minor", counts.minor]
            ] as const
          ).map(([id, label, count]) => {
            const active = gradeFilter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onFilterChange(id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium border transition cursor-pointer num ${
                  active
                    ? "bg-[#3730A3] text-white border-[#3730A3]"
                    : "bg-white text-[#5C5F66] border-[#E5E3DD] hover:border-[#C8C5BC] hover:text-[#141519]"
                }`}
              >
                <span>{label}</span>
                <span
                  className={`text-[10.5px] px-1.5 py-0.2 rounded-full ${
                    active ? "bg-white/20 text-white" : "bg-[#F3F2EE] text-[#5C5F66]"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Rows */}
      {visibleChanges.length === 0 ? (
        <div className="p-8 text-center space-y-1.5">
          <p className="text-sm font-medium text-[#141519]">No matching changes</p>
          <p className="text-xs text-[#5C5F66]">
            {allChanges.length === 0
              ? "Click Sync in the top bar to fetch real Open Terms Archive history."
              : "Try clearing your search or switching the impact filter."}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#F0EEE9] max-h-[640px] overflow-y-auto" role="listbox" aria-label="Policy changes">
          {visibleChanges.map((ch) => {
            const selected = ch.id === selectedId;
            const badge = BADGE_STYLE[ch.grade.grade] ?? BADGE_STYLE.needs_review;
            return (
              <button
                key={ch.id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => onSelect(ch.id)}
                className={`w-full text-left px-3.5 py-3 transition flex items-start gap-3 cursor-pointer border-l-[3px] ${
                  selected
                    ? "bg-[#EEF2FF]/65 border-l-[#3730A3]"
                    : "bg-white hover:bg-[#FAF9F6] border-l-transparent"
                }`}
              >
                <ServiceIcon serviceId={ch.serviceId} serviceName={ch.serviceName} size="sm" />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-semibold text-[#141519] truncate">
                      {ch.serviceName}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${badge.pill}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                      {badge.label}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-1">
                    <span className="text-xs text-[#5C5F66] truncate">
                      {ch.docType === "terms" ? "Terms of Service" : "Privacy Policy"}
                    </span>
                    <span className="text-[11px] font-mono-code text-[#6B6E76] num shrink-0">
                      {ch.effectiveDate}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </aside>
  );
};
