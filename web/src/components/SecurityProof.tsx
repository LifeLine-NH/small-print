import React, { useEffect, useState } from "react";
import { Lock, ShieldCheck } from "lucide-react";

interface SecurityAuditResult {
  envAudit: {
    zeroSecretsVerified: boolean;
    checkedVariables: number;
    leakedSecretNames: string[];
    connectorUrlsConfigured: string[];
    note: string;
  };
  injectionAlerts: Array<{
    serviceName: string;
    docType: string;
    effectiveDate: string;
    severity: string;
    matches: Array<{ source: string; pattern: string; excerpt: string }>;
  }>;
}

export const SecurityProof: React.FC = () => {
  const [result, setResult] = useState<SecurityAuditResult | null>(null);

  useEffect(() => {
    fetch("/api/security-audit")
      .then((r) => r.json())
      .then((data: SecurityAuditResult) => setResult(data))
      .catch(() => undefined);
  }, []);

  return (
    <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 space-y-4">
      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-mono-code uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
          <Lock className="w-3.5 h-3.5" />
          Fly Sprites + Connector Isolation Audit
        </div>
        <h2 className="text-xl font-semibold text-stone-900 mt-2">
          Runtime Environment & Prompt-Injection Scan Status
        </h2>
        <p className="text-sm text-stone-600 mt-1 max-w-2xl">
          Small Print fetches untrusted third-party policy pages. All Box, Pinecone, GitHub, and OpenRouter
          credentials stay inside Fly Sprites Connectors rather than this Sprite&apos;s environment variables.
          Adversarial injection fixtures live strictly in <code className="px-1 py-0.5 bg-stone-100 rounded text-xs">tests/fixtures/</code> and are never loaded in production.
        </p>
      </div>

      {result && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                  : "None configured"}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-[#FAF8F4] p-4">
            <div className="font-semibold text-sm text-stone-900">
              Prompt-Injection Scan Alerts (Stored Policies)
            </div>
            {result.injectionAlerts.length === 0 ? (
              <p className="text-xs text-stone-600 mt-2">
                0 suspicious or hidden-DOM prompt-injection patterns detected across currently stored policy versions.
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {result.injectionAlerts.map((a, i) => (
                  <div key={i} className="text-xs font-mono-code bg-white border border-red-200 rounded p-2 text-red-900">
                    {a.serviceName} ({a.docType}, {a.effectiveDate}) — {a.severity}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
