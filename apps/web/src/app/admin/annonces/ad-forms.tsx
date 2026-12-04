'use client';

import {
  LOGIN_AD_BODY_MAX,
  LOGIN_AD_LINK_LABEL_MAX,
  LOGIN_AD_TITLE_MAX,
  type AdminLoginAdDto,
} from '@nagaw/shared';
import { useActionState } from 'react';
import { ActionForm } from '@/components/action-form';
import { PhotoField } from '@/components/catalog/photo-field';
import { CONTROL, FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { useConfirmedSubmit } from '@/components/ui/confirm-dialog';
import { initialFormState } from '@/lib/auth/form-state';
import { archiveLoginAd, saveLoginAd } from '../actions';

/**
 * Writes or changes an announcement of the sign-in page (ADR-081). The
 * image is resized on the device, like a product photo.
 */
export function LoginAdForm({
  ad,
  imageUrl,
}: {
  /** The announcement to change; none to add one. */
  ad?: AdminLoginAdDto;
  imageUrl?: string | null;
}) {
  const [state, action, pending] = useActionState(
    saveLoginAd,
    initialFormState,
  );
  const key = ad?.id ?? 'new';
  const errors = state.fieldErrors ?? {};
  return (
    <ActionForm
      // A new one empties the form once added.
      key={!ad && state.status === 'success' ? state.message : 'form'}
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-4"
    >
      {ad && <input type="hidden" name="adId" value={ad.id} />}
      <FormMessage state={state} />
      <FormField
        label="Titre"
        name="title"
        id={`title-${key}`}
        defaultValue={ad?.title}
        maxLength={LOGIN_AD_TITLE_MAX}
        required
        error={errors.title}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`body-${key}`} className="text-base font-semibold">
          Texte (facultatif)
        </label>
        <textarea
          id={`body-${key}`}
          name="body"
          rows={3}
          defaultValue={ad?.body}
          maxLength={LOGIN_AD_BODY_MAX}
          aria-invalid={errors.body ? true : undefined}
          aria-describedby={errors.body ? `body-${key}-error` : undefined}
          className={CONTROL}
        />
        {errors.body && (
          <p
            id={`body-${key}-error`}
            className="text-base font-medium text-danger-ink"
          >
            {errors.body}
          </p>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FormField
          label="Adresse du bouton (facultatif)"
          name="linkUrl"
          id={`linkUrl-${key}`}
          type="url"
          inputMode="url"
          placeholder="https://"
          hint="Ouverte dans un nouvel onglet. https:// seulement."
          defaultValue={ad?.linkUrl ?? ''}
          maxLength={500}
          error={errors.linkUrl}
        />
        <FormField
          label="Texte du bouton"
          name="linkLabel"
          id={`linkLabel-${key}`}
          placeholder="En savoir plus"
          hint="Vide : « En savoir plus »."
          defaultValue={ad?.linkLabel}
          maxLength={LOGIN_AD_LINK_LABEL_MAX}
          error={errors.linkLabel}
        />
        <FormField
          label="Premier jour (facultatif)"
          name="startsOn"
          id={`startsOn-${key}`}
          type="date"
          defaultValue={ad?.startsOn ?? ''}
          error={errors.startsOn}
        />
        <FormField
          label="Dernier jour (facultatif)"
          name="endsOn"
          id={`endsOn-${key}`}
          type="date"
          defaultValue={ad?.endsOn ?? ''}
          error={errors.endsOn}
        />
        <FormField
          label="Ordre"
          name="position"
          id={`position-${key}`}
          type="number"
          inputMode="numeric"
          min={0}
          max={999}
          hint="La plus petite passe en premier."
          defaultValue={ad?.position ?? 0}
          error={errors.position}
        />
        <label className="inline-flex min-h-12 items-center gap-3 self-end text-base font-semibold">
          <input
            type="checkbox"
            name="active"
            defaultChecked={ad?.active ?? true}
            className="size-6 accent-brand-strong"
          />
          En ligne
        </label>
      </div>
      <PhotoField
        legend="Image (facultatif)"
        currentUrl={imageUrl ?? null}
        fromFiles
        error={errors.photo}
        words={{
          the: 'l’image',
          preview: 'Aperçu de l’image',
          choose: 'Choisir une image',
        }}
      />
      <div>
        <SubmitButton pendingLabel="Enregistrement…">
          {ad ? 'Enregistrer' : 'Ajouter l’annonce'}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

export function ArchiveLoginAdForm({ ad }: { ad: AdminLoginAdDto }) {
  const [state, action] = useActionState(archiveLoginAd, initialFormState);
  const [guard, confirmDialog] = useConfirmedSubmit();
  return (
    <form
      action={action}
      noValidate
      onSubmit={(event) =>
        guard(event, {
          title: `Archiver « ${ad.title} » ?`,
          message:
            'Elle ne s’affiche plus à la connexion et ne peut plus être modifiée. Elle reste dans l’historique.',
          confirmLabel: 'Archiver',
          tone: 'danger',
        })
      }
      className="flex flex-col gap-3"
    >
      {confirmDialog}
      <input type="hidden" name="adId" value={ad.id} />
      <FormMessage state={state} />
      <div>
        <SubmitButton
          variant="danger"
          pendingLabel="Archivage…"
          aria-label={`Archiver l’annonce : ${ad.title}`}
        >
          Archiver
        </SubmitButton>
      </div>
    </form>
  );
}
