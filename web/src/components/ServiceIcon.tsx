import React from "react";

interface ServiceIconProps {
  serviceId: string;
  serviceName: string;
  size?: "sm" | "md";
}

const SERVICE_STYLES: Record<string, { bg: string; fg: string; glyph: React.ReactNode }> = {
  spotify: {
    bg: "bg-[#ECFDF5] border-[#A7F3D0]",
    fg: "text-[#059669]",
    glyph: (
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
        <path d="M5 9.5c4.5-1.4 9.7-1.1 14 1.2" />
        <path d="M6.5 13.5c3.6-1 7.7-.8 11 1" />
        <path d="M8 17.3c2.6-.7 5.7-.5 8 .7" />
      </svg>
    )
  },
  github: {
    bg: "bg-[#F3F4F6] border-[#D1D5DB]",
    fg: "text-[#111827]",
    glyph: (
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
        <path d="M12 2C6.48 2 2 6.58 2 12.23c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49 0-.24-.01-.88-.01-1.72-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.62.07-.62 1 .07 1.53 1.05 1.53 1.05.89 1.56 2.34 1.11 2.91.85.09-.66.35-1.11.63-1.37-2.22-.26-4.56-1.14-4.56-5.06 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.27 2.75 1.05A9.36 9.36 0 0 1 12 6.8c.85 0 1.71.12 2.51.35 1.91-1.32 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.93-2.34 4.8-4.57 5.05.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.6.69.49A10.22 10.22 0 0 0 22 12.23C22 6.58 17.52 2 12 2Z" />
      </svg>
    )
  },
  discord: {
    bg: "bg-[#EEF2FF] border-[#C7D2FE]",
    fg: "text-[#4338CA]",
    glyph: (
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
        <path d="M19.27 5.33A17.2 17.2 0 0 0 15.05 4c-.18.32-.39.76-.54 1.1a15.9 15.9 0 0 0-5.02 0c-.15-.34-.36-.78-.54-1.1a17.1 17.1 0 0 0-4.22 1.33C2.06 9.34 1.33 13.25 1.7 17.1a17.4 17.4 0 0 0 5.18 2.64c.42-.58.79-1.2 1.11-1.85-.61-.23-1.2-.52-1.75-.86.15-.11.29-.22.43-.34 3.37 1.58 7.03 1.58 10.36 0 .14.12.28.23.43.34-.55.34-1.14.63-1.75.86.32.65.69 1.27 1.11 1.85a17.3 17.3 0 0 0 5.18-2.64c.43-4.46-.73-8.33-2.73-11.77ZM8.68 14.72c-1.02 0-1.85-.95-1.85-2.12s.82-2.12 1.85-2.12c1.04 0 1.87.96 1.85 2.12 0 1.17-.82 2.12-1.85 2.12Zm6.64 0c-1.02 0-1.85-.95-1.85-2.12s.82-2.12 1.85-2.12c1.04 0 1.87.96 1.85 2.12 0 1.17-.81 2.12-1.85 2.12Z" />
      </svg>
    )
  },
  reddit: {
    bg: "bg-[#FFF7ED] border-[#FED7AA]",
    fg: "text-[#EA580C]",
    glyph: (
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="13" r="6" />
        <circle cx="9.8" cy="12.5" r="0.8" fill="currentColor" />
        <circle cx="14.2" cy="12.5" r="0.8" fill="currentColor" />
        <path d="M12 7l1.5-3.5L17 4.2" />
      </svg>
    )
  },
  cloudflare: {
    bg: "bg-[#FFF7ED] border-[#FDBA74]",
    fg: "text-[#C2410C]",
    glyph: (
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6.5 17h11a3.5 3.5 0 0 0 .4-6.98 5 5 0 0 0-9.6-1.4A3.5 3.5 0 0 0 6.5 17Z" />
      </svg>
    )
  },
  zoom: {
    bg: "bg-[#EFF6FF] border-[#BFDBFE]",
    fg: "text-[#2563EB]",
    glyph: (
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="7" width="12" height="10" rx="2" />
        <path d="m15 10 5-2.5v9L15 14" />
      </svg>
    )
  },
  linkedin: {
    bg: "bg-[#EFF6FF] border-[#BFDBFE]",
    fg: "text-[#1D4ED8]",
    glyph: <span className="text-[11px] font-bold tracking-tight">in</span>
  },
  x: {
    bg: "bg-[#F3F4F6] border-[#D1D5DB]",
    fg: "text-[#111827]",
    glyph: <span className="text-xs font-bold">𝕏</span>
  },
  substack: {
    bg: "bg-[#FFF7ED] border-[#FED7AA]",
    fg: "text-[#EA580C]",
    glyph: (
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="currentColor">
        <path d="M4 4h16v2.2H4V4Zm0 4.4h16v2.2H4V8.4Zm0 4.4h16V21l-8-4.5L4 21v-8.2Z" />
      </svg>
    )
  },
  linear: {
    bg: "bg-[#EEF2FF] border-[#C7D2FE]",
    fg: "text-[#3730A3]",
    glyph: (
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="8" />
        <path d="M6.5 13.5 10.5 17.5M5.5 10 14 18.5" />
      </svg>
    )
  }
};

export const ServiceIcon: React.FC<ServiceIconProps> = ({ serviceId, serviceName, size = "md" }) => {
  const style = SERVICE_STYLES[serviceId.toLowerCase()];
  const dims = size === "sm" ? "w-7 h-7 rounded-lg" : "w-9 h-9 rounded-xl";

  if (style) {
    return (
      <span
        className={`${dims} border inline-flex items-center justify-center shrink-0 ${style.bg} ${style.fg}`}
        aria-hidden="true"
      >
        {style.glyph}
      </span>
    );
  }

  return (
    <span
      className={`${dims} border border-[#E5E3DD] bg-[#F5F4F0] text-[#141519] text-xs font-semibold inline-flex items-center justify-center shrink-0`}
      aria-hidden="true"
    >
      {serviceName.slice(0, 2).toUpperCase()}
    </span>
  );
};
