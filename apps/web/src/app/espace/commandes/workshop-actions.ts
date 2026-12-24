'use server';

import {
  createCustomerSchema,
  createMeasurementSchema,
  createOrderSchema,
  MEASURE_KEYS,
  parseAmount,
  PRODUCT_PHOTO_MAX_BYTES,
  PRODUCT_PHOTO_TYPES,
  setFittingSchema,
  workshopStepSchema,
  type CustomerDto,
  type MeasurementDto,
  type OrderDto,
} from '@nagaw/shared';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { apiErrorState } from '@/lib/api/form-error';
import { apiAsUser } from '@/lib/api/server';
import { parseValues, type FormState } from '@/lib/auth/schemas';
import { requireReadyWorkspace } from '@/lib/workspace/load';

/** The workshop (ADR-087); the API checks every right again. */

const text = (formData: FormData, name: string) =>
  formData.get(name)?.toString().trim() ?? '';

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
    call: <T>(
      options: Pick<
        Parameters<typeof apiAsUser>[1],
        'method' | 'path' | 'rawBody'
      >,
    ) =>
      apiAsUser<T>(accessToken, {
        ...options,
        organizationId: organization.id,
      }),
    post: <T>(path: string, body: unknown) =>
      apiAsUser<T>(accessToken, {
        method: 'POST',
        path,
        organizationId: organization.id,
        body,
      }),
  };
}

/** The fields `m-<measure>` typed; NaN when one is unreadable. */
function measuresOf(formData: FormData) {
  return Object.fromEntries(
    MEASURE_KEYS.flatMap((key) => {
      const typed = text(formData, `m-${key}`);
      return typed === '' ? [] : [[key, Number(typed.replace(',', '.'))]];
    }),
  );
}

export async function saveMeasurement(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(createMeasurementSchema, {
    clientOperationId: text(formData, 'clientOperationId'),
    measures: measuresOf(formData),
    note: text(formData, 'note'),
  });
  if (!parsed.ok) return parsed.state;
  const saved = await shop.post<MeasurementDto>(
    `/customers/${encodeURIComponent(text(formData, 'customerId'))}/measurements`,
    parsed.data,
  );
  if (!saved.ok) return apiErrorState(saved);
  refresh();
  return { status: 'success', message: 'Mesures enregistrées.' };
}

export async function setWorkshopStep(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(workshopStepSchema, {
    step: text(formData, 'step'),
  });
  if (!parsed.ok) return parsed.state;
  const moved = await shop.post<OrderDto>(
    `/orders/${encodeURIComponent(text(formData, 'orderId'))}/step`,
    parsed.data,
  );
  if (!moved.ok) return apiErrorState(moved);
  refresh();
  return { status: 'success', message: 'Étape enregistrée.' };
}

/** A day and an hour of the form; null without a day. */
const fittingOf = (formData: FormData) => {
  const on = text(formData, 'fittingOn');
  return on ? { on, time: text(formData, 'fittingTime') || null } : null;
};

export async function setFitting(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(setFittingSchema, {
    fitting: fittingOf(formData),
  });
  if (!parsed.ok) return parsed.state;
  const saved = await shop.post<OrderDto>(
    `/orders/${encodeURIComponent(text(formData, 'orderId'))}/fitting`,
    parsed.data,
  );
  if (!saved.ok) return apiErrorState(saved);
  refresh();
  return {
    status: 'success',
    message: parsed.data.fitting ? 'Essayage enregistré.' : 'Essayage retiré.',
  };
}

/**
 * « Prendre une commande »: the customer when new, the measurements when
 * they changed, then the order. Each has its own operation id, kept by the
 * form: sent again after an error, nothing is recorded twice.
 */
export async function takeOutfitOrder(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const amount = (name: string) => {
    const typed = text(formData, name);
    return typed === '' ? 0 : (parseAmount(typed, shop.currency) ?? Number.NaN);
  };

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
    const created = await shop.post<CustomerDto>('/customers', customer.data);
    if (!created.ok) return apiErrorState(created);
    customerId = created.data.id;
  }

  let measurementId = text(formData, 'measurementId') || null;
  const measures = measuresOf(formData);
  if (
    text(formData, 'measuresChanged') === '1' &&
    Object.keys(measures).length > 0
  ) {
    const parsed = parseValues(createMeasurementSchema, {
      clientOperationId: text(formData, 'measurementOperationId'),
      measures,
    });
    if (!parsed.ok) return parsed.state;
    const saved = await shop.post<MeasurementDto>(
      `/customers/${encodeURIComponent(customerId)}/measurements`,
      parsed.data,
    );
    if (!saved.ok) return apiErrorState(saved);
    measurementId = saved.data.id;
  }

  const productId = text(formData, 'productId') || null;
  const meters = text(formData, 'fabricMeters');
  const deposit = amount('depositAmount');
  const method = text(formData, 'depositMethod');
  const parsed = parseValues(createOrderSchema, {
    clientOperationId: text(formData, 'clientOperationId'),
    customerId,
    measurementId,
    lines: [
      {
        productId,
        label: productId ? '' : text(formData, 'model'),
        quantity: 1,
        agreedTotal: amount('price'),
        note: text(formData, 'note'),
        fabric: {
          name: text(formData, 'fabricName'),
          color: text(formData, 'fabricColor'),
          meters: meters === '' ? null : Number(meters.replace(',', '.')),
          fromCustomer: text(formData, 'fabricFrom') !== 'shop',
          productId:
            text(formData, 'fabricFrom') === 'shop'
              ? text(formData, 'fabricProductId') || null
              : null,
        },
      },
    ],
    dueOn: text(formData, 'dueOn'),
    fulfilment: 'pickup',
    fitting: fittingOf(formData),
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
  const order = await shop.post<OrderDto>('/orders', parsed.data);
  if (!order.ok) return apiErrorState(order);
  redirect(`/espace/commandes/${order.data.id}`);
}

export async function addOrderPhoto(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const file = formData.get('photo');
  if (!(file instanceof File) || file.size === 0)
    return {
      status: 'error',
      message: 'Prenez ou choisissez d’abord une photo.',
      fieldErrors: { photo: 'Aucune photo choisie.' },
    };
  if (
    file.size > PRODUCT_PHOTO_MAX_BYTES ||
    !(PRODUCT_PHOTO_TYPES as readonly string[]).includes(file.type)
  )
    return {
      status: 'error',
      message: 'Vérifiez la photo.',
      fieldErrors: { photo: 'Photo trop lourde ou format non pris en charge.' },
    };
  const saved = await shop.call<OrderDto>({
    method: 'POST',
    path: `/orders/${encodeURIComponent(text(formData, 'orderId'))}/photos`,
    rawBody: { data: file, contentType: file.type },
  });
  if (!saved.ok) return apiErrorState(saved);
  refresh();
  return { status: 'success', message: 'Photo enregistrée.' };
}

export async function removeOrderPhoto(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const removed = await shop.call<OrderDto>({
    method: 'DELETE',
    path: `/orders/${encodeURIComponent(text(formData, 'orderId'))}/photos/${encodeURIComponent(text(formData, 'photoId'))}`,
  });
  if (!removed.ok) return apiErrorState(removed);
  refresh();
  return { status: 'success', message: 'Photo retirée.' };
}
