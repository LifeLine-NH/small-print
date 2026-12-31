import React, { useState } from "react";
import { ExternalLink, MessageSquareText, Search } from "lucide-react";

interface QAResult {
  question: string;
  answer: string;
  source: string;
  retrievalMode: string;
  citations: Array<{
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
  "What does Spotify say about arbitration?",
  "What does GitHub say about personal data?",
  "Can Dropbox use my files to train AI?"
];

export const AskAgent: React.FC = () => {
  const [question, setQuestion] = useState(SUGGESTIONS[0]);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<QAResult | null>(null);

  const submitQuestion = async (q: string) => {
    if (!q.trim()) return;
    setQuestion(q);
    setLoading(true);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q })
      });
      setResult((await res.json()) as QAResult);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="bg-white border border-[#D8DDE6] rounded-xl p-5 sm:p-6">
      <div className="flex items-center gap-2 text-[#12161F]">
        <MessageSquareText className="w-5 h-5 text-[#1D4ED8]" />
        <h2 className="font-serif-display text-2xl font-medium tracking-[-0.02em]">Ask Your Stored Policies</h2>
      </div>
      <p className="text-sm text-[#556070] mt-1">
        Answers strictly from stored policy versions with the verbatim quote, date, and commit/source link.
        If nothing stored supports an answer, it returns &ldquo;Not found in the stored policy.&rdquo;
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion(question);
        }}
        className="mt-4 flex gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about a stored policy..."
          className="flex-1 rounded-lg border border-[#D8DDE6] bg-[#FAFBFD] px-4 py-2.5 text-sm text-[#12161F] focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#12161F] text-white text-sm font-medium hover:bg-[#1e2433] disabled:opacity-50 cursor-pointer"
        >
          <Search className="w-4 h-4" />
          {loading ? "Searching…" : "Ask"}
        </button>
      </form>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => void submitQuestion(s)}
            className="text-xs px-3 py-1 rounded-full bg-[#F7F8FA] border border-[#E5E9F0] hover:border-[#CBD2DC] text-[#556070] hover:text-[#12161F] cursor-pointer"
          >
            {s}
          </button>
        ))}
      </div>

      {result && (
        <div className="mt-5 rounded-xl border border-[#E5E9F0] bg-[#FAFBFD] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono-code text-[#556070]">
            <span>Retrieval: {result.retrievalMode}</span>
            <span>Engine: {result.source}</span>
          </div>
          <p className="text-sm text-[#12161F] leading-relaxed">{result.answer}</p>
          {result.citations.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[#E5E9F0]">
              {result.citations.map((c, idx) => (
                <div key={idx} className="bg-white border border-[#E5E9F0] rounded-lg p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#12161F]">
                      {c.serviceName} ({c.docType}) · {c.effectiveDate}
                    </span>
                    <a
                      href={c.commitUrl ?? c.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline font-medium"
                    >
                      View version <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <p className="font-mono-code text-[#12161F] mt-1.5">“{c.quote}”</p>
                  <div className="text-[11px] font-mono-code text-[#556070] mt-1">
                    Box: {c.boxPath ?? "stored"} · SHA-256 {c.sha256.slice(0, 12)}…
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
