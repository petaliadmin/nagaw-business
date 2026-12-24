import {
  roleHasPermission,
  WORKSITE_KINDS,
  WORKSITE_LABELS,
  type ProductDto,
  type WorksiteSettingsDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { RecipeForm } from '@/components/trade/hardware/recipe-form';
import { TradeNote } from '@/components/trade/parts';
import { Alert } from '@/components/ui/alert';
import { FoldCard } from '@/components/ui/fold-card';
import { PageFallback } from '@/components/ui/page-fallback';
import { apiAsUser } from '@/lib/api/server';
import { requireReadyWorkspace } from '@/lib/workspace/load';

export const metadata: Metadata = { title: 'Dosages — Nagaw Business' };

/** « Vos dosages »: how much of each material, for each kind of work. */
async function Rates() {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  if (organization.trade !== 'quincaillerie') redirect('/espace');
  if (!roleHasPermission(organization.role, 'organization.update'))
    return <Alert>Le propriétaire règle les dosages.</Alert>;
  const api = <T,>(path: string) =>
    apiAsUser<T>(accessToken, { path, organizationId: organization.id });
  const [settings, products] = await Promise.all([
    api<WorksiteSettingsDto>('/worksites/settings'),
    api<ProductDto[]>('/products?kind=product'),
  ]);
  if (!settings.ok || !products.ok)
    return (
      <Alert tone="error">
        Dosages indisponibles :{' '}
        {!settings.ok ? settings.message : !products.ok && products.message}
      </Alert>
    );
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <h1 className="metier-title text-[1.75rem] md:text-[2.25rem]">
        Vos dosages
      </h1>
      <TradeNote tone="neutral" icon="calc">
        Des quantités courantes sont proposées. Mettez les vôtres, avec un maçon
        de confiance : elles servent à tous vos devis.
      </TradeNote>
      {WORKSITE_KINDS.map((kind) => (
        <FoldCard key={kind} title={WORKSITE_LABELS[kind]}>
          <RecipeForm
            organizationId={organization.id}
            kind={kind}
            recipe={settings.data.recipes[kind]}
            products={products.data.map(({ id, name, unit }) => ({
              id,
              name,
              unit,
            }))}
          />
        </FoldCard>
      ))}
    </div>
  );
}

export default function RatesPage() {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <Rates />
    </Suspense>
  );
}
