import Link from 'next/link';
import { MARK_PATH } from './mark-path';

export function NagawMark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 13.4 100 85.2" className={className}>
      <path d={MARK_PATH} fill="currentColor" />
    </svg>
  );
}

/** Logo of the public site, on its black bands: gold mark, white name. */
export function SiteLogo() {
  return (
    <Link
      href="/"
      className="flex min-h-12 items-center gap-2.5 text-xl font-black tracking-tight whitespace-nowrap text-white"
    >
      <NagawMark className="h-7 w-auto text-gold" />
      {/* The mark and « Nagaw » are enough on the narrowest phones. */}
      <span>
        Nagaw<span className="max-[359px]:sr-only"> Business</span>
      </span>
    </Link>
  );
}
