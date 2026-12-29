'use server';

import { acceptPriceSchema, type PublicRepairDto } from '@nagaw/shared';
import { refresh } from 'next/cache';
import { apiErrorState } from '@/lib/api/form-error';
import { apiPublic } from '@/lib/api/server';
import { parseValues, type FormState } from '@/lib/auth/schemas';

/** « J’accepte ce prix »: whoever has the link may say yes (ADR-091). */
export async function acceptRepairPrice(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = parseValues(acceptPriceSchema, {
    total: Number(formData.get('total')),
  });
  if (!parsed.ok) return parsed.state;
  const token = formData.get('token')?.toString() ?? '';
  const accepted = await apiPublic<PublicRepairDto>(
    `/public/repairs/${encodeURIComponent(token)}/accept`,
    { method: 'POST', body: parsed.data },
  );
  // The price moved while the page was open: the new one is shown.
  refresh();
  if (!accepted.ok) return apiErrorState(accepted);
  return { status: 'success', message: 'C’est noté : la boutique le voit.' };
}
