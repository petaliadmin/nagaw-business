// The hardware part of the fake API (ADR-090): rates, a quote that becomes
// an order, deliveries that lower the stock. Same shared rules as the API.
import { randomUUID } from 'node:crypto';
import {
  completeDeliverySchema,
  createDeliverySchema,
  deliveryProgress,
  isAllDelivered,
  isDeliverable,
  lineKey,
  orderFromQuoteSchema,
  SERVICE_UNITS,
  updateDeliverySchema,
  WORKSITE_DEFAULTS,
  worksiteRecipeSchema,
  worksiteStepOf,
} from '@nagaw/shared';
import { catalogState } from './fake-catalog.mjs';

let settings = WORKSITE_DEFAULTS;
export function resetWorksites() {
  settings = WORKSITE_DEFAULTS;
}

const deliveryDto = (d, o) => {
  const known = new Map(o.lines.map((line) => [lineKey(line), line]));
  return {
    id: d.id,
    number: d.number,
    status: d.status,
    plannedOn: d.plannedOn,
    lines: d.lines.map(({ key, quantity }) => ({
      key,
      label: known.get(key)?.label ?? key.replace(/^libre:/, ''),
      unit: known.get(key)?.unit ?? 'piece',
      quantity,
    })),
    note: d.note,
    receiverName: d.receiverName ?? '',
    signature: d.signature ?? null,
    deliveredAt: d.deliveredAt ?? null,
  };
};

export function worksiteOrderDto(o, quotes) {
  const quote = quotes.find((q) => q.id === o.quoteId);
  return {
    worksiteStep: worksiteStepOf(o.status),
    quote: quote
      ? { id: quote.id, number: quote.number, subject: quote.subject ?? '' }
      : null,
    deliveries: (o.deliveries ?? []).map((d) => deliveryDto(d, o)),
  };
}

const move = (o, userId, delivery, sign, reason) => {
  const catalog = catalogState();
  for (const { key, quantity } of delivery.lines) {
    const product = catalog.products.find((p) => p.id === key);
    if (product?.trackStock)
      catalog.movements.push({
        id: randomUUID(),
        organizationId: o.organizationId,
        productId: key,
        kind: 'adjustment',
        quantity: sign * quantity,
        countedQuantity: null,
        unitCost: null,
        supplierId: null,
        reason,
        clientOperationId: randomUUID(),
        createdBy: userId,
        occurredAt: new Date().toISOString(),
      });
  }
};

/** Before the sale, which takes everything: what left comes back. */
export function worksiteBeforeSale(o, userId) {
  const deliveries = (o.deliveries ?? []).filter(
    (d) => d.status !== 'cancelled',
  );
  if (deliveries.length === 0) return true;
  if (!isAllDelivered(deliveryProgress(o.lines, deliveries))) return false;
  for (const d of deliveries)
    move(o, userId, d, 1, `Repris par la vente de la commande ${o.number}`);
  return true;
}

export async function handleWorksites(ctx, shop) {
  const { req, path, role, user } = ctx;
  const { orders, quotes, customers, reply, fail, invalid, deny, manager } =
    shop;
  if (path === '/api/v1/worksites/settings') {
    if (req.method === 'GET') return reply(200, settings);
    if (!manager) return deny();
    const parsed = worksiteRecipeSchema.safeParse(await ctx.readJson(req));
    if (!parsed.success) return invalid(parsed.error.issues);
    settings = {
      recipes: {
        ...settings.recipes,
        [parsed.data.kind]: parsed.data.recipe,
      },
    };
    return reply(200, settings);
  }
  const summary = (o) => {
    const customer = customers.find((c) => c.id === o.customerId);
    return {
      id: o.id,
      number: o.number,
      subject: quotes.find((q) => q.id === o.quoteId)?.subject ?? '',
      customer: customer
        ? { id: customer.id, name: customer.name, phone: customer.phone }
        : null,
      deliveryAddress: o.deliveryAddress,
      deliveryLandmark: o.deliveryLandmark,
      deliveryPhone: o.deliveryPhone,
    };
  };
  const detail = (d, o) => ({
    ...deliveryDto(d, o),
    order: summary(o),
    count: o.deliveries.filter((other) => other.status !== 'cancelled').length,
    progress: deliveryProgress(o.lines, o.deliveries),
  });
  const refresh = (o) => {
    const rows = deliveryProgress(o.lines, o.deliveries);
    o.status = isAllDelivered(rows)
      ? 'ready'
      : rows.some((row) => row.delivered > 0)
        ? 'in_preparation'
        : 'received';
  };
  const overload = (o, lines, except) => {
    const rows = deliveryProgress(
      o.lines,
      (o.deliveries ?? []).filter((d) => d !== except),
    );
    for (const [index, line] of lines.entries()) {
      const row = rows.find((r) => r.key === line.key);
      if (!row || line.quantity > row.left)
        return {
          path: ['lines', index, 'quantity'],
          message: `Il reste ${row?.left ?? 0} « ${row?.label ?? ''} » à livrer.`,
        };
    }
    return null;
  };

  const accept = /^\/api\/v1\/quotes\/([^/]+)\/order$/.exec(path);
  if (accept && req.method === 'POST') {
    if (role === 'viewer') return deny();
    const quote = quotes.find((q) => q.id === accept[1]);
    if (!quote) return fail(404, 'QUOTE_NOT_FOUND', 'Devis introuvable.');
    const parsed = orderFromQuoteSchema.safeParse(await ctx.readJson(req));
    if (!parsed.success) return invalid(parsed.error.issues);
    const known = orders.find((o) => o.quoteId === quote.id);
    if (known) return reply(200, shop.orderDto(known));
    const { clientOperationId, ...place } = parsed.data;
    const lines = quote.lines.map((line) => ({
      productId: line.productId ?? null,
      label: line.label,
      unit: line.unit,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      lineTotal: Math.round(line.unitPrice * line.quantity),
      note: '',
      service: SERVICE_UNITS.includes(line.unit),
    }));
    const order = shop.addOrder({
      quoteId: quote.id,
      customerId: quote.customerId,
      lines,
      itemsTotal: lines.reduce((t, l) => t + l.lineTotal, 0),
      deliveryFee: 0,
      dueTime: null,
      fulfilment: place.deliveryAddress ? 'delivery' : 'pickup',
      note: quote.notes ?? '',
      deliveries: [],
      clientOperationId,
      ...place,
    });
    quote.status = 'accepted';
    return reply(201, shop.orderDto(order));
  }

  const ofOrder = /^\/api\/v1\/orders\/([^/]+)\/(deliveries|stop)$/.exec(path);
  if (ofOrder && req.method === 'POST') {
    const o = orders.find((order) => order.id === ofOrder[1]);
    if (!o) return fail(404, 'ORDER_NOT_FOUND', 'Commande introuvable.');
    if (ofOrder[2] === 'stop') {
      if (!manager) return deny();
      const rows = deliveryProgress(o.lines, o.deliveries);
      o.lines = o.lines.flatMap((line) => {
        if (!isDeliverable(line)) return [line];
        const quantity =
          rows.find((row) => row.key === lineKey(line))?.delivered ?? 0;
        return quantity > 0
          ? [
              {
                ...line,
                quantity,
                lineTotal: Math.round(
                  (line.lineTotal * quantity) / line.quantity,
                ),
              },
            ]
          : [];
      });
      o.itemsTotal = o.lines.reduce((t, l) => t + l.lineTotal, 0);
      for (const d of o.deliveries)
        if (d.status === 'planned') d.status = 'cancelled';
      o.status = 'ready';
      return reply(200, shop.orderDto(o));
    }
    if (role === 'viewer') return deny();
    const parsed = createDeliverySchema.safeParse(await ctx.readJson(req));
    if (!parsed.success) return invalid(parsed.error.issues);
    const problem = overload(o, parsed.data.lines);
    if (problem) return invalid([problem]);
    const delivery = {
      id: randomUUID(),
      number: (o.deliveries?.length ?? 0) + 1,
      status: 'planned',
      ...parsed.data,
    };
    o.deliveries = [...(o.deliveries ?? []), delivery];
    return reply(201, detail(delivery, o));
  }

  if (path === '/api/v1/deliveries' && req.method === 'GET') {
    const all = orders.flatMap((o) => (o.deliveries ?? []).map((d) => [d, o]));
    const row = ([d, o]) => ({
      ...deliveryDto(d, o),
      signature: null,
      order: summary(o),
    });
    return reply(200, {
      planned: all
        .filter(([d]) => d.status === 'planned')
        .sort(([a], [b]) => a.plannedOn.localeCompare(b.plannedOn))
        .map((pair) => ({
          ...row(pair),
          late: pair[0].plannedOn < shop.today,
        })),
      recent: all.filter(([d]) => d.status === 'delivered').map(row),
      toPlan: orders
        .filter(
          (o) => o.quoteId && ['received', 'in_preparation'].includes(o.status),
        )
        .flatMap((o) => {
          const left = deliveryProgress(o.lines, o.deliveries ?? []).filter(
            (r) => r.left > 0,
          ).length;
          return left > 0 ? [{ order: summary(o), dueOn: o.dueOn, left }] : [];
        }),
    });
  }
  const one = /^\/api\/v1\/deliveries\/([^/]+)(?:\/(done|cancel))?$/.exec(path);
  if (!one) return null;
  const o = orders.find((order) =>
    order.deliveries?.some((d) => d.id === one[1]),
  );
  if (!o) return fail(404, 'DELIVERY_NOT_FOUND', 'Livraison introuvable.');
  const d = o.deliveries.find((delivery) => delivery.id === one[1]);
  if (req.method === 'GET') return reply(200, detail(d, o));
  if (role === 'viewer') return deny();
  if (req.method === 'PATCH') {
    const parsed = updateDeliverySchema.safeParse(await ctx.readJson(req));
    if (!parsed.success) return invalid(parsed.error.issues);
    const problem = overload(o, parsed.data.lines, d);
    if (problem) return invalid([problem]);
    Object.assign(d, parsed.data);
    return reply(200, detail(d, o));
  }
  if (one[2] === 'cancel') {
    if (d.status === 'delivered') {
      if (!manager) return deny();
      move(o, user.id, d, 1, 'Livraison reprise');
    }
    d.status = 'cancelled';
    refresh(o);
    return reply(200, detail(d, o));
  }
  const parsed = completeDeliverySchema.safeParse(await ctx.readJson(req));
  if (!parsed.success) return invalid(parsed.error.issues);
  if (d.status === 'planned') {
    Object.assign(d, parsed.data, {
      status: 'delivered',
      deliveredAt: new Date().toISOString(),
    });
    move(o, user.id, d, -1, `Livraison ${d.number}, commande ${o.number}`);
    refresh(o);
  }
  return reply(200, detail(d, o));
}
