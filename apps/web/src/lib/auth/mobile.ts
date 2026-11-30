/**
 * A phone or a tablet, from what the browser says of itself: its
 * « mobile » hint (`Sec-CH-UA-Mobile`, Chrome and Edge) first, then its
 * name. The fingerprint is offered there only (ADR-076).
 */
export function isMobileBrowser(
  mobileHint: string | null,
  userAgent: string | null,
): boolean {
  if (mobileHint === '?1') return true;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent ?? '');
}
