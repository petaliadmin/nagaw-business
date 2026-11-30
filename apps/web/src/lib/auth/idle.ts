/**
 * Signing in again after a while away (ADR-077). The browser writes the
 * last moment the application was used in `nagaw_seen` (milliseconds);
 * the proxy closes a session whose moment is older than the delay kept in
 * base (`session_idle_minutes`). A convenience lock for a phone left in
 * the shop, like a phone's own lock: the API still checks every token.
 */
export const SEEN_COOKIE = 'nagaw_seen';
/** The delay in minutes, given by the proxy to the page. */
export const IDLE_COOKIE = 'nagaw_idle';

/**
 * Used when the API cannot give the delay (unreachable, not configured):
 * the default of the migration, so that a phone never stays open longer.
 */
export const DEFAULT_IDLE_MINUTES = 15;

/** Whether the application was left longer than the delay. */
export function isIdleExpired(
  seen: string | undefined | null,
  now: number,
  idleMinutes: number,
): boolean {
  if (!seen || !/^\d{10,16}$/.test(seen)) return false;
  return now - Number(seen) > idleMinutes * 60_000;
}
