'use server';

import {
  appointmentSchema,
  createCustomerSchema,
  createOrderSchema,
  createStaffSchema,
  orderLinesSchema,
  parseAmount,
  salonSettingsSchema,
  salonStepSchema,
  updateStaffSchema,
  type CustomerDto,
  type OrderDto,
  type SalonSettingsDto,
  type StaffDto,
} from '@nagaw/shared';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { apiErrorState } from '@/lib/api/form-error';
import { apiAsUser } from '@/lib/api/server';
import { parseValues, type FormState } from '@/lib/auth/schemas';
import { requireReadyWorkspace } from '@/lib/workspace/load';

/** The salon (ADR-089); the API checks every right again. */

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
    send: <T>(method: 'POST' | 'PATCH', path: string, body: unknown) =>
      apiAsUser<T>(accessToken, {
        method,
        path,
        organizationId: organization.id,
        body,
      }),
  };
}

function linesOf(formData: FormData): unknown {
  try {
    return JSON.parse(text(formData, 'lines') || '[]');
  } catch (error) {
    console.error('Prestations illisibles', error);
    return null;
  }
}

/** « Prendre un rendez-vous »: the customer when new, then the hour. */
export async function takeAppointment(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  let customerId = text(formData, 'customerId');
  if (customerId === 'nouveau') {
    const customer = parseValues(createCustomerSchema, {
      name: text(formData, 'newCustomerName'),
      phone: text(formData, 'newCustomerPhone'),
      clientOperationId: text(formData, 'customerOperationId'),
    });
    if (!customer.ok)
      return {
        ...customer.state,
        fieldErrors: {
          newCustomerName: customer.state.fieldErrors?.name ?? '',
          newCustomerPhone: customer.state.fieldErrors?.phone ?? '',
        },
      };
    const created = await shop.send<CustomerDto>(
      'POST',
      '/customers',
      customer.data,
    );
    if (!created.ok) return apiErrorState(created);
    customerId = created.data.id;
  }
  const typed = text(formData, 'depositAmount');
  const deposit = typed ? (parseAmount(typed, shop.currency) ?? Number.NaN) : 0;
  const method = text(formData, 'depositMethod');
  const parsed = parseValues(createOrderSchema, {
    clientOperationId: text(formData, 'clientOperationId'),
    customerId,
    lines: linesOf(formData),
    dueOn: text(formData, 'dueOn'),
    dueTime: text(formData, 'dueTime') || null,
    durationMinutes: Number(text(formData, 'durationMinutes')),
    staffId: text(formData, 'staffId') || null,
    fulfilment: 'pickup',
    note: text(formData, 'note'),
    deposit:
      deposit === 0
        ? null
        : {
            method,
            provider:
              method === 'mobile_money'
                ? text(formData, 'depositProvider') || null
                : null,
            reference: text(formData, 'depositReference'),
            amount: deposit,
          },
  });
  if (!parsed.ok) return parsed.state;
  const order = await shop.send<OrderDto>('POST', '/orders', parsed.data);
  if (!order.ok) return apiErrorState(order);
  redirect(`/espace/commandes/${order.data.id}`);
}

export async function setSalonStep(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(salonStepSchema, { step: text(formData, 'step') });
  if (!parsed.ok) return parsed.state;
  const moved = await shop.send<OrderDto>(
    'POST',
    `/orders/${id(formData, 'orderId')}/salon-step`,
    parsed.data,
  );
  if (!moved.ok) return apiErrorState(moved);
  refresh();
  return { status: 'success', message: 'Étape enregistrée.' };
}

export async function moveAppointment(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(appointmentSchema, {
    dueOn: text(formData, 'dueOn'),
    dueTime: text(formData, 'dueTime'),
    durationMinutes: Number(text(formData, 'durationMinutes')),
    staffId: text(formData, 'staffId') || null,
  });
  if (!parsed.ok) return parsed.state;
  const moved = await shop.send<OrderDto>(
    'POST',
    `/orders/${id(formData, 'orderId')}/appointment`,
    parsed.data,
  );
  if (!moved.ok) return apiErrorState(moved);
  refresh();
  return {
    status: 'success',
    message: 'Rendez-vous déplacé. Prévenez la cliente.',
  };
}

export async function changeLines(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(orderLinesSchema, { lines: linesOf(formData) });
  if (!parsed.ok) return parsed.state;
  const changed = await shop.send<OrderDto>(
    'POST',
    `/orders/${id(formData, 'orderId')}/lines`,
    parsed.data,
  );
  if (!changed.ok) return apiErrorState(changed);
  refresh();
  return { status: 'success', message: 'Prestations enregistrées.' };
}

/** « 30 » or « 12,5 » per cent, in basis points. */
const basisPoints = (value: string) =>
  value === '' ? 0 : Math.round(Number(value.replace(',', '.')) * 100);

export async function saveStaff(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const staffId = text(formData, 'staffId');
  const fields = {
    name: text(formData, 'name'),
    commissionBasisPoints: basisPoints(text(formData, 'commission')),
  };
  if (!staffId) {
    const parsed = parseValues(createStaffSchema, {
      ...fields,
      clientOperationId: text(formData, 'clientOperationId'),
    });
    if (!parsed.ok) return parsed.state;
    const saved = await shop.send<StaffDto>(
      'POST',
      '/salon/staff',
      parsed.data,
    );
    if (!saved.ok) return apiErrorState(saved);
    refresh();
    return { status: 'success', message: `${saved.data.name} est ajoutée.` };
  }
  const archive = text(formData, 'archive');
  const parsed = parseValues(
    updateStaffSchema,
    archive ? { status: archive } : fields,
  );
  if (!parsed.ok) return parsed.state;
  const saved = await shop.send<StaffDto>(
    'PATCH',
    `/salon/staff/${encodeURIComponent(staffId)}`,
    parsed.data,
  );
  if (!saved.ok) return apiErrorState(saved);
  refresh();
  return { status: 'success', message: 'Équipe enregistrée.' };
}

/** Only the fields shown: hours, weeks, or the loyalty card. */
export async function saveSalonSettings(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const has = (name: string) => formData.has(name);
  const parsed = parseValues(salonSettingsSchema, {
    ...(has('opensAt') && {
      opensAt: text(formData, 'opensAt'),
      closesAt: text(formData, 'closesAt'),
    }),
    ...(has('returnAfterWeeks') && {
      returnAfterWeeks: Number(text(formData, 'returnAfterWeeks')),
    }),
    ...(has('loyaltyVisits') && {
      loyaltyVisits: text(formData, 'loyaltyVisits')
        ? Number(text(formData, 'loyaltyVisits'))
        : null,
      loyaltyReward: text(formData, 'loyaltyReward'),
    }),
  });
  if (!parsed.ok) return parsed.state;
  const saved = await shop.send<SalonSettingsDto>(
    'PATCH',
    '/salon/settings',
    parsed.data,
  );
  if (!saved.ok) return apiErrorState(saved);
  refresh();
  return { status: 'success', message: 'Réglage enregistré.' };
}
