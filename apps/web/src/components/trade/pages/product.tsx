import {
  formatRate,
  perUnit,
  type ProductDto,
  type StockMovementDto,
} from '@nagaw/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import type { ApiResult } from '@/lib/api/call-api';
import {
  formatQuantity,
  formatQuantityChange,
  MOVEMENT_LABELS,
} from '@/lib/catalog/labels';
import { formatContact, formatDateTime } from '@/lib/format';
import { tradeMoney } from '../money';
import {
  BigAmount,
  ChipLink,
  ChipRow,
  PAGE_ACTION,
  PageAction,
  TradeNote,
  TradeRow,
  TradeTag,
} from '../parts';
import { ProductArt } from '../product-art';
import { TradeIcon } from '../trade-icon';

const TITLE = 'metier-title mt-[10px] text-[1.5rem]';

/** One product of a trade (ADR-085): what is left, then what to do. */
export function ProductPage({
  product: p,
  movements,
  currency,
  timeZone,
  canManage,
  canReceive,
  stockForms,
  units,
  status,
  lotsHref = null,
}: {
  product: ProductDto;
  movements: ApiResult<StockMovementDto[]>;
  currency: string;
  timeZone: string;
  canManage: boolean;
  canReceive: boolean;
  stockForms: ReactNode;
  units: ReactNode;
  status: ReactNode;
  /** The lots of a medicine (ADR-094). */
  lotsHref?: string | null;
}) {
  const money = (value: number) => tradeMoney(value, currency);
  const margin =
    p.purchasePrice !== null ? p.salePrice - p.purchasePrice : null;
  const hasLabels =
    p.kind === 'product' &&
    (p.barcode !== null || p.units.some((unit) => unit.barcode));
  const price = p.openPrice
    ? p.salePrice > 0
      ? `Prix à taper, souvent ${money(p.salePrice)}`
      : 'Prix à taper à chaque vente'
    : `${money(p.salePrice)} ${perUnit(p.unit)}`;
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <header className="flex items-center gap-[14px]">
        <span className="flex size-[104px] shrink-0 items-center justify-center rounded-[18px] bg-trade-card">
          <ProductArt product={p} className="size-[80px]" />
        </span>
        <div className="flex min-w-0 flex-col items-start gap-[4px]">
          <h1 className="metier-title text-[1.75rem] break-words md:text-[2.25rem]">
            {p.name}
          </h1>
          <p className="text-[1.125rem] font-bold">{price}</p>
          {p.wholesalePrice !== null && (
            <p className="font-semibold">
              Prix de gros : {money(p.wholesalePrice)}
            </p>
          )}
          {(p.category || p.kind === 'service') && (
            <TradeTag tone="neutral">{p.category?.name ?? 'Service'}</TradeTag>
          )}
        </div>
      </header>

      {(canManage || hasLabels || lotsHref) && (
        <ChipRow label="Ce produit">
          {lotsHref && (
            <ChipLink href={lotsHref} chosen={false}>
              Lots et casier
            </ChipLink>
          )}
          {canManage && (
            <ChipLink href={`/espace/produits/${p.id}/modifier`} chosen={false}>
              Modifier
            </ChipLink>
          )}
          {hasLabels && (
            <ChipLink
              href={`/espace/produits/${p.id}/etiquettes`}
              chosen={false}
            >
              Imprimer des étiquettes
            </ChipLink>
          )}
        </ChipRow>
      )}

      {p.kind === 'product' && (
        <section aria-labelledby="stock-title">
          <h2
            id="stock-title"
            className="text-[1rem] leading-[1.25] font-semibold"
          >
            Ce qui reste
          </h2>
          {p.trackStock ? (
            <BigAmount>{formatQuantity(p.stockQuantity, p.unit)}</BigAmount>
          ) : (
            <p className="text-[1rem] text-ink-muted">
              Le stock de ce produit n’est pas suivi.
            </p>
          )}
        </section>
      )}
      {p.trackStock && p.stockLevel !== 'ok' && (
        <TradeNote tone="warning" icon="cart">
          {p.stockLevel === 'out' ? 'Il n’en reste plus. ' : 'Bientôt épuisé. '}
          Pensez à en racheter.
        </TradeNote>
      )}
      {stockForms}
      {units}

      {p.trackStock && (
        <section aria-labelledby="movements">
          <h2 id="movements" className={TITLE}>
            Entrées et sorties
          </h2>
          {!movements.ok ? (
            <Alert tone="error">
              Mouvements indisponibles : {movements.message}
            </Alert>
          ) : movements.data.length === 0 ? (
            <p className="py-[14px] text-[1.0625rem]">
              Rien pour le moment : les entrées, les pertes et les inventaires
              apparaîtront ici.
            </p>
          ) : (
            <ul aria-label="Mouvements du stock">
              {movements.data.map((movement) => (
                <li key={movement.id}>
                  <TradeRow
                    title={MOVEMENT_LABELS[movement.kind]}
                    detail={
                      <>
                        {[
                          movement.supplier?.name,
                          movement.reason,
                          movement.unitCost !== null &&
                            `${money(movement.unitCost)} l’unité`,
                        ]
                          .filter(Boolean)
                          .map((detail) => (
                            <span key={String(detail)} className="block">
                              {detail}
                            </span>
                          ))}
                        {formatDateTime(movement.occurredAt, timeZone)},{' '}
                        {formatContact(movement.createdBy.email)}
                      </>
                    }
                  >
                    <span
                      className={
                        movement.quantity > 0
                          ? 'text-sales-ink'
                          : movement.quantity < 0
                            ? 'text-danger-ink'
                            : undefined
                      }
                    >
                      {formatQuantityChange(movement.quantity, p.unit)}
                    </span>
                  </TradeRow>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="details">
        <h2 id="details" className={TITLE}>
          Détails
        </h2>
        <dl>
          {[
            [
              p.kind === 'service' ? 'Ce qu’il vous coûte' : 'Prix d’achat',
              p.purchasePrice !== null
                ? money(p.purchasePrice)
                : 'Non renseigné',
            ],
            ...(margin !== null
              ? [['Ce que vous gagnez par unité', money(margin)]]
              : []),
            ...(p.trackStock && p.lowStockThreshold !== null
              ? [
                  [
                    'Alerte de stock',
                    `à ${formatQuantity(p.lowStockThreshold, p.unit)}`,
                  ],
                ]
              : []),
            [
              'Taxe comprise',
              p.taxRate
                ? `${p.taxRate.name}, ${formatRate(p.taxRate.rateBasisPoints)}`
                : 'Aucune',
            ],
            ...(p.kind === 'product'
              ? [['Code-barres', p.barcode ?? 'Aucun']]
              : []),
          ].map(([label, value]) => (
            <div
              key={label}
              className="flex min-h-[52px] items-center justify-between gap-[12px] border-b border-line text-[1.0625rem]"
            >
              <dt>{label}</dt>
              <dd className="text-right font-bold break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <div>{status}</div>
      {canReceive && (
        <PageAction>
          <Link
            href={`/espace/produits/${p.id}?recu=1#recu`}
            className={PAGE_ACTION}
          >
            <TradeIcon name="box" stroke={2.6} />
            J’ai reçu du stock
          </Link>
        </PageAction>
      )}
    </div>
  );
}
