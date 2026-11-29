import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageFallback } from '@/components/ui/page-fallback';
import { knownPhone } from '@/lib/auth/known-phone';
import { deviceKey, passkeysEnabled } from '@/lib/auth/passkeys';
import { KnownPhoneSignInForm, SignInForm } from './sign-in-form';

export const metadata: Metadata = { title: 'Connexion — Nagaw Business' };

/**
 * The code on the pad everywhere, the whole screen without scrolling
 * (ADR-076). Only the code when this device knows the number (ADR-059),
 * the fingerprint when it has a key. The e-mail accounts of before
 * ADR-058 still sign in at /connexion/email, a link the team gives them.
 */
async function SignIn() {
  const [phone, key, passkeys] = await Promise.all([
    knownPhone(),
    deviceKey(),
    passkeysEnabled(),
  ]);
  return phone ? (
    <KnownPhoneSignInForm phone={phone} passkey={passkeys && key !== null} />
  ) : (
    <SignInForm passkeys={passkeys} />
  );
}

export default function SignInPage() {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <SignIn />
    </Suspense>
  );
}
