import 'server-only';
import type { PasskeyConfigDto } from '@nagaw/shared';
import { cookies, headers } from 'next/headers';
import { apiPublic } from '@/lib/api/server';
import { isMobileBrowser } from './mobile';

/**
 * The fingerprint (ADR-076), on the site's side. Two device cookies, as
 * the known number (ADR-059): conveniences, never proofs — the API checks
 * every key.
 */
const DEVICE_KEY_COOKIE = 'nagaw_passkey';
const OFFER_COOKIE = 'nagaw_passkey_offer';
const ONE_YEAR = 60 * 60 * 24 * 365;
const KEY_RE = /^[A-Za-z0-9_-]{16,1400}$/;

const options = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: ONE_YEAR,
};

/**
 * Whether the API can take fingerprints. Asked at each sign-in page, not
 * cached: a cached « no » (the API down for a moment) would hide the
 * fingerprint long after it came back.
 */
export async function passkeysEnabled(): Promise<boolean> {
  const result = await apiPublic<PasskeyConfigDto>('/auth/passkeys/config');
  return result.ok && result.data.enabled;
}

/**
 * The fingerprint is offered on phones and tablets only: on a computer,
 * Windows Hello or a password manager would take it, not a finger. The
 * browser's « mobile » hint first, then its name.
 */
export async function isMobileDevice(): Promise<boolean> {
  const all = await headers();
  return isMobileBrowser(all.get('sec-ch-ua-mobile'), all.get('user-agent'));
}

/** The key made on this device, if any: the pad shows the fingerprint. */
export async function deviceKey(): Promise<string | null> {
  const value = (await cookies()).get(DEVICE_KEY_COOKIE)?.value;
  return value && KEY_RE.test(value) ? value : null;
}

export async function rememberDeviceKey(credentialId: string) {
  (await cookies()).set(DEVICE_KEY_COOKIE, credentialId, options);
}

export async function forgetDeviceKey() {
  (await cookies()).delete(DEVICE_KEY_COOKIE);
}

/** « Plus tard »: the offer after a sign-in is not made again here. */
export async function offerDeclined(): Promise<boolean> {
  return (await cookies()).get(OFFER_COOKIE)?.value === 'non';
}

export async function declineOffer() {
  (await cookies()).set(OFFER_COOKIE, 'non', options);
}
