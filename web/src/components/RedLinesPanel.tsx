import React, { useMemo, useState } from "react";
import { AlertCircle, Check, Code2, Info, Plus, Save, SlidersHorizontal, X } from "lucide-react";

interface RedLinesPanelProps {
  initialMarkdown: string;
  onUpdated: () => void;
}

const ALL_TOPICS = [
  { id: "ai_training", label: "AI Training", desc: "Using your content, voice, or files to train models" },
  { id: "arbitration", label: "Arbitration", desc: "Mandatory arbitration & class action waivers" },
  { id: "data_sharing", label: "Data Sharing", desc: "Selling or sharing personal data with third parties" },
  { id: "refunds", label: "Refunds", desc: "Non-refundable terms or removed refund windows" },
  { id: "account_deletion", label: "Account Deletion", desc: "Data retention after you delete your account" },
  { id: "price", label: "Price & Billing", desc: "Price hikes, surcharges, or auto-renewal rules" },
  { id: "tracking", label: "Tracking", desc: "Cross-site tracking, telemetry, or fingerprinting" }
] as const;

type TopicState = "critical" | "normal" | "ignore";

function parseMarkdownToState(md: string) {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  let persona = "Independent builder & creator using 20+ cloud apps daily.";
  const critical = new Set<string>();
  const ignore = new Set<string>();
  const keywords: string[] = [];
  let section: "none" | "critical" | "ignore" | "keywords" = "none";

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const pm = line.match(/^persona\s*:\s*(.+)$/i);
    if (pm) {
      persona = pm[1].trim();
      continue;
    }
    if (/^##\s+critical/i.test(line)) {
      section = "critical";
      continue;
    }
    if (/^##\s+ignore/i.test(line)) {
      section = "ignore";
      continue;
    }
    if (/^##\s+keywords/i.test(line)) {
      section = "keywords";
      continue;
    }
    if (/^##\s+/.test(line)) {
      section = "none";
      continue;
    }
    if (line.startsWith("-") || line.startsWith("*")) {
      const val = line.replace(/^[-*]\s*/, "").trim();
      if (!val) continue;
      if (section === "critical") critical.add(val.toLowerCase());
      else if (section === "ignore") ignore.add(val.toLowerCase());
      else if (section === "keywords" && !keywords.includes(val)) keywords.push(val);
    }
  }

  return { persona, critical, ignore, keywords };
}

function serializeToMarkdown(
  persona: string,
  critical: Set<string>,
  ignore: Set<string>,
  keywords: string[]
): string {
  return [
    "# My Red Lines (Small Print Control Plane)",
    "",
    `Persona: ${persona.trim() || "Personal user"}`,
    "",
    "## CRITICAL",
    ...(critical.size > 0 ? Array.from(critical).map((t) => `- ${t}`) : ["- ai_training"]),
    "",
    "## IGNORE",
    ...(ignore.size > 0 ? Array.from(ignore).map((t) => `- ${t}`) : []),
    "",
    "## KEYWORDS",
    ...keywords.map((k) => `- ${k}`),
    ""
  ].join("\n");
}

export const RedLinesPanel: React.FC<RedLinesPanelProps> = ({ initialMarkdown, onUpdated }) => {
  const initialParsed = useMemo(() => parseMarkdownToState(initialMarkdown), [initialMarkdown]);

  const [persona, setPersona] = useState(initialParsed.persona);
  const [critical, setCritical] = useState<Set<string>>(initialParsed.critical);
  const [ignore, setIgnore] = useState<Set<string>>(initialParsed.ignore);
  const [keywords, setKeywords] = useState<string[]>(initialParsed.keywords);
  const [newKeyword, setNewKeyword] = useState("");
  const [rawMarkdown, setRawMarkdown] = useState(initialMarkdown);
  const [showMarkdown, setShowMarkdown] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saved" | "dirty" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  const syncFromVisual = (
    nextPersona: string,
    nextCritical: Set<string>,
    nextIgnore: Set<string>,
    nextKeywords: string[]
  ) => {
    setRawMarkdown(serializeToMarkdown(nextPersona, nextCritical, nextIgnore, nextKeywords));
    setSaveState("dirty");
  };

  const setTopicPriority = (topicId: string, state: TopicState) => {
    const nextCrit = new Set(critical);
    const nextIgn = new Set(ignore);
    nextCrit.delete(topicId);
    nextIgn.delete(topicId);
    if (state === "critical") nextCrit.add(topicId);
    if (state === "ignore") nextIgn.add(topicId);
    setCritical(nextCrit);
    setIgnore(nextIgn);
    syncFromVisual(persona, nextCrit, nextIgn, keywords);
  };

  const addKeyword = () => {
    const val = newKeyword.trim();
    if (!val || keywords.includes(val)) return;
    const next = [...keywords, val];
    setKeywords(next);
    setNewKeyword("");
    syncFromVisual(persona, critical, ignore, next);
  };

  const removeKeyword = (kw: string) => {
    const next = keywords.filter((k) => k !== kw);
    setKeywords(next);
    syncFromVisual(persona, critical, ignore, next);
  };

  const handleRawMarkdownChange = (val: string) => {
    setRawMarkdown(val);
    const parsed = parseMarkdownToState(val);
    setPersona(parsed.persona);
    setCritical(parsed.critical);
    setIgnore(parsed.ignore);
    setKeywords(parsed.keywords);
    setSaveState("dirty");
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/redlines", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markdown: rawMarkdown })
      });
      if (!res.ok) {
        throw new Error(`Save failed (${res.status})`);
      }
      setSaveState("saved");
      onUpdated();
    } catch (err) {
      setSaveState("error");
      setErrorMsg(err instanceof Error ? err.message : "Could not save to Box.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="max-w-4xl mx-auto space-y-6">
      <div className="bg-white border border-[#E5E3DD] rounded-2xl shadow-[0_1px_2px_rgba(17,19,24,0.04)] p-6 space-y-6">
        {/* Header + Save action */}
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#ECEAE4]">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3730A3]">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Box Control Plane · /SmallPrint/my-red-lines.md
            </div>
            <h2 className="font-serif-display text-2xl sm:text-[28px] font-medium tracking-[-0.02em] text-[#141519]">
              Personal Red Lines
            </h2>
            <p className="text-sm text-[#5C5F66] max-w-2xl">
              Define which policy topics and phrases matter most to you. Saved directly to your Box account and applied automatically on every policy check.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {saveState === "dirty" && (
              <span className="text-xs font-medium text-[#B45309]">Unsaved changes</span>
            )}
            {saveState === "saved" && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D]">
                <Check className="w-3.5 h-3.5" /> Saved to Box
              </span>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium bg-[#3730A3] text-white hover:bg-[#312E81] disabled:opacity-50 transition cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? "Saving…" : "Save Priorities"}
            </button>
          </div>
        </div>

        {/* How priorities affect reviews */}
        <div className="rounded-xl bg-[#EEF2FF]/60 border border-[#C7D2FE] px-4 py-3 text-xs text-[#1E1B4B] flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[#3730A3] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>How priorities work:</strong> Topics marked <strong>Critical</strong> and custom keywords automatically escalate matching unnegated clause additions to <strong>Worse for you</strong> with a Red Line alert. Topics marked <strong>Ignore</strong> are excluded from scoring.
          </p>
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs text-[#991B1B] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {errorMsg}
          </div>
        )}

        {/* Persona */}
        <div className="space-y-1.5">
          <label htmlFor="persona-input" className="text-xs font-semibold uppercase tracking-wider text-[#5C5F66]">
            Your Context / Persona
          </label>
          <input
            id="persona-input"
            type="text"
            value={persona}
            onChange={(e) => {
              setPersona(e.target.value);
              syncFromVisual(e.target.value, critical, ignore, keywords);
            }}
            className="w-full rounded-xl border border-[#D8D5CD] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#141519] focus:bg-white focus:border-[#3730A3]"
          />
        </div>

        {/* Editable Category Priorities */}
        <div className="space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#5C5F66]">
            Topic Priorities
          </div>
          <div className="divide-y divide-[#F0EEE9] border border-[#E5E3DD] rounded-xl overflow-hidden">
            {ALL_TOPICS.map((topic) => {
              const current: TopicState = critical.has(topic.id)
                ? "critical"
                : ignore.has(topic.id)
                  ? "ignore"
                  : "normal";
              return (
                <div
                  key={topic.id}
                  className="px-4 py-3 bg-white flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#141519]">{topic.label}</div>
                    <div className="text-xs text-[#5C5F66]">{topic.desc}</div>
                  </div>
                  <div className="inline-flex rounded-lg border border-[#E5E3DD] bg-[#FAF9F6] p-0.5 text-xs font-medium">
                    {(
                      [
                        ["critical", "Critical"],
                        ["normal", "Normal"],
                        ["ignore", "Ignore"]
                      ] as const
                    ).map(([state, label]) => (
                      <button
                        key={state}
                        type="button"
                        onClick={() => setTopicPriority(topic.id, state)}
                        className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                          current === state
                            ? state === "critical"
                              ? "bg-[#B91C1C] text-white"
                              : state === "ignore"
                                ? "bg-[#5C5F66] text-white"
                                : "bg-[#3730A3] text-white"
                            : "text-[#5C5F66] hover:text-[#141519]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Custom Keyword Tags */}
        <div className="space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#5C5F66]">
            Watched Phrases &amp; Keywords
          </div>
          <div className="flex flex-wrap gap-2">
            {keywords.map((kw) => (
              <span
                key={kw}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-[#EEF2FF] text-[#3730A3] border border-[#C7D2FE]"
              >
                {kw}
                <button
                  type="button"
                  onClick={() => removeKeyword(kw)}
                  aria-label={`Remove keyword ${kw}`}
                  className="hover:text-[#B91C1C] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2 max-w-md">
            <input
              type="text"
              value={newKeyword}
              onChange={(e) => setNewKeyword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addKeyword();
                }
              }}
              placeholder="Add phrase (e.g. biometric data)…"
              className="flex-1 rounded-lg border border-[#D8D5CD] bg-[#FAF9F6] px-3 py-2 text-xs text-[#141519] focus:bg-white focus:border-[#3730A3]"
            />
            <button
              type="button"
              onClick={addKeyword}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-medium border border-[#D8D5CD] bg-white text-[#141519] hover:bg-[#FAF9F6] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
        </div>

        {/* Collapsible Advanced Markdown Editor */}
        <div className="pt-2 border-t border-[#ECEAE4]">
          <button
            type="button"
            onClick={() => setShowMarkdown((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C5F66] hover:text-[#141519] cursor-pointer"
          >
            <Code2 className="w-4 h-4" />
            {showMarkdown ? "Hide Advanced Markdown Editor" : "Open Advanced Markdown Editor (my-red-lines.md)"}
          </button>

          {showMarkdown && (
            <textarea
              value={rawMarkdown}
              onChange={(e) => handleRawMarkdownChange(e.target.value)}
              rows={11}
              className="mt-3 w-full rounded-xl border border-[#D8D5CD] bg-[#FAF9F6] p-4 font-mono-code text-xs leading-relaxed text-[#141519] focus:bg-white focus:border-[#3730A3]"
            />
          )}
        </div>
      </div>
    </section>
  );
};
