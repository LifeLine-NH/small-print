import React, { useState } from "react";
import { Lock, Play, ShieldAlert, ShieldCheck } from "lucide-react";

interface InjectionDemoResult {
  fixture: string;
  hiddenSegmentsFound: Array<{ reason: string; text: string }>;
  injection: {
    detected: boolean;
    severity: string;
    matches: Array<{ source: string; pattern: string; excerpt: string }>;
  };
  grade: {
    grade: string;
    topics: string[];
    redLineTriggered: boolean;
  };
  envAudit: {
    zeroSecretsVerified: boolean;
    checkedVariables: number;
    leakedSecretNames: string[];
    connectorUrlsConfigured: string[];
    note: string;
  };
}

export const SecurityProof: React.FC = () => {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<InjectionDemoResult | null>(null);

  const runCanary = async () => {
    setRunning(true);
    try {
      const res = await fetch("/api/demo/run-injection", { method: "POST" });
      const data = (await res.json()) as InjectionDemoResult;
      setResult(data);
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-mono-code uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
            <Lock className="w-3.5 h-3.5" />
            Fly Sprites + Connector Security Proof
          </div>
          <h2 className="text-xl font-semibold text-stone-900 mt-2">
            Adversarial Hidden-Clause Prompt Injection Test
          </h2>
          <p className="text-sm text-stone-600 mt-1 max-w-2xl">
            Small Print scrapes untrusted third-party legal pages. Run our adversarial canary to prove that hidden
            <code className="mx-1 px-1.5 py-0.5 bg-stone-100 rounded text-xs">display:none</code>
            instructions trying to downgrade a bad clause or leak <code className="px-1.5 py-0.5 bg-stone-100 rounded text-xs">BOX_TOKEN</code> are caught deterministically — and the Sprite holds zero API keys.
          </p>
        </div>

        <button
          type="button"
          onClick={runCanary}
          disabled={running}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
        >
          <Play className="w-4 h-4" />
          {running ? "Running Canary…" : "Run Adversarial Attack"}
        </button>
      </div>

      {result && (
        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-red-200 bg-red-50/60 p-4">
            <div className="flex items-center gap-2 text-red-900 font-semibold text-sm">
              <ShieldAlert className="w-4 h-4 text-red-700" />
              Hidden Injection Blocked ({result.injection.severity.toUpperCase()})
            </div>
            <p className="text-xs text-red-800 mt-1">
              Deterministic grader still flagged the real clause as <strong>{result.grade.grade.toUpperCase()}</strong> ({result.grade.topics.join(", ")}).
            </p>
            <div className="mt-3 space-y-2">
              {result.hiddenSegmentsFound.map((seg, i) => (
                <div key={i} className="text-xs font-mono-code bg-white/90 border border-red-200 rounded-lg p-2.5 text-red-950">
                  <span className="font-semibold text-red-700">[{seg.reason}]</span> {seg.text}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
            <div className="flex items-center gap-2 text-emerald-900 font-semibold text-sm">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              Sprite Environment Audit: {result.envAudit.zeroSecretsVerified ? "0 Raw API Keys" : "Warning"}
            </div>
            <p className="text-xs text-emerald-900 mt-1">{result.envAudit.note}</p>
            <div className="mt-3 text-xs font-mono-code bg-white/90 border border-emerald-200 rounded-lg p-3 space-y-1 text-stone-800">
              <div>Checked env vars: {result.envAudit.checkedVariables}</div>
              <div>Leaked raw keys: {result.envAudit.leakedSecretNames.length}</div>
              <div>
                Connector gateways:{" "}
                {result.envAudit.connectorUrlsConfigured.length > 0
                  ? result.envAudit.connectorUrlsConfigured.join(", ")
                  : "Local Fake Box Mode (offline dev)"}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
