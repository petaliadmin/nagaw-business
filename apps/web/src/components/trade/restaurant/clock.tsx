'use client';

import { waitText } from '@nagaw/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const TICK_MS = 15_000;
const REFRESH_MS = 20_000;

/** The time that passes; the first one is the server's. */
export function useNow(initial: string): Date {
  const [now, setNow] = useState(() => new Date(initial));
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** « 25 min », since then. */
export function Since({ from, now: initial }: { from: string; now: string }) {
  const now = useNow(initial);
  return waitText(
    Math.max(
      0,
      Math.floor((now.getTime() - new Date(from).getTime()) / 60_000),
    ),
  );
}

/**
 * The room and the kitchen are on several phones: the page asks again while
 * someone looks at it, never in a pocket (battery, data).
 */
export function KeepFresh() {
  const router = useRouter();
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === 'visible' && navigator.onLine)
        router.refresh();
    };
    const timer = setInterval(look, REFRESH_MS);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [router]);
  return null;
}
