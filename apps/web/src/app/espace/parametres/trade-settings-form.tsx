'use client';

import {
  OPEN_TRADES,
  type OrganizationDto,
  type ShopTrade,
} from '@nagaw/shared';
import { useActionState } from 'react';
import { ActionForm } from '@/components/action-form';
import { FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { initialFormState } from '@/lib/auth/form-state';
import { TRADE_NAMES } from '@/lib/shop/trades';
import { updateTrade } from '../actions';

const TRADE_DETAILS: Record<(typeof OPEN_TRADES)[number], string> = {
  commerce: 'Tous vos outils sur un écran, une caisse en images.',
  beaute: 'Agenda, équipe et parts, clientes à faire revenir.',
  quincaillerie: 'Calcul de chantier, devis, livraisons, prix de gros.',
  telephonie: 'Vente par IMEI, garantie, réparations, passeport.',
  pharmacie: 'Lots et dates, casier, ordonnances, assurances.',
  ecole: 'Classes, familles, mensualités, appel, inscriptions.',
  restaurant: 'Plan de salle, cuisine, menu du jour, coût des plats.',
  couture: 'Commandes, mesures, essayages : l’atelier étape par étape.',
};

/**
 * « Mon métier » (ADR-085): the shop takes the screens made for its trade,
 * or comes back to the common ones. Nothing is lost either way. Only the
 * trades already delivered are offered.
 */
export function TradeSettingsForm({
  organization,
  fallback,
}: {
  organization: OrganizationDto;
  /** Shown to a shop without a trade: then there is no way back to offer. */
  fallback: ShopTrade | null;
}) {
  const [state, action, pending] = useActionState(
    updateTrade,
    initialFormState,
  );
  const choices = [
    ...OPEN_TRADES.map((trade) => ({
      value: trade as string,
      label: TRADE_NAMES[trade],
      detail: TRADE_DETAILS[trade],
    })),
    ...(fallback
      ? []
      : [
          {
            value: '',
            label: 'Écrans d’avant',
            detail: 'L’application comme vous la connaissez.',
          },
        ]),
  ];
  return (
    <ActionForm
      action={action}
      pending={pending}
      className="flex flex-col gap-4"
      noValidate
    >
      <input type="hidden" name="organizationId" value={organization.id} />
      <FormMessage state={state} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-base font-semibold">
          Votre application est faite pour
        </legend>
        {choices.map(({ value, label, detail }) => (
          <label
            key={value || 'none'}
            className="flex min-h-16 cursor-pointer items-center gap-3 rounded-3xl border-2 border-line bg-surface px-4 py-2 has-checked:border-ink"
          >
            <input
              type="radio"
              name="trade"
              value={value}
              defaultChecked={(organization.trade ?? fallback ?? '') === value}
              className="size-6 shrink-0 accent-ink"
            />
            <span className="flex flex-col">
              <span className="font-bold">{label}</span>
              <span className="text-sm text-ink-muted">{detail}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <FormField
        label="Ce que vous faites (facultatif)"
        name="activity"
        maxLength={40}
        defaultValue={organization.activity}
        hint="Écrit sous le nom de la boutique, par exemple « Alimentation générale »."
        error={state.fieldErrors?.activity}
      />
      <p className="text-ink-muted">
        Vos produits, vos ventes et vos clients ne changent pas.
        {!fallback && ' Vous pouvez revenir en arrière quand vous voulez.'}
      </p>
      <SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton>
    </ActionForm>
  );
}
