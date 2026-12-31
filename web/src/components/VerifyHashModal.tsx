import React, { useEffect, useState } from "react";
import { CheckCircle2, ShieldAlert, X } from "lucide-react";
import type { ChangeRecordUI } from "../types";

interface VerifyHashModalProps {
  change: ChangeRecordUI | null;
  onClose: () => void;
}

async function computeBrowserSha256(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export const VerifyHashModal: React.FC<VerifyHashModalProps> = ({ change, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [browserHash, setBrowserHash] = useState<string>("");
  const [serverHash, setServerHash] = useState<string>("");
  const [error, setError] = useState<string>("");

  useEffect(() => {
    if (!change?.boxSnapshotPath) return;
    let cancelled = false;
    setLoading(true);
    setError("");

    fetch("/api/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        boxPath: change.boxSnapshotPath,
        expectedSha256: change.currentSha256
      })
    })
      .then((r) => r.json())
      .then(async (data: { cleanText?: string; serverSha256?: string; error?: string }) => {
        if (cancelled) return;
        if (data.error || !data.cleanText) {
          setError(data.error ?? "Unable to load stored Box file.");
          return;
        }
        const computed = await computeBrowserSha256(data.cleanText);
        if (!cancelled) {
          setBrowserHash(computed);
          setServerHash(data.serverSha256 ?? "");
        }
      })
      .catch(() => {
        if (!cancelled) setError("Checksum request failed.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [change]);

  if (!change) return null;

  const verified = Boolean(browserHash) && browserHash === change.currentSha256;

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="bg-white border border-stone-200 rounded-2xl max-w-xl w-full p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-stone-900">SHA-256 File Checksum Check</h3>
            <p className="text-xs text-stone-500 font-mono-code mt-0.5">
              {change.serviceName} · {change.boxSnapshotPath}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-5 space-y-3 text-xs font-mono-code">
          {loading ? (
            <p className="text-stone-600">Loading stored copy & computing browser SHA-256…</p>
          ) : error ? (
            <p className="text-red-700">{error}</p>
          ) : (
            <>
              <div className={`p-3.5 rounded-xl border flex items-center gap-2.5 ${verified ? "bg-emerald-50 border-emerald-200 text-emerald-900" : "bg-red-50 border-red-200 text-red-900"}`}>
                {verified ? <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-700" /> : <ShieldAlert className="w-5 h-5 shrink-0 text-red-700" />}
                <span className="font-sans text-sm font-medium">
                  {verified
                    ? "Checksum match: the stored copy matches the SHA-256 recorded when it was fetched. (This checks file integrity only; files are not cryptographically signed.)"
                    : "Checksum mismatch detected."}
                </span>
              </div>

              <div className="bg-[#FAF8F4] border border-stone-200 rounded-lg p-3 space-y-2 break-all">
                <div>
                  <span className="text-stone-500 block">Recorded File SHA-256:</span>
                  <span className="text-stone-900">{change.currentSha256}</span>
                </div>
                <div>
                  <span className="text-stone-500 block">Computed in Browser (crypto.subtle):</span>
                  <span className="text-emerald-800">{browserHash}</span>
                </div>
                <div>
                  <span className="text-stone-500 block">Server Stored SHA-256:</span>
                  <span className="text-stone-700">{serverHash}</span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
