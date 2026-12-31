import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, Clock, Lock, RefreshCw, ShieldCheck } from "lucide-react";
import { AskAgent } from "./components/AskAgent";
import { DocketSection } from "./components/DocketSection";
import { OptOutDrawer } from "./components/OptOutDrawer";
import { RedlineLens } from "./components/RedlineLens";
import { RedLinesPanel } from "./components/RedLinesPanel";
import { VerifyHashModal } from "./components/VerifyHashModal";
import type { ChangeRecordUI, OverviewUI } from "./types";

export const App: React.FC = () => {
  const [gradeFilter, setGradeFilter] = useState<string>("all");
  const [overview, setOverview] = useState<OverviewUI | null>(null);
  const [allChanges, setAllChanges] = useState<ChangeRecordUI[]>([]);
  const [filteredChanges, setFilteredChanges] = useState<ChangeRecordUI[]>([]);
  const [heroServiceId, setHeroServiceId] = useState<string>("");
  const [selectedDocketId, setSelectedDocketId] = useState<string | null>(null);
  const [verifyTarget, setVerifyTarget] = useState<ChangeRecordUI | null>(null);
  const [optOutTarget, setOptOutTarget] = useState<ChangeRecordUI | null>(null);
  const [syncing, setSyncing] = useState(false);

  const loadData = useCallback(async () => {
    const [ovRes, allRes, filtRes] = await Promise.all([
      fetch("/api/overview"),
      fetch("/api/changes?grade=all"),
      fetch(`/api/changes?grade=${encodeURIComponent(gradeFilter)}`)
    ]);
    const ov = (await ovRes.json()) as OverviewUI;
    const allData = (await allRes.json()) as { changes: ChangeRecordUI[] };
    const filtData = (await filtRes.json()) as { changes: ChangeRecordUI[] };

    setOverview(ov);
    setAllChanges(allData.changes);
    setFilteredChanges(filtData.changes);

    if (!heroServiceId && allData.changes.length > 0) {
      // Prefer a WORSE change first if present, otherwise the most recent real change
      const worst = allData.changes.find((c) => c.grade.grade === "worse") ?? allData.changes[0];
      setHeroServiceId(worst.serviceId);
    }
    if (!selectedDocketId && filtData.changes.length > 0) {
      setSelectedDocketId(filtData.changes[0].id);
    }
  }, [gradeFilter, heroServiceId, selectedDocketId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSyncOta = async () => {
    setSyncing(true);
    try {
      await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "ota_history" })
      });
      await loadData();
    } finally {
      setSyncing(false);
    }
  };

  // Unique real services available in stored changes for the hero switcher
  const heroServices = Array.from(
    new Map(allChanges.map((c) => [c.serviceId, c.serviceName])).entries()
  );

  const heroChange =
    allChanges.find((c) => c.serviceId === heroServiceId && c.grade.grade === "worse") ??
    allChanges.find((c) => c.serviceId === heroServiceId) ??
    allChanges[0] ??
    null;

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#12161F]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#D8DDE6]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <a href="#" className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#12161F] text-white flex items-center justify-center font-serif-display text-lg leading-none">
              §
            </span>
            <span className="font-serif-display text-[22px] font-semibold tracking-[-0.02em] text-[#12161F]">
              Small Print
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#556070]">
            <a href="#changes" className="hover:text-[#12161F] transition">Changes</a>
            <a href="#ask" className="hover:text-[#12161F] transition">Ask</a>
            <a href="#redlines" className="hover:text-[#12161F] transition">Red Lines</a>
            <a href="#how-it-runs" className="hover:text-[#12161F] transition">How it runs</a>
          </nav>

          <button
            type="button"
            onClick={handleSyncOta}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-[#12161F] text-white hover:bg-[#1e2433] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing…" : "Sync OTA"}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {/* Asymmetric Hero */}
        <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-10 pb-14 sm:pt-14 sm:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5 space-y-6">
              <h1 className="font-serif-display text-[40px] sm:text-[50px] font-medium leading-[1.06] tracking-[-0.028em] text-[#12161F]">
                Know the exact line that changed before you click agree.
              </h1>

              <p className="text-[15.5px] leading-[1.6] text-[#556070] max-w-[44ch]">
                Small Print watches public Terms &amp; Privacy Policies on an isolated Fly.io Sprite and
                archives every fetched copy in your Box. Every detected change links directly to its
                verified Open Terms Archive commit.
              </p>

              {/* Segmented real service switcher */}
              {heroServices.length > 0 && (
                <div className="inline-flex rounded-lg border border-[#D8DDE6] bg-white p-1">
                  {heroServices.slice(0, 4).map(([id, name]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setHeroServiceId(id)}
                      className={`px-4 py-1.5 rounded-md text-sm font-medium transition cursor-pointer ${
                        (heroChange?.serviceId ?? "") === id
                          ? "bg-[#12161F] text-white"
                          : "text-[#556070] hover:text-[#12161F]"
                      }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#changes"
                  className="inline-flex items-center px-5 py-2.5 rounded-lg text-sm font-medium bg-[#12161F] text-white hover:bg-[#1e2433] transition"
                >
                  Inspect all changes
                </a>
                <a
                  href="#ask"
                  className="inline-flex items-center px-5 py-2.5 rounded-lg text-sm font-medium border border-[#D8DDE6] bg-white text-[#12161F] hover:bg-[#FAFBFD] transition"
                >
                  Ask stored policies
                </a>
              </div>
            </div>

            <div className="lg:col-span-7">
              <RedlineLens
                change={heroChange}
                onVerify={setVerifyTarget}
                onSync={handleSyncOta}
                syncing={syncing}
              />
            </div>
          </div>
        </section>

        {/* Policy Change Docket */}
        <div className="max-w-6xl mx-auto px-5 sm:px-8 pb-16 space-y-16">
          <DocketSection
            changes={filteredChanges}
            selectedId={selectedDocketId}
            onSelect={setSelectedDocketId}
            gradeFilter={gradeFilter}
            onFilterChange={setGradeFilter}
            storedServicesCount={overview?.storedServicesCount ?? 0}
            configuredServicesCount={overview?.configuredServicesCount ?? 0}
            failuresCount={overview?.latestRun?.failures.length ?? 0}
            rawKeysCount={overview?.envAudit.leakedSecretNames.length ?? 0}
            uncoveredServices={overview?.uncoveredOtaServices ?? []}
            onVerify={setVerifyTarget}
            onOpenOptOut={setOptOutTarget}
          />

          {/* Ask Your Stored Policies */}
          <div id="ask" className="scroll-mt-24">
            <AskAgent />
          </div>

          {/* Box Control Plane + Last Run Telemetry & Connector Audit */}
          <section id="redlines" className="scroll-mt-24 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7">
              {overview && (
                <RedLinesPanel
                  initialMarkdown={overview.redLines.rawMarkdown}
                  onUpdated={loadData}
                />
              )}
            </div>

            <div className="lg:col-span-5 space-y-6">
              {/* Last Run Telemetry */}
              <div className="bg-white border border-[#D8DDE6] rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#12161F]">
                    <Clock className="w-4 h-4 text-[#556070]" />
                    Last Scheduled / Sync Run
                  </div>
                  {overview?.latestRun && (
                    <span className="text-[11px] font-mono-code px-2 py-0.5 rounded bg-[#F7F8FA] border border-[#E5E9F0] text-[#556070]">
                      {overview.latestRun.triggerSource}
                    </span>
                  )}
                </div>

                {overview?.latestRun ? (
                  <div className="space-y-2.5 text-xs">
                    <div className="grid grid-cols-2 gap-2 font-mono-code bg-[#FAFBFD] border border-[#E5E9F0] rounded-lg p-3 num">
                      <div>
                        <span className="text-[#556070] block">Started</span>
                        <span className="text-[#12161F]">{overview.latestRun.startedAt.replace("T", " ").slice(0, 19)}Z</span>
                      </div>
                      <div>
                        <span className="text-[#556070] block">Mode</span>
                        <span className="text-[#12161F]">{overview.latestRun.mode}</span>
                      </div>
                      <div>
                        <span className="text-[#556070] block">Checked / Changes</span>
                        <span className="text-[#12161F]">{overview.latestRun.servicesChecked} / {overview.latestRun.changesDetected}</span>
                      </div>
                      <div>
                        <span className="text-[#556070] block">Box Uploads / Failures</span>
                        <span className={overview.latestRun.failures.length > 0 ? "text-[#B42318] font-semibold" : "text-[#067647] font-semibold"}>
                          {overview.latestRun.boxUploads} / {overview.latestRun.failures.length}
                        </span>
                      </div>
                    </div>

                    {overview.latestRun.failures.length > 0 && (
                      <div className="rounded-lg bg-[#FEF3F2] border border-[#FECDCA] p-3 text-[#912018] space-y-1">
                        <div className="inline-flex items-center gap-1 font-semibold">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Fetch failures are never treated as &ldquo;no change&rdquo;:
                        </div>
                        <ul className="list-disc pl-4 font-mono-code text-[11px]">
                          {overview.latestRun.failures.slice(0, 4).map((f, i) => (
                            <li key={i}>{f.serviceName} ({f.docType}): {f.reason}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[#556070]">No run logged yet.</p>
                )}
              </div>

              {/* Connector Isolation Audit */}
              {overview && (
                <div className="bg-white border border-[#D8DDE6] rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#12161F]">
                      <Lock className="w-4 h-4 text-[#067647]" />
                      Connector Isolation Audit
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-[#ECFDF3] text-[#067647] border border-[#ABEFC6]">
                      <ShieldCheck className="w-3 h-3" />
                      {overview.envAudit.leakedSecretNames.length} raw keys
                    </span>
                  </div>
                  <p className="text-xs text-[#556070] leading-relaxed">
                    {overview.envAudit.note}
                  </p>
                  <div className="text-[11px] font-mono-code bg-[#FAFBFD] border border-[#E5E9F0] rounded-lg p-3 text-[#12161F] space-y-1">
                    <div>Storage: {overview.storageMode}</div>
                    <div>
                      Gateways:{" "}
                      {overview.envAudit.connectorUrlsConfigured.length > 0
                        ? overview.envAudit.connectorUrlsConfigured.join(", ")
                        : "Local dev mode"}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Dark Slate Architecture & Honest Limits Band */}
        <section id="how-it-runs" className="scroll-mt-16 bg-[#0F172A] text-[#E2E8F0] border-t border-[#1E293B]">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14 space-y-8">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-serif-display text-3xl font-medium text-white tracking-[-0.02em]">
                What it runs on, and what it does not claim.
              </h2>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Built for Fly.io Hack-mas 2026 on a single hardware-isolated Sprite that sleeps when idle and wakes on a nightly schedule.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  title: "Fly.io Sprite",
                  body: "Sleeps at zero compute when idle. Native scheduled automation wakes it at 02:00 UTC daily, runs the watch, logs failures, and sleeps again."
                },
                {
                  title: "Box Connector",
                  body: "Archives fetched copies, diffs, weekly digests, and my-red-lines.md in your Box account while OAuth credentials stay off the Sprite."
                },
                {
                  title: "Open Terms Archive",
                  body: "Reads real versioned Markdown commits from pga-versions and contrib-versions. Every displayed quote is checked verbatim against both commits."
                },
                {
                  title: "Deterministic Grader",
                  body: "Plain negation-aware TypeScript rules grade WORSE or BETTER only on clear matches; everything else is marked NEEDS REVIEW."
                }
              ].map((item) => (
                <div key={item.title} className="rounded-xl border border-[#263248] bg-[#162033]/60 p-5 space-y-2">
                  <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">{item.body}</p>
                </div>
              ))}
            </div>

            <div className="pt-6 border-t border-[#1E293B] flex flex-wrap items-center justify-between gap-4 text-xs text-[#94A3B8]">
              <p className="max-w-3xl leading-relaxed">
                <strong className="text-[#E2E8F0]">Honest limits:</strong> Not legal advice. SHA-256 hashes verify that your stored copy matches what was fetched; files are not cryptographically signed and do not constitute legal proof of what a website displayed.
              </p>
              <span className="font-mono-code text-[11px] text-[#64748B]">
                Small Print · Fly.io Hack-mas 2026
              </span>
            </div>
          </div>
        </section>
      </main>

      <VerifyHashModal change={verifyTarget} onClose={() => setVerifyTarget(null)} />
      <OptOutDrawer change={optOutTarget} onClose={() => setOptOutTarget(null)} />
    </div>
  );
};
