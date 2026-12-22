import type { ReactNode } from 'react';

/** A drawing per trade (ADR-083), in a 100 × 100 box. */
export const TRADE_ART = {
  commerce: (
    <>
      <path
        d="M26 20c-3-6 1-12 6-10 6 3 9 3 14 0 4-2 8-2 12 0 5 3 8 3 13 0 6-2 9 4 6 10-2 4-4 6-4 9 9 16 15 32 11 50-2 9-8 14-18 14H34c-10 0-16-5-18-14-4-18 2-34 11-50 0-3 0-5-1-9z"
        fill="#FFFFFF"
      />
      <path
        d="M27 29h46"
        stroke="#121212"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M50 82V48"
        stroke="#0447D8"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M50 60c-12 0-15-6-15-13 9 0 15 4 15 13zM50 60c12 0 15-6 15-13-9 0-15 4-15 13zM50 76c-12 0-15-6-15-13 9 0 15 4 15 13zM50 76c12 0 15-6 15-13-9 0-15 4-15 13z"
        fill="#F4B315"
      />
    </>
  ),
  tailoring: (
    <>
      <path d="M20 8 60 62l-8 7z" fill="#FFFFFF" />
      <path d="M80 8 40 62l8 7z" fill="#FFD1E3" />
      <circle
        cx="30"
        cy="78"
        r="13"
        fill="none"
        stroke="#F4B315"
        strokeWidth="8"
      />
      <circle
        cx="70"
        cy="78"
        r="13"
        fill="none"
        stroke="#F4B315"
        strokeWidth="8"
      />
      <circle cx="50" cy="56" r="4" fill="#121212" />
    </>
  ),
  beauty: (
    <>
      <path d="M10 14h60v20H10z" fill="#F4B315" />
      <path
        d="M13 34h6v36h-6zM24 34h6v36h-6zM35 34h6v36h-6zM46 34h6v36h-6zM57 34h6v36h-6z"
        fill="#F4B315"
      />
      <circle cx="68" cy="58" r="22" fill="#FFFFFF" />
      <circle cx="68" cy="58" r="15" fill="#D9BFF0" />
      <path d="M64 80h8v16h-8z" fill="#FFFFFF" />
    </>
  ),
  hardware: (
    <>
      <path d="M42 36h16v56a4 4 0 0 1-4 4h-8a4 4 0 0 1-4-4z" fill="#F4B315" />
      <path d="M22 12h48c10 0 18 6 20 16H70v10H22z" fill="#121212" />
      <path d="M8 12h14v26H8z" fill="#FFFFFF" />
    </>
  ),
  phones: (
    <>
      <rect x="28" y="4" width="46" height="90" rx="8" fill="#121212" />
      <path d="M34 14h34v62H34z" fill="#FFFFFF" />
      <path d="M54 14 40 46h11l-5 30 20-38H54l8-24z" fill="#F4B315" />
      <circle cx="51" cy="85" r="4" fill="#FFFFFF" />
    </>
  ),
  restaurant: (
    <>
      <path
        d="M16 44h68v30a14 14 0 0 1-14 14H30a14 14 0 0 1-14-14z"
        fill="#FFFFFF"
      />
      <path d="M8 36h84v10H8z" fill="#F4B315" />
      <path d="M2 54h14v8H2zM84 54h14v8H84z" fill="#FFFFFF" />
      <path
        d="M36 28c-6-8 6-10 0-20M52 28c-6-8 6-10 0-20M68 28c-6-8 6-10 0-20"
        stroke="#FFDFB0"
        strokeWidth="5"
        fill="none"
        strokeLinecap="round"
      />
    </>
  ),
  school: (
    <>
      <path d="M50 28C38 18 22 16 6 20v60c16-4 32-2 44 8z" fill="#FFFFFF" />
      <path d="M50 28c12-10 28-12 44-8v60c-16-4-32-2-44 8z" fill="#DDF7EF" />
      <path
        d="M16 36c8-1 16 0 24 4M16 50c8-1 16 0 24 4M16 64c8-1 16 0 24 4"
        stroke="#121212"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M66 16h16v40l-8-7-8 7z" fill="#F4B315" />
    </>
  ),
  pharmacy: (
    <>
      <path d="M34 8h32v14H34z" fill="#F4B315" />
      <path
        d="M26 22h48a8 8 0 0 1 8 8v54a8 8 0 0 1-8 8H26a8 8 0 0 1-8-8V30a8 8 0 0 1 8-8z"
        fill="#FFFFFF"
      />
      <path d="M44 40h12v12h12v12H56v12H44V64H32V52h12z" fill="#195634" />
    </>
  ),
} as const satisfies Record<string, ReactNode>;

export type TradeKey = keyof typeof TRADE_ART;

/**
 * Colour of each trade: at least 8.5 apart for a colour-blind person
 * (docs/DESIGN.md). Only a background: the trade is always named in words.
 */
const TRADE_COLOR: Record<TradeKey, string> = {
  commerce: 'bg-[#0447d8]',
  tailoring: 'bg-[#c6347f]',
  beauty: 'bg-[#7a3ca3]',
  hardware: 'bg-[#b9804e]',
  phones: 'bg-[#3197cf]',
  restaurant: 'bg-[#a00501]',
  school: 'bg-[#2fc29f]',
  pharmacy: 'bg-[#195634]',
};

export function TradeHexagon({
  trade,
  className = '',
}: {
  trade: TradeKey;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={`site-hexagon flex shrink-0 items-center justify-center ${TRADE_COLOR[trade]} ${className}`}
    >
      <svg viewBox="0 0 100 100" className="w-[62%]">
        {TRADE_ART[trade]}
      </svg>
    </span>
  );
}
