import React, { useEffect, useState } from "react";

interface DigestResponse {
  digest: { weekId: string; generatedAt: string; worseCount: number; betterCount: number } | null;
  briefing?: string;
  hasAudio?: boolean;
}

export const DigestCard: React.FC<{ refreshKey?: number }> = ({ refreshKey }) => {
  const [data, setData] = useState<DigestResponse | null>(null);

  useEffect(() => {
    fetch("/api/digests/latest")
      .then((r) => r.json())
      .then((d: DigestResponse) => setData(d))
      .catch(() => setData(null));
  }, [refreshKey]);

  if (!data?.digest || !data.briefing) return null;
  const { digest } = data;
  const made = new Date(digest.generatedAt).toLocaleDateString(undefined, { day: "numeric", month: "long" });

  return (
    <section className="bg-white rounded-md shadow-[0_1px_0_#D9DCE1] px-6 sm:px-10 py-7 flex flex-wrap gap-x-10 gap-y-5 items-start">
      <div className="flex-[999_1_420px] min-w-0 space-y-3">
        <h2 className="font-serif-display text-2xl sm:text-[28px] font-normal tracking-[-0.01em] text-[#17181C]">
          Your weekly briefing
        </h2>
        <p className="text-sm text-[#5B5E66]">Made on {made}. Listen, or read it below.</p>
        <p className="font-serif-display text-lg leading-[1.65] text-[#2A2C31] max-w-[68ch]">{data.briefing}</p>
      </div>
      <div className="flex-[1_1_280px] space-y-3">
        {data.hasAudio ? (
          <audio controls preload="none" src="/api/digests/latest/audio" className="w-full">
            Your browser cannot play this audio.
          </audio>
        ) : (
          <p className="text-sm text-[#5B5E66]">The spoken version is made on the nightly run.</p>
        )}
        <a
          href="/api/digests/latest/markdown"
          className="inline-flex px-4 py-2.5 rounded-lg border border-[#C9CCD2] bg-white text-sm text-[#17181C] no-underline hover:border-[#17181C]"
        >
          Download the full digest
        </a>
      </div>
    </section>
  );
};
