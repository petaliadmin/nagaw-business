import { createServerClient } from '@supabase/ssr';
import type { SessionPolicyDto } from '@nagaw/shared';
import { NextResponse, type NextRequest } from 'next/server';
import { callApi } from '@/lib/api/call-api';
import {
  DEFAULT_IDLE_MINUTES,
  IDLE_COOKIE,
  isIdleExpired,
  SEEN_COOKIE,
} from '@/lib/auth/idle';
import { apiBaseUrl, apiProtectionBypass } from '@/lib/env';

/**
 * Refreshes the Supabase session cookies on each navigation. This is not an
 * authorization layer: pages and server actions check the session
 * themselves, and the API verifies every token.
 */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  let response = NextResponse.next({ request });
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });
  // Validates the JWT and refreshes it when needed.
  const { data, error } = await supabase.auth.getClaims();
  // A visitor without a session goes to the sign-in page before the
  // workspace renders, rather than from inside its layout, which would leave
  // the page unrendered. Any other failure (Supabase unreachable, invalid
  // token) is left to the layout, which keeps its own check.
  if (
    !data?.claims &&
    !error &&
    request.method === 'GET' &&
    /^\/espace(?:\/|$)/.test(request.nextUrl.pathname)
  ) {
    return NextResponse.redirect(new URL('/connexion', request.url));
  }

  // Signing in again after a while away (ADR-077). The session closes as
  // if it had expired, never as a sign-out: the till keeps what waits.
  // Without a session, the moment of the last one is forgotten, so that
  // the next sign-in does not inherit it.
  if (!data?.claims && !error && request.cookies.has(SEEN_COOKIE)) {
    response.cookies.delete(SEEN_COOKIE);
  }
  if (data?.claims) {
    const seen = request.cookies.get(SEEN_COOKIE)?.value;
    if (isIdleExpired(seen, Date.now(), await idleMinutes())) {
      await supabase.auth.signOut({ scope: 'local' });
      response.cookies.delete(SEEN_COOKIE);
      const { pathname, search } = request.nextUrl;
      if (
        request.method === 'GET' &&
        /^\/(?:espace|caisse)(?:\/|$)/.test(pathname)
      ) {
        const to = new URL('/connexion', request.url);
        to.searchParams.set('next', `${pathname}${search}`);
        const redirect = NextResponse.redirect(to);
        for (const cookie of response.cookies.getAll()) {
          redirect.cookies.set(cookie);
        }
        return redirect;
      }
      return response;
    }
    // Read by the page too (`IdleLock`): not httpOnly, nothing secret.
    const cookie = {
      path: '/',
      sameSite: 'lax' as const,
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 24 * 365,
    };
    response.cookies.set(SEEN_COOKIE, String(Date.now()), cookie);
    response.cookies.set(IDLE_COOKIE, String(await idleMinutes()), cookie);
  }
  return response;
}

/** The delay in base, asked again every 5 minutes (30 s after a failure). */
let idle = { minutes: DEFAULT_IDLE_MINUTES, until: 0 };

async function idleMinutes(): Promise<number> {
  if (Date.now() < idle.until) return idle.minutes;
  const result = await callApi<SessionPolicyDto>({
    baseUrl: apiBaseUrl(),
    protectionBypass: apiProtectionBypass(),
    path: '/auth/session-policy',
    timeoutMs: 2_000,
  });
  if (!result.ok)
    console.warn('Délai de session indisponible', result.code, result.status);
  idle = result.ok
    ? { minutes: result.data.idleMinutes, until: Date.now() + 5 * 60_000 }
    : { minutes: DEFAULT_IDLE_MINUTES, until: Date.now() + 30_000 };
  return idle.minutes;
}

// Public pages without a session (guides, storefronts, robots.txt, sitemap,
// llms.txt, share images) skip the proxy: no Supabase round trip before they render.
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|blog(?:/|$)|b/|suivi/|reparation/|passeport/|conditions$|confidentialite$|robots\\.txt|sitemap\\.xml|llms\\.txt|opengraph-image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
