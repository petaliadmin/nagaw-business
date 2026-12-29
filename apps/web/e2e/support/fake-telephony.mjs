// The phone shop of the fake API (ADR-091): phones by IMEI, their sale,
// the repairs over the orders. Same shared rules as the API.
import { randomUUID } from 'node:crypto';
import {
  acceptPriceSchema,
  addMonths,
  createHandsetSchema,
  handsetEventSchema,
  installmentPlan,
  isPriced,
  LABOUR_LINE,
  REPAIR_TO_PRICE,
  repairStepOf,
  repairStepSchema,
  sellHandsetSchema,
  TELEPHONY_DEFAULTS,
  telephonySettingsSchema,
  updateRepairSchema,
} from '@nagaw/shared';
import { catalogState } from './fake-catalog.mjs';

const ACME = '11111111-1111-4111-8111-111111111111';
const today = () => new Date().toISOString().slice(0, 10);
const shift = (days) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

const seed = () => ({ settings: TELEPHONY_DEFAULTS, handsets: [], events: [] });
let state = seed();
export function resetTelephony() {
  state = seed();
}
const tokenOf = (id) => id.replace(/-/g, '').padEnd(40, '0');

// --- Repairs over the orders ------------------------------------------------

export const repairLine = () => ({
  productId: null,
  label: REPAIR_TO_PRICE,
  unit: 'prestation',
  quantity: 1,
  unitPrice: 0,
  lineTotal: 0,
  note: '',
  priceToSet: true,
  service: true,
});

export function repairOrderDto(o) {
  if (!o.repair) return { repair: null };
  const { accepted, ...repair } = o.repair;
  const total = o.itemsTotal + o.deliveryFee;
  return {
    repair: {
      ...repair,
      step: repairStepOf(o.status, repair.step ?? null),
      underWarranty: repair.underWarranty ?? false,
      accepted:
        accepted && isPriced(o) && accepted.total === total
          ? { at: accepted.at, by: accepted.by }
          : null,
    },
  };
}

function accept(o, total, by) {
  if (!isPriced(o)) return 'Donnez d’abord le prix de la réparation.';
  if (o.itemsTotal + o.deliveryFee !== total)
    return 'Le prix a changé. Regardez-le à nouveau.';
  o.repair.accepted ??= { at: new Date().toISOString(), by, total };
  if (o.repair.accepted.total !== total)
    o.repair.accepted = { at: new Date().toISOString(), by, total };
  return null;
}

const publicRepair = (o, customers, organization) => {
  const customer = customers.find((c) => c.id === o.customerId);
  const open = !['delivered', 'cancelled'].includes(o.status);
  const paid = o.payments.reduce(
    (sum, p) => sum + (p.kind === 'deposit' ? p.amount : -p.amount),
    0,
  );
  const { repair } = repairOrderDto(o);
  return {
    shopName: organization.name,
    whatsapp: '221770000001',
    number: o.number,
    firstName: customer.name.split(' ')[0],
    device: repair.device,
    state: open ? 'open' : o.status,
    step: repair.step,
    lines: o.lines.map((l) => ({ label: l.label, amount: l.lineTotal })),
    priced: isPriced(o),
    underWarranty: repair.underWarranty,
    total: o.itemsTotal,
    remaining: open ? o.itemsTotal - paid : 0,
    acceptedAt: repair.accepted?.at ?? null,
    dueOn: o.dueOn,
    dueTime: o.dueTime ?? null,
    currency: 'XOF',
    timezone: 'Africa/Dakar',
    today: today(),
  };
};

// --- Phones -----------------------------------------------------------------

const stockOf = (productId) =>
  catalogState()
    .movements.filter((m) => m.productId === productId)
    .reduce((sum, m) => sum + m.quantity, 0);

const saleOf = (handset, sales) => {
  const [last] = handset.sales.filter(
    (s) =>
      !s.endedAt &&
      sales.find((sale) => sale.id === s.saleId)?.status === 'completed',
  );
  return last ?? null;
};

function handsetDto(handset, shop, readsCustomers = true) {
  const product = catalogState().products.find(
    (p) => p.id === handset.productId,
  );
  const sale = saleOf(handset, shop.sales);
  const recorded = sale && shop.sales.find((s) => s.id === sale.saleId);
  const customer = shop.customers.find((c) => c.id === recorded?.customerId);
  const check = state.events
    .filter((e) => e.handsetId === handset.id && e.kind === 'check')
    .at(-1);
  return {
    id: handset.id,
    imei: handset.imei,
    product: {
      id: product.id,
      name: product.name,
      salePrice: product.salePrice,
      stockQuantity: stockOf(product.id),
    },
    condition: handset.condition,
    origin: handset.origin,
    sale: sale && {
      saleId: sale.saleId,
      saleNumber: recorded.saleNumber,
      soldOn: sale.soldOn,
      total: recorded.total,
      customer:
        readsCustomers && customer
          ? { id: customer.id, name: customer.name, phone: customer.phone }
          : null,
      warrantyMonths: sale.warrantyMonths,
      warrantyUntil: sale.warrantyUntil,
      installments: sale.installments,
    },
    checked: check?.points.length ?? null,
    createdAt: handset.createdAt,
  };
}

function historyOf(handset, shop) {
  const all = [
    ...state.events
      .filter((e) => e.handsetId === handset.id)
      .map((e) => ({
        at: e.at,
        kind: e.kind,
        label: e.label ?? '',
        points: e.points?.length ?? null,
      })),
    ...handset.sales
      .filter(
        (s) =>
          shop.sales.find((sale) => sale.id === s.saleId)?.status ===
          'completed',
      )
      .flatMap((s) => [
        { at: s.at, kind: 'sold', label: shop.name, points: null },
        ...(s.endedAt
          ? [
              {
                at: s.endedAt,
                kind: 'taken_back',
                label: shop.name,
                points: null,
              },
            ]
          : []),
      ]),
    ...shop.orders
      .filter(
        (o) => o.status === 'delivered' && o.repair?.imei === handset.imei,
      )
      .map((o) => ({
        at: o.deliveredAt,
        kind: 'repaired',
        label: o.lines
          .map((l) => l.label)
          .filter((label) => label !== LABOUR_LINE)
          .join(', '),
        points: null,
      })),
  ];
  return all
    .sort((a, b) => b.at.localeCompare(a.at))
    .map(({ at, ...event }) => ({ ...event, on: at.slice(0, 10) }));
}

/** The two pages without a session; null: not one of them. */
export function publicTelephony(path, sales, organization) {
  const shop = { ...sales, name: organization.name };
  const passport = /^\/api\/v1\/public\/handsets\/([^/]+)$/.exec(path);
  if (passport) {
    const handset = state.handsets.find((h) => tokenOf(h.id) === passport[1]);
    if (!handset) return { status: 404 };
    const dto = handsetDto(handset, shop);
    return {
      status: 200,
      body: {
        shopName: organization.name,
        whatsapp: '221770000001',
        name: dto.product.name,
        condition: dto.condition,
        imeiEnd: dto.imei.slice(-4),
        sold: dto.sale !== null,
        soldOn: dto.sale?.soldOn ?? null,
        warrantyUntil: dto.sale?.warrantyUntil ?? null,
        history: historyOf(handset, shop),
        today: today(),
      },
    };
  }
  const repair = /^\/api\/v1\/public\/repairs\/([^/]+)(\/accept)?$/.exec(path);
  if (!repair) return null;
  const o = sales.orders.find(
    (order) => order.repair && tokenOf(order.id) === repair[1],
  );
  if (!o) return { status: 404 };
  return {
    accept: repair[2]
      ? (body) => {
          const parsed = acceptPriceSchema.safeParse(body);
          return parsed.success
            ? accept(o, parsed.data.total, 'link')
            : 'Données invalides.';
        }
      : null,
    status: 200,
    body: () => publicRepair(o, sales.customers, organization),
  };
}

export async function handleTelephony(ctx, shop) {
  const { req, path, url, role, user } = ctx;
  const { reply, fail, invalid, deny, manager } = shop;
  const mine = (item) => item.organizationId === ctx.orgId;
  const seller = role !== 'viewer';
  if (path === '/api/v1/telephony/settings') {
    if (req.method === 'GET') return reply(200, state.settings);
    if (!manager) return deny();
    const parsed = telephonySettingsSchema.safeParse(await ctx.readJson(req));
    if (!parsed.success) return invalid(parsed.error.issues);
    const { faultPrices = {}, ...others } = parsed.data;
    state.settings = {
      ...state.settings,
      ...others,
      faultPrices: Object.fromEntries(
        Object.entries({
          ...state.settings.faultPrices,
          ...faultPrices,
        }).filter(([, price]) => price !== null && price !== undefined),
      ),
    };
    return reply(200, state.settings);
  }
  if (path === '/api/v1/telephony/today') {
    const open = shop.orders.filter(
      (o) =>
        mine(o) && o.repair && !['delivered', 'cancelled'].includes(o.status),
    );
    const parts = new Map();
    for (const o of open)
      for (const line of o.lines.filter((l) => l.productId)) {
        const part = parts.get(line.productId) ?? {
          product: { id: line.productId, name: line.label },
          repairs: 0,
          needed: 0,
          stock: stockOf(line.productId),
        };
        part.repairs += 1;
        part.needed += line.quantity;
        parts.set(line.productId, part);
      }
    return reply(200, {
      openRepairs: open.length,
      ready: open
        .filter((o) => o.status === 'ready')
        .map((o) => ({
          orderId: o.id,
          customerName: shop.customers.find((c) => c.id === o.customerId).name,
          label: o.repair.device,
        })),
      parts: [...parts.values()].sort(
        (a, b) => b.needed - b.stock - (a.needed - a.stock),
      ),
      dueInstallments: state.handsets.filter(mine).flatMap((h) => {
        const { sale } = handsetDto(h, shop);
        if (!sale?.customer || shop.balance(sale.customer.id) <= 0) return [];
        const later = sale.installments
          .filter((i) => i.dueOn > today())
          .reduce((sum, i) => sum + i.amount, 0);
        return shop.balance(sale.customer.id) <= later
          ? []
          : sale.installments
              .filter((i) => i.dueOn <= today())
              .slice(-1)
              .map((i) => ({ ...i, handsetId: h.id, customer: sale.customer }));
      }),
    });
  }

  const detail = (h) => ({
    ...handsetDto(h, shop),
    history: historyOf(h, shop),
    passportToken: tokenOf(h.id),
  });
  const known = () => state.handsets.filter((h) => mine(h) && !h.removed);
  if (path === '/api/v1/handsets' && req.method === 'GET') {
    const wanted = url.searchParams.get('state') ?? 'all';
    const q = (url.searchParams.get('q') ?? '').toLowerCase();
    return reply(
      200,
      known()
        .map((h) => handsetDto(h, shop))
        .filter(
          (h) =>
            (wanted === 'all' || (wanted === 'sold') === (h.sale !== null)) &&
            (!q ||
              h.product.name.toLowerCase().includes(q) ||
              h.imei.endsWith(q)),
        )
        .reverse(),
    );
  }
  const lookup = /^\/api\/v1\/handsets\/imei\/(\d{15})$/.exec(path);
  if (lookup) {
    const found = known().find((h) => h.imei === lookup[1]);
    return reply(200, {
      imei: lookup[1],
      handset: found ? handsetDto(found, shop) : null,
    });
  }
  if (path === '/api/v1/handsets' && req.method === 'POST') {
    if (!seller) return deny();
    const parsed = createHandsetSchema.safeParse(await ctx.readJson(req));
    if (!parsed.success) return invalid(parsed.error.issues);
    const { addToStock, takeBack, clientOperationId, ...fields } = parsed.data;
    let handset = known().find((h) => h.imei === fields.imei);
    if (handset) {
      const sale = saleOf(handset, shop.sales);
      if (!sale || !takeBack)
        return fail(
          409,
          sale ? 'HANDSET_SOLD' : 'HANDSET_KNOWN',
          'Ce téléphone est déjà dans votre boutique.',
        );
      sale.endedAt = new Date().toISOString();
      Object.assign(handset, fields);
    } else {
      handset = {
        id: randomUUID(),
        organizationId: ctx.orgId,
        ...fields,
        clientOperationId,
        sales: [],
        createdAt: new Date().toISOString(),
      };
      state.handsets.push(handset);
    }
    if (addToStock)
      catalogState().movements.push({
        id: randomUUID(),
        organizationId: ctx.orgId,
        productId: fields.productId,
        kind: 'adjustment',
        quantity: 1,
        countedQuantity: null,
        unitCost: null,
        supplierId: null,
        reason: 'Téléphone ajouté',
        clientOperationId: randomUUID(),
        createdBy: user.id,
        occurredAt: new Date().toISOString(),
      });
    return reply(201, detail(handset));
  }
  const one = /^\/api\/v1\/handsets\/([^/]+)(?:\/(events|sell))?$/.exec(path);
  if (one) {
    const handset = known().find((h) => h.id === one[1]);
    if (!handset)
      return fail(404, 'HANDSET_NOT_FOUND', 'Téléphone introuvable.');
    if (req.method === 'GET') return reply(200, detail(handset));
    if (req.method === 'DELETE') {
      if (!manager) return deny();
      handset.removed = true;
      ctx.res.writeHead(204);
      ctx.res.end();
      return true;
    }
    if (!seller) return deny();
    const body = await ctx.readJson(req);
    if (saleOf(handset, shop.sales))
      return fail(409, 'HANDSET_SOLD', 'Vous avez déjà vendu ce téléphone.');
    if (one[2] === 'events') {
      const parsed = handsetEventSchema.safeParse(body);
      if (!parsed.success) return invalid(parsed.error.issues);
      state.events.push({
        ...parsed.data,
        handsetId: handset.id,
        at: new Date().toISOString(),
      });
      return reply(201, detail(handset));
    }
    const parsed = sellHandsetSchema.safeParse(body);
    if (!parsed.success) return invalid(parsed.error.issues);
    const input = parsed.data;
    const plan = installmentPlan(input.price, input.times, today());
    const product = catalogState().products.find(
      (p) => p.id === handset.productId,
    );
    const recorded = shop.record(
      {
        clientOperationId: input.clientOperationId,
        customerId: input.customerId,
        lines: [
          {
            productId: product.id,
            productUnitId: null,
            conversion: null,
            quantity: 1,
            agreedTotal: input.price === product.salePrice ? null : input.price,
            label: null,
          },
        ],
        discount: 0,
        payments: [
          {
            method: input.method,
            provider: input.provider,
            reference: input.reference,
            amount: plan.first,
          },
          ...(plan.later.length > 0
            ? [
                {
                  method: 'credit',
                  provider: null,
                  reference: null,
                  amount: input.price - plan.first,
                },
              ]
            : []),
        ],
        cashReceived: null,
        expectedTotal: input.price,
      },
      null,
    );
    const sale = shop.sales.find(
      (s) => s.clientOperationId === input.clientOperationId,
    );
    if (!sale) return shop.answer(recorded);
    handset.sales.unshift({
      saleId: sale.id,
      at: new Date().toISOString(),
      soldOn: today(),
      warrantyMonths: input.warrantyMonths,
      warrantyUntil: input.warrantyMonths
        ? addMonths(today(), input.warrantyMonths)
        : null,
      installments: plan.later,
    });
    return reply(201, detail(handset));
  }

  const bench =
    /^\/api\/v1\/orders\/([^/]+)\/repair(?:\/(step|accept|warranty))?$/.exec(
      path,
    );
  if (!bench) return null;
  const o = shop.orders.find((order) => mine(order) && order.id === bench[1]);
  if (!o?.repair)
    return fail(404, 'ORDER_NOT_FOUND', 'Réparation introuvable.');
  if (!seller || (bench[2] === 'warranty' && !manager)) return deny();
  const body = await ctx.readJson(req);
  if (bench[2] === 'step') {
    const parsed = repairStepSchema.safeParse(body);
    if (!parsed.success) return invalid(parsed.error.issues);
    const { step } = parsed.data;
    o.status = ['received', 'ready'].includes(step) ? step : 'in_preparation';
    o.repair.step = ['diagnosis', 'repair'].includes(step) ? step : null;
  } else if (bench[2] === 'accept') {
    const problem = accept(o, body.total, 'shop');
    if (problem) return fail(409, 'PRICE_CHANGED', problem);
  } else if (bench[2] === 'warranty') {
    o.repair.underWarranty = body.underWarranty;
    o.lines = o.lines.map((line) => ({
      ...line,
      priceToSet: false,
      lineTotal: body.underWarranty ? 0 : line.unitPrice * line.quantity,
    }));
    o.itemsTotal = o.lines.reduce((sum, l) => sum + l.lineTotal, 0);
  } else {
    const parsed = updateRepairSchema.safeParse(body);
    if (!parsed.success) return invalid(parsed.error.issues);
    Object.assign(o.repair, parsed.data);
  }
  return reply(200, shop.orderDto(o));
}

/** Touba Mobile, as on the mock-ups: phones, repairs, a guarantee. */
export function seedPhones(sales, sellerId) {
  const at = (days) => new Date(Date.now() + days * 86_400_000).toISOString();
  sales.customers = ['Cheikh Mbaye', 'Awa Sy', 'Moussa Ba'].map((name, n) => ({
    id: `eeeeeeee-0000-4000-8000-00000000050${n}`,
    organizationId: ACME,
    name,
    phone: `77 555 66 0${n}`,
    email: '',
    address: '',
    taxId: '',
    notes: '',
    creditLimit: null,
    status: 'active',
    createdAt: at(-60),
    updatedAt: at(-60),
    createdBy: sellerId,
  }));
  const [phone, small, screen, battery] = catalogState().products.slice(1);
  state.settings = {
    faultPrices: {
      screen: 25_000,
      camera: 12_000,
      battery: 15_000,
      port: 8000,
    },
    labour: 5000,
    warrantyMonths: 6,
    maxInstallments: 3,
  };
  const saleId = 'dddddddd-0000-4000-8000-000000000950';
  sales.sales.push({
    id: saleId,
    organizationId: ACME,
    saleNumber: 41,
    status: 'completed',
    customerId: sales.customers[1].id,
    sellerId,
    lines: [
      {
        position: 1,
        productId: small.id,
        label: small.name,
        unit: 'piece',
        unitPrice: 55_000,
        quantity: 1,
        lineTotal: 55_000,
        listTotal: 55_000,
        taxRateBasisPoints: null,
        taxAmount: 0,
      },
    ],
    payments: [
      { method: 'cash', provider: null, reference: null, amount: 25_000 },
      { method: 'credit', provider: null, reference: null, amount: 30_000 },
    ],
    subtotal: 55_000,
    discount: 0,
    total: 55_000,
    taxTotal: 0,
    cashReceived: null,
    changeGiven: null,
    clientOperationId: randomUUID(),
    occurredAt: at(-32),
    deviceTicket: null,
    priceReview: false,
    stockReview: false,
    cancellation: null,
  });
  const handset = (n, imei, product, condition, more = {}) => ({
    id: `dddddddd-0000-4000-8000-00000000090${n}`,
    organizationId: ACME,
    productId: product.id,
    imei,
    condition,
    origin: '',
    sales: [],
    createdAt: at(-40 + n),
    ...more,
  });
  state.handsets = [
    handset(0, '490154203237518', phone, 'refurbished', {
      origin: 'Grossiste de Sandaga',
    }),
    handset(1, '356938035643809', small, 'used', {
      sales: [
        {
          saleId,
          at: at(-32),
          soldOn: shift(-32),
          warrantyMonths: 6,
          warrantyUntil: addMonths(shift(-32), 6),
          installments: [
            { dueOn: shift(-2), amount: 15_000 },
            { dueOn: shift(28), amount: 15_000 },
          ],
        },
      ],
    }),
    handset(2, '868331011992179', small, 'new'),
  ];
  state.events = [
    {
      kind: 'work',
      label: 'Batterie remplacée',
      handsetId: state.handsets[0].id,
      at: at(-10),
    },
    {
      kind: 'check',
      points: Array.from({ length: 12 }, (_, n) => n),
      handsetId: state.handsets[0].id,
      at: at(-9),
    },
  ];
  const part = (product, label) => ({
    productId: product.id,
    label: product.name,
    unit: 'piece',
    quantity: 1,
    unitPrice: product.salePrice,
    lineTotal: product.salePrice,
    note: label,
    service: false,
  });
  const labour = {
    productId: null,
    label: LABOUR_LINE,
    unit: 'prestation',
    quantity: 1,
    unitPrice: 5000,
    lineTotal: 5000,
    note: '',
    service: true,
  };
  const repair = (n, customer, status, step, lines, fields, due = 1) => ({
    id: `dddddddd-0000-4000-8000-00000000060${n}`,
    organizationId: ACME,
    number: `C-2026-008${n + 3}`,
    status,
    customerId: sales.customers[customer].id,
    lines,
    itemsTotal: lines.reduce((sum, l) => sum + l.lineTotal, 0),
    deliveryFee: 0,
    dueOn: shift(due),
    dueTime: n === 0 ? '17:00' : null,
    fulfilment: 'pickup',
    deliveryAddress: '',
    deliveryLandmark: '',
    deliveryPhone: '',
    note: '',
    history: [],
    payments: [],
    source: 'counter',
    requester: null,
    saleId: null,
    deliveredAt: null,
    cancellation: null,
    clientOperationId: randomUUID(),
    createdAt: at(-1),
    repair: {
      device: 'Téléphone 64 Go noir',
      imei: null,
      problem: '',
      accessories: [],
      backup: null,
      technician: '',
      step,
      ...fields,
    },
  });
  sales.orderNumber = 90;
  sales.orders = [
    repair(
      0,
      0,
      'in_preparation',
      'repair',
      [part(screen, 'Écran neuf'), labour],
      {
        problem: 'Écran cassé, le tactile répond',
        accessories: ['charger'],
        backup: true,
        technician: 'Abdou',
        accepted: { at: at(-0.1), by: 'link', total: 30_000 },
      },
    ),
    repair(1, 2, 'ready', null, [part(screen, 'Écran neuf'), labour], {
      device: 'Écran d’un téléphone 128 Go',
    }),
    repair(
      2,
      1,
      'in_preparation',
      'diagnosis',
      [part(battery, 'Batterie neuve'), labour],
      { problem: 'S’éteint tout seul' },
      -1,
    ),
    repair(3, 2, 'received', null, [part(battery, 'Batterie neuve')], {}, 2),
    repair(4, 0, 'received', null, [repairLine()], {
      device: 'Téléphone rose',
      problem: 'Ne s’allume plus',
    }),
  ];
  sales.orders[0].payments = [
    {
      id: randomUUID(),
      kind: 'deposit',
      method: 'cash',
      provider: null,
      reference: null,
      amount: 10_000,
      createdAt: at(-1),
    },
  ];
}
