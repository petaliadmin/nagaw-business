'use client';

import {
  dishWishes,
  isFinished,
  SPICE_LABELS,
  type DishDto,
  type MealService,
} from '@nagaw/shared';
import { useActionState, useState } from 'react';
import { sendMeal } from '@/app/espace/salle/actions';
import { ActionForm } from '@/components/action-form';
import { CONTROL, FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { buttonClasses } from '@/components/ui/button-styles';
import { initialFormState } from '@/lib/auth/form-state';
import {
  addPlate,
  countOf,
  hasWishes,
  inSection,
  notedTotal,
  notedWords,
  plainPlate,
  plates,
  removePlate,
  scarce,
  sectionsOf,
  toLines,
  wishPlate,
  type Noted,
  type Wishes,
} from '@/lib/restaurant';
import { tradeMoney } from '../money';
import { Chip, PAGE_ACTION, PageAction, TradeNote } from '../parts';
import { CustomerField, type PersonOption } from '../phones/customer-field';
import { TradeIcon } from '../trade-icon';
import { ChilliDose } from './chilli';
import { TableSeats } from './table-seats';

const STEP =
  'flex size-[44px] shrink-0 items-center justify-center rounded-[18px] disabled:opacity-40';

/** How one plate is wanted: the pepper, what comes with it, a word. */
function WishSheet({
  dish,
  noted,
  onClose,
  onChoose,
}: {
  dish: DishDto;
  noted: Noted[];
  onClose: () => void;
  onChoose: (wishes: Wishes) => void;
}) {
  const [wishes, setWishes] = useState<Wishes>(() => plainPlate(dish));
  const plain = plainPlate(dish);
  const changes = noted.some(
    (line) =>
      line.productId === dish.productId &&
      line.spice === plain.spice &&
      line.side === plain.side &&
      line.note === '',
  );
  const words = dishWishes(wishes);
  return (
    <BottomSheet open title={dish.name} onClose={onClose}>
      <div className="flex flex-col gap-[14px]">
        {wishes.spice && (
          <>
            <ChilliDose
              value={wishes.spice}
              onChange={(spice) => setWishes({ ...wishes, spice })}
            />
            <p aria-live="polite" className="metier-title text-[2rem]">
              {SPICE_LABELS[wishes.spice]}
            </p>
          </>
        )}
        {dish.sides.length > 0 && (
          <div role="group" aria-label="À côté" className="flex flex-col gap-2">
            <span aria-hidden className="text-[1.0625rem] font-bold">
              À côté
            </span>
            <span className="flex flex-wrap gap-[8px]">
              {dish.sides.map((side) => (
                <Chip
                  key={side}
                  chosen={wishes.side === side}
                  className="px-[15px]"
                  onClick={() => setWishes({ ...wishes, side })}
                >
                  {side}
                </Chip>
              ))}
            </span>
          </div>
        )}
        <label className="flex flex-col gap-1.5">
          <span className="font-semibold">Un mot pour la cuisine</span>
          <input
            value={wishes.note}
            onChange={(event) =>
              setWishes({ ...wishes, note: event.currentTarget.value })
            }
            maxLength={80}
            autoComplete="off"
            placeholder="Sans oignon"
            className={CONTROL}
          />
        </label>
        <div className="overflow-hidden rounded-[20px] border-3 border-ink">
          <p className="bg-ink px-[16px] py-[9px] text-[1.0625rem] font-bold text-canvas">
            Ce que voit la cuisine
          </p>
          <p className="px-[16px] py-[12px] text-[1.1875rem] leading-[1.4]">
            <b>1</b> {dish.name.toLowerCase()}
            {words && (
              <>
                <br />
                <b className="text-danger-ink">{words}</b>
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChoose({ ...wishes, note: wishes.note.trim() })}
          className={buttonClasses('sell')}
        >
          {changes ? 'Changer 1 part' : 'Ajouter 1 part'}
        </button>
      </div>
    </BottomSheet>
  );
}

function DishLine({
  dish,
  noted,
  currency,
  onChange,
  onWish,
}: {
  dish: DishDto;
  noted: Noted[];
  currency: string;
  onChange: (noted: Noted[]) => void;
  onWish: () => void;
}) {
  const count = countOf(noted, dish.productId);
  const over = isFinished(dish);
  const words = notedWords(noted, dish);
  return (
    <li className="flex flex-col border-b border-line py-[10px]">
      <div className="flex items-center gap-[12px]">
        <div className="min-w-0 flex-1">
          <p className="text-[1.0625rem] leading-[1.25] font-bold break-words">
            {dish.name}
          </p>
          <p className="text-[0.9375rem] leading-[1.35] text-ink-muted">
            {over
              ? 'Fini pour aujourd’hui'
              : [tradeMoney(dish.price, currency), words]
                  .filter(Boolean)
                  .join(', ')}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-[4px]">
          <button
            type="button"
            aria-label={`Moins, ${dish.name}`}
            disabled={count === 0}
            onClick={() => onChange(removePlate(noted, dish.productId))}
            className={`${STEP} border-2 border-ink bg-canvas`}
          >
            <TradeIcon name="minus" size={22} stroke={2.8} />
          </button>
          <output
            aria-label={`Nombre, ${dish.name}`}
            className="w-[32px] text-center text-[1.25rem] font-bold tabular-nums"
          >
            {count}
          </output>
          <button
            type="button"
            aria-label={`Plus, ${dish.name}`}
            disabled={over || (dish.left !== null && count >= dish.left)}
            onClick={() =>
              onChange(addPlate(noted, dish.productId, plainPlate(dish)))
            }
            className={`${STEP} bg-ink text-canvas`}
          >
            <TradeIcon name="plus" size={22} stroke={2.8} />
          </button>
        </div>
      </div>
      {count > 0 && (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={onWish}
          className="flex min-h-[44px] items-center self-start text-[0.9375rem] font-bold text-trade-link underline underline-offset-4"
        >
          {hasWishes(dish) ? 'Piment, à côté…' : 'Un mot pour la cuisine'}
          <span className="sr-only"> pour {dish.name}</span>
        </button>
      )}
    </li>
  );
}

/** The card in the hand of the waiter: sections, plates, « Envoyer ». */
export function OrderCard({
  organizationId,
  currency,
  dishes,
  service,
  table,
  order,
  customers = [],
}: {
  organizationId: string;
  currency: string;
  dishes: DishDto[];
  service: MealService;
  /** A new party: how many they are is asked first. */
  table?: {
    id: string;
    name: string;
    label: string;
    seats: number;
    round: boolean;
  };
  /** More dishes for a meal that runs. */
  order?: { id: string; guests: number | null };
  customers?: PersonOption[];
}) {
  const [state, action, pending] = useActionState(sendMeal, initialFormState);
  const [operationId] = useState(() => crypto.randomUUID());
  const [customerOperationId] = useState(() => crypto.randomUUID());
  const [guests, setGuests] = useState(order?.guests ?? 0);
  const [seated, setSeated] = useState(!table);
  const sections = sectionsOf(dishes);
  const [section, setSection] = useState(sections[0] ?? '');
  const [noted, setNoted] = useState<Noted[]>([]);
  const [wishing, setWishing] = useState<DishDto | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [asking, setAsking] = useState(false);
  const errors = state.fieldErrors ?? {};
  const away = !order && service !== 'table';
  const count = noted.reduce((sum, line) => sum + line.quantity, 0);
  const least = scarce(
    dishes.filter(
      (dish) => inSection(dish, section) || countOf(noted, dish.productId) > 0,
    ),
  );

  if (!seated && table)
    return (
      <>
        <TableSeats
          name={table.label}
          seats={table.seats}
          round={table.round}
          value={guests}
          onChange={setGuests}
        />
        <PageAction>
          <button
            type="button"
            disabled={guests === 0}
            onClick={() => setSeated(true)}
            className={PAGE_ACTION}
          >
            Prendre la commande
          </button>
        </PageAction>
      </>
    );

  const hidden = (
    <>
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <input type="hidden" name="service" value={service} />
      <input type="hidden" name="orderId" value={order?.id ?? ''} />
      <input type="hidden" name="tableId" value={table?.id ?? ''} />
      <input
        type="hidden"
        name="guests"
        value={service === 'table' ? guests : ''}
      />
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(toLines(noted))}
      />
    </>
  );
  const send = (
    <>
      <TradeIcon name="send" stroke={2.6} />
      {pending ? 'Envoi…' : 'Envoyer en cuisine'}
    </>
  );
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[10px]">
      {sections.length > 1 && (
        <div
          role="group"
          aria-label="Rubriques"
          className="-mx-[16px] flex shrink-0 gap-[6px] overflow-x-auto px-[16px] py-[4px] [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0"
        >
          {sections.map((name) => (
            <Chip
              key={name}
              chosen={name === section}
              onClick={() => setSection(name)}
            >
              {name}
            </Chip>
          ))}
        </div>
      )}
      <ul aria-label={section || 'Carte'}>
        {dishes
          .filter((dish) => inSection(dish, section))
          .map((dish) => (
            <DishLine
              key={dish.productId}
              dish={dish}
              noted={noted}
              currency={currency}
              onChange={setNoted}
              onWish={() => setWishing(dish)}
            />
          ))}
      </ul>
      {least && (
        <TradeNote tone="neutral" icon="pot">
          {least.name} : encore {plates(least.left!)} aujourd’hui.
        </TradeNote>
      )}
      <p aria-live="polite" className="pt-[4px]">
        {service === 'table' &&
          guests > 0 &&
          `${guests} ${guests > 1 ? 'personnes' : 'personne'}, `}
        {count} {count > 1 ? 'articles' : 'article'}
        {count > 0 && (
          <span className="sr-only">
            , {tradeMoney(notedTotal(noted, dishes), currency)}
          </span>
        )}
      </p>
      <p className="flex justify-between border-t-2 border-ink pt-[8px] text-[1.3125rem] font-bold">
        <span>{order ? 'En plus' : 'Total'}</span>
        <span className="tabular-nums">
          {tradeMoney(notedTotal(noted, dishes), currency)}
        </span>
      </p>
      {away ? (
        <>
          <PageAction>
            <button
              type="button"
              aria-haspopup="dialog"
              disabled={count === 0}
              onClick={() => setAsking(true)}
              className={PAGE_ACTION}
            >
              <TradeIcon name="send" stroke={2.6} />
              {service === 'delivery' ? 'Livrer à…' : 'Envoyer en cuisine'}
            </button>
          </PageAction>
          <BottomSheet
            open={asking}
            title={service === 'delivery' ? 'Livrer' : 'À emporter'}
            onClose={() => setAsking(false)}
          >
            <ActionForm
              action={action}
              pending={pending}
              noValidate
              className="flex flex-col gap-[14px]"
            >
              {hidden}
              <input
                type="hidden"
                name="customerOperationId"
                value={customerOperationId}
              />
              <FormMessage state={state} />
              <CustomerField
                label="Client"
                customers={customers}
                value={customerId}
                onChange={setCustomerId}
                optional={service === 'takeaway'}
                errors={errors}
              />
              {service === 'delivery' && (
                <>
                  <FormField
                    label="Où livrer ?"
                    name="deliveryAddress"
                    autoComplete="off"
                    maxLength={200}
                    placeholder="Ouakam, près de la mosquée"
                    error={errors.deliveryAddress}
                  />
                  <FormField
                    label="Frais de livraison (facultatif)"
                    name="deliveryFee"
                    inputMode="numeric"
                    autoComplete="off"
                    error={errors.deliveryFee}
                  />
                </>
              )}
              <button
                type="submit"
                disabled={pending}
                className={buttonClasses('sell')}
              >
                {send}
              </button>
            </ActionForm>
          </BottomSheet>
        </>
      ) : (
        <ActionForm action={action} pending={pending} noValidate>
          {hidden}
          {state.status === 'error' && <FormMessage state={state} />}
          <PageAction>
            <button
              type="submit"
              disabled={pending || count === 0}
              className={PAGE_ACTION}
            >
              {send}
            </button>
          </PageAction>
        </ActionForm>
      )}
      {wishing && (
        <WishSheet
          dish={wishing}
          noted={noted}
          onClose={() => setWishing(null)}
          onChoose={(wishes) => {
            // Past the plates left, the kitchen refuses and says how many.
            setNoted(wishPlate(noted, wishing, wishes));
            setWishing(null);
          }}
        />
      )}
    </div>
  );
}
