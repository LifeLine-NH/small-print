import React, { useCallback, useEffect, useState } from "react";
import { Archive, RefreshCw, Shield, Sparkles } from "lucide-react";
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
  const [replaying, setReplaying] = useState(false);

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

  const handleRunReplay = async () => {
    setReplaying(true);
    try {
      await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "replay" })
      });
      await loadData();
    } finally {
      setReplaying(false);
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
                Personal policy watchdog on Fly.io Sprites + Box evidence locker
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {overview && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-mono-code px-2.5 py-1 rounded-full bg-stone-100 text-stone-700 border border-stone-200">
                <Archive className="w-3.5 h-3.5" />
                {overview.storageMode === "box_connector" ? "Box Connector Live" : "Local Box Mirror"}
              </span>
            )}
            <button
              type="button"
              onClick={handleRunReplay}
              disabled={replaying}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${replaying ? "animate-spin" : ""}`} />
              {replaying ? "Replaying…" : "Replay 6m History"}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 flex-1 space-y-6">
        {overview && (
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white border border-stone-200 rounded-xl p-4">
              <div className="text-xs text-stone-500">Watched Services</div>
              <div className="text-2xl font-semibold text-stone-900 mt-1">{overview.watchedServicesCount}</div>
            </div>
            <div className="bg-white border border-red-200 rounded-xl p-4">
              <div className="text-xs text-red-700 font-medium">Graded Worse</div>
              <div className="text-2xl font-semibold text-red-800 mt-1">{overview.worseCount}</div>
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-4">
              <div className="text-xs text-stone-500">Opt-Out Letters in Box</div>
              <div className="text-2xl font-semibold text-stone-900 mt-1">{overview.optOutLettersCount}</div>
            </div>
            <div className="bg-white border border-emerald-200 rounded-xl p-4">
              <div className="text-xs text-emerald-800 font-medium">Sprite Raw Keys</div>
              <div className="text-2xl font-semibold text-emerald-900 mt-1">
                {overview.envAudit.leakedSecretNames.length}
              </div>
            </div>
          </section>
        )}

        <nav className="flex flex-wrap gap-1.5 border-b border-stone-200 pb-3">
          {(
            [
              ["receipts", "Policy Receipts"],
              ["ask", "Ask Small Print"],
              ["security", "Connector Security Proof"],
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
                {["all", "worse", "better", "wording_only"].map((g) => (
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
                Not legal advice · Every card links to exact source + SHA-256 Box record
              </span>
            </div>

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
          </section>
        )}

        {tab === "ask" && <AskAgent />}
        {tab === "security" && <SecurityProof />}
        {tab === "redlines" && overview && (
          <RedLinesPanel initialMarkdown={overview.redLines.rawMarkdown} onUpdated={loadData} />
        )}
        {tab === "digest" && overview?.latestDigest && (
          <section className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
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
          </section>
        )}
      </main>

      <footer className="border-t border-stone-200 bg-white py-4 px-4 text-center text-xs text-stone-500">
        <span className="inline-flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5" />
          Small Print · Built for Fly.io Hack-mas 2026 · Runs on a Fly Sprite with Box & OpenRouter Connectors
          <Sparkles className="w-3.5 h-3.5" />
        </span>
      </footer>

      <VerifyHashModal change={verifyTarget} onClose={() => setVerifyTarget(null)} />
      <OptOutDrawer change={optOutTarget} onClose={() => setOptOutTarget(null)} />
    </div>
  );
};
