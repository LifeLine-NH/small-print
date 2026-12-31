import React from "react";
import { diffWords } from "diff";

interface WordDiffProps {
  removed: string[];
  added: string[];
}

/**
 * Renders removed and added policy lines with word-level inline highlighting
 * so users immediately spot the exact words that changed inside long clauses.
 */
export const WordDiff: React.FC<WordDiffProps> = ({ removed, added }) => {
  const oldText = removed.join("\n").trim();
  const newText = added.join("\n").trim();

  if (!oldText && !newText) return null;

  const parts = diffWords(oldText, newText);

  return (
    <div className="rounded-xl border border-[#E5E3DD] bg-[#FAF9F6] overflow-hidden divide-y divide-[#ECEAE4] text-[13px] leading-[1.65]">
      {oldText && (
        <div className="bg-[#FEF2F2]/75 px-4 py-3 text-[#7F1D1D] break-words">
          <div className="flex items-start gap-2.5">
            <span className="font-mono-code text-xs font-semibold text-[#B91C1C] select-none mt-0.5 shrink-0">
              −
            </span>
            <div className="font-mono-code text-[12.5px] whitespace-pre-wrap">
              {parts.map((part, idx) => {
                if (part.added) return null;
                if (part.removed) {
                  return (
                    <mark
                      key={idx}
                      className="bg-[#FECACA] text-[#7F1D1D] rounded px-0.5 line-through decoration-[#B91C1C]/70"
                    >
                      {part.value}
                    </mark>
                  );
                }
                return (
                  <span key={idx} className="text-[#7F1D1D]/75">
                    {part.value}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {newText && (
        <div className="bg-[#F0FDF4]/80 px-4 py-3 text-[#14532D] break-words">
          <div className="flex items-start gap-2.5">
            <span className="font-mono-code text-xs font-semibold text-[#15803D] select-none mt-0.5 shrink-0">
              +
            </span>
            <div className="font-mono-code text-[12.5px] whitespace-pre-wrap">
              {parts.map((part, idx) => {
                if (part.removed) return null;
                if (part.added) {
                  return (
                    <mark
                      key={idx}
                      className="bg-[#BBF7D0] text-[#14532D] font-medium rounded px-0.5"
                    >
                      {part.value}
                    </mark>
                  );
                }
                return (
                  <span key={idx} className="text-[#14532D]/80">
                    {part.value}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
