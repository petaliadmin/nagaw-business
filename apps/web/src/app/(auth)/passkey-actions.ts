'use server';

import {
  passkeyRegistrationSchema,
  passkeySignInSchema,
  type PasskeyDto,
  type PasskeyOptionsDto,
  type PasskeySessionDto,
} from '@nagaw/shared';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { ApiResult } from '@/lib/api/call-api';
import { apiAsUser, apiPublic, getSession } from '@/lib/api/server';
import { keepSession } from '@/lib/auth/keep-session';
import { rememberPhone } from '@/lib/auth/known-phone';
import {
  declineOffer,
  deviceKey,
  forgetDeviceKey,
  rememberDeviceKey,
} from '@/lib/auth/passkeys';
import { safeNextPath } from '@/lib/auth/redirect';

/**
 * The fingerprint (ADR-076). The phone's answers go to the API as they
 * are: the API checks every signature, every challenge and the code.
 */

export type PasskeyStep =
  | { ok: true; challengeId: string; options: Record<string, unknown> }
  | { ok: false; message: string };

export type PasskeyResult = { ok: false; message: string; code?: string };

const UNREACHABLE =
  'Connexion impossible pour le moment. Vérifiez internet et réessayez.';

function message(result: Extract<ApiResult<unknown>, { ok: false }>) {
  if (result.code === 'API_UNREACHABLE' || result.status === 0)
    return UNREACHABLE;
  return result.message;
}

export async function passkeySignInOptions(): Promise<PasskeyStep> {
  const result = await apiPublic<PasskeyOptionsDto>(
    '/auth/passkeys/sign-in/options',
    { method: 'POST' },
  );
  return result.ok
    ? { ok: true, ...result.data }
    : { ok: false, message: message(result) };
}

export async function passkeySignIn(
  values: unknown,
  next: string | null,
): Promise<PasskeyResult> {
  const parsed = passkeySignInSchema.safeParse(values);
  if (!parsed.success)
    return { ok: false, message: 'Empreinte non reconnue. Réessayez.' };
  const result = await apiPublic<PasskeySessionDto>('/auth/passkeys/sign-in', {
    method: 'POST',
    body: parsed.data,
  });
  if (!result.ok) {
    // The key no longer opens the account: the pad shows the code only.
    if (result.code === 'PASSKEY_EXPIRED') await forgetDeviceKey();
    return { ok: false, message: message(result), code: result.code };
  }
  const refused = await keepSession(result.data);
  if (refused) return { ok: false, message: refused.message ?? UNREACHABLE };
  await rememberPhone(result.data.phone);
  await rememberDeviceKey(result.data.credentialId);
  redirect(safeNextPath(next ?? undefined));
}

async function signedIn() {
  const session = await getSession();
  if (session.status !== 'signed-in') redirect('/connexion');
  return session;
}

export async function passkeyRegistrationOptions(): Promise<PasskeyStep> {
  const session = await signedIn();
  const result = await apiAsUser<PasskeyOptionsDto>(session.accessToken, {
    method: 'POST',
    path: '/auth/passkeys/registration/options',
  });
  return result.ok
    ? { ok: true, ...result.data }
    : { ok: false, message: message(result) };
}

export async function registerPasskey(
  values: unknown,
  next: string | null,
): Promise<PasskeyResult> {
  const session = await signedIn();
  const parsed = passkeyRegistrationSchema.safeParse(values);
  if (!parsed.success)
    return { ok: false, message: 'Le téléphone n’a pas validé l’empreinte.' };
  const result = await apiAsUser<PasskeyDto>(session.accessToken, {
    method: 'POST',
    path: '/auth/passkeys/registration',
    body: parsed.data,
  });
  if (!result.ok)
    return { ok: false, message: message(result), code: result.code };
  await rememberDeviceKey(result.data.credentialId);
  redirect(safeNextPath(next ?? undefined));
}

/** « Plus tard »: not offered again on this device. */
export async function skipPasskey(next: string | null): Promise<void> {
  await declineOffer();
  redirect(safeNextPath(next ?? undefined));
}

/** Takes a key away (a lost phone, a change of mind). */
export async function removePasskey(id: string): Promise<PasskeyResult | null> {
  const session = await signedIn();
  const keys = await apiAsUser<PasskeyDto[]>(session.accessToken, {
    path: '/auth/passkeys',
  });
  const result = await apiAsUser<null>(session.accessToken, {
    method: 'POST',
    path: `/auth/passkeys/${encodeURIComponent(id)}/remove`,
  });
  if (!result.ok) return { ok: false, message: message(result) };
  const mine = await deviceKey();
  if (keys.ok && keys.data.some((k) => k.id === id && k.credentialId === mine))
    await forgetDeviceKey();
  refresh();
  return null;
}
