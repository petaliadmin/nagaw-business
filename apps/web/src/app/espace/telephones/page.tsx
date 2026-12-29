import { roleHasPermission, type HandsetDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import {
  PAGE_ACTION,
  PageAction,
  TradeNote,
  TradeRow,
  TradeTag,
} from '@/components/trade/parts';
import { PhoneArt } from '@/components/trade/phones/phone-art';
import { TradeSearch } from '@/components/trade/search-field';
import { shopMoney } from '@/components/trade/shop-money';
import { TradeIcon } from '@/components/trade/trade-icon';
import { Alert } from '@/components/ui/alert';
import { buttonClasses } from '@/components/ui/button-styles';
import { PageFallback } from '@/components/ui/page-fallback';
import { handsetWords } from '@/lib/telephony';
import { requirePhoneShop } from '@/lib/workspace/phone-shop';

export const metadata: Metadata = { title: 'Téléphones — Nagaw Business' };

/** « Téléphones »: those in the shop, one by one (ADR-091). */
async function Handsets({ searchParams }: PageProps<'/espace/telephones'>) {
  const shop = await requirePhoneShop();
  if (!shop) return null;
  const { organization, api } = shop;
  const raw = await searchParams;
  const q = typeof raw.q === 'string' ? raw.q.trim().slice(0, 60) : '';
  const handsets = await api<HandsetDto[]>(
    `/handsets?${new URLSearchParams({ state: 'stock', ...(q && { q }) })}`,
  );
  if (!handsets.ok)
    return (
      <Alert tone="error">Téléphones indisponibles : {handsets.message}</Alert>
    );
  const money = shopMoney(organization);
  const canAdd = roleHasPermission(organization.role, 'stock.receive');
  const canSell = roleHasPermission(organization.role, 'sales.create');
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Téléphones</TradePageTitle>
      <TradeSearch
        action="/espace/telephones"
        label="Chercher un téléphone"
        placeholder="Nom, ou fin de l’IMEI"
        value={q}
      />
      {canAdd && (
        <Link
          href="/espace/telephones/ajouter"
          className={buttonClasses('secondary', 'self-start')}
        >
          Ajouter un téléphone
        </Link>
      )}
      {handsets.data.length === 0 ? (
        q ? (
          <p>Aucun téléphone en boutique pour « {q} ».</p>
        ) : (
          <TradeNote tone="neutral" icon="phone">
            Ajoutez vos téléphones par leur IMEI : chacun aura son passeport,
            avec sa garantie et son histoire.
          </TradeNote>
        )
      ) : (
        <ul aria-label="En boutique">
          {handsets.data.map((handset) => (
            <li key={handset.id}>
              <Link
                href={`/espace/telephones/${handset.id}`}
                prefetch={false}
                className="block"
              >
                <TradeRow
                  lead={<PhoneArt width={34} />}
                  title={handset.product.name}
                  detail={
                    <>
                      {handsetWords(handset)}
                      <br />
                      IMEI finit par {handset.imei.slice(-4)}
                    </>
                  }
                >
                  <span className="flex flex-col items-end gap-[3px]">
                    {money(handset.product.salePrice)}
                    {handset.checked !== 12 && (
                      <TradeTag tone="warning">À contrôler</TradeTag>
                    )}
                  </span>
                </TradeRow>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {canSell && (
        <PageAction>
          <Link href="/espace/telephones/vendre" className={PAGE_ACTION}>
            <TradeIcon name="scan" stroke={2.6} />
            Vendre un téléphone
          </Link>
        </PageAction>
      )}
    </div>
  );
}

export default function HandsetsPage(props: PageProps<'/espace/telephones'>) {
  return (
    <Suspense fallback={<PageFallback />}>
      <Handsets {...props} />
    </Suspense>
  );
}
