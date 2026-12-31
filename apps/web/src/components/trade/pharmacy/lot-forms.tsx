'use client';

import {
  placeLabel,
  placesOf,
  STORE_ROOM,
  WITHDRAW_LABELS,
  WITHDRAW_REASONS,
  type LotDto,
  type PharmacySettingsDto,
  type ProductLotsDto,
} from '@nagaw/shared';
import Link from 'next/link';
import { useActionState, useId, useState } from 'react';
import {
  changeLot,
  countLot,
  receiveLot,
  savePharmacySettings,
  withdrawLot,
} from '@/app/espace/ordonnances/actions';
import { ActionForm } from '@/components/action-form';
import { FormField, SelectField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { FoldCard } from '@/components/ui/fold-card';
import { initialFormState } from '@/lib/auth/form-state';
import { formatCalendarDate } from '@/lib/format';
import { boxes } from '@/lib/pharmacy';
import { BigAmount, Chip, TradeNote, TradeRow } from '../parts';
import { OneTouch } from '../restaurant/meal-forms';
import { CountdownBar } from './countdown';

const LINK =
  'flex min-h-[44px] items-center text-[1.0625rem] font-bold text-trade-link disabled:opacity-60';

/** « Que faire du sirop ? » */
export function LotActions({
  organizationId,
  lot,
  returnHref,
  canReceive,
  canMove,
}: {
  organizationId: string;
  lot: LotDto;
  /** WhatsApp to its supplier; null without a number. */
  returnHref: string | null;
  canReceive: boolean;
  canMove: boolean;
}) {
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-[10px] border-b border-line">
        <span className="min-w-0 flex-1 [&>span]:border-0">
          <TradeRow
            title="Demander un retour"
            detail={
              lot.supplier
                ? `${lot.supplier.name}, selon son accord`
                : 'Donnez son fournisseur en rangeant le lot'
            }
          />
        </span>
        {returnHref && (
          <a
            href={returnHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Écrire à ${lot.supplier!.name} sur WhatsApp`}
            className={LINK}
          >
            Écrire
          </a>
        )}
      </div>
      <div className="flex items-center gap-[10px] border-b border-line">
        <span className="min-w-0 flex-1 [&>span]:border-0">
          <TradeRow
            title={lot.front ? 'Mis devant' : 'Mettre devant'}
            detail="Signalé à chaque vente"
          />
        </span>
        {canReceive && (
          <OneTouch
            action={changeLot}
            organizationId={organizationId}
            fields={{ lotId: lot.id, front: lot.front ? '0' : '1' }}
            className={LINK}
            label={
              lot.front
                ? `Ne plus signaler le lot ${lot.code}`
                : `Signaler le lot ${lot.code} à chaque vente`
            }
          >
            {lot.front ? 'Arrêter' : 'Activer'}
          </OneTouch>
        )}
      </div>
      <Link href={`/espace/produits/${lot.product.id}/lots`} prefetch={false}>
        <TradeRow title="Où il est rangé" detail="Le changer de case">
          <span className="text-trade-link">{placeLabel(lot.place)}</span>
        </TradeRow>
      </Link>
      {(canReceive || canMove) && (
        <div className="mt-[14px] flex flex-col gap-[14px]">
          {canMove && (
            <FoldCard title="Sortir du stock">
              <WithdrawForm organizationId={organizationId} lot={lot} />
            </FoldCard>
          )}
          {canReceive && (
            <FoldCard title="Recompter ce lot">
              <CountForm organizationId={organizationId} lot={lot} />
            </FoldCard>
          )}
        </div>
      )}
    </div>
  );
}

function WithdrawForm({
  organizationId,
  lot,
}: {
  organizationId: string;
  lot: LotDto;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(
    withdrawLot,
    initialFormState,
  );
  const [operationId] = useState(() => crypto.randomUUID());
  const errors = state.fieldErrors ?? {};
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="lotId" value={lot.id} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <FormMessage state={state} />
      <SelectField
        id={`${id}-raison`}
        label="Pourquoi ?"
        name="reason"
        defaultValue="expired"
        options={WITHDRAW_REASONS.map((reason) => ({
          value: reason,
          label: WITHDRAW_LABELS[reason],
        }))}
        error={errors.reason}
      />
      <FormField
        id={`${id}-combien`}
        label="Combien ?"
        name="quantity"
        inputMode="decimal"
        autoComplete="off"
        defaultValue={lot.quantity}
        error={errors.quantity}
      />
      <SubmitButton pendingLabel="Enregistrement…">
        Sortir du stock
      </SubmitButton>
    </ActionForm>
  );
}

function CountForm({
  organizationId,
  lot,
}: {
  organizationId: string;
  lot: LotDto;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(countLot, initialFormState);
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="lotId" value={lot.id} />
      <FormMessage state={state} />
      <FormField
        id={`${id}-compte`}
        label="Combien en voyez-vous ?"
        name="counted"
        inputMode="decimal"
        autoComplete="off"
        hint="Le stock total ne change pas : seulement ce que contient ce lot."
        defaultValue={lot.quantity}
        error={state.fieldErrors?.quantity}
      />
      <SubmitButton pendingLabel="Enregistrement…">
        Enregistrer le compte
      </SubmitButton>
    </ActionForm>
  );
}

/** The lots by date; one is touched to act on it. */
export function LotList({
  organizationId,
  lots,
  returnHrefs,
  today,
  currency,
  canReceive,
  canMove,
  label,
}: {
  organizationId: string;
  lots: LotDto[];
  returnHrefs: Record<string, string | null>;
  today: string;
  currency: string;
  canReceive: boolean;
  canMove: boolean;
  label: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const lot = lots.find((item) => item.id === open);
  return (
    <>
      <ul aria-label={label}>
        {lots.map((item) => (
          <li key={item.id} className="border-b border-line">
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setOpen(item.id)}
              className="block w-full"
            >
              <CountdownBar lot={item} today={today} currency={currency} />
            </button>
          </li>
        ))}
      </ul>
      <BottomSheet
        open={Boolean(lot)}
        title={lot ? `${lot.product.name}, lot ${lot.code}` : ''}
        onClose={() => setOpen(null)}
      >
        {lot && (
          <>
            <p>
              {boxes(lot.quantity, lot.product.unit)}, périme le{' '}
              {formatCalendarDate(lot.expiresOn)}
            </p>
            <LotActions
              key={lot.id}
              organizationId={organizationId}
              lot={lot}
              returnHref={returnHrefs[lot.id] ?? null}
              canReceive={canReceive}
              canMove={canMove}
            />
          </>
        )}
      </BottomSheet>
    </>
  );
}

/** « Casier »: the box lights up at its place; a touch moves it. */
export function Cabinet({
  organizationId,
  data,
  canMove,
}: {
  organizationId: string;
  data: ProductLotsDto;
  canMove: boolean;
}) {
  const [state, action, pending] = useActionState(changeLot, initialFormState);
  const [chosen, setChosen] = useState(data.lots[0]?.id ?? '');
  const lot = data.lots.find((item) => item.id === chosen) ?? data.lots[0];
  if (!lot) return null;
  const { rows, columns } = data.settings;
  const place = (at: string, words: string, className: string) => {
    const here = lot.place === at;
    const others = (data.places[at] ?? 0) - (here ? 1 : 0);
    const look = here
      ? 'border-gold-strong bg-gold text-night'
      : others > 0
        ? 'border-trade-dots bg-trade-card'
        : 'border-line bg-surface';
    const heard = `${placeLabel(at)}${here ? ', le lot est ici' : others > 0 ? `, ${others} ${others > 1 ? 'autres lots' : 'autre lot'}` : ', vide'}`;
    return (
      <button
        key={at}
        type="submit"
        name="place"
        value={at}
        disabled={!canMove || pending || here}
        aria-label={heard}
        aria-current={here ? 'true' : undefined}
        className={`flex h-[56px] items-center justify-center rounded-[12px] border-b-[6px] text-[1rem] font-bold ${look} ${className}`}
      >
        <span aria-hidden>{here ? '●' : words || others || ''}</span>
      </button>
    );
  };
  return (
    <ActionForm
      action={action}
      pending={pending}
      className="flex w-full max-w-md flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="lotId" value={lot.id} />
      {data.lots.length > 1 && (
        <div
          role="group"
          aria-label="Quel lot ?"
          className="flex flex-wrap gap-[8px]"
        >
          {data.lots.map((item) => (
            <Chip
              key={item.id}
              chosen={item.id === lot.id}
              onClick={() => setChosen(item.id)}
              className="px-[14px]"
            >
              {item.code}
            </Chip>
          ))}
        </div>
      )}
      <div aria-live="polite">
        <p className="font-semibold">
          Lot {lot.code}, {boxes(lot.quantity, data.product.unit)}
        </p>
        <BigAmount>{placeLabel(lot.place)}</BigAmount>
      </div>
      <FormMessage state={state} />
      <div
        role="group"
        aria-label="Casier"
        style={{
          gridTemplateColumns: `22px repeat(${columns}, minmax(0, 1fr))`,
        }}
        className="grid items-center gap-[8px] text-center text-[1rem] font-bold"
      >
        <span />
        {Array.from({ length: columns }, (_, i) => (
          <span key={i} aria-hidden>
            {i + 1}
          </span>
        ))}
        {placesOf(rows, columns).flatMap((shelf) => [
          <span key={shelf[0]!.charAt(0)} aria-hidden>
            {shelf[0]!.charAt(0)}
          </span>,
          ...shelf.map((at) => place(at, '', '')),
        ])}
      </div>
      {place(STORE_ROOM, 'Réserve', 'w-full')}
      {canMove && (
        <TradeNote tone="neutral" icon="move">
          Touchez une case pour y ranger ce lot.
        </TradeNote>
      )}
    </ActionForm>
  );
}

/** Boxes arrive, or those already on the shelf get their lot. */
export function ReceiveForm({
  organizationId,
  data,
  suppliers,
}: {
  organizationId: string;
  data: ProductLotsDto;
  suppliers: { id: string; name: string }[];
}) {
  const id = useId();
  const [state, action, pending] = useActionState(receiveLot, initialFormState);
  const [operationId] = useState(() => crypto.randomUUID());
  const [fromStock, setFromStock] = useState(data.loose > 0);
  const errors = state.fieldErrors ?? {};
  const places = [
    ...placesOf(data.settings.rows, data.settings.columns).flat(),
    STORE_ROOM,
  ];
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="productId" value={data.product.id} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <input type="hidden" name="fromStock" value={fromStock ? '1' : ''} />
      <FormMessage state={state} />
      <div
        role="group"
        aria-label="Ces boîtes"
        className="flex flex-wrap gap-[8px]"
      >
        <Chip
          chosen={!fromStock}
          onClick={() => setFromStock(false)}
          className="px-[14px]"
        >
          Je viens de recevoir
        </Chip>
        {data.loose > 0 && (
          <Chip
            chosen={fromStock}
            onClick={() => setFromStock(true)}
            className="px-[14px]"
          >
            Déjà en rayon
          </Chip>
        )}
      </div>
      <FormField
        id={`${id}-lot`}
        label="Numéro du lot"
        name="code"
        maxLength={30}
        autoComplete="off"
        autoCapitalize="characters"
        hint="Écrit sur la boîte, après « LOT »."
        error={errors.code}
      />
      <FormField
        id={`${id}-date`}
        label="Périme le"
        name="expiresOn"
        inputMode="text"
        autoComplete="off"
        placeholder="03/2027"
        hint="Comme sur la boîte, après « EXP » : 03/2027 ou 12/03/2027."
        error={errors.expiresOn}
      />
      <FormField
        id={`${id}-combien`}
        label="Combien ?"
        name="quantity"
        inputMode="decimal"
        autoComplete="off"
        hint={
          fromStock
            ? `${boxes(data.loose, data.product.unit)} sans lot.`
            : undefined
        }
        defaultValue={fromStock ? data.loose : undefined}
        key={fromStock ? 'rayon' : 'recu'}
        error={errors.quantity}
      />
      <SelectField
        id={`${id}-place`}
        label="Rangé où ?"
        name="place"
        defaultValue=""
        options={[
          { value: '', label: 'Plus tard' },
          ...places.map((place) => ({
            value: place,
            label: placeLabel(place),
          })),
        ]}
        error={errors.place}
      />
      {suppliers.length > 0 && (
        <SelectField
          id={`${id}-fournisseur`}
          label="Fournisseur (facultatif)"
          name="supplierId"
          defaultValue=""
          options={[
            { value: '', label: 'Non précisé' },
            ...suppliers.map(({ id: value, name }) => ({ value, label: name })),
          ]}
          error={errors.supplierId}
        />
      )}
      {!fromStock && (
        <FormField
          id={`${id}-cout`}
          label="Prix d’achat d’une boîte (facultatif)"
          name="unitCost"
          inputMode="numeric"
          autoComplete="off"
          error={errors.unitCost}
        />
      )}
      <SubmitButton pendingLabel="Enregistrement…">Ranger ce lot</SubmitButton>
    </ActionForm>
  );
}

/** Shelves, days of alert, and who is a pharmacist. */
export function PharmacySettingsForm({
  organizationId,
  settings,
  team,
}: {
  organizationId: string;
  settings: PharmacySettingsDto;
  /** Null: only the cabinet is set here. */
  team: { userId: string; name: string }[] | null;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(
    savePharmacySettings,
    initialFormState,
  );
  const [pharmacists, setPharmacists] = useState(settings.pharmacists);
  const errors = state.fieldErrors ?? {};
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input
        type="hidden"
        name="pharmacists"
        value={JSON.stringify(pharmacists)}
      />
      <FormMessage state={state} />
      {team ? (
        <>
          {(['rows', 'columns', 'alertDays'] as const).map((name) => (
            <input
              key={name}
              type="hidden"
              name={name}
              value={settings[name]}
            />
          ))}
          <fieldset className="flex flex-col gap-[4px]">
            <legend className="font-semibold">Qui est pharmacien ?</legend>
            <p className="text-ink-muted">
              Personne de choisi : seul le propriétaire vérifie.
            </p>
            {team.map(({ userId, name }) => (
              <label
                key={userId}
                className="flex min-h-[48px] items-center gap-[12px] text-[1.0625rem]"
              >
                <input
                  type="checkbox"
                  checked={pharmacists.includes(userId)}
                  onChange={(event) =>
                    setPharmacists(
                      event.currentTarget.checked
                        ? [...pharmacists, userId]
                        : pharmacists.filter((item) => item !== userId),
                    )
                  }
                  className="size-6 accent-trade"
                />
                {name}
              </label>
            ))}
            {errors.pharmacists && (
              <p className="font-medium text-danger-ink">
                {errors.pharmacists}
              </p>
            )}
          </fieldset>
        </>
      ) : (
        <>
          <FormField
            id={`${id}-jours`}
            label="M’alerter combien de jours avant ?"
            name="alertDays"
            inputMode="numeric"
            autoComplete="off"
            defaultValue={settings.alertDays}
            error={errors.alertDays}
          />
          <FormField
            id={`${id}-etageres`}
            label="Nombre d’étagères"
            name="rows"
            inputMode="numeric"
            autoComplete="off"
            defaultValue={settings.rows}
            error={errors.rows}
          />
          <FormField
            id={`${id}-cases`}
            label="Cases par étagère"
            name="columns"
            inputMode="numeric"
            autoComplete="off"
            defaultValue={settings.columns}
            error={errors.columns}
          />
        </>
      )}
      <SubmitButton pendingLabel="Enregistrement…">
        Enregistrer les réglages
      </SubmitButton>
    </ActionForm>
  );
}
