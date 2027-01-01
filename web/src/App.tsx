import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Clock, RefreshCw } from "lucide-react";
import { AskAgent } from "./components/AskAgent";
import { ChangeList, type SortMode } from "./components/ChangeList";
import { OptOutDrawer } from "./components/OptOutDrawer";
import { PolicyViewer } from "./components/PolicyViewer";
import { RedLinesPanel } from "./components/RedLinesPanel";
import { ServiceIcon } from "./components/ServiceIcon";
import { VerifyHashModal } from "./components/VerifyHashModal";
import { accountLinksFor } from "./accountLinks";
import { DigestCard } from "./components/DigestCard";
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
      for (;;) {
        await new Promise((r) => setTimeout(r, 5000));
        const status = (await fetch("/api/run/status").then((r) => r.json())) as { inFlight: boolean };
        if (!status.inFlight) break;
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
    <div className="min-h-screen flex flex-col bg-[#EEF0F3] text-[#141519]">
      {/* Compact Top Navigation Bar */}
      <header className="bg-[#EEF0F3]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-3">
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

          <nav className="flex flex-wrap items-center gap-1" aria-label="Main views">
            {(
              [
                ["changes", "What changed"],
                ["ask", "Ask about a policy"],
                ["redlines", "What I care about"]
              ] as Array<[ViewTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-3.5 py-2.5 rounded-lg text-sm transition cursor-pointer ${
                  activeTab === id
                    ? "bg-white text-[#17181C] font-semibold"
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
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium border border-[#C9CCD2] bg-white text-[#17181C] hover:border-[#17181C] disabled:text-[#5B5E66] disabled:hover:border-[#C9CCD2] transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Checking…" : runLocked && runStatus?.nextRunAt ? `Next check at ${timeOf(runStatus.nextRunAt)}` : "Check now"}
          </button>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex-1 space-y-6">
        {/* Plain intro: what this is and how it works */}
        <section className="space-y-4">
          <div className="space-y-3.5 max-w-[820px]">
            <h1 className="font-serif-display text-[38px] sm:text-[60px] font-normal tracking-[-0.02em] leading-[1.03] text-[#17181C]">
              We read the small print, so you don&rsquo;t have to.
            </h1>
            <p className="text-base sm:text-lg leading-[1.55] text-[#3E4148]">
              When the apps you use change their terms or privacy policy, we mark up what changed and tell you in plain
              words whether it is worse or better for you.
            </p>
          </div>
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
          <p className="text-base sm:text-lg text-[#17181C]">
            Across {apps.filter((a) => a.count > 0).length} apps we found{" "}
            <strong className="text-[#C62E24]">{gradeCounts.worse} changes worse for you</strong>,{" "}
            <strong className="text-[#1D55B8]">{gradeCounts.better} better</strong>, {gradeCounts.minor} minor, and{" "}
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
                className={`px-4 py-2.5 rounded-full text-[15px] border transition cursor-pointer ${
                  appFilter === null ? "bg-[#17181C] text-white border-[#17181C]" : "bg-white border-[#E5E3DD] text-[#3F3F46] hover:border-[#C8C5BC]"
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
                    className={`inline-flex items-center gap-2 pl-2 pr-4 py-1.5 rounded-full text-[15px] border transition cursor-pointer ${
                      appFilter === a.id ? "bg-[#F1F2F4] border-[#17181C] text-[#141519]" : "bg-white border-[#E5E3DD] text-[#3F3F46] hover:border-[#C8C5BC]"
                    }`}
                  >
                    <ServiceIcon serviceId={a.id} serviceName={a.name} size="sm" />
                    {a.name}
                    <span className="text-[#6B6E76] num">{a.count}</span>
                    {a.worse > 0 && <span className="w-1.5 h-1.5 rounded-full bg-[#C62E24]" aria-label={`${a.worse} worse`} />}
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
            <div className="lg:col-span-4 h-72 bg-white border border-[#E5E3DD] rounded-md animate-pulse" />
            <div className="lg:col-span-8 h-96 bg-white border border-[#E5E3DD] rounded-md animate-pulse" />
          </div>
        ) : activeTab === "changes" ? (
          <div className="space-y-5">
            {featured && (
              <article className="bg-white rounded-md shadow-[0_1px_0_#D9DCE1,0_12px_32px_-18px_rgba(23,24,28,0.35)] flex flex-wrap">
                <div className="flex-[999_1_520px] min-w-0 px-6 sm:px-12 py-8 sm:py-11 space-y-4">
                  <p className="flex flex-wrap gap-x-2.5 text-sm text-[#5B5E66]">
                    <strong className="text-[#17181C]">{featured.serviceName}</strong>
                    <span>{featured.docType === "terms" ? "Terms of Service" : "Privacy Policy"}</span>
                    <span>changed {featured.effectiveDate}</span>
                  </p>
                  {(featured.grade.keyAddedQuote || featured.grade.keyRemovedQuote) && (
                    <p className="font-serif-display text-lg sm:text-xl leading-[1.7] text-[#2A2C31]">
                      {featured.grade.keyAddedQuote ? (
                        <span className={featured.grade.grade === "worse" ? "ins-mark" : "ins-mark-better"}>
                          {featured.grade.keyAddedQuote}
                        </span>
                      ) : (
                        <del className="decoration-[#C62E24] decoration-2 text-[#5B5E66]">{featured.grade.keyRemovedQuote}</del>
                      )}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    {accountLinksFor(featured.serviceId).settings ? (
                      <a
                        href={accountLinksFor(featured.serviceId).settings!.url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-4 py-3 rounded-lg bg-[#17181C] text-white no-underline font-semibold text-[15px] hover:bg-[#2E3036]"
                      >
                        {accountLinksFor(featured.serviceId).settings!.label}
                      </a>
                    ) : featured.optOut?.detectedUrls?.[0] ? (
                      <a
                        href={featured.optOut.detectedUrls[0]}
                        target="_blank"
                        rel="noreferrer"
                        className="px-4 py-3 rounded-lg bg-[#17181C] text-white no-underline font-semibold text-[15px] hover:bg-[#2E3036]"
                      >
                        Open {featured.serviceName}&rsquo;s opt out page
                      </a>
                    ) : (
                      <a
                        href={featured.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-4 py-3 rounded-lg bg-[#17181C] text-white no-underline font-semibold text-[15px] hover:bg-[#2E3036]"
                      >
                        Read {featured.serviceName}&rsquo;s policy
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAppFilter(null);
                        setGradeFilter("all");
                        setSearchQuery("");
                        setSelectedId(featured.id);
                        document.getElementById("markup")?.scrollIntoView({ behavior: "smooth" });
                      }}
                      className="px-4 py-3 rounded-lg border border-[#C9CCD2] bg-white text-[15px] cursor-pointer hover:border-[#17181C]"
                    >
                      See the full markup
                    </button>
                  </div>
                </div>
                <aside
                  className={`flex-[1_1_300px] px-6 sm:px-10 py-8 sm:py-11 border-t sm:border-t-0 sm:border-l border-dashed flex flex-col justify-center gap-3.5 ${
                    featured.grade.grade === "worse" ? "border-[#E3B7B3] text-[#C62E24]" : "border-[#B9CBEA] text-[#1D55B8]"
                  }`}
                >
                  <span className="self-start text-[13px] font-bold border-2 border-current rounded-md px-2.5 py-1 -rotate-3">
                    {featured.grade.grade === "worse" ? "Worse for you" : "Better for you"}
                  </span>
                  <p className="font-hand text-[30px] leading-[1.15]">
                    {featured.explanation.replace(/\s*Not legal advice\..*$/s, "")}
                  </p>
                  {featured.grade.source === "model_verified" && (
                    <p className="text-[13px] text-[#5B5E66]">Quote checked word for word against the archived page.</p>
                  )}
                </aside>
              </article>
            )}
            <DigestCard refreshKey={allChanges.length} />
            <div id="markup" />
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

            <ol className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-2">
              {[
                ["We watch", "Each night we check the terms and privacy pages of the apps on your list."],
                ["We mark it up", "We lay the new version over the old one and skip edits that change nothing, like dates and links."],
                ["We tell you", "A plain note, a verdict, the exact quote, and a copy saved to your own Box."]
              ].map(([title, body], i) => (
                <li key={title} className="flex gap-3 text-[15px] leading-[1.5]">
                  <span className="font-hand text-3xl text-[#C62E24] leading-none">{i + 1}</span>
                  <span>
                    <strong className="block text-[#141519]">{title}</strong>
                    <span className="text-[#5C5F66]">{body}</span>
                  </span>
                </li>
              ))}
            </ol>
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
                        <span className={overview.latestRun.failures.length > 0 ? "text-[#C62E24] font-semibold" : "text-[#1D55B8] font-semibold"}>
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
