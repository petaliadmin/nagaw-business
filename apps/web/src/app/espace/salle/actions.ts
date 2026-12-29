'use server';

import {
  addRoundSchema,
  createCustomerSchema,
  createMealSchema,
  createProductSchema,
  createTablesSchema,
  dishSchema,
  dishTodaySchema,
  moveMealSchema,
  orderDepositSchema,
  parseAmount,
  removeTicketLineSchema,
  restaurantSettingsSchema,
  ticketStepSchema,
  updateTableSchema,
  type CustomerDto,
  type OrderDto,
  type ProductDto,
} from '@nagaw/shared';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { apiErrorState } from '@/lib/api/form-error';
import { apiAsUser } from '@/lib/api/server';
import { parseValues, type FormState } from '@/lib/auth/schemas';
import { typedQuantity } from '@/lib/restaurant';
import { requireReadyWorkspace } from '@/lib/workspace/load';

/** The room, the kitchen, the card (ADR-092); the API checks every right. */

const text = (formData: FormData, name: string) =>
  formData.get(name)?.toString().trim() ?? '';
const id = (formData: FormData, name: string) =>
  encodeURIComponent(text(formData, name));
/** NaN when unreadable, so that the schema reports it. */
const whole = (formData: FormData, name: string) => {
  const value = text(formData, name);
  return value === '' ? Number.NaN : Number(value);
};
const wholeOrNull = (formData: FormData, name: string) =>
  text(formData, name) === '' ? null : whole(formData, name);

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
    send: <T>(method: 'POST' | 'PUT' | 'PATCH', path: string, body: unknown) =>
      apiAsUser<T>(accessToken, {
        method,
        path,
        organizationId: organization.id,
        body,
      }),
  };
}
type Shop = Extract<Awaited<ReturnType<typeof shopOf>>, { ok: true }>;

const amountOf = (value: string, currency: string): number =>
  value === '' ? 0 : (parseAmount(value, currency) ?? Number.NaN);

/** Checks, sends, then shows the page again. */
async function call(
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

const unreadable: FormState = {
  status: 'error',
  message: 'Les lignes n’ont pas pu être lues. Rechargez la page.',
};
function jsonOf(formData: FormData, name: string): unknown {
  try {
    return JSON.parse(text(formData, name) || '[]');
  } catch (error) {
    console.error(`« ${name} » illisible`, error);
    return null;
  }
}

/** The customer chosen, a new one recorded once, or nobody. */
async function customerOf(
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

// --- The meals --------------------------------------------------------------

/** « Envoyer en cuisine »: a new meal, or more dishes for one that runs. */
export async function sendMeal(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const lines = jsonOf(formData, 'lines');
  if (!lines) return unreadable;
  const clientOperationId = text(formData, 'clientOperationId');
  const orderId = text(formData, 'orderId');
  if (orderId) {
    const round = parseValues(addRoundSchema, { clientOperationId, lines });
    if (!round.ok) return round.state;
    const sent = await shop.send<OrderDto>(
      'POST',
      `/restaurant/meals/${encodeURIComponent(orderId)}/rounds`,
      round.data,
    );
    if (!sent.ok) return apiErrorState(sent);
    redirect(`/espace/commandes/${sent.data.id}`);
  }
  const service = text(formData, 'service');
  const customer = await customerOf(shop, formData);
  if ('error' in customer) return customer.error;
  const parsed = parseValues(createMealSchema, {
    clientOperationId,
    service,
    tableId: text(formData, 'tableId') || null,
    guests: wholeOrNull(formData, 'guests'),
    customerId: customer.id,
    deliveryAddress: text(formData, 'deliveryAddress'),
    deliveryFee: amountOf(text(formData, 'deliveryFee'), shop.currency),
    lines,
  });
  if (!parsed.ok) return parsed.state;
  const sent = await shop.send<OrderDto>(
    'POST',
    '/restaurant/meals',
    parsed.data,
  );
  if (!sent.ok) return apiErrorState(sent);
  redirect(`/espace/commandes/${sent.data.id}`);
}

export async function setTicketStep(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return call(
    formData,
    'POST',
    `/restaurant/tickets/${id(formData, 'ticketId')}/step`,
    () => parseValues(ticketStepSchema, { step: text(formData, 'step') }),
    'Bon de cuisine à jour.',
  );
}

export async function removeTicketLine(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return call(
    formData,
    'POST',
    `/restaurant/tickets/${id(formData, 'ticketId')}/remove-line`,
    () =>
      parseValues(removeTicketLineSchema, { line: whole(formData, 'line') }),
    'Plat retiré.',
  );
}

export async function changeMeal(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const asked = text(formData, 'billAsked');
  return call(
    formData,
    'PATCH',
    `/restaurant/meals/${id(formData, 'orderId')}`,
    () =>
      parseValues(
        moveMealSchema,
        asked
          ? { billAsked: asked === '1' }
          : {
              ...(text(formData, 'tableId') && {
                tableId: text(formData, 'tableId'),
              }),
              guests: whole(formData, 'guests'),
            },
      ),
    asked ? 'Addition notée.' : 'Table à jour.',
  );
}

/** One of those who share the bill pays their part. */
export async function payShare(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const method = text(formData, 'shareMethod');
  return call(
    formData,
    'POST',
    `/orders/${id(formData, 'orderId')}/payments`,
    () =>
      parseValues(orderDepositSchema, {
        method,
        provider:
          method === 'mobile_money'
            ? text(formData, 'shareProvider') || null
            : null,
        reference: text(formData, 'shareReference'),
        amount: whole(formData, 'amount'),
        clientOperationId: text(formData, 'clientOperationId'),
      }),
    'Part encaissée.',
  );
}

export async function leaveForDelivery(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return call(
    formData,
    'POST',
    `/orders/${id(formData, 'orderId')}/status`,
    () => ({ ok: true, data: { status: 'out_for_delivery' } }),
    'Livraison partie.',
  );
}

// --- The room ---------------------------------------------------------------

export async function addTables(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return call(
    formData,
    'POST',
    '/restaurant/tables',
    () =>
      parseValues(createTablesSchema, {
        count: whole(formData, 'count'),
        seats: whole(formData, 'seats'),
        shape: text(formData, 'shape'),
      }),
    'Tables ajoutées.',
  );
}

export async function saveTable(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const removes = text(formData, 'archived') === '1';
  return call(
    formData,
    'PATCH',
    `/restaurant/tables/${id(formData, 'tableId')}`,
    () =>
      parseValues(
        updateTableSchema,
        removes
          ? { archived: true }
          : {
              name: text(formData, 'name'),
              seats: whole(formData, 'seats'),
              shape: text(formData, 'shape'),
            },
      ),
    removes ? 'Table retirée.' : 'Table enregistrée.',
  );
}

export async function saveRestaurantSettings(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return call(
    formData,
    'PUT',
    '/restaurant/settings',
    () =>
      parseValues(restaurantSettingsSchema, {
        dishMinutes: whole(formData, 'dishMinutes'),
        warnMinutes: whole(formData, 'warnMinutes'),
      }),
    'Temps enregistrés.',
  );
}

// --- The card ---------------------------------------------------------------

const splitSides = (value: string) =>
  value
    .split(',')
    .map((side) => side.trim())
    .filter(Boolean);

export async function setDishToday(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return call(
    formData,
    'PUT',
    `/restaurant/dishes/${id(formData, 'productId')}/today`,
    () =>
      parseValues(dishTodaySchema, {
        portions: wholeOrNull(formData, 'portions'),
        finished: text(formData, 'finished') === '1',
      }),
    'Menu du jour à jour.',
  );
}

export async function setOnMenu(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const on = text(formData, 'onMenu') === '1';
  return call(
    formData,
    'PUT',
    `/restaurant/dishes/${id(formData, 'productId')}`,
    () => parseValues(dishSchema, { onMenu: on }),
    on ? 'Mis à la carte.' : 'Retiré de la carte.',
  );
}

export async function saveDish(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return call(
    formData,
    'PUT',
    `/restaurant/dishes/${id(formData, 'productId')}`,
    () =>
      parseValues(dishSchema, {
        minutes: wholeOrNull(formData, 'minutes'),
        spicy: formData.has('spicy'),
        sides: splitSides(text(formData, 'sides')),
      }),
    'Plat enregistré.',
  );
}

export async function saveRecipe(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const recipe = jsonOf(formData, 'recipe');
  if (!Array.isArray(recipe)) return unreadable;
  return call(
    formData,
    'PUT',
    `/restaurant/dishes/${id(formData, 'productId')}`,
    () =>
      parseValues(dishSchema, {
        recipe: recipe.map((line: { productId: string; quantity: string }) => ({
          productId: line.productId,
          quantity: typedQuantity(String(line.quantity)),
        })),
      }),
    'Recette enregistrée.',
  );
}

/** A new dish: a product with a price, put on the card at once. */
export async function createDish(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const shop = await shopOf(formData);
  if (!shop.ok) return shop.error;
  const product = parseValues(createProductSchema, {
    name: text(formData, 'name'),
    categoryId: text(formData, 'categoryId') || null,
    unit: 'piece',
    salePrice:
      text(formData, 'salePrice') === ''
        ? Number.NaN
        : amountOf(text(formData, 'salePrice'), shop.currency),
    purchasePrice: null,
    taxRateId: null,
    barcode: null,
    trackStock: false,
    lowStockThreshold: null,
    clientOperationId: text(formData, 'clientOperationId'),
  });
  if (!product.ok) return product.state;
  const dish = parseValues(dishSchema, {
    onMenu: true,
    minutes: wholeOrNull(formData, 'minutes'),
    spicy: formData.has('spicy'),
    sides: splitSides(text(formData, 'sides')),
  });
  if (!dish.ok) return dish.state;
  // Sent twice: the same product, then the same card.
  const created = await shop.send<ProductDto>(
    'POST',
    '/products',
    product.data,
  );
  if (!created.ok) return apiErrorState(created);
  const placed = await shop.send(
    'PUT',
    `/restaurant/dishes/${created.data.id}`,
    dish.data,
  );
  if (!placed.ok) return apiErrorState(placed);
  redirect('/espace/carte');
}
