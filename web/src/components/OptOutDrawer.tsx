import React, { useState } from "react";
import { CalendarClock, Check, Copy, ExternalLink, Mail, X } from "lucide-react";
import type { ChangeRecordUI } from "../types";

interface OptOutDrawerProps {
  change: ChangeRecordUI | null;
  onClose: () => void;
}

export const OptOutDrawer: React.FC<OptOutDrawerProps> = ({ change, onClose }) => {
  const [copied, setCopied] = useState(false);

  if (!change?.optOut) return null;
  const { optOut } = change;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(optOut.letterMarkdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-[2px] flex justify-end">
      <div className="bg-white w-full max-w-xl h-full overflow-y-auto p-6 shadow-2xl border-l border-stone-200 flex flex-col">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="text-[11px] font-mono-code uppercase tracking-wider text-red-700 font-semibold">
              Action Required · Saved to Box
            </span>
            <h3 className="text-xl font-semibold text-stone-900 mt-0.5">
              {change.serviceName} Opt-Out Draft
            </h3>
            <p className="text-xs text-stone-500 font-mono-code mt-0.5">
              {optOut.boxPath ?? "/SmallPrint/Action-Required/"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {optOut.deadlineDate && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <CalendarClock className="w-4 h-4 text-amber-700" />
                {optOut.windowDays}-Day Opt-Out Window
              </div>
              <p className="text-sm font-mono-code font-semibold mt-1">
                Deadline: {optOut.deadlineDate}
              </p>
            </div>
          )}

          {optOut.detectedEmails.length > 0 && (
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-700">
                <Mail className="w-4 h-4 text-stone-500" />
                Detected Opt-Out Email
              </div>
              <p className="text-xs font-mono-code text-stone-900 mt-1 break-all">
                {optOut.detectedEmails[0]}
              </p>
            </div>
          )}
        </div>

        {optOut.detectedUrls.length > 0 && (
          <a
            href={optOut.detectedUrls[0]}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-stone-800 underline underline-offset-2"
          >
            Open Official Opt-Out Link ({optOut.detectedUrls[0]}) <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}

        <div className="mt-4 flex-1">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-stone-600">Ready-to-send letter (Markdown)</span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-stone-900 text-white hover:bg-stone-800 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? "Copied!" : "Copy Letter"}
            </button>
          </div>
          <pre className="whitespace-pre-wrap text-xs font-mono-code leading-relaxed bg-[#FAF8F4] border border-stone-200 rounded-xl p-4 text-stone-800">
            {optOut.letterMarkdown}
          </pre>
        </div>
      </div>
    </div>
  );
};
