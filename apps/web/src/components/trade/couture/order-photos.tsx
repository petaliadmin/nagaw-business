'use client';

import { ORDER_PHOTOS_MAX, type OrderDto } from '@nagaw/shared';
import { useActionState, useState } from 'react';
import {
  addOrderPhoto,
  removeOrderPhoto,
} from '@/app/espace/commandes/workshop-actions';
import { ActionForm } from '@/components/action-form';
import { PhotoField } from '@/components/catalog/photo-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { initialFormState } from '@/lib/auth/form-state';

/** The model, the fabric, the outfit: a few photos of an order (ADR-088). */
export function OrderPhotos({
  organizationId,
  order,
  canEdit,
  hint = 'Le modèle choisi, le tissu, un détail : tout le monde à l’atelier coud la même tenue.',
}: {
  organizationId: string;
  order: OrderDto;
  canEdit: boolean;
  /** Why take one, while there is none. */
  hint?: string;
}) {
  const [added, add, adding] = useActionState(addOrderPhoto, initialFormState);
  const [removed, remove, removing] = useActionState(
    removeOrderPhoto,
    initialFormState,
  );
  // A photo saved: the field starts again for the next one.
  const [round, setRound] = useState(0);
  const [seen, setSeen] = useState(added);
  if (seen !== added) {
    setSeen(added);
    if (added.status === 'success') setRound(round + 1);
  }
  const photos = order.photos ?? [];
  const url = (id: string) => `/espace/commandes/${order.id}/photos/${id}`;
  return (
    <div className="flex flex-col gap-[14px]">
      {photos.length === 0 ? (
        <p className="text-ink-muted">{hint}</p>
      ) : (
        <ul
          aria-label="Photos de la commande"
          className="grid grid-cols-2 gap-[10px] md:grid-cols-4"
        >
          {photos.map((photo, index) => (
            <li key={photo.id} className="flex flex-col gap-[4px]">
              <a
                href={url(photo.id)}
                target="_blank"
                rel="noopener"
                className="block overflow-hidden rounded-[18px]"
              >
                {/* Proxied with the user's session: next/image cannot. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url(photo.id)}
                  alt={`Photo ${index + 1} de la commande`}
                  loading="lazy"
                  className="aspect-square w-full bg-surface object-cover"
                />
              </a>
              {canEdit && (
                <ActionForm action={remove} pending={removing}>
                  <input
                    type="hidden"
                    name="organizationId"
                    value={organizationId}
                  />
                  <input type="hidden" name="orderId" value={order.id} />
                  <input type="hidden" name="photoId" value={photo.id} />
                  <button
                    type="submit"
                    disabled={removing}
                    className="min-h-[44px] w-full text-[1rem] font-bold text-danger-ink"
                  >
                    Retirer
                    <span className="sr-only"> la photo {index + 1}</span>
                  </button>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      )}
      {removed.status === 'error' && <FormMessage state={removed} />}
      {canEdit && photos.length < ORDER_PHOTOS_MAX && (
        <ActionForm
          key={round}
          action={add}
          pending={adding}
          encType="multipart/form-data"
          className="flex flex-col gap-3"
        >
          <input type="hidden" name="organizationId" value={organizationId} />
          <input type="hidden" name="orderId" value={order.id} />
          <FormMessage state={added} />
          <PhotoField
            legend="Ajouter une photo"
            removable={false}
            error={added.fieldErrors?.photo}
          />
          <SubmitButton pendingLabel="Envoi…">
            Enregistrer la photo
          </SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
