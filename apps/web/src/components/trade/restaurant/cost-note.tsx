import { costChange, type DishDto } from '@nagaw/shared';
import { tradeMoney } from '../money';
import { TradeNote } from '../parts';

/** « Poisson a augmenté : ce plat rapporte 200 F de moins. » */
export function CostNote({
  dish,
  currency,
}: {
  dish: DishDto;
  currency: string;
}) {
  const change = costChange(dish);
  if (!change || dish.cost === null) return null;
  const up = change.amount > 0;
  return (
    <div className="flex flex-col gap-[10px]">
      <p className="flex items-baseline justify-between gap-[10px]">
        <span className="text-[1.0625rem] font-bold">Coût, {dish.name}</span>
        <span className="shrink-0 text-ink-muted">
          Marge {tradeMoney(dish.price - dish.cost, currency)}
        </span>
      </p>
      <TradeNote tone={up ? 'warning' : 'success'} icon={up ? 'warn' : 'ok'}>
        « {change.ingredient} » a {up ? 'augmenté' : 'baissé'} : ce plat
        rapporte {tradeMoney(Math.abs(change.amount), currency)} de{' '}
        {up ? 'moins' : 'plus'}.
      </TradeNote>
    </div>
  );
}
