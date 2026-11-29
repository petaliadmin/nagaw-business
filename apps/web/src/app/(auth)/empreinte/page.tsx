import type { PasskeyDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Alert } from '@/components/ui/alert';
import { buttonClasses } from '@/components/ui/button-styles';
import { PageFallback } from '@/components/ui/page-fallback';
import { apiAsUser, getSession } from '@/lib/api/server';
import { deviceKey, passkeysEnabled } from '@/lib/auth/passkeys';
import { safeNextPath } from '@/lib/auth/redirect';
import { ActivatePasskey } from './activate';
import { KeysList } from './keys-list';

export const metadata: Metadata = {
  title: 'Empreinte — Nagaw Business',
  robots: { index: false },
};

/**
 * The fingerprint (ADR-076): offered once after a sign-in by code
 * (`?suite=`), or opened from the account to turn it on or off.
 */
async function Passkeys({ searchParams }: PageProps<'/empreinte'>) {
  const params = await searchParams;
  const suite = typeof params.suite === 'string' ? params.suite : null;
  const next = safeNextPath(suite ?? undefined);
  const session = await getSession();
  if (session.status !== 'signed-in')
    redirect(`/connexion?next=${encodeURIComponent('/empreinte')}`);
  if (!(await passkeysEnabled())) {
    if (suite) redirect(next);
    return (
      <Alert>
        La connexion par empreinte n’est pas encore disponible. Votre code
        secret reste votre façon de vous connecter.
      </Alert>
    );
  }
  const [keys, mine] = await Promise.all([
    apiAsUser<PasskeyDto[]>(session.accessToken, { path: '/auth/passkeys' }),
    deviceKey(),
  ]);
  if (!keys.ok)
    return <Alert tone="error">Empreinte indisponible : {keys.message}</Alert>;
  const here = keys.data.some((k) => k.credentialId === mine);

  if (!here) return <ActivatePasskey next={suite} offered={suite !== null} />;
  return (
    <div className="flex flex-1 flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-[1.75rem] leading-tight font-black">Empreinte</h1>
        <p className="text-ink-muted">
          Sur ce téléphone, votre empreinte ouvre Nagaw. Votre code secret
          marche toujours.
        </p>
      </div>
      <KeysList keys={keys.data} thisDevice={mine} />
      <p className="text-sm text-ink-muted">
        Téléphone perdu ? Retirez-le ici : son empreinte n’ouvrira plus votre
        compte.
      </p>
      <div className="flex-1" />
      <Link href={next} className={buttonClasses('primary')}>
        Continuer
      </Link>
    </div>
  );
}

export default function PasskeysPage(props: PageProps<'/empreinte'>) {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <Passkeys {...props} />
    </Suspense>
  );
}
