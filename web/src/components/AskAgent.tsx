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
    <section className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6">
      <div className="flex items-center gap-2 text-stone-900">
        <MessageSquareText className="w-5 h-5 text-stone-700" />
        <h2 className="text-xl font-semibold">Ask Small Print</h2>
      </div>
      <p className="text-sm text-stone-600 mt-1">
        Answers strictly from stored policy versions with the verbatim quote, date, and source/commit link.
        If nothing stored supports an answer, it reports &ldquo;Not found in the stored policy.&rdquo;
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
          className="flex-1 rounded-xl border border-stone-300 bg-[#FAF8F4] px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-stone-900"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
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
            className="text-xs px-2.5 py-1 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 cursor-pointer"
          >
            {s}
          </button>
        ))}
      </div>

      {result && (
        <div className="mt-5 rounded-xl border border-stone-200 bg-[#FAF8F4] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono-code text-stone-500">
            <span>Retrieval: {result.retrievalMode}</span>
            <span>Engine: {result.source}</span>
          </div>
          <p className="text-sm text-stone-900 leading-relaxed">{result.answer}</p>
          {result.citations.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-stone-200">
              {result.citations.map((c, idx) => (
                <div key={idx} className="bg-white border border-stone-200 rounded-lg p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-stone-800">
                      {c.serviceName} ({c.docType}) · {c.effectiveDate}
                    </span>
                    <a
                      href={c.commitUrl ?? c.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-stone-600 hover:text-stone-950 underline"
                    >
                      View version <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <p className="font-mono-code text-stone-700 mt-1">“{c.quote}”</p>
                  <div className="text-[11px] font-mono-code text-stone-400 mt-1">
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
