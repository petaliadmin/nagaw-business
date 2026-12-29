// The restaurant of the fake API (ADR-092): the tables, the tickets of the
// kitchen, the card. Same shared rules as the API.
import { randomUUID } from 'node:crypto';
import {
  addRoundSchema,
  createMealSchema,
  createTablesSchema,
  dishSchema,
  dishTodaySchema,
  mealName,
  mealStateOf,
  moveMealSchema,
  recipeCost,
  removeTicketLineSchema,
  RESTAURANT_DEFAULTS,
  restaurantSettingsSchema,
  ticketStepSchema,
  updateTableSchema,
} from '@nagaw/shared';
import { catalogState } from './fake-catalog.mjs';

const ACME = '11111111-1111-4111-8111-111111111111';
const today = () => new Date().toISOString().slice(0, 10);
const ago = (minutes) =>
  new Date(Date.now() - minutes * 60_000 - 5_000).toISOString();

const seed = () => ({
  settings: { ...RESTAURANT_DEFAULTS },
  tables: [],
  /** By product. */
  dishes: new Map(),
});
let state = seed();
export function resetRestaurant() {
  state = seed();
}

const stepOf = (ticket) =>
  ticket.servedAt ? 'served' : ticket.readyAt ? 'ready' : 'cooking';
const shown = (o) => o.tickets.filter((ticket) => !ticket.voided);
const open = (o) => !['delivered', 'cancelled'].includes(o.status);

const nameOf = (o) =>
  mealName({
    service: o.meal.service,
    tableName: state.tables.find((t) => t.id === o.meal.tableId)?.name ?? null,
    number: o.number,
  });

const ticketDto = (ticket) => ({
  id: ticket.id,
  position: ticket.position,
  step: stepOf(ticket),
  lines: ticket.lines,
  minutes: ticket.minutes,
  sentAt: ticket.sentAt,
  readyAt: ticket.readyAt,
  servedAt: ticket.servedAt,
});

export function mealOrderDto(o) {
  if (!o.meal) return { meal: null };
  const table = state.tables.find((t) => t.id === o.meal.tableId);
  return {
    clientOperationId: undefined,
    meal: {
      service: o.meal.service,
      table: table ? { id: table.id, name: table.name } : null,
      guests: o.meal.guests,
      billAskedAt: o.meal.billAskedAt,
      name: nameOf(o),
      tickets: shown(o).map(ticketDto),
    },
  };
}

/** Paid or cancelled. */
export function closeMeal(o) {
  if (!o.meal) return;
  for (const ticket of o.tickets)
    if (o.status === 'cancelled') ticket.voided ||= !ticket.readyAt;
    else if (ticket.readyAt) ticket.servedAt ??= new Date().toISOString();
}

function refresh(o) {
  const lines = new Map();
  for (const line of shown(o).flatMap((ticket) => ticket.lines)) {
    if (line.removed) continue;
    const quantity = (lines.get(line.productId)?.quantity ?? 0) + line.quantity;
    lines.set(line.productId, {
      productId: line.productId,
      label: line.label,
      unit: 'piece',
      quantity,
      unitPrice: line.unitPrice,
      lineTotal: line.unitPrice * quantity,
      note: '',
    });
  }
  o.lines = [...lines.values()];
  o.itemsTotal = o.lines.reduce((sum, line) => sum + line.lineTotal, 0);
  if (open(o))
    o.status = shown(o).some((ticket) => stepOf(ticket) === 'cooking')
      ? 'in_preparation'
      : o.status === 'out_for_delivery'
        ? o.status
        : 'ready';
}

const products = () =>
  catalogState().products.filter((p) => p.organizationId === ACME);

function sentToday(orders, productId) {
  return orders
    .filter((o) => o.meal)
    .flatMap((o) => shown(o))
    .filter((ticket) => ticket.sentAt.startsWith(today()))
    .flatMap((ticket) => ticket.lines)
    .filter((line) => line.productId === productId && !line.removed)
    .reduce((sum, line) => sum + line.quantity, 0);
}

function dishDto(orders, productId) {
  const dish = state.dishes.get(productId);
  const product = products().find((p) => p.id === productId);
  const recipe = dish.recipe.map((line) => {
    const item = products().find((p) => p.id === line.productId);
    return {
      productId: item.id,
      name: item.name,
      unit: item.unit,
      quantity: line.quantity,
      unitCost: item.purchasePrice,
      writtenCost: line.unitCost,
    };
  });
  const sent = sentToday(orders, productId);
  return {
    productId,
    name: product.name,
    section: dish.section ?? null,
    price: product.salePrice,
    onMenu: dish.onMenu,
    minutes: dish.minutes,
    spicy: dish.spicy,
    sides: dish.sides,
    portions: dish.portions,
    finished: dish.finished,
    sentToday: sent,
    left: dish.portions === null ? null : Math.max(0, dish.portions - sent),
    recipe,
    cost: recipeCost(recipe),
    writtenCost: recipeCost(
      recipe.map((l) => ({ quantity: l.quantity, unitCost: l.writtenCost })),
    ),
  };
}

const plainDish = () => ({
  onMenu: true,
  minutes: null,
  spicy: false,
  sides: [],
  recipe: [],
  portions: null,
  finished: false,
});

const summary = (o, orderDto) => {
  const dto = orderDto(o);
  return {
    orderId: o.id,
    name: dto.meal.name,
    service: o.meal.service,
    state: mealStateOf({
      billAskedAt: o.meal.billAskedAt,
      steps: dto.meal.tickets.map((ticket) => ticket.step),
    }),
    guests: o.meal.guests,
    customerName: dto.customer?.name ?? null,
    total: dto.total,
    remaining: dto.remaining,
    startedAt: o.createdAt,
  };
};

/** What the tickets take from the card; a sentence when it is refused. */
function build(orders, given) {
  const lines = [];
  for (const line of given) {
    const dish = state.dishes.get(line.productId);
    if (!dish?.onMenu) return { problem: 'Ce plat n’est plus à la carte.' };
    const dto = dishDto(orders, line.productId);
    if (dish.finished || dto.left === 0)
      return { problem: `« ${dto.name} » est fini pour aujourd’hui.` };
    if (dto.left !== null && line.quantity > dto.left)
      return {
        problem: `Il ne reste que ${dto.left} parts de « ${dto.name} ».`,
      };
    lines.push({
      productId: line.productId,
      label: dto.name,
      quantity: line.quantity,
      unitPrice: dto.price,
      spice: line.spice,
      side: line.side,
      note: line.note,
      removed: false,
    });
  }
  return {
    lines,
    minutes: Math.max(
      ...lines.map(
        (line) =>
          state.dishes.get(line.productId).minutes ??
          state.settings.dishMinutes,
      ),
    ),
  };
}

const ticketOf = (position, lines, minutes, more = {}) => ({
  id: randomUUID(),
  position,
  lines,
  minutes,
  sentAt: new Date().toISOString(),
  readyAt: null,
  servedAt: null,
  ...more,
});

export async function handleRestaurant(ctx, tools) {
  const { req, path, orgId, role } = ctx;
  const { orders, nextNumber, orderDto, manager } = tools;
  const { reply, fail, invalid, deny } = tools;
  if (!path.startsWith('/api/v1/restaurant/')) return null;
  const rest = path.slice('/api/v1/restaurant/'.length);
  const mine = orders.filter((o) => o.organizationId === orgId && o.meal);
  const kitchen = () => {
    const all = mine
      .filter((o) => o.status !== 'cancelled')
      .flatMap((o) =>
        shown(o).map((ticket) => ({
          ...ticketDto(ticket),
          orderId: o.id,
          name: nameOf(o),
        })),
      )
      .sort((a, b) => a.sentAt.localeCompare(b.sentAt));
    return {
      settings: state.settings,
      cooking: all.filter((ticket) => ticket.step === 'cooking'),
      ready: all.filter((ticket) => ticket.step === 'ready'),
    };
  };
  const floor = () => {
    const running = mine.filter(open);
    const { cooking, ready } = kitchen();
    const rice = products().find((p) => p.name === 'Riz brisé');
    return {
      settings: state.settings,
      tables: state.tables
        .filter((table) => !table.archived)
        .map(({ id, name, seats, shape }) => {
          const o = running.find((order) => order.meal.tableId === id);
          return {
            id,
            name,
            seats,
            shape,
            meal: o ? summary(o, orderDto) : null,
          };
        }),
      away: running
        .filter((o) => !o.meal.tableId)
        .map((o) => summary(o, orderDto)),
      kitchen: { cooking: cooking.length, ready: ready.length },
      toBuy: rice ? [{ productId: rice.id, name: rice.name, plates: 12 }] : [],
    };
  };
  const menu = () => [...state.dishes.keys()].map((id) => dishDto(orders, id));

  if (req.method === 'GET') {
    if (rest === 'floor') return reply(200, floor());
    if (rest === 'kitchen') return reply(200, kitchen());
    if (rest === 'menu') return reply(200, menu());
    return null;
  }
  if (role === 'viewer') return deny();
  const body = await ctx.readJson(req);
  const read = (schema) => {
    const parsed = schema.safeParse(body);
    return parsed.success
      ? { data: parsed.data }
      : { refused: invalid(parsed.error.issues) };
  };

  if (rest === 'settings') {
    if (!manager) return deny();
    const { data, refused } = read(restaurantSettingsSchema);
    if (!data) return refused;
    state.settings = data;
    return reply(200, data);
  }
  if (rest === 'tables') {
    if (!manager) return deny();
    const { data, refused } = read(createTablesSchema);
    if (!data) return refused;
    const last = Math.max(0, ...state.tables.map((t) => Number(t.name) || 0));
    for (let i = 1; i <= data.count; i += 1)
      state.tables.push({
        id: randomUUID(),
        name: String(last + i),
        seats: data.seats,
        shape: data.shape,
      });
    return reply(201, floor());
  }
  const tableMatch = /^tables\/([^/]+)$/.exec(rest);
  if (tableMatch) {
    if (!manager) return deny();
    const { data, refused } = read(updateTableSchema);
    if (!data) return refused;
    const table = state.tables.find((t) => t.id === tableMatch[1]);
    if (!table) return fail(404, 'TABLE_NOT_FOUND', 'Table introuvable.');
    if (
      data.name &&
      state.tables.some((t) => t !== table && t.name === data.name)
    )
      return fail(409, 'NAME_TAKEN', 'Une autre table porte déjà ce nom.');
    Object.assign(table, data);
    return reply(200, floor());
  }

  if (rest === 'meals') {
    const { data, refused } = read(createMealSchema);
    if (!data) return refused;
    const known = mine.find(
      (o) => o.clientOperationId === data.clientOperationId,
    );
    if (known) return reply(200, orderDto(known));
    if (
      data.tableId &&
      mine.some((o) => open(o) && o.meal.tableId === data.tableId)
    )
      return fail(
        409,
        'TABLE_TAKEN',
        'Cette table vient d’être prise. Ouvrez-la pour ajouter des plats.',
      );
    const { lines, minutes, problem } = build(orders, data.lines);
    if (problem) return fail(409, 'DISH_FINISHED', problem);
    const o = mealOrder({
      number: nextNumber(),
      clientOperationId: data.clientOperationId,
      customerId: data.customerId,
      deliveryAddress: data.deliveryAddress,
      deliveryFee: data.deliveryFee,
      fulfilment: data.service === 'delivery' ? 'delivery' : 'pickup',
      meal: {
        service: data.service,
        tableId: data.tableId,
        guests: data.guests,
        billAskedAt: null,
      },
      tickets: [ticketOf(1, lines, minutes)],
    });
    orders.push(o);
    return reply(201, orderDto(o));
  }
  const mealMatch = /^meals\/([^/]+)(\/rounds)?$/.exec(rest);
  if (mealMatch) {
    const o = mine.find((order) => order.id === mealMatch[1]);
    if (!o) return fail(404, 'ORDER_NOT_FOUND', 'Repas introuvable.');
    if (mealMatch[2]) {
      const { data, refused } = read(addRoundSchema);
      if (!data) return refused;
      if (o.tickets.some((t) => t.operationId === data.clientOperationId))
        return reply(200, orderDto(o));
      const { lines, minutes, problem } = build(orders, data.lines);
      if (problem) return fail(409, 'DISH_FINISHED', problem);
      o.tickets.push(
        ticketOf(o.tickets.length + 1, lines, minutes, {
          operationId: data.clientOperationId,
        }),
      );
      o.meal.billAskedAt = null;
      refresh(o);
      return reply(201, orderDto(o));
    }
    const { data, refused } = read(moveMealSchema);
    if (!data) return refused;
    if (data.tableId) o.meal.tableId = data.tableId;
    if (data.guests) o.meal.guests = data.guests;
    if (data.billAsked !== undefined)
      o.meal.billAskedAt = data.billAsked ? new Date().toISOString() : null;
    return reply(200, orderDto(o));
  }
  const ticketMatch = /^tickets\/([^/]+)\/(step|remove-line)$/.exec(rest);
  if (ticketMatch) {
    const o = mine.find((order) =>
      order.tickets.some((t) => t.id === ticketMatch[1]),
    );
    const ticket = o?.tickets.find((t) => t.id === ticketMatch[1]);
    if (!ticket)
      return fail(404, 'TICKET_NOT_FOUND', 'Bon de cuisine introuvable.');
    const now = new Date().toISOString();
    if (ticketMatch[2] === 'step') {
      const { data, refused } = read(ticketStepSchema);
      if (!data) return refused;
      ticket.readyAt = data.step === 'cooking' ? null : (ticket.readyAt ?? now);
      ticket.servedAt = data.step === 'served' ? now : null;
      refresh(o);
      return reply(200, orderDto(o));
    }
    const { data, refused } = read(removeTicketLineSchema);
    if (!data) return refused;
    const left = shown(o)
      .flatMap((t) => t.lines)
      .filter((line) => !line.removed).length;
    if (left === 1)
      return fail(
        409,
        'LAST_LINE',
        'C’est le dernier plat : annulez plutôt le repas.',
      );
    ticket.lines[data.line].removed = true;
    ticket.voided = ticket.lines.every((line) => line.removed);
    refresh(o);
    return reply(200, orderDto(o));
  }

  const dishMatch = /^dishes\/([^/]+)(\/today)?$/.exec(rest);
  if (dishMatch) {
    const [, id, day] = dishMatch;
    if (!products().some((p) => p.id === id))
      return fail(404, 'PRODUCT_NOT_FOUND', 'Plat introuvable.');
    if (day) {
      const { data, refused } = read(dishTodaySchema);
      if (!data) return refused;
      Object.assign(state.dishes.get(id), data);
      return reply(200, dishDto(orders, id));
    }
    if (!manager) return deny();
    const { data, refused } = read(dishSchema);
    if (!data) return refused;
    if (!state.dishes.has(id)) state.dishes.set(id, plainDish());
    const { recipe, ...fields } = data;
    Object.assign(state.dishes.get(id), fields, {
      ...(recipe && {
        recipe: recipe.map((line) => ({
          ...line,
          unitCost: products().find((p) => p.id === line.productId)
            .purchasePrice,
        })),
      }),
    });
    return reply(200, dishDto(orders, id));
  }
  return null;
}

function mealOrder(fields) {
  const o = {
    id: randomUUID(),
    organizationId: ACME,
    status: 'in_preparation',
    source: 'counter',
    requester: null,
    customerId: null,
    dueOn: today(),
    dueTime: null,
    fulfilment: 'pickup',
    deliveryAddress: '',
    deliveryLandmark: '',
    deliveryPhone: '',
    deliveryFee: 0,
    note: '',
    history: [],
    payments: [],
    saleId: null,
    deliveredAt: null,
    cancellation: null,
    createdAt: new Date().toISOString(),
    lines: [],
    itemsTotal: 0,
    ...fields,
  };
  refresh(o);
  return o;
}

/** The evening of the mock-ups: twelve tables, six of them taken. */
export function seedMeals(sales, awa) {
  const id = (n) => `dddddddd-0000-4000-8000-000000000${n}`;
  const [thieb, yassa, mafe, bissap, rice, fish, dibi, bouye] = Array.from(
    { length: 8 },
    (_, n) => id(500 + n),
  );
  const dish = (productId, more) =>
    state.dishes.set(productId, { ...plainDish(), section: 'Plats', ...more });
  dish(thieb, {
    portions: 15,
    minutes: 30,
    recipe: [
      { productId: rice, quantity: 0.2, unitCost: 500 },
      // Written at 3 000 F the kilo: it is 3 800 F today.
      { productId: fish, quantity: 0.25, unitCost: 3000 },
    ],
  });
  dish(yassa, { spicy: true, sides: ['Riz', 'Frites'] });
  dish(mafe, {});
  dish(dibi, { section: 'Grillades', spicy: true });
  dish(bissap, { section: 'Boissons', minutes: 3 });
  dish(bouye, { section: 'Boissons', minutes: 3 });
  state.tables = Array.from({ length: 12 }, (_, n) => ({
    id: id(700 + n),
    name: String(n + 1),
    seats: n === 7 ? 12 : 4,
    shape: (n + 1) % 3 === 0 ? 'round' : 'square',
  }));
  const line = (productId, quantity, more = {}) => {
    const product = products().find((p) => p.id === productId);
    return {
      productId,
      label: product.name,
      quantity,
      unitPrice: product.salePrice,
      spice: null,
      side: '',
      note: '',
      removed: false,
      ...more,
    };
  };
  const meal = (n, minutes, service, fields, lines, times = {}) => {
    const sentAt = ago(minutes);
    sales.orders.push(
      mealOrder({
        id: id(600 + n),
        number: `C-2026-${String(n).padStart(4, '0')}`,
        createdAt: sentAt,
        createdBy: awa,
        ...fields,
        meal: {
          service,
          tableId: null,
          guests: null,
          billAskedAt: null,
          ...fields.meal,
        },
        tickets: [
          ticketOf(1, lines, 20, { id: id(800 + n), sentAt, ...times }),
        ],
      }),
    );
  };
  const at = (table, guests, more) => ({
    meal: { tableId: id(700 + table - 1), guests, ...more },
  });
  const done = (minutes) => ({
    readyAt: ago(minutes),
    servedAt: ago(minutes),
  });
  meal(1, 25, 'table', at(1, 2), [
    line(dibi, 1, { spice: 'very' }),
    line(bissap, 1),
  ]);
  meal(2, 40, 'table', at(5, 3), [line(mafe, 3)], done(10));
  meal(
    3,
    70,
    'table',
    at(7, 4, { billAskedAt: ago(2) }),
    [line(dibi, 4), line(bissap, 5)],
    done(30),
  );
  meal(4, 18, 'table', at(8, 6), [line(yassa, 2, { spice: 'normal' })], {
    readyAt: ago(1),
  });
  meal(5, 55, 'table', at(11, 2), [line(mafe, 2)], done(20));
  meal(
    12,
    16,
    'delivery',
    {
      customerId: 'eeeeeeee-0000-4000-8000-000000000001',
      fulfilment: 'delivery',
      deliveryAddress: 'Ouakam, près de la mosquée',
      deliveryFee: 1000,
    },
    [line(yassa, 3, { spice: 'normal' }), line(bouye, 2)],
  );
  meal(13, 0, 'table', at(4, 4), [
    line(thieb, 2),
    line(yassa, 1, { spice: 'none', side: 'Riz' }),
  ]);
  meal(14, 6, 'takeaway', {}, [line(mafe, 1)], { readyAt: ago(1) });
  sales.orderNumber = 14;
}
