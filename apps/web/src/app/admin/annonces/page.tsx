import type { AdminLoginAdDto } from '@nagaw/shared';
import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { buttonClasses } from '@/components/ui/button-styles';
import { EmptyState } from '@/components/ui/empty-state';
import { FoldCard } from '@/components/ui/fold-card';
import { PageFallback } from '@/components/ui/page-fallback';
import { PageHeader } from '@/components/ui/page-header';
import { requirePlatformAdmin } from '@/lib/admin/load';
import { apiAsUser } from '@/lib/api/server';
import { formatDateTime } from '@/lib/format';
import { adminLoginAdImageUrl } from '@/lib/login-ads';
import { ArchiveLoginAdForm, LoginAdForm } from './ad-forms';

export const metadata: Metadata = {
  title: 'Annonces de connexion — Administration',
};

const day = (iso: string) =>
  new Intl.DateTimeFormat('fr', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));

function period(ad: AdminLoginAdDto) {
  if (ad.startsOn && ad.endsOn)
    return `Du ${day(ad.startsOn)} au ${day(ad.endsOn)}`;
  if (ad.startsOn) return `À partir du ${day(ad.startsOn)}`;
  if (ad.endsOn) return `Jusqu’au ${day(ad.endsOn)}`;
  return 'Sans date de fin';
}

function status(ad: AdminLoginAdDto) {
  if (ad.archivedAt) return { label: 'Archivée', tone: 'neutral' } as const;
  if (ad.shownNow) return { label: 'Affichée', tone: 'success' } as const;
  if (!ad.active) return { label: 'Hors ligne', tone: 'neutral' } as const;
  return { label: 'Hors période', tone: 'warning' } as const;
}

async function Ads({ searchParams }: PageProps<'/admin/annonces'>) {
  const admin = await requirePlatformAdmin();
  if (!admin) return null;
  const all = (await searchParams).archivees === '1';
  const result = await apiAsUser<AdminLoginAdDto[]>(admin.accessToken, {
    path: `/admin/login-ads${all ? '?archived=include' : ''}`,
  });
  return (
    <>
      <PageHeader
        title="Annonces de connexion"
        description="Sur ordinateur, elles remplacent la présentation Nagaw dans le panneau violet de la connexion et de l’inscription. Sans annonce affichée, la présentation revient."
      />
      <FoldCard title="Nouvelle annonce" icon={Plus}>
        <LoginAdForm />
      </FoldCard>
      <nav aria-label="Annonces affichées" className="flex flex-wrap gap-2">
        <Link
          href="/admin/annonces"
          aria-current={!all ? 'true' : undefined}
          className={buttonClasses(!all ? 'primary' : 'secondary')}
        >
          En cours
        </Link>
        <Link
          href="/admin/annonces?archivees=1"
          aria-current={all ? 'true' : undefined}
          className={buttonClasses(all ? 'primary' : 'secondary')}
        >
          Avec les archivées
        </Link>
      </nav>
      {!result.ok ? (
        <Alert tone="error">Annonces indisponibles : {result.message}</Alert>
      ) : result.data.length === 0 ? (
        <EmptyState title="Aucune annonce : la connexion montre la présentation Nagaw" />
      ) : (
        <ul aria-label="Liste des annonces" className="flex flex-col gap-3">
          {result.data.map((ad) => {
            const { label, tone } = status(ad);
            const imageUrl = ad.imageVersion
              ? adminLoginAdImageUrl(ad.id, ad.imageVersion)
              : null;
            return (
              <li
                key={ad.id}
                className="flex flex-col gap-4 rounded-3xl bg-surface p-4 md:p-6"
              >
                <div className="flex flex-wrap items-start gap-4">
                  {/* The sign-in panel in small: what visitors will see. */}
                  <div
                    aria-hidden
                    className="flex w-48 shrink-0 flex-col items-center gap-2 rounded-2xl bg-brand-strong p-3 text-center text-white"
                  >
                    {imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={imageUrl}
                        alt=""
                        className="max-h-24 w-full rounded-xl bg-white object-cover"
                      />
                    )}
                    <span className="text-sm leading-tight font-black break-words">
                      {ad.title}
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold break-words">
                        {ad.title}
                      </h2>
                      <Badge tone={tone}>{label}</Badge>
                    </div>
                    {ad.body && <p className="break-words">{ad.body}</p>}
                    <p className="text-ink-muted">
                      {period(ad)} · ordre {ad.position}
                    </p>
                    {ad.linkUrl && (
                      <p className="text-ink-muted break-all">
                        Bouton « {ad.linkLabel || 'En savoir plus'} » →{' '}
                        {ad.linkUrl}
                      </p>
                    )}
                    {ad.archivedAt && (
                      <p className="text-ink-muted">
                        Archivée le {formatDateTime(ad.archivedAt, 'UTC')} (UTC)
                      </p>
                    )}
                  </div>
                </div>
                {!ad.archivedAt && (
                  <FoldCard title={`Modifier « ${ad.title} »`}>
                    <div className="flex flex-col gap-6">
                      <LoginAdForm ad={ad} imageUrl={imageUrl} />
                      <ArchiveLoginAdForm ad={ad} />
                    </div>
                  </FoldCard>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default function AdminLoginAdsPage(props: PageProps<'/admin/annonces'>) {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Ads {...props} />
    </Suspense>
  );
}
