import {
  lotsAfter,
  placeLabel,
  urgencyOf,
  type ProductDto,
  type SaleLotDto,
} from '@nagaw/shared';
import { formatCalendarDate } from '@/lib/format';
import { boxes } from '@/lib/pharmacy';
import { TradeNote, TradeRow, TradeTag } from '../parts';

/** The boxes to take for one medicine of the cart. */
export interface LotPick {
  productId: string;
  name: string;
  unit: ProductDto['unit'];
  /** The first to expire first; as many as it takes. */
  lots: (SaleLotDto & { taken: number; urgent: boolean })[];
}

/**
 * Which lots to take (ADR-094), from the copy kept on the phone: an advice,
 * also offline. What was sold here since is already out of the first lots.
 */
export function picksOf(
  all: readonly SaleLotDto[],
  cart: { product: ProductDto; quantity: number }[],
  today: string,
): LotPick[] {
  return cart.flatMap(({ product, quantity }) => {
    const mine = all.filter((lot) => lot.productId === product.id);
    if (mine.length === 0) return [];
    const now = lotsAfter(
      { lots: mine, loose: 0 },
      [{ day: today, in: 0, out: 0 }],
      product.stockQuantity,
    );
    let left = quantity;
    const lots = now.lots.flatMap((level) => {
      if (level.expiresOn < today || level.quantity <= 0 || left <= 0)
        return [];
      const lot = mine.find((item) => item.id === level.id)!;
      const taken = Math.min(level.quantity, left);
      left = Math.round((left - taken) * 1000) / 1000;
      return [
        {
          ...lot,
          quantity: level.quantity,
          taken,
          urgent: lot.front || urgencyOf(lot.expiresOn, today) !== 'ok',
        },
      ];
    });
    return lots.length > 0
      ? [
          {
            productId: product.id,
            name: product.name,
            unit: product.unit,
            lots,
          },
        ]
      : [];
  });
}

export function LotTags({ pick }: { pick?: LotPick }) {
  return pick?.lots.map((lot) => (
    <TradeTag key={lot.id} tone={lot.urgent ? 'warning' : 'neutral'}>
      Lot {lot.code}
    </TradeTag>
  ));
}

/** « Prenez le lot A214 d’abord », then where each box is. */
export function LotAdvice({ picks }: { picks: LotPick[] }) {
  if (picks.length === 0) return null;
  const urgent = picks.flatMap((pick) =>
    pick.lots.filter((lot) => lot.urgent).map((lot) => ({ pick, lot })),
  );
  return (
    <section aria-label="Les lots à prendre" className="flex flex-col">
      {urgent.length > 0 && (
        <TradeNote tone="warning" icon="clock">
          {urgent.map(({ pick, lot }) => (
            <span key={lot.id} className="block">
              {picks.length > 1 && `${pick.name} : `}
              {picks.length > 1 ? 'prenez' : 'Prenez'} le lot {lot.code}{' '}
              d’abord, il périme le {formatCalendarDate(lot.expiresOn)}.
            </span>
          ))}
        </TradeNote>
      )}
      <h3 className="mt-[14px] text-[1.0625rem] font-bold">Où le trouver</h3>
      <ul>
        {picks.flatMap((pick) =>
          pick.lots.map((lot) => (
            <li key={lot.id}>
              <TradeRow
                title={pick.name}
                detail={`Lot ${lot.code}, prenez ${boxes(lot.taken, pick.unit)} sur ${lot.quantity.toLocaleString('fr')}`}
              >
                {placeLabel(lot.place)}
              </TradeRow>
            </li>
          )),
        )}
      </ul>
    </section>
  );
}
