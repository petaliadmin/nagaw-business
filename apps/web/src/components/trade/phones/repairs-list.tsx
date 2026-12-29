import {
  isPriced,
  REPAIR_STEP_LABELS,
  REPAIR_STEPS,
  type OrderDto,
  type RepairStep,
} from '@nagaw/shared';
import Link from 'next/link';
import { orderPerson } from '@/lib/orders';
import { TradePageTitle } from '../page-title';
import {
  ChipLink,
  ChipRow,
  PAGE_ACTION,
  PageAction,
  TradeRow,
  TradeTag,
} from '../parts';
import { TradeIcon } from '../trade-icon';
import { PhoneArt } from './phone-art';
import { DueTag } from './repair-page';

/** « Réparations »: the bench, one step at a time (ADR-091). */
export function RepairsList({
  orders,
  done,
  step,
  today,
  money,
  canTake,
}: {
  orders: OrderDto[];
  /** Handed back and cancelled ones. */
  done: boolean;
  step: RepairStep | null;
  today: string;
  money: (value: number) => string;
  canTake: boolean;
}) {
  const at = (value: RepairStep) =>
    orders.filter((order) => order.repair?.step === value).length;
  const shown = step
    ? orders.filter((order) => order.repair?.step === step)
    : orders;
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Réparations</TradePageTitle>
      <ChipRow label="Étapes">
        <ChipLink href="/espace/commandes" chosen={!done && !step}>
          Toutes{done ? '' : ` ${orders.length}`}
        </ChipLink>
        {REPAIR_STEPS.map((value) => (
          <ChipLink
            key={value}
            href={`/espace/commandes?etape=${value}`}
            chosen={!done && step === value}
          >
            {REPAIR_STEP_LABELS[value]}
            {done ? '' : ` ${at(value)}`}
          </ChipLink>
        ))}
        <ChipLink href="/espace/commandes?vue=terminees" chosen={done}>
          Rendues
        </ChipLink>
      </ChipRow>
      {shown.length === 0 ? (
        <p className="text-[1.0625rem]">
          {done
            ? 'Aucune réparation rendue pour le moment.'
            : step
              ? 'Aucun téléphone à cette étape.'
              : 'Aucun téléphone à réparer. Déposez le premier.'}
        </p>
      ) : (
        <ul aria-label="Téléphones">
          {shown.map((order) => (
            <li key={order.id}>
              <Link
                href={`/espace/commandes/${order.id}`}
                prefetch={false}
                className="block"
              >
                <TradeRow
                  lead={<PhoneArt width={34} />}
                  title={orderPerson(order).name || order.number}
                  detail={
                    <>
                      {order.repair?.device ?? order.lines[0]?.label}
                      <br />
                      {!isPriced(order)
                        ? 'Prix à donner'
                        : order.repair?.underWarranty
                          ? 'Sous garantie'
                          : done
                            ? money(order.total)
                            : order.remaining > 0
                              ? `Reste ${money(order.remaining)}`
                              : 'Tout est payé'}
                    </>
                  }
                >
                  <span className="flex flex-col items-end gap-[5px]">
                    {order.status === 'cancelled' ? (
                      <TradeTag tone="danger">Annulée</TradeTag>
                    ) : order.status === 'to_confirm' ? (
                      <TradeTag tone="warning">À confirmer</TradeTag>
                    ) : order.repair?.step === 'ready' ? (
                      <TradeTag tone="success">Prêt</TradeTag>
                    ) : (
                      !done && <DueTag order={order} today={today} />
                    )}
                    {!step &&
                      order.repair?.step &&
                      order.repair.step !== 'ready' && (
                        <span className="text-[0.9375rem]">
                          {REPAIR_STEP_LABELS[order.repair.step]}
                        </span>
                      )}
                  </span>
                </TradeRow>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {canTake && !done && (
        <PageAction>
          <Link href="/espace/commandes/nouvelle" className={PAGE_ACTION}>
            <TradeIcon name="wrench" stroke={2.6} />
            Déposer un téléphone
          </Link>
        </PageAction>
      )}
    </div>
  );
}
