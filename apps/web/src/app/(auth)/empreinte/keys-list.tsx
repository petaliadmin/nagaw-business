'use client';

import type { PasskeyDto } from '@nagaw/shared';
import { Fingerprint } from 'lucide-react';
import { useState, useTransition } from 'react';
import { removePasskey } from '../passkey-actions';

/** A day in the phone's own time zone: « 29 novembre ». */
const day = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' }).format(
    new Date(iso),
  );

/** The phones where the fingerprint opens the account (ADR-076). */
export function KeysList({
  keys,
  thisDevice,
}: {
  keys: PasskeyDto[];
  thisDevice: string | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-3">
      {error && (
        <p
          role="alert"
          className="rounded-2xl bg-danger-soft px-3 py-2 font-bold text-danger-ink"
        >
          {error}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {keys.map((key) => (
          <li
            key={key.id}
            className="flex items-center gap-3 rounded-[1.25rem] bg-surface p-3.5"
          >
            <Fingerprint
              aria-hidden
              className="size-6 shrink-0 text-brand-ink"
              strokeWidth={2}
            />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-bold">
                {key.deviceLabel || 'Téléphone'}
                {key.credentialId === thisDevice ? ' · ce téléphone' : ''}
              </span>
              <span className="text-sm text-ink-muted">
                {key.lastUsedAt
                  ? `Utilisée le ${day(key.lastUsedAt)}`
                  : `Ajoutée le ${day(key.createdAt)}`}
              </span>
            </span>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const result = await removePasskey(key.id);
                  setError(result?.message ?? null);
                })
              }
              className="min-h-11 rounded-full px-3 font-extrabold text-danger-ink"
            >
              Retirer
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
