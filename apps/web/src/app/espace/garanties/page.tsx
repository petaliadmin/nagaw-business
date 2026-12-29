import { warrantyLeft, type HandsetDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { ChipLink, ChipRow, TradeRow } from '@/components/trade/parts';
import { WarrantyRing } from '@/components/trade/phones/warranty-ring';
import { TradeSearch } from '@/components/trade/search-field';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { todayIn } from '@/lib/format';
import { longDate } from '@/lib/telephony';
import { requirePhoneShop } from '@/lib/workspace/phone-shop';

export const metadata: Metadata = { title: 'Garanties — Nagaw Business' };

/** « Garanties »: what is still covered, the soonest to end first. */
async function Guarantees({ searchParams }: PageProps<'/espace/garanties'>) {
  const shop = await requirePhoneShop();
  if (!shop) return null;
  const { organization, api } = shop;
  const raw = await searchParams;
  const q = typeof raw.q === 'string' ? raw.q.trim().slice(0, 60) : '';
  const over = raw.vue === 'finies';
  const handsets = await api<HandsetDto[]>(
    `/handsets?${new URLSearchParams({ state: 'sold', ...(q && { q }) })}`,
  );
  if (!handsets.ok)
    return (
      <Alert tone="error">Garanties indisponibles : {handsets.message}</Alert>
    );
  const today = todayIn(organization.timezone);
  const covered = handsets.data.filter((h) => h.sale!.warrantyUntil);
  const running = covered.filter((h) => h.sale!.warrantyUntil! >= today);
  const rows = (
    over ? covered.filter((h) => h.sale!.warrantyUntil! < today) : running
  ).sort((a, b) => {
    const order = a.sale!.warrantyUntil!.localeCompare(b.sale!.warrantyUntil!);
    return over ? -order : order;
  });
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Garanties</TradePageTitle>
      <TradeSearch
        action="/espace/garanties"
        label="Chercher une garantie"
        placeholder="Nom, ou fin de l’IMEI"
        value={q}
        hidden={{ vue: over ? 'finies' : '' }}
      />
      <ChipRow label="Garanties">
        <ChipLink href="/espace/garanties" chosen={!over}>
          En cours {running.length}
        </ChipLink>
        <ChipLink href="/espace/garanties?vue=finies" chosen={over}>
          Finies {covered.length - running.length}
        </ChipLink>
      </ChipRow>
      {rows.length === 0 ? (
        <p className="text-[1.0625rem]">
          {over
            ? 'Aucune garantie finie.'
            : 'Aucune garantie en cours. Elle commence le jour où vous vendez un téléphone par son IMEI.'}
        </p>
      ) : (
        <ul aria-label="Téléphones garantis">
          {rows.map((handset) => (
            <li key={handset.id}>
              <Link
                href={`/espace/telephones/${handset.id}`}
                prefetch={false}
                className="block"
              >
                <TradeRow
                  lead={
                    <WarrantyRing
                      small
                      {...warrantyLeft(handset.sale!, today)}
                    />
                  }
                  title={handset.product.name}
                  detail={
                    <>
                      {[
                        handset.sale!.customer?.name,
                        `IMEI finit par ${handset.imei.slice(-4)}`,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                      <br />
                      Jusqu’au {longDate(handset.sale!.warrantyUntil!)}
                    </>
                  }
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function GuaranteesPage(props: PageProps<'/espace/garanties'>) {
  return (
    <Suspense fallback={<PageFallback />}>
      <Guarantees {...props} />
    </Suspense>
  );
}
