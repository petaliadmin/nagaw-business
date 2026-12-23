import 'server-only';
import { resolveSiteUrl } from './site-url';

export interface SupabasePublicConfig {
  url: string;
  publishableKey: string;
}

/**
 * Supabase project URL and publishable key. Both are public by design
 * (NEXT_PUBLIC_*); no privileged key is ever read by the web app.
 */
export function supabaseConfig(): SupabasePublicConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) return null;
  return { url, publishableKey };
}

export function apiBaseUrl(): string | undefined {
  return process.env.API_URL || undefined;
}

/** Public URL of this site, used in e-mail and invitation links. */
export function siteUrl(): string {
  return resolveSiteUrl(process.env);
}

/**
 * Vercel "Protection Bypass for Automation" secret of the API project, set
 * only on previews, whose API deployments are behind Vercel Authentication.
 * Server-side only; never in NEXT_PUBLIC_*.
 */
export function apiProtectionBypass(): string | undefined {
  return process.env.API_PROTECTION_BYPASS || undefined;
}

/**
 * Where a call goes. The trial site of the new version (ADR-086) has its own
 * API, without the production secret behind the phone codes: it leaves the
 * three phone sign-in routes, and nothing else, to `PHONE_AUTH_API_URL`.
 * Same accounts, same sessions, and no secret copied to a preview. Unset in
 * production, where everything goes to `API_URL`.
 */
export function apiTarget(path: string): {
  baseUrl: string | undefined;
  protectionBypass: string | undefined;
} {
  const phoneAuth = process.env.PHONE_AUTH_API_URL;
  if (phoneAuth && path.startsWith('/auth/phone/'))
    // Another project's secret has no business there.
    return { baseUrl: phoneAuth, protectionBypass: undefined };
  return { baseUrl: apiBaseUrl(), protectionBypass: apiProtectionBypass() };
}

/**
 * Shared with the API (secret, ADR-075): lets the storefront tell the API
 * which visitor address sent an order, for its limits. Never public.
 */
export function storefrontRelaySecret(): string | undefined {
  return process.env.STOREFRONT_RELAY_SECRET || undefined;
}
