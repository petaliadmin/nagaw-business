import {
  roleHasPermission,
  type StockSummaryDto,
  type TelephonyTodayDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { TradeNote, TradeRow, TradeTag } from '@/components/trade/parts';
import { Alert } from '@/components/ui/alert';
import { buttonClasses } from '@/components/ui/button-styles';
import { PageFallback } from '@/components/ui/page-fallback';
import { formatQuantity } from '@/lib/catalog/labels';
import { requirePhoneShop } from '@/lib/workspace/phone-shop';

export const metadata: Metadata = { title: 'Pièces — Nagaw Business' };

/** « Pièces »: what the repairs wait for, then what runs out (ADR-091). */
async function Parts() {
  const shop = await requirePhoneShop();
  if (!shop) return null;
  const { organization, api } = shop;
  const [today, stock] = await Promise.all([
    api<TelephonyTodayDto>('/telephony/today'),
    api<StockSummaryDto>('/stock/summary'),
  ]);
  if (!today.ok || !stock.ok)
    return (
      <Alert tone="error">
        Pièces indisponibles :{' '}
        {!today.ok ? today.message : !stock.ok && stock.message}
      </Alert>
    );
  const { parts } = today.data;
  const waited = new Set(parts.map((part) => part.product.id));
  const low = stock.data.alerts.filter((product) => !waited.has(product.id));
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Pièces</TradePageTitle>
      <section aria-labelledby="pour-reparer">
        <h2 id="pour-reparer" className="text-[1.0625rem] font-bold">
          Pour les réparations en cours
        </h2>
        {parts.length === 0 ? (
          <p className="py-[8px]">
            Aucune pièce du stock n’est attendue. Sur une réparation, choisissez
            la pièce sous ce qui est cassé : elle sortira du stock au moment de
            rendre le téléphone.
          </p>
        ) : (
          <ul>
            {parts.map((part) => (
              <li key={part.product.id}>
                <Link
                  href={`/espace/produits/${part.product.id}`}
                  prefetch={false}
                  className="block"
                >
                  <TradeRow
                    title={part.product.name}
                    detail={`Il en faut ${part.needed}, il en reste ${Math.max(part.stock, 0)}`}
                  >
                    {part.needed > part.stock ? (
                      <TradeTag tone="warning">Commander</TradeTag>
                    ) : (
                      <TradeTag tone="success">En stock</TradeTag>
                    )}
                  </TradeRow>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="bientot-fini">
        <h2 id="bientot-fini" className="text-[1.0625rem] font-bold">
          Bientôt finis
        </h2>
        {low.length === 0 ? (
          <p className="py-[8px]">Rien à racheter dans vos autres produits.</p>
        ) : (
          <ul>
            {low.map((product) => (
              <li key={product.id}>
                <Link
                  href={`/espace/produits/${product.id}`}
                  prefetch={false}
                  className="block"
                >
                  <TradeRow
                    title={product.name}
                    detail={
                      product.stockLevel === 'out'
                        ? 'Il n’en reste plus'
                        : `Il reste ${formatQuantity(product.stockQuantity, product.unit)}`
                    }
                  >
                    <TradeTag
                      tone={product.stockLevel === 'out' ? 'danger' : 'warning'}
                    >
                      Racheter
                    </TradeTag>
                  </TradeRow>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {roleHasPermission(organization.role, 'organization.update') && (
        <Link
          href="/espace/telephones/tarifs"
          className={buttonClasses('secondary', 'self-start')}
        >
          Vos tarifs de réparation
        </Link>
      )}
      {roleHasPermission(organization.role, 'catalog.manage') && (
        <TradeNote tone="neutral" icon="box">
          Une pièce est un produit comme un autre :{' '}
          <Link
            href="/espace/produits/nouveau"
            className="underline underline-offset-4"
          >
            ajoutez-la
          </Link>{' '}
          avec son stock et son alerte.
        </TradeNote>
      )}
    </div>
  );
}

export default function PartsPage() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Parts />
    </Suspense>
  );
}
