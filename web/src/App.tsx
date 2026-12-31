import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Archive, Clock, Lock, RefreshCw } from "lucide-react";
import { AskAgent } from "./components/AskAgent";
import { ChangeList, type SortMode } from "./components/ChangeList";
import { OptOutDrawer } from "./components/OptOutDrawer";
import { PolicyViewer } from "./components/PolicyViewer";
import { RedLinesPanel } from "./components/RedLinesPanel";
import { VerifyHashModal } from "./components/VerifyHashModal";
import type { ChangeRecordUI, OverviewUI } from "./types";

type ViewTab = "changes" | "ask" | "redlines";

const IMPACT_RANK: Record<string, number> = {
  worse: 3,
  needs_review: 2,
  better: 1
};

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ViewTab>("changes");
  const [overview, setOverview] = useState<OverviewUI | null>(null);
  const [allChanges, setAllChanges] = useState<ChangeRecordUI[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [syncing, setSyncing] = useState(false);

  // Change list filters & selection
  const [gradeFilter, setGradeFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sortMode, setSortMode] = useState<SortMode>("date_desc");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Modals
  const [verifyTarget, setVerifyTarget] = useState<ChangeRecordUI | null>(null);
  const [optOutTarget, setOptOutTarget] = useState<ChangeRecordUI | null>(null);

  const loadData = useCallback(async () => {
    setLoadError("");
    try {
      const [ovRes, chRes] = await Promise.all([
        fetch("/api/overview"),
        fetch("/api/changes?grade=all")
      ]);
      if (!ovRes.ok || !chRes.ok) {
        throw new Error("Could not load policy monitor data.");
      }
      const ov = (await ovRes.json()) as OverviewUI;
      const chData = (await chRes.json()) as { changes: ChangeRecordUI[] };
      setOverview(ov);
      setAllChanges(chData.changes);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSync = async () => {
    setSyncing(true);
    setLoadError("");
    try {
      const res = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "ota_history" })
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `Sync failed (${res.status})`);
      }
      await loadData();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Sync failed.");
    } finally {
      setSyncing(false);
    }
  };

  const visibleChanges = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = allChanges.filter((ch) => {
      if (gradeFilter !== "all" && ch.grade.grade !== gradeFilter) return false;
      if (!q) return true;
      const haystack = [
        ch.serviceName,
        ch.docType,
        ch.explanation,
        ...ch.grade.topics,
        ...ch.diff.hunks.flatMap((h) => [...h.added, ...h.removed])
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });

    return [...filtered].sort((a, b) => {
      if (sortMode === "impact_desc") {
        const diff = (IMPACT_RANK[b.grade.grade] ?? 0) - (IMPACT_RANK[a.grade.grade] ?? 0);
        return diff !== 0 ? diff : b.effectiveDate.localeCompare(a.effectiveDate);
      }
      if (sortMode === "date_asc") {
        return a.effectiveDate.localeCompare(b.effectiveDate);
      }
      return b.effectiveDate.localeCompare(a.effectiveDate);
    });
  }, [allChanges, gradeFilter, searchQuery, sortMode]);

  const selectedChange = useMemo(() => {
    if (visibleChanges.length === 0) return null;
    return visibleChanges.find((c) => c.id === selectedId) ?? visibleChanges[0];
  }, [visibleChanges, selectedId]);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-[#141519]">
      {/* Compact Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E5E3DD]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setActiveTab("changes")}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <span className="w-7 h-7 rounded-lg bg-[#141519] text-[#FAF9F6] flex items-center justify-center font-serif-display text-base leading-none">
              §
            </span>
            <span className="font-serif-display text-[20px] font-semibold tracking-[-0.02em] text-[#141519]">
              Small Print
            </span>
          </button>

          <nav className="flex items-center gap-1 bg-[#F5F4F0] p-1 rounded-xl border border-[#E5E3DD]" aria-label="Main views">
            {(
              [
                ["changes", "Changes"],
                ["ask", "Ask Policies"],
                ["redlines", "Personal Red Lines"]
              ] as Array<[ViewTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-3 py-1 rounded-lg text-xs sm:text-[13px] font-medium transition cursor-pointer ${
                  activeTab === id
                    ? "bg-white text-[#141519] shadow-[0_1px_2px_rgba(17,19,24,0.06)]"
                    : "text-[#5C5F66] hover:text-[#141519]"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs sm:text-[13px] font-semibold bg-[#3730A3] text-white hover:bg-[#312E81] disabled:opacity-50 transition cursor-pointer shadow-[0_1px_2px_rgba(55,48,163,0.2)]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing…" : "Sync"}
          </button>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex-1 space-y-6">
        {/* Concise Policy Monitor Header */}
        <section className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-serif-display text-3xl sm:text-[36px] font-medium tracking-[-0.025em] leading-none text-[#141519]">
              Policy Monitor
            </h1>
            <p className="text-sm text-[#5C5F66] max-w-2xl">
              Track verified Terms &amp; Privacy Policy diffs from Open Terms Archive, archive every fetched copy in Box, and surface changes that cross your personal red lines.
            </p>
          </div>

          {overview && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C5F66]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#E5E3DD]">
                <Archive className="w-3.5 h-3.5 text-[#3730A3]" />
                {overview.storageMode === "box_connector" ? "Box Connected" : "Local Store"}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#E5E3DD]">
                <Lock className="w-3.5 h-3.5 text-[#15803D]" />
                {overview.envAudit.leakedSecretNames.length} raw keys in Sprite
              </span>
            </div>
          )}
        </section>

        {/* Error banner */}
        {loadError && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs text-[#991B1B] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}

        {/* Summary Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white border border-[#E5E3DD] rounded-xl px-4 py-3.5 shadow-[0_1px_2px_rgba(17,19,24,0.03)]">
            <div className="text-xs font-medium text-[#5C5F66]">Tracked Services</div>
            <div className="mt-1 flex items-baseline gap-1.5 num">
              <span className="text-2xl font-semibold text-[#141519]">
                {overview ? overview.storedServicesCount : "—"}
              </span>
              {overview && (
                <span className="text-xs text-[#6B6E76]">/ {overview.configuredServicesCount} configured</span>
              )}
            </div>
          </div>

          <div className="bg-white border border-[#E5E3DD] rounded-xl px-4 py-3.5 shadow-[0_1px_2px_rgba(17,19,24,0.03)]">
            <div className="text-xs font-medium text-[#5C5F66]">Stored Policies</div>
            <div className="mt-1 flex items-baseline gap-1.5 num">
              <span className="text-2xl font-semibold text-[#141519]">
                {overview ? overview.storedSnapshotsCount : "—"}
              </span>
              <span className="text-xs text-[#6B6E76]">versions in Box</span>
            </div>
          </div>

          <div className="bg-white border border-[#E5E3DD] rounded-xl px-4 py-3.5 shadow-[0_1px_2px_rgba(17,19,24,0.03)]">
            <div className="text-xs font-medium text-[#5C5F66]">Recent Changes</div>
            <div className="mt-1 flex items-baseline gap-1.5 num">
              <span className="text-2xl font-semibold text-[#141519]">
                {overview ? overview.changesCount : "—"}
              </span>
              {overview && overview.worseCount > 0 && (
                <span className="text-xs font-semibold text-[#B91C1C]">{overview.worseCount} worse</span>
              )}
            </div>
          </div>

          <div className="bg-white border border-[#E5E3DD] rounded-xl px-4 py-3.5 shadow-[0_1px_2px_rgba(17,19,24,0.03)]">
            <div className="text-xs font-medium text-[#5C5F66]">Requires Review</div>
            <div className="mt-1 flex items-baseline gap-1.5 num">
              <span className="text-2xl font-semibold text-[#B45309]">
                {overview ? overview.needsReviewCount + overview.worseCount : "—"}
              </span>
              <span className="text-xs text-[#6B6E76]">
                {overview ? `${overview.needsReviewCount} needs review` : ""}
              </span>
            </div>
          </div>
        </section>

        {/* Active View */}
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 h-72 bg-white border border-[#E5E3DD] rounded-2xl animate-pulse" />
            <div className="lg:col-span-8 h-96 bg-white border border-[#E5E3DD] rounded-2xl animate-pulse" />
          </div>
        ) : activeTab === "changes" ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-4">
                <ChangeList
                  allChanges={allChanges}
                  visibleChanges={visibleChanges}
                  selectedId={selectedChange?.id ?? null}
                  onSelect={setSelectedId}
                  gradeFilter={gradeFilter}
                  onFilterChange={setGradeFilter}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  sortMode={sortMode}
                  onSortChange={setSortMode}
                />
              </div>

              <div className="lg:col-span-8">
                <PolicyViewer
                  change={selectedChange}
                  onVerify={setVerifyTarget}
                  onOpenOptOut={setOptOutTarget}
                  onSync={handleSync}
                  syncing={syncing}
                />
              </div>
            </div>

            {/* Quiet Run Telemetry & Honest Coverage Strip */}
            {overview && (
              <section className="bg-white border border-[#E5E3DD] rounded-xl px-4 py-3 text-xs text-[#5C5F66] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#6B6E76]" />
                    {overview.latestRun ? (
                      <span className="num">
                        Last sync: <strong className="text-[#141519] font-mono-code">{overview.latestRun.startedAt.replace("T", " ").slice(0, 19)}Z</strong>{" "}
                        ({overview.latestRun.triggerSource} · {overview.latestRun.boxUploads} Box uploads ·{" "}
                        <span className={overview.latestRun.failures.length > 0 ? "text-[#B91C1C] font-semibold" : "text-[#15803D] font-semibold"}>
                          {overview.latestRun.failures.length} failures
                        </span>
                        )
                      </span>
                    ) : (
                      <span>No sync run recorded yet.</span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono-code">
                    Nightly wake: 02:00 UTC (Fly Sprite automation)
                  </span>
                </div>

                {overview.latestRun && overview.latestRun.failures.length > 0 && (
                  <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-[#991B1B] font-mono-code text-[11px]">
                    Failed fetches (never reported as unchanged):{" "}
                    {overview.latestRun.failures.map((f) => `${f.serviceName} (${f.docType}): ${f.reason}`).join(" · ")}
                  </div>
                )}

                {overview.uncoveredOtaServices.length > 0 && (
                  <div className="text-[11.5px] text-[#6B6E76]">
                    <strong className="text-[#141519]">Not covered in Open Terms Archive ({overview.uncoveredOtaServices.length}):</strong>{" "}
                    {overview.uncoveredOtaServices.join(", ")}.
                  </div>
                )}
              </section>
            )}
          </div>
        ) : activeTab === "ask" ? (
          <AskAgent />
        ) : (
          overview && (
            <RedLinesPanel
              initialMarkdown={overview.redLines.rawMarkdown}
              onUpdated={loadData}
            />
          )
        )}
      </main>

      <footer className="border-t border-[#E5E3DD] bg-white/80 py-3.5 px-4 text-center text-xs text-[#6B6E76]">
        Small Print · Fly.io Sprite + Box Connector · SHA-256 checksums verify stored copies only (not cryptographic signatures, not legal advice).
      </footer>

      <VerifyHashModal change={verifyTarget} onClose={() => setVerifyTarget(null)} />
      <OptOutDrawer change={optOutTarget} onClose={() => setOptOutTarget(null)} />
    </div>
  );
};
