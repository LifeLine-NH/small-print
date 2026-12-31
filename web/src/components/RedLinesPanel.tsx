import React, { useState } from "react";
import { Check, Save, SlidersHorizontal } from "lucide-react";

interface RedLinesPanelProps {
  initialMarkdown: string;
  onUpdated: () => void;
}

export const RedLinesPanel: React.FC<RedLinesPanelProps> = ({ initialMarkdown, onUpdated }) => {
  const [markdown, setMarkdown] = useState(initialMarkdown);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/redlines", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markdown })
      });
      if (res.ok) {
        setSaved(true);
        onUpdated();
        setTimeout(() => setSaved(false), 1800);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-white border border-[#D8DDE6] rounded-xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-mono-code text-[#556070]">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Box Control Plane · /SmallPrint/my-red-lines.md
          </div>
          <h2 className="font-serif-display text-2xl font-medium text-[#12161F] mt-1 tracking-[-0.02em]">Personal Red Lines</h2>
          <p className="text-sm text-[#556070] mt-0.5">
            Edit your priorities in Markdown. Small Print reads this file from Box on every run and escalates matching clauses.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#12161F] text-white hover:bg-[#1e2433] disabled:opacity-50 cursor-pointer"
        >
          {saved ? <Check className="w-3.5 h-3.5 text-[#8FD3B6]" /> : <Save className="w-3.5 h-3.5" />}
          {saved ? "Saved to Box" : saving ? "Saving…" : "Save to Box"}
        </button>
      </div>

      <textarea
        value={markdown}
        onChange={(e) => setMarkdown(e.target.value)}
        rows={11}
        className="mt-4 w-full rounded-lg border border-[#D8DDE6] bg-[#FAFBFD] p-4 font-mono-code text-xs leading-relaxed text-[#12161F] focus:outline-none"
      />
    </section>
  );
};
