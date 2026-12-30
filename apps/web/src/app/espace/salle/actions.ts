'use server';

import {
  addRoundSchema,
  createMealSchema,
  createProductSchema,
  createTablesSchema,
  dishSchema,
  dishTodaySchema,
  moveMealSchema,
  orderDepositSchema,
  removeTicketLineSchema,
  restaurantSettingsSchema,
  ticketStepSchema,
  updateTableSchema,
  type OrderDto,
  type ProductDto,
} from '@nagaw/shared';
import { redirect } from 'next/navigation';
import { apiErrorState } from '@/lib/api/form-error';
import { parseValues, type FormState } from '@/lib/auth/schemas';
import { typedQuantity } from '@/lib/restaurant';
import {
  amountOf,
  call,
  customerOf,
  id,
  jsonOf,
  shopOf,
  text,
  unreadable,
  whole,
  wholeOrNull,
} from '@/lib/workspace/trade-action';

/** The room, the kitchen, the card (ADR-092); the API checks every right. */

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
