import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Clock, RefreshCw } from "lucide-react";
import { AskAgent } from "./components/AskAgent";
import { ChangeList, type SortMode } from "./components/ChangeList";
import { OptOutDrawer } from "./components/OptOutDrawer";
import { PolicyViewer } from "./components/PolicyViewer";
import { RedLinesPanel } from "./components/RedLinesPanel";
import { ServiceIcon } from "./components/ServiceIcon";
import { VerifyHashModal } from "./components/VerifyHashModal";
import type { ChangeRecordUI, OverviewUI } from "./types";

type ViewTab = "changes" | "ask" | "redlines";

const IMPACT_RANK: Record<string, number> = {
  worse: 3,
  needs_review: 2,
  better: 1,
  minor: 0
};

interface RunStatusUI {
  inFlight: boolean;
  remaining: number;
  maxRuns: number;
  windowHours: number;
  nextRunAt: string | null;
}

/** The change most worth a reader's attention: worse before better, checked quotes first, then newest. */
function pickFeatured(changes: ChangeRecordUI[]): ChangeRecordUI | null {
  const weight = (c: ChangeRecordUI) =>
    (c.grade.source === "model_verified" ? 4 : 0) + (c.grade.grade === "worse" ? 2 : c.grade.grade === "better" ? 1 : 0);
  const ranked = changes
    .filter((c) => c.grade.grade === "worse" || c.grade.grade === "better")
    .sort((a, b) => weight(b) - weight(a) || b.effectiveDate.localeCompare(a.effectiveDate));
  return ranked[0] ?? null;
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ViewTab>("changes");
  const [overview, setOverview] = useState<OverviewUI | null>(null);
  const [allChanges, setAllChanges] = useState<ChangeRecordUI[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [runStatus, setRunStatus] = useState<RunStatusUI | null>(null);
  const [services, setServices] = useState<Array<{ id: string; name: string }>>([]);
  const [appFilter, setAppFilter] = useState<string | null>(null);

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
      const [ovRes, chRes, rsRes] = await Promise.all([
        fetch("/api/overview"),
        fetch("/api/changes?grade=all"),
        fetch("/api/run/status").catch(() => null)
      ]);
      if (rsRes?.ok) setRunStatus((await rsRes.json()) as RunStatusUI);
      const svRes = await fetch("/api/services").catch(() => null);
      if (svRes?.ok) setServices(((await svRes.json()) as { services: Array<{ id: string; name: string }> }).services);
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
      if (appFilter && ch.serviceId !== appFilter) return false;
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
  }, [allChanges, appFilter, gradeFilter, searchQuery, sortMode]);

  const apps = useMemo(
    () =>
      services
        .map((sv) => {
          const mine = allChanges.filter((c) => c.serviceId === sv.id);
          return { ...sv, count: mine.length, worse: mine.filter((c) => c.grade.grade === "worse").length };
        })
        .sort((a, b) => b.worse - a.worse || b.count - a.count),
    [services, allChanges]
  );
  const gradeCounts = useMemo(() => {
    const n = { worse: 0, better: 0, minor: 0, needs_review: 0 } as Record<string, number>;
    for (const c of allChanges) n[c.grade.grade] = (n[c.grade.grade] ?? 0) + 1;
    return n;
  }, [allChanges]);

  const featured = useMemo(() => pickFeatured(allChanges), [allChanges]);
  const runLocked = runStatus !== null && runStatus.remaining === 0;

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
            <img
              src="/favicon.svg"
              alt="Small Print mark"
              className="w-8 h-8 rounded-lg shadow-[0_1px_2px_rgba(20,21,25,0.12)]"
            />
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
            disabled={syncing || runLocked}
            title={
              runStatus
                ? `Anyone can start ${runStatus.maxRuns} sync every ${runStatus.windowHours} hours. The nightly run is separate.`
                : undefined
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs sm:text-[13px] font-semibold bg-[#3730A3] text-white hover:bg-[#312E81] disabled:opacity-50 transition cursor-pointer shadow-[0_1px_2px_rgba(55,48,163,0.2)]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing…" : runLocked && runStatus?.nextRunAt ? `Next sync ${timeOf(runStatus.nextRunAt)}` : "Sync"}
          </button>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex-1 space-y-6">
        {/* Plain intro: what this is and how it works */}
        <section className="space-y-4">
          <div className="space-y-2 max-w-3xl">
            <h1 className="font-serif-display text-3xl sm:text-[40px] font-medium tracking-[-0.025em] leading-[1.05] text-[#141519]">
              We read the small print, so you don&rsquo;t have to.
            </h1>
            <p className="text-[15px] leading-relaxed text-[#3F3F46]">
              When apps you use change their terms or privacy policy, Small Print shows you what changed, in plain
              words, and whether it is worse or better for you. Every claim links to the exact sentence it came from.
            </p>
          </div>
          <ol className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            {[
              ["We watch", "Each night we check the terms and privacy pages of the apps on your list."],
              ["We compare", "We set the new version beside the old one and ignore edits that change nothing, like dates and links."],
              ["We tell you", "You get a short summary, a verdict, and the exact quote, saved to your own Box account."]
            ].map(([title, body], i) => (
              <li key={title} className="bg-white border border-[#E5E3DD] rounded-xl px-4 py-3 flex gap-3">
                <span className="font-serif-display text-xl text-[#3730A3] leading-none">{i + 1}</span>
                <span>
                  <strong className="block text-[#141519]">{title}</strong>
                  <span className="text-[#5C5F66]">{body}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        {/* Error banner */}
        {loadError && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs text-[#991B1B] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}

        {/* One plain summary line */}
        {allChanges.length > 0 && (
          <p className="text-[15px] text-[#141519]">
            Across {apps.filter((a) => a.count > 0).length} apps we found{" "}
            <strong className="text-[#B91C1C]">{gradeCounts.worse} changes worse for you</strong>,{" "}
            <strong className="text-[#15803D]">{gradeCounts.better} better</strong>, {gradeCounts.minor} minor, and{" "}
            {gradeCounts.needs_review} we could not judge for sure.
          </p>
        )}

        {/* Apps row: open one app's timeline */}
        {apps.length > 0 && (
          <section aria-label="Apps" className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setAppFilter(null)}
                className={`px-3 py-1.5 rounded-full text-[13px] border transition cursor-pointer ${
                  appFilter === null ? "bg-[#3730A3] text-white border-[#3730A3]" : "bg-white border-[#E5E3DD] text-[#3F3F46] hover:border-[#C8C5BC]"
                }`}
              >
                All apps
              </button>
              {apps
                .filter((a) => a.count > 0)
                .map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setAppFilter(a.id);
                      setSelectedId(null);
                    }}
                    className={`inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full text-[13px] border transition cursor-pointer ${
                      appFilter === a.id ? "bg-[#EEF2FF] border-[#3730A3] text-[#141519]" : "bg-white border-[#E5E3DD] text-[#3F3F46] hover:border-[#C8C5BC]"
                    }`}
                  >
                    <ServiceIcon serviceId={a.id} serviceName={a.name} size="sm" />
                    {a.name}
                    <span className="text-[#6B6E76] num">{a.count}</span>
                    {a.worse > 0 && <span className="w-1.5 h-1.5 rounded-full bg-[#DC2626]" aria-label={`${a.worse} worse`} />}
                  </button>
                ))}
            </div>
            {apps.some((a) => a.count === 0) && (
              <p className="text-xs text-[#6B6E76]">
                Watching live, no history yet: {apps.filter((a) => a.count === 0).map((a) => a.name).join(", ")}. These
                apps are not in the public archive, so changes will show from the first one we catch ourselves.
              </p>
            )}
          </section>
        )}

        {/* Active View */}
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 h-72 bg-white border border-[#E5E3DD] rounded-2xl animate-pulse" />
            <div className="lg:col-span-8 h-96 bg-white border border-[#E5E3DD] rounded-2xl animate-pulse" />
          </div>
        ) : activeTab === "changes" ? (
          <div className="space-y-5">
            {featured && (
              <section
                className={`bg-white border border-[#E5E3DD] rounded-2xl px-6 py-5 shadow-[0_1px_2px_rgba(17,19,24,0.04)] border-l-4 ${
                  featured.grade.grade === "worse" ? "border-l-[#DC2626]" : "border-l-[#16A34A]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-2 max-w-3xl">
                    <p className="text-xs text-[#5C5F66]">
                      The change that matters most right now ·{" "}
                      <span className="font-mono-code num">{featured.effectiveDate}</span>
                    </p>
                    <h2 className="font-serif-display text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[#141519] leading-snug">
                      {featured.serviceName} {featured.docType === "terms" ? "Terms of Service" : "Privacy Policy"}:{" "}
                      {featured.grade.grade === "worse" ? "worse for you" : "better for you"}
                    </h2>
                    <p className="text-[15px] leading-[1.6] text-[#141519]">{featured.explanation}</p>
                    {(featured.grade.keyAddedQuote || featured.grade.keyRemovedQuote) && (
                      <blockquote className="text-sm italic text-[#3F3F46] border-l-2 border-[#E5E3DD] pl-3">
                        “{featured.grade.keyAddedQuote ?? featured.grade.keyRemovedQuote}”
                      </blockquote>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setGradeFilter("all");
                      setSearchQuery("");
                      setSelectedId(featured.id);
                    }}
                    className="shrink-0 px-3.5 py-1.5 rounded-lg text-[13px] font-semibold bg-[#3730A3] text-white hover:bg-[#312E81] transition cursor-pointer"
                  >
                    Read this change
                  </button>
                </div>
              </section>
            )}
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
                        Last checked: <strong className="text-[#141519] font-mono-code">{overview.latestRun.startedAt.replace("T", " ").slice(0, 19)}Z</strong>{" "}
                        ({overview.latestRun.boxUploads} files saved to Box ·{" "}
                        <span className={overview.latestRun.failures.length > 0 ? "text-[#B91C1C] font-semibold" : "text-[#15803D] font-semibold"}>
                          {overview.latestRun.failures.length} pages we could not read
                        </span>
                        )
                      </span>
                    ) : (
                      <span>No sync run recorded yet.</span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono-code">
                    Checks again every night at 02:00 UTC
                  </span>
                </div>

                {overview.latestRun && overview.latestRun.failures.length > 0 && (
                  <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-[#991B1B] font-mono-code text-[11px]">
                    Pages we could not read this time (we never call these "unchanged"):{" "}
                    {overview.latestRun.failures.map((f) => `${f.serviceName} (${f.docType}): ${f.reason}`).join(" · ")}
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
        Small Print runs on a Fly.io Sprite and keeps your copies in your own Box account. Not legal advice.
      </footer>

      <VerifyHashModal change={verifyTarget} onClose={() => setVerifyTarget(null)} />
      <OptOutDrawer change={optOutTarget} onClose={() => setOptOutTarget(null)} />
    </div>
  );
};
