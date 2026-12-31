import React, { useMemo, useState } from "react";
import { AlertCircle, Check, Plus, X } from "lucide-react";

interface RedLinesPanelProps {
  initialMarkdown: string;
  onUpdated: () => void;
}

const ALL_TOPICS = [
  { id: "ai_training", label: "They train AI on my stuff", desc: "Your posts, files, voice or code used to train AI" },
  { id: "arbitration", label: "I lose the right to go to court", desc: "Forced arbitration or no class actions" },
  { id: "data_sharing", label: "They share or sell my data", desc: "Personal data passed to other companies" },
  { id: "refunds", label: "Refunds get harder", desc: "Shorter refund windows or no refunds" },
  { id: "account_deletion", label: "They keep my data after I leave", desc: "Data kept after you delete your account" },
  { id: "price", label: "Prices or renewals change", desc: "Price rises, new fees or auto renewal rules" },
  { id: "tracking", label: "They track me more", desc: "Tracking across sites, telemetry or fingerprinting" }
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

  const [persona] = useState(initialParsed.persona);
  const [critical, setCritical] = useState<Set<string>>(initialParsed.critical);
  const [ignore] = useState<Set<string>>(initialParsed.ignore);
  const [keywords, setKeywords] = useState<string[]>(initialParsed.keywords);
  const [newKeyword, setNewKeyword] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  const save = async (nextCritical: Set<string>, nextKeywords: string[]) => {
    setSaveState("saving");
    setErrorMsg("");
    try {
      const res = await fetch("/api/redlines", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markdown: serializeToMarkdown(persona, nextCritical, ignore, nextKeywords) })
      });
      if (!res.ok) throw new Error(`Could not save (${res.status}). Try again.`);
      setSaveState("saved");
      onUpdated();
    } catch (err) {
      setSaveState("error");
      setErrorMsg(err instanceof Error ? err.message : "Could not save. Try again.");
    }
  };

  const toggleTopic = (topicId: string) => {
    const next = new Set(critical);
    if (next.has(topicId)) next.delete(topicId);
    else next.add(topicId);
    setCritical(next);
    void save(next, keywords);
  };

  const addKeyword = () => {
    const val = newKeyword.trim();
    if (!val || keywords.includes(val)) return;
    const next = [...keywords, val];
    setKeywords(next);
    setNewKeyword("");
    void save(critical, next);
  };

  const removeKeyword = (kw: string) => {
    const next = keywords.filter((k) => k !== kw);
    setKeywords(next);
    void save(critical, next);
  };

  return (
    <section className="max-w-3xl mx-auto space-y-8">
      <div className="space-y-3">
        <h2 className="font-serif-display text-[34px] sm:text-[44px] font-normal tracking-[-0.02em] leading-[1.05] text-[#17181C]">
          What do you care about?
        </h2>
        <p className="text-base sm:text-lg leading-[1.55] text-[#3E4148]">
          Tick the things you never want to miss. When an app changes its policy in one of these ways, we put it at the
          top and mark it in red.
        </p>
        <p className="text-sm text-[#5B5E66] min-h-5" aria-live="polite">
          {saveState === "saving" && "Saving…"}
          {saveState === "saved" && (
            <span className="inline-flex items-center gap-1 text-[#1D55B8]">
              <Check className="w-4 h-4" /> Saved to your Box
            </span>
          )}
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-md bg-[#FBEDEC] px-4 py-3 text-sm text-[#9E241C] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {errorMsg}
        </div>
      )}

      <fieldset className="bg-white rounded-md shadow-[0_1px_0_#D9DCE1] divide-y divide-[#ECEEF1]">
        <legend className="sr-only">Things to watch for</legend>
        {ALL_TOPICS.map((topic) => {
          const on = critical.has(topic.id);
          return (
            <label
              key={topic.id}
              className="flex items-start gap-4 px-5 sm:px-6 py-4 cursor-pointer hover:bg-[#F7F8F9]"
            >
              <input
                type="checkbox"
                checked={on}
                onChange={() => toggleTopic(topic.id)}
                className="mt-1 w-5 h-5 shrink-0 accent-[#C62E24] cursor-pointer"
              />
              <span className="space-y-0.5">
                <span className={`block text-base font-semibold ${on ? "text-[#C62E24]" : "text-[#17181C]"}`}>
                  {topic.label}
                </span>
                <span className="block text-sm text-[#5B5E66]">{topic.desc}</span>
              </span>
            </label>
          );
        })}
      </fieldset>

      <div className="space-y-3">
        <h3 className="text-base font-semibold text-[#17181C]">Words to watch for</h3>
        <p className="text-sm text-[#5B5E66]">Any new sentence with one of these words is marked in red too.</p>
        {keywords.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {keywords.map((kw) => (
              <span
                key={kw}
                className="inline-flex items-center gap-1.5 pl-3.5 pr-2 py-1.5 rounded-full text-sm bg-white border border-[#D3D6DC] text-[#17181C]"
              >
                {kw}
                <button
                  type="button"
                  onClick={() => removeKeyword(kw)}
                  aria-label={`Stop watching ${kw}`}
                  className="w-6 h-6 inline-flex items-center justify-center rounded-full hover:text-[#C62E24] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
        <form
          className="flex flex-wrap gap-2 max-w-md"
          onSubmit={(e) => {
            e.preventDefault();
            addKeyword();
          }}
        >
          <label htmlFor="new-keyword" className="sr-only">
            A word to watch for
          </label>
          <input
            id="new-keyword"
            type="text"
            value={newKeyword}
            onChange={(e) => setNewKeyword(e.target.value)}
            placeholder="For example, biometric"
            className="flex-1 min-w-0 rounded-lg border border-[#C9CCD2] bg-white px-3.5 py-2.5 text-[15px] text-[#17181C] focus:border-[#17181C]"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 px-4 py-2.5 rounded-lg text-[15px] font-medium bg-[#17181C] text-white hover:bg-[#2E3036] cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add
          </button>
        </form>
      </div>
    </section>
  );
};
