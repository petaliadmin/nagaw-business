'use client';

import { useEffect } from 'react';
import {
  DEFAULT_IDLE_MINUTES,
  IDLE_COOKIE,
  isIdleExpired,
  SEEN_COOKIE,
} from '@/lib/auth/idle';

function readCookie(name: string): string | undefined {
  return document.cookie
    .split('; ')
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

function markSeen() {
  const secure = location.protocol === 'https:' ? '; secure' : '';
  document.cookie = `${SEEN_COOKIE}=${Date.now()}; path=/; max-age=31536000; samesite=lax${secure}`;
}

/** Writes the moment at most every 30 s while the person is busy. */
const THROTTLE_MS = 30_000;

/**
 * Signing in again after a while away (ADR-077), in the workspace and the
 * till. While the application is shown and used, the moment is kept;
 * coming back after the delay, the sign-in page opens (the proxy closes
 * the session on the way). Offline, nothing is asked: the till keeps
 * selling (ADR-020) and the check is made at the next connection.
 */
export function IdleLock() {
  useEffect(() => {
    let last = 0;
    const busy = () => {
      if (Date.now() - last < THROTTLE_MS) return;
      last = Date.now();
      markSeen();
    };

    const comeBack = () => {
      const idle = Number(readCookie(IDLE_COOKIE)) || DEFAULT_IDLE_MINUTES;
      if (
        navigator.onLine &&
        isIdleExpired(readCookie(SEEN_COOKIE), Date.now(), idle)
      ) {
        // A full load, so that the proxy closes the session on the way;
        // replaced, so that « back » does not show the locked page.
        const next = `${location.pathname}${location.search}`;
        window.location.replace(`/connexion?next=${encodeURIComponent(next)}`);
        return;
      }
      last = 0;
      busy();
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') markSeen();
      else comeBack();
    };
    // A page shown again from the browser's memory (back, app switcher).
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) comeBack();
    };

    // A page opened from the service worker's copy (the till) never met
    // the proxy: the check is made here too.
    comeBack();
    // While shown, the application is in use even without a touch.
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        last = 0;
        busy();
      }
    }, 60_000);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('pointerdown', busy, { passive: true });
    window.addEventListener('keydown', busy);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('pointerdown', busy);
      window.removeEventListener('keydown', busy);
    };
  }, []);
  return null;
}
