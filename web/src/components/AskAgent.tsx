import React, { useState } from "react";
import { AlertCircle, ArrowUpRight, Loader2, MessageSquareText, Send } from "lucide-react";
import { ServiceIcon } from "./ServiceIcon";

interface QAResult {
  question: string;
  answer: string;
  source: string;
  retrievalMode: string;
  citations: Array<{
    serviceId: string;
    serviceName: string;
    docType: string;
    effectiveDate: string;
    quote: string;
    sourceUrl: string;
    commitUrl?: string;
    boxPath?: string;
    sha256: string;
  }>;
}

const SUGGESTIONS = [
  "What does Discord say about privacy or data sharing?",
  "What does Spotify say about trade control laws?",
  "What does GitHub say about personal data?",
  "Can Dropbox use my files to train AI?"
];

export const AskAgent: React.FC = () => {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<QAResult[]>([]);

  const submitQuestion = async (raw: string) => {
    const q = raw.trim();
    if (!q) return;
    setQuestion(q);
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q })
      });
      if (!res.ok) {
        throw new Error(`Request failed (${res.status})`);
      }
      const data = (await res.json()) as QAResult;
      setHistory((prev) => [data, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not query stored policies.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="max-w-4xl mx-auto space-y-6">
      <div className="bg-white border border-[#E5E3DD] rounded-2xl shadow-[0_1px_2px_rgba(17,19,24,0.04)] p-6 space-y-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-[#3730A3] text-xs font-semibold">
            <MessageSquareText className="w-4 h-4" />
            Grounded Policy Search
          </div>
          <h2 className="font-serif-display text-2xl sm:text-[28px] font-medium tracking-[-0.02em] text-[#141519]">
            Ask your stored policies
          </h2>
          <p className="text-sm text-[#5C5F66] leading-relaxed">
            Every answer is drawn strictly from policy versions stored in your Box locker and includes exact quotes, version dates, and clickable sources. Uncovered services return &ldquo;Not found in the stored policy.&rdquo;
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion(question);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a question about your stored Terms or Privacy Policies…"
            className="flex-1 rounded-xl border border-[#D8D5CD] bg-[#FAF9F6] px-4 py-3 text-sm text-[#141519] placeholder:text-[#8A8D95] focus:bg-white focus:border-[#3730A3] transition"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#3730A3] text-white text-sm font-medium hover:bg-[#312E81] disabled:opacity-50 transition cursor-pointer shrink-0"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {loading ? "Searching…" : "Ask Policies"}
          </button>
        </form>

        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-[#5C5F66]">Suggested questions</span>
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => void submitQuestion(s)}
                className="text-xs px-3 py-1.5 rounded-full bg-[#FAF9F6] border border-[#E5E3DD] hover:border-[#3730A3]/40 hover:bg-[#EEF2FF]/50 text-[#141519] transition cursor-pointer"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs text-[#991B1B] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}
      </div>

      {/* Conversation / Answers */}
      {history.length === 0 ? (
        <div className="bg-white/70 border border-dashed border-[#D8D5CD] rounded-2xl p-10 text-center space-y-1.5">
          <p className="text-sm font-medium text-[#141519]">Ask a question above to inspect stored clauses</p>
          <p className="text-xs text-[#5C5F66]">
            Try asking about Discord, Spotify, or GitHub — or test an unstored service like Dropbox to see how Small Print avoids guessing.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {history.map((item, idx) => (
            <article
              key={`${item.question}-${idx}`}
              className="bg-white border border-[#E5E3DD] rounded-2xl shadow-[0_1px_2px_rgba(17,19,24,0.04)] p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F0EEE9]">
                <h3 className="text-sm font-semibold text-[#141519]">{item.question}</h3>
                <span className="text-[11px] font-mono-code text-[#6B6E76]">
                  {item.retrievalMode} · {item.source}
                </span>
              </div>

              <p className="text-[15px] leading-[1.65] text-[#141519]">{item.answer}</p>

              {item.citations.length > 0 && (
                <div className="space-y-2.5 pt-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66]">
                    Supporting Quotations ({item.citations.length})
                  </div>
                  {item.citations.map((c, cIdx) => (
                    <div
                      key={cIdx}
                      className="rounded-xl border border-[#ECEAE4] bg-[#FAF9F6] p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ServiceIcon serviceId={c.serviceId} serviceName={c.serviceName} size="sm" />
                          <span className="text-xs font-semibold text-[#141519]">
                            {c.serviceName}{" "}
                            <span className="font-normal text-[#5C5F66]">
                              ({c.docType === "terms" ? "Terms" : "Privacy"})
                            </span>
                          </span>
                          <span className="text-[11px] font-mono-code text-[#5C5F66] num">
                            · {c.effectiveDate}
                          </span>
                        </div>
                        <a
                          href={c.commitUrl ?? c.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#3730A3] hover:underline"
                        >
                          View source <ArrowUpRight className="w-3.5 h-3.5" />
                        </a>
                      </div>
                      <blockquote className="font-mono-code text-xs leading-relaxed text-[#141519] bg-white border-l-[3px] border-[#3730A3] px-3 py-2 rounded-r">
                        “{c.quote}”
                      </blockquote>
                      <div className="text-[11px] font-mono-code text-[#6B6E76]">
                        Box: {c.boxPath ?? "stored"} · SHA-256 {c.sha256.slice(0, 14)}…
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
