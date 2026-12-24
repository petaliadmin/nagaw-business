'use server';

import {
  completeDeliverySchema,
  createDeliverySchema,
  createQuoteSchema,
  orderFromQuoteSchema,
  parseAmount,
  updateDeliverySchema,
  worksiteRecipeSchema,
  type DeliveryDetailDto,
  type OrderDto,
  type QuoteDto,
  type WorksiteSettingsDto,
} from '@nagaw/shared';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { apiErrorState } from '@/lib/api/form-error';
import { apiAsUser } from '@/lib/api/server';
import { parseValues, type FormState } from '@/lib/auth/schemas';
import { requireReadyWorkspace } from '@/lib/workspace/load';

/** Worksites and deliveries (ADR-090); the API checks every right again. */

const text = (formData: FormData, name: string) =>
  formData.get(name)?.toString().trim() ?? '';
const id = (formData: FormData, name: string) =>
  encodeURIComponent(text(formData, name));
/** « 1 250,5 »; NaN when unreadable, so that the schema reports it. */
const numberOf = (value: string) => {
  const compact = value.replace(/\s/g, '').replace(',', '.');
  return /^\d+(\.\d+)?$/.test(compact) ? Number(compact) : Number.NaN;
};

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

function jsonOf<T>(formData: FormData, name: string): T[] {
  try {
    const value: unknown = JSON.parse(text(formData, name) || '[]');
    return Array.isArray(value) ? (value as T[]) : [];
  } catch (error) {
    // Only a tampered request: the schema then asks for a line.
    console.error(`Champ « ${name} » illisible`, error);
    return [];
  }
}

/** « Faire le devis »: what was counted, at its prices. */
export async function createWorksiteQuote(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const lines = jsonOf<{
    productId: string | null;
    label: string;
    unit: string;
    quantity: string;
    price: string;
    taxRateBasisPoints: number | null;
  }>(formData, 'lines');
  const fee = text(formData, 'deliveryFee');
  const parsed = parseValues(createQuoteSchema, {
    clientOperationId: text(formData, 'clientOperationId'),
    customerId: text(formData, 'customerId'),
    subject: text(formData, 'subject'),
    notes: text(formData, 'notes'),
    lines: [
      ...lines.map((line) => ({
        productId: line.productId,
        label: line.label,
        unit: line.unit,
        quantity: numberOf(line.quantity),
        unitPrice: parseAmount(line.price, shop.currency) ?? Number.NaN,
        taxRateBasisPoints: line.taxRateBasisPoints,
      })),
      ...(fee
        ? [
            {
              label: 'Livraison',
              unit: 'prestation',
              quantity: 1,
              unitPrice: parseAmount(fee, shop.currency) ?? Number.NaN,
            },
          ]
        : []),
    ],
  });
  if (!parsed.ok) return parsed.state;
  const quote = await shop.send<QuoteDto>('POST', '/quotes', parsed.data);
  if (!quote.ok) return apiErrorState(quote);
  redirect(`/espace/factures/devis/${quote.data.id}`);
}

/** « Il accepte »: the quote becomes the order to deliver. */
export async function orderFromQuote(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(orderFromQuoteSchema, {
    clientOperationId: text(formData, 'clientOperationId'),
    dueOn: text(formData, 'dueOn'),
    deliveryAddress: text(formData, 'deliveryAddress'),
    deliveryLandmark: text(formData, 'deliveryLandmark'),
    deliveryPhone: text(formData, 'deliveryPhone'),
  });
  if (!parsed.ok) return parsed.state;
  const order = await shop.send<OrderDto>(
    'POST',
    `/quotes/${id(formData, 'quoteId')}/order`,
    parsed.data,
  );
  if (!order.ok) return apiErrorState(order);
  redirect(`/espace/commandes/${order.data.id}`);
}

/** The truck of a day: a new one, or its load changed. */
export async function saveDelivery(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const deliveryId = text(formData, 'deliveryId');
  const fields = {
    plannedOn: text(formData, 'plannedOn'),
    note: text(formData, 'note'),
    // An article left at home is not loaded.
    lines: jsonOf<{ key: string; quantity: string }>(formData, 'lines')
      .filter((line) => !/^0*$/.test(line.quantity.trim()))
      .map((line) => ({ key: line.key, quantity: numberOf(line.quantity) })),
  };
  const parsed = deliveryId
    ? parseValues(updateDeliverySchema, fields)
    : parseValues(createDeliverySchema, {
        ...fields,
        clientOperationId: text(formData, 'clientOperationId'),
      });
  if (!parsed.ok) return parsed.state;
  const saved = await shop.send<DeliveryDetailDto>(
    deliveryId ? 'PATCH' : 'POST',
    deliveryId
      ? `/deliveries/${encodeURIComponent(deliveryId)}`
      : `/orders/${id(formData, 'orderId')}/deliveries`,
    parsed.data,
  );
  if (!saved.ok) return apiErrorState(saved);
  if (!deliveryId) redirect(`/espace/livraisons/${saved.data.id}`);
  refresh();
  return { status: 'success', message: 'Chargement enregistré.' };
}

export async function completeDelivery(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const strokes = jsonOf<number[]>(formData, 'signature');
  const parsed = parseValues(completeDeliverySchema, {
    receiverName: text(formData, 'receiverName'),
    signature: strokes.length > 0 ? strokes : null,
  });
  if (!parsed.ok) return parsed.state;
  const done = await shop.send<DeliveryDetailDto>(
    'POST',
    `/deliveries/${id(formData, 'deliveryId')}/done`,
    parsed.data,
  );
  if (!done.ok) return apiErrorState(done);
  refresh();
  return { status: 'success', message: 'Livraison enregistrée.' };
}

export async function cancelDelivery(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const cancelled = await shop.send<DeliveryDetailDto>(
    'POST',
    `/deliveries/${id(formData, 'deliveryId')}/cancel`,
    {},
  );
  if (!cancelled.ok) return apiErrorState(cancelled);
  redirect(`/espace/commandes/${cancelled.data.order.id}`);
}

export async function stopOrder(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const stopped = await shop.send<OrderDto>(
    'POST',
    `/orders/${id(formData, 'orderId')}/stop`,
    {},
  );
  if (!stopped.ok) return apiErrorState(stopped);
  refresh();
  return { status: 'success', message: 'Commande arrêtée à ce qui est livré.' };
}

export async function saveRecipe(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const parsed = parseValues(worksiteRecipeSchema, {
    kind: text(formData, 'kind'),
    recipe: {
      wasteBasisPoints: Math.round(numberOf(text(formData, 'waste')) * 100),
      materials: jsonOf<{
        label: string;
        productId: string | null;
        unit: string;
        per: string;
        quantity: string;
      }>(formData, 'materials').map((material) => ({
        ...material,
        quantity: numberOf(material.quantity),
      })),
    },
  });
  if (!parsed.ok) return parsed.state;
  const saved = await shop.send<WorksiteSettingsDto>(
    'PATCH',
    '/worksites/settings',
    parsed.data,
  );
  if (!saved.ok) return apiErrorState(saved);
  refresh();
  return { status: 'success', message: 'Dosage enregistré.' };
}
