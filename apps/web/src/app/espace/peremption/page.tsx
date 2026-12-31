import {
  roleHasPermission,
  type LotDto,
  type PharmacyDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requirePharmacy } from '@/lib/workspace/pharmacy';
import {
  BigAmount,
  ChipLink,
  ChipRow,
  TradeNote,
} from '@/components/trade/parts';
import {
  LotActions,
  LotList,
  PharmacySettingsForm,
} from '@/components/trade/pharmacy/lot-forms';
import { PrintButton } from '@/components/trade/pharmacy/print-button';
import { shopMoney } from '@/components/trade/shop-money';
import { FoldCard } from '@/components/ui/fold-card';
import { HORIZONS, horizonOf, returnMessage, splitLots } from '@/lib/pharmacy';
import { whatsappLink } from '@/lib/sales/ticket';

export const metadata: Metadata = { title: 'Péremption — Nagaw Business' };

/** « Péremption » (ADR-094): the money to save before the date. */
async function Expiries({ searchParams }: PageProps<'/espace/peremption'>) {
  const shop = await requirePharmacy();
  if (!shop) return null;
  const { organization, api } = shop;
  const { role } = organization;
  if (!roleHasPermission(role, 'catalog.read'))
    return <Alert>Votre rôle ne permet pas de voir les lots.</Alert>;
  const [pharmacy, lots] = await Promise.all([
    api<PharmacyDto>('/pharmacy'),
    api<LotDto[]>('/pharmacy/lots'),
  ]);
  if (!pharmacy.ok || !lots.ok)
    return (
      <Alert tone="error">
        Lots indisponibles :{' '}
        {!pharmacy.ok ? pharmacy.message : !lots.ok && lots.message}
      </Alert>
    );
  const { settings, today } = pharmacy.data;
  const { jours } = await searchParams;
  const within = horizonOf(jours, settings.alertDays);
  const { expired, soon, value } = splitLots(lots.data, today, within);
  const money = shopMoney(organization);
  const rights = {
    organizationId: organization.id,
    canReceive: roleHasPermission(role, 'stock.receive'),
    canMove: roleHasPermission(role, 'stock.move'),
  };
  const returnHref = (lot: LotDto) =>
    lot.supplier?.phone
      ? whatsappLink(
          returnMessage(lot, organization.name),
          lot.supplier.phone,
          organization.phoneCountryCode,
        )
      : null;
  const list = {
    ...rights,
    returnHrefs: Object.fromEntries(
      [...expired, ...soon].map((lot) => [lot.id, returnHref(lot)]),
    ),
    today,
    currency: organization.defaultCurrency,
  };
  const [first] = soon;
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Péremption</TradePageTitle>
      {lots.data.length === 0 && (
        <TradeNote tone="neutral" icon="box">
          Aucun lot rangé pour l’instant. Ouvrez un médicament dans « Stock »,
          puis « Lots et casier ».
        </TradeNote>
      )}
      {expired.length > 0 && (
        <section aria-labelledby="perimes">
          <h2
            id="perimes"
            className="text-[1.0625rem] font-bold text-danger-ink"
          >
            Périmés, à retirer du rayon
          </h2>
          <LotList {...list} label="Lots périmés" lots={expired} />
        </section>
      )}
      <div>
        <p className="font-semibold">Argent à sauver</p>
        <BigAmount>{money(value)}</BigAmount>
        <p className="text-ink-muted">
          {soon.length === 0
            ? 'Aucun lot ne périme'
            : soon.length > 1
              ? `${soon.length} lots périment`
              : 'Un lot périme'}{' '}
          dans moins de {within} jours
        </p>
      </div>
      <div className="print:hidden">
        <ChipRow label="Dans combien de temps ?">
          {Object.entries(HORIZONS).map(([days, label]) => (
            <ChipLink
              key={days}
              href={`/espace/peremption?jours=${days}`}
              chosen={within === Number(days)}
            >
              {label}
            </ChipLink>
          ))}
        </ChipRow>
      </div>
      {soon.length > 0 && (
        <LotList {...list} label="Lots à vendre vite" lots={soon} />
      )}
      {first && (
        <section aria-labelledby="que-faire" className="print:hidden">
          <h2 id="que-faire" className="text-[1.0625rem] font-bold">
            Que faire de « {first.product.name} » ?
          </h2>
          <LotActions
            key={first.id}
            {...rights}
            lot={first}
            returnHref={returnHref(first)}
          />
        </section>
      )}
      {roleHasPermission(role, 'organization.update') && (
        <div className="print:hidden">
          <FoldCard title="Casier et alertes">
            <PharmacySettingsForm
              organizationId={organization.id}
              settings={settings}
              team={null}
            />
          </FoldCard>
        </div>
      )}
      {soon.length + expired.length > 0 && (
        <PrintButton>Imprimer la liste</PrintButton>
      )}
    </div>
  );
}

export default function ExpiriesPage(props: PageProps<'/espace/peremption'>) {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Expiries {...props} />
    </Suspense>
  );
}
