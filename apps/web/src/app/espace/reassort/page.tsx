import { roleHasPermission, type RestockDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requirePharmacy } from '@/lib/workspace/pharmacy';
import { TradeNote, TradeRow, TradeTag } from '@/components/trade/parts';
import { TradeIcon } from '@/components/trade/trade-icon';
import { boxes, bySupplier, orderMessage } from '@/lib/pharmacy';
import { whatsappLink } from '@/lib/sales/ticket';

export const metadata: Metadata = { title: 'Commandes — Nagaw Business' };

/** « Commandes » (ADR-094): what is missing, by supplier. */
async function Restock() {
  const shop = await requirePharmacy();
  if (!shop) return null;
  const { organization, api } = shop;
  if (!roleHasPermission(organization.role, 'catalog.read'))
    return <Alert>Votre rôle ne permet pas de voir le stock.</Alert>;
  const items = await api<RestockDto[]>('/pharmacy/restock');
  if (!items.ok)
    return <Alert tone="error">Liste indisponible : {items.message}</Alert>;
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[20px]">
      <TradePageTitle>Commandes</TradePageTitle>
      {items.data.length === 0 ? (
        <TradeNote tone="success" icon="ok">
          Rien à commander : aucun médicament n’est sous son seuil d’alerte.
        </TradeNote>
      ) : (
        bySupplier(items.data).map(({ supplier, items: list }) => (
          <section
            key={supplier?.id ?? 'aucun'}
            aria-label={supplier?.name ?? 'Sans fournisseur'}
          >
            <div className="flex items-center justify-between gap-[12px]">
              <h2 className="metier-title min-w-0 text-[1.375rem] break-words">
                {supplier?.name ?? 'Sans fournisseur'}
              </h2>
              {supplier?.phone && (
                <a
                  href={whatsappLink(
                    orderMessage(list, organization.name),
                    supplier.phone,
                    organization.phoneCountryCode,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Commander à ${supplier.name} sur WhatsApp`}
                  className="flex h-[44px] shrink-0 items-center gap-[8px] rounded-[22px] bg-gold px-[16px] font-bold text-night hover:bg-gold-strong"
                >
                  <TradeIcon name="send" size={20} />
                  Écrire
                </a>
              )}
            </div>
            <ul>
              {list.map((item) => (
                <li key={item.productId}>
                  <Link
                    href={`/espace/produits/${item.productId}`}
                    prefetch={false}
                    className="block"
                  >
                    <TradeRow
                      title={item.name}
                      detail={`Alerte à ${boxes(item.threshold, item.unit)}`}
                    >
                      <TradeTag
                        tone={item.stockQuantity <= 0 ? 'danger' : 'warning'}
                      >
                        {item.stockQuantity <= 0
                          ? 'Épuisé'
                          : `Reste ${item.stockQuantity.toLocaleString('fr')}`}
                      </TradeTag>
                    </TradeRow>
                  </Link>
                </li>
              ))}
            </ul>
            {!supplier && (
              <p className="pt-[8px] text-ink-muted">
                Choisissez le fournisseur à la prochaine livraison : ils se
                rangeront sous son nom.
              </p>
            )}
          </section>
        ))
      )}
    </div>
  );
}

export default function RestockPage() {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Restock />
    </Suspense>
  );
}
