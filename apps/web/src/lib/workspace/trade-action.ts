import 'server-only';
import {
  createCustomerSchema,
  parseAmount,
  type CustomerDto,
} from '@nagaw/shared';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { apiErrorState } from '@/lib/api/form-error';
import { apiAsUser } from '@/lib/api/server';
import { parseValues, type FormState } from '@/lib/auth/schemas';
import { requireReadyWorkspace } from './load';

/** What the server actions of the trades share; the API checks every right. */

export const text = (formData: FormData, name: string) =>
  formData.get(name)?.toString().trim() ?? '';
export const id = (formData: FormData, name: string) =>
  encodeURIComponent(text(formData, name));
/** NaN when unreadable, so that the schema reports it. */
export const whole = (formData: FormData, name: string) => {
  const value = text(formData, name);
  return value === '' ? Number.NaN : Number(value);
};
export const wholeOrNull = (formData: FormData, name: string) =>
  text(formData, name) === '' ? null : whole(formData, name);

export async function shopOf(formData: FormData) {
  const workspace = await requireReadyWorkspace();
  if (!workspace) redirect('/espace');
  const { organization, accessToken } = workspace;
  if (text(formData, 'organizationId') !== organization.id)
    return {
      ok: false as const,
      error: {
        status: 'error',
        message:
          'La boutique active a changé dans un autre onglet. Rechargez la page.',
      } satisfies FormState,
    };
  return {
    ok: true as const,
    currency: organization.defaultCurrency,
    /** A photo, or a removal: no JSON body. */
    raw: <T>(
      options: Pick<
        Parameters<typeof apiAsUser>[1],
        'method' | 'path' | 'rawBody'
      >,
    ) =>
      apiAsUser<T>(accessToken, {
        ...options,
        organizationId: organization.id,
      }),
    send: <T>(method: 'POST' | 'PUT' | 'PATCH', path: string, body: unknown) =>
      apiAsUser<T>(accessToken, {
        method,
        path,
        organizationId: organization.id,
        body,
      }),
  };
}
export type Shop = Extract<Awaited<ReturnType<typeof shopOf>>, { ok: true }>;

export const amountOf = (value: string, currency: string): number =>
  value === '' ? 0 : (parseAmount(value, currency) ?? Number.NaN);

/** Checks, sends, then shows the page again. */
export async function call(
  formData: FormData,
  method: 'POST' | 'PUT' | 'PATCH',
  path: string,
  parse: (
    shop: Shop,
  ) => { ok: true; data: unknown } | { ok: false; state: FormState },
  done: string,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parse(shop);
  if (!parsed.ok) return parsed.state;
  const result = await shop.send(method, path, parsed.data);
  if (!result.ok) return apiErrorState(result);
  refresh();
  return { status: 'success', message: done };
}

export const unreadable: FormState = {
  status: 'error',
  message: 'Les lignes n’ont pas pu être lues. Rechargez la page.',
};
export function jsonOf(formData: FormData, name: string): unknown {
  try {
    return JSON.parse(text(formData, name) || '[]');
  } catch (error) {
    console.error(`« ${name} » illisible`, error);
    return null;
  }
}

/** The customer chosen, a new one recorded once, or nobody. */
export async function customerOf(
  shop: Shop,
  formData: FormData,
): Promise<{ id: string | null } | { error: FormState }> {
  const customerId = text(formData, 'customerId');
  if (customerId !== 'nouveau') return { id: customerId || null };
  const customer = parseValues(createCustomerSchema, {
    name: text(formData, 'newCustomerName'),
    phone: text(formData, 'newCustomerPhone'),
    clientOperationId: text(formData, 'customerOperationId'),
  });
  if (!customer.ok)
    return {
      error: {
        ...customer.state,
        fieldErrors: {
          newCustomerName: customer.state.fieldErrors?.name ?? '',
          newCustomerPhone: customer.state.fieldErrors?.phone ?? '',
        },
      },
    };
  const created = await shop.send<CustomerDto>(
    'POST',
    '/customers',
    customer.data,
  );
  return created.ok
    ? { id: created.data.id }
    : { error: apiErrorState(created) };
}
