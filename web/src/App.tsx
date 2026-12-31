import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, Archive, Clock, RefreshCw, Shield } from "lucide-react";
import { AskAgent } from "./components/AskAgent";
import { OptOutDrawer } from "./components/OptOutDrawer";
import { ReceiptCard } from "./components/ReceiptCard";
import { RedLinesPanel } from "./components/RedLinesPanel";
import { SecurityProof } from "./components/SecurityProof";
import { VerifyHashModal } from "./components/VerifyHashModal";
import type { ChangeRecordUI, OverviewUI } from "./types";

type Tab = "receipts" | "ask" | "security" | "redlines" | "digest";

export const App: React.FC = () => {
  const [tab, setTab] = useState<Tab>("receipts");
  const [gradeFilter, setGradeFilter] = useState<string>("all");
  const [overview, setOverview] = useState<OverviewUI | null>(null);
  const [changes, setChanges] = useState<ChangeRecordUI[]>([]);
  const [verifyTarget, setVerifyTarget] = useState<ChangeRecordUI | null>(null);
  const [optOutTarget, setOptOutTarget] = useState<ChangeRecordUI | null>(null);
  const [syncing, setSyncing] = useState(false);

  const loadData = useCallback(async () => {
    const [ovRes, chRes] = await Promise.all([
      fetch("/api/overview"),
      fetch(`/api/changes?grade=${encodeURIComponent(gradeFilter)}`)
    ]);
    setOverview((await ovRes.json()) as OverviewUI);
    const chData = (await chRes.json()) as { changes: ChangeRecordUI[] };
    setChanges(chData.changes);
  }, [gradeFilter]);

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

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-stone-200 bg-white/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-stone-900 text-[#FAF8F4] flex items-center justify-center font-serif-display text-xl">
              §
            </div>
            <div>
              <h1 className="font-serif-display text-2xl sm:text-3xl leading-none text-stone-950">
                Small Print
              </h1>
              <p className="text-xs text-stone-500 mt-0.5">
                Personal policy watcher on Fly.io Sprites + Box connector
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {overview && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-mono-code px-2.5 py-1 rounded-full bg-stone-100 text-stone-700 border border-stone-200">
                <Archive className="w-3.5 h-3.5" />
                {overview.storageMode === "box_connector" ? "Box Connector Live" : "Local Store"}
              </span>
            )}
            <button
              type="button"
              onClick={handleSyncOta}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Fetching OTA…" : "Sync Real OTA History"}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 flex-1 space-y-6">
        {overview && (
          <>
            <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <div className="text-xs text-stone-500">Services Stored</div>
                <div className="text-2xl font-semibold text-stone-900 mt-1">
                  {overview.storedServicesCount}
                  <span className="text-xs font-normal text-stone-400 ml-1">
                    / {overview.configuredServicesCount} configured
                  </span>
                </div>
              </div>
              <div className="bg-white border border-red-200 rounded-xl p-4">
                <div className="text-xs text-red-700 font-medium">Graded Worse</div>
                <div className="text-2xl font-semibold text-red-800 mt-1">{overview.worseCount}</div>
              </div>
              <div className="bg-white border border-amber-200 rounded-xl p-4">
                <div className="text-xs text-amber-800 font-medium">Needs Review</div>
                <div className="text-2xl font-semibold text-amber-900 mt-1">{overview.needsReviewCount}</div>
              </div>
              <div className="bg-white border border-emerald-200 rounded-xl p-4">
                <div className="text-xs text-emerald-800 font-medium">Sprite Raw Keys</div>
                <div className="text-2xl font-semibold text-emerald-900 mt-1">
                  {overview.envAudit.leakedSecretNames.length}
                </div>
              </div>
            </section>

            {/* Last Run Status Banner */}
            <section className="bg-white border border-stone-200 rounded-xl p-4 text-xs">
              {overview.latestRun ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 font-medium text-stone-800">
                      <Clock className="w-3.5 h-3.5 text-stone-500" />
                      Last Run: <span className="font-mono-code">{overview.latestRun.startedAt}</span>
                      <span className="px-2 py-0.5 rounded bg-stone-100 font-mono-code text-stone-600">
                        trigger: {overview.latestRun.triggerSource}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-stone-100 font-mono-code text-stone-600">
                        mode: {overview.latestRun.mode}
                      </span>
                    </div>
                    <div className="font-mono-code text-stone-600">
                      checked: {overview.latestRun.servicesChecked} services · changes: {overview.latestRun.changesDetected} · Box uploads: {overview.latestRun.boxUploads} ·{" "}
                      <span className={overview.latestRun.failures.length > 0 ? "text-red-700 font-semibold" : "text-emerald-700"}>
                        failures: {overview.latestRun.failures.length}
                      </span>
                    </div>
                  </div>
                  {overview.latestRun.failures.length > 0 && (
                    <div className="rounded-lg bg-red-50 border border-red-200 p-2.5 text-red-900 space-y-1">
                      <div className="inline-flex items-center gap-1 font-semibold">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Failed fetches are never counted as &ldquo;no change&rdquo;:
                      </div>
                      <ul className="list-disc pl-5 font-mono-code text-[11px]">
                        {overview.latestRun.failures.slice(0, 5).map((f, idx) => (
                          <li key={idx}>
                            {f.serviceName} ({f.docType}): {f.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-stone-500">
                  No watch or Open Terms Archive sync run recorded yet. Click <strong>Sync Real OTA History</strong> to fetch verified changes.
                </div>
              )}
            </section>
          </>
        )}

        <nav className="flex flex-wrap gap-1.5 border-b border-stone-200 pb-3">
          {(
            [
              ["receipts", "Policy Changes"],
              ["ask", "Ask Small Print"],
              ["security", "Connector Audit"],
              ["redlines", "Box Red Lines"],
              ["digest", "Weekly Digest"]
            ] as Array<[Tab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition cursor-pointer ${
                tab === id
                  ? "bg-stone-900 text-white"
                  : "text-stone-600 hover:bg-stone-200/70"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {tab === "receipts" && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {["all", "worse", "better", "needs_review"].map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGradeFilter(g)}
                    className={`px-3 py-1 rounded-full text-xs font-medium border cursor-pointer ${
                      gradeFilter === g
                        ? "bg-stone-900 text-white border-stone-900"
                        : "bg-white text-stone-700 border-stone-200 hover:bg-stone-50"
                    }`}
                  >
                    {g === "all" ? "All Changes" : g.replace("_", " ").toUpperCase()}
                  </button>
                ))}
              </div>
              <span className="text-xs text-stone-500">
                Not legal advice · Quotes verified verbatim against fetched Open Terms Archive commits
              </span>
            </div>

            {changes.length === 0 ? (
              <div className="bg-white border border-dashed border-stone-300 rounded-2xl p-8 text-center space-y-2">
                <p className="text-sm font-medium text-stone-800">No verified policy changes stored yet.</p>
                <p className="text-xs text-stone-500 max-w-md mx-auto">
                  Small Print never displays synthetic or placeholder policy changes. Click{" "}
                  <strong>Sync Real OTA History</strong> above to fetch real commits from Open Terms Archive.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {changes.map((ch) => (
                  <ReceiptCard
                    key={ch.id}
                    change={ch}
                    onVerify={setVerifyTarget}
                    onOpenOptOut={setOptOutTarget}
                  />
                ))}
              </div>
            )}

            {overview && overview.uncoveredOtaServices.length > 0 && (
              <div className="text-xs text-stone-500 bg-stone-100/80 border border-stone-200 rounded-xl p-3">
                <strong>Not covered in Open Terms Archive public repos ({overview.uncoveredOtaServices.length}):</strong>{" "}
                {overview.uncoveredOtaServices.join(", ")}. These rely on direct nightly fetches and are only counted once a version is stored.
              </div>
            )}
          </section>
        )}

        {tab === "ask" && <AskAgent />}
        {tab === "security" && <SecurityProof />}
        {tab === "redlines" && overview && (
          <RedLinesPanel initialMarkdown={overview.redLines.rawMarkdown} onUpdated={loadData} />
        )}
        {tab === "digest" && (
          <section className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            {overview?.latestDigest ? (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-semibold text-stone-900">
                    Weekly Digest ({overview.latestDigest.weekId})
                  </h2>
                  <span className="text-xs font-mono-code text-stone-500">
                    {overview.latestDigest.boxPath}
                  </span>
                </div>
                <pre className="whitespace-pre-wrap text-xs sm:text-sm font-mono-code leading-relaxed bg-[#FAF8F4] border border-stone-200 rounded-xl p-4 text-stone-800">
                  {overview.latestDigest.markdown}
                </pre>
              </>
            ) : (
              <p className="text-sm text-stone-500">No weekly digest generated yet.</p>
            )}
          </section>
        )}
      </main>

      <footer className="border-t border-stone-200 bg-white py-4 px-4 text-center text-xs text-stone-500">
        <span className="inline-flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5" />
          Small Print · Fly.io Sprite + Box Connector · Not legal advice
        </span>
      </footer>

      <VerifyHashModal change={verifyTarget} onClose={() => setVerifyTarget(null)} />
      <OptOutDrawer change={optOutTarget} onClose={() => setOptOutTarget(null)} />
    </div>
  );
};
