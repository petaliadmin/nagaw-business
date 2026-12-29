'use server';

import {
  acceptPriceSchema,
  createCustomerSchema,
  createHandsetSchema,
  createOrderSchema,
  handsetEventSchema,
  orderLinesSchema,
  parseAmount,
  REPAIR_FAULT_KEYS,
  repairStepSchema,
  sellHandsetSchema,
  telephonySettingsSchema,
  updateRepairSchema,
  type CustomerDto,
  type HandsetDetailDto,
  type OrderDto,
  type TelephonySettingsDto,
} from '@nagaw/shared';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { apiErrorState } from '@/lib/api/form-error';
import { apiAsUser } from '@/lib/api/server';
import { parseValues, type FormState } from '@/lib/auth/schemas';
import { requireReadyWorkspace } from '@/lib/workspace/load';

/** Phones and repairs (ADR-091); the API checks every right again. */

const text = (formData: FormData, name: string) =>
  formData.get(name)?.toString().trim() ?? '';
const id = (formData: FormData, name: string) =>
  encodeURIComponent(text(formData, name));

async function shopOf(formData: FormData) {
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
    send: <T>(
      method: 'POST' | 'PATCH' | 'DELETE',
      path: string,
      body?: unknown,
    ) =>
      apiAsUser<T>(accessToken, {
        method,
        path,
        organizationId: organization.id,
        body,
      }),
  };
}
type Shop = Extract<Awaited<ReturnType<typeof shopOf>>, { ok: true }>;

/** Null when empty, NaN when unreadable, so that the schema reports it. */
const amountOf = (value: string, currency: string): number | null =>
  value === '' ? null : (parseAmount(value, currency) ?? Number.NaN);

const moneyIn = (formData: FormData, prefix: string) => {
  const method = text(formData, `${prefix}Method`);
  return {
    method,
    provider:
      method === 'mobile_money'
        ? text(formData, `${prefix}Provider`) || null
        : null,
    reference: text(formData, `${prefix}Reference`),
  };
};

/** The customer chosen, or the new one, recorded once. */
async function customerOf(
  shop: Shop,
  formData: FormData,
): Promise<{ id: string } | { error: FormState }> {
  const customerId = text(formData, 'customerId');
  if (customerId !== 'nouveau') return { id: customerId };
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

/** The lines typed on the phone; null when tampered with. */
function linesOf(formData: FormData, currency: string) {
  try {
    const lines = JSON.parse(text(formData, 'lines') || '[]') as {
      productId: string | null;
      label: string;
      note: string;
      price: string;
    }[];
    return lines.map((line) => ({
      productId: line.productId,
      label: line.label,
      note: line.note,
      quantity: 1,
      agreedTotal: amountOf(String(line.price).trim(), currency),
    }));
  } catch (error) {
    console.error('Lignes de réparation illisibles', error);
    return null;
  }
}

// --- Phones -----------------------------------------------------------------

export async function addHandset(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(createHandsetSchema, {
    clientOperationId: text(formData, 'clientOperationId'),
    productId: text(formData, 'productId'),
    imei: text(formData, 'imei'),
    condition: text(formData, 'condition'),
    origin: text(formData, 'origin'),
    addToStock: text(formData, 'addToStock') === '1',
    takeBack: text(formData, 'takeBack') === '1',
  });
  if (!parsed.ok) return parsed.state;
  const saved = await shop.send<HandsetDetailDto>(
    'POST',
    '/handsets',
    parsed.data,
  );
  if (!saved.ok) return apiErrorState(saved);
  redirect(`/espace/telephones/${saved.data.id}`);
}

export async function recordCheck(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(handsetEventSchema, {
    kind: 'check',
    clientOperationId: text(formData, 'clientOperationId'),
    points: text(formData, 'points').split(',').filter(Boolean),
  });
  if (!parsed.ok) return parsed.state;
  const saved = await shop.send(
    'POST',
    `/handsets/${id(formData, 'handsetId')}/events`,
    parsed.data,
  );
  if (!saved.ok) return apiErrorState(saved);
  refresh();
  return { status: 'success', message: 'Contrôle enregistré.' };
}

export async function recordWork(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(handsetEventSchema, {
    kind: 'work',
    clientOperationId: text(formData, 'clientOperationId'),
    label: text(formData, 'label'),
  });
  if (!parsed.ok) return parsed.state;
  const saved = await shop.send(
    'POST',
    `/handsets/${id(formData, 'handsetId')}/events`,
    parsed.data,
  );
  if (!saved.ok) return apiErrorState(saved);
  refresh();
  return { status: 'success', message: 'Travail noté dans le passeport.' };
}

export async function removeHandset(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const removed = await shop.send(
    'DELETE',
    `/handsets/${id(formData, 'handsetId')}`,
  );
  if (!removed.ok) return apiErrorState(removed);
  redirect('/espace/telephones');
}

/** « Encaisser 35 000 F »: the sale, then its passport. */
export async function sellHandset(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const customer = await customerOf(shop, formData);
  if ('error' in customer) return customer.error;
  const parsed = parseValues(sellHandsetSchema, {
    clientOperationId: text(formData, 'clientOperationId'),
    customerId: customer.id || null,
    price: amountOf(text(formData, 'price'), shop.currency),
    warrantyMonths: Number(text(formData, 'warrantyMonths')),
    times: Number(text(formData, 'times')),
    ...moneyIn(formData, 'payment'),
    expectedFirst: Number(text(formData, 'expectedFirst')),
  });
  if (!parsed.ok) return parsed.state;
  const sold = await shop.send<HandsetDetailDto>(
    'POST',
    `/handsets/${id(formData, 'handsetId')}/sell`,
    parsed.data,
  );
  if (!sold.ok) return apiErrorState(sold);
  redirect(`/espace/telephones/${sold.data.id}`);
}

// --- Repairs ----------------------------------------------------------------

const repairFields = (formData: FormData) => ({
  device: text(formData, 'device'),
  imei: text(formData, 'imei'),
  problem: text(formData, 'problem'),
  accessories: formData.getAll('accessories').map(String),
  backup: { oui: true, non: false }[text(formData, 'backup')] ?? null,
  technician: text(formData, 'technician'),
});

/** « Déposer un téléphone »: whose it is, then what is broken. */
export async function takeRepair(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const customer = await customerOf(shop, formData);
  if ('error' in customer) return customer.error;
  const deposit = amountOf(text(formData, 'depositAmount'), shop.currency);
  const parsed = parseValues(createOrderSchema, {
    clientOperationId: text(formData, 'clientOperationId'),
    customerId: customer.id,
    lines: linesOf(formData, shop.currency),
    repair: repairFields(formData),
    dueOn: text(formData, 'dueOn'),
    dueTime: text(formData, 'dueTime') || null,
    fulfilment: 'pickup',
    deposit: deposit
      ? { ...moneyIn(formData, 'deposit'), amount: deposit }
      : null,
  });
  if (!parsed.ok) return parsed.state;
  const order = await shop.send<OrderDto>('POST', '/orders', parsed.data);
  if (!order.ok) return apiErrorState(order);
  redirect(`/espace/commandes/${order.data.id}`);
}

const orderPath = (formData: FormData) => `/orders/${id(formData, 'orderId')}`;

export async function setRepairStep(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(repairStepSchema, {
    step: text(formData, 'step'),
  });
  if (!parsed.ok) return parsed.state;
  const moved = await shop.send<OrderDto>(
    'POST',
    `${orderPath(formData)}/repair/step`,
    parsed.data,
  );
  if (!moved.ok) return apiErrorState(moved);
  refresh();
  return { status: 'success', message: 'Étape enregistrée.' };
}

export async function changeRepairLines(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(orderLinesSchema, {
    lines: linesOf(formData, shop.currency),
  });
  if (!parsed.ok) return parsed.state;
  const saved = await shop.send<OrderDto>(
    'POST',
    `${orderPath(formData)}/lines`,
    parsed.data,
  );
  if (!saved.ok) return apiErrorState(saved);
  refresh();
  return { status: 'success', message: 'Prix enregistré. Prévenez le client.' };
}

export async function changeRepair(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(updateRepairSchema, repairFields(formData));
  if (!parsed.ok) return parsed.state;
  const saved = await shop.send<OrderDto>(
    'PATCH',
    `${orderPath(formData)}/repair`,
    parsed.data,
  );
  if (!saved.ok) return apiErrorState(saved);
  refresh();
  return { status: 'success', message: 'Fiche enregistrée.' };
}

/** One button: the customer said yes, or the guarantee covers it. */
export async function repairAnswer(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const kind = text(formData, 'kind');
  let path: string;
  let body: unknown;
  if (kind === 'accept') {
    const parsed = parseValues(acceptPriceSchema, {
      total: Number(text(formData, 'total')),
    });
    if (!parsed.ok) return parsed.state;
    path = 'accept';
    body = parsed.data;
  } else {
    path = 'warranty';
    body = { underWarranty: kind === 'free' };
  }
  const saved = await shop.send<OrderDto>(
    'POST',
    `${orderPath(formData)}/repair/${path}`,
    body,
  );
  if (!saved.ok) return apiErrorState(saved);
  refresh();
  return {
    status: 'success',
    message:
      kind === 'accept'
        ? 'Accord noté.'
        : kind === 'free'
          ? 'Sous garantie : rien à payer.'
          : 'La réparation est de nouveau payante.',
  };
}

export async function saveTelephonySettings(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(telephonySettingsSchema, {
    faultPrices: Object.fromEntries(
      REPAIR_FAULT_KEYS.map((key) => [
        key,
        amountOf(text(formData, `price-${key}`), shop.currency),
      ]),
    ),
    labour: amountOf(text(formData, 'labour'), shop.currency),
    warrantyMonths: Number(text(formData, 'warrantyMonths')),
    maxInstallments: Number(text(formData, 'maxInstallments')),
  });
  if (!parsed.ok) return parsed.state;
  const saved = await shop.send<TelephonySettingsDto>(
    'PATCH',
    '/telephony/settings',
    parsed.data,
  );
  if (!saved.ok) return apiErrorState(saved);
  refresh();
  return { status: 'success', message: 'Tarifs enregistrés.' };
}
