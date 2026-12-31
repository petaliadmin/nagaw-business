// Sales and customers part of the fake API (see fake-backend.mjs). Same
// shared schemas and rules as the real API: prices and totals from the
// catalogue, payments covering the total, sellers seeing their own sales,
// cancellation by managers putting the goods back in stock.
import { randomUUID } from 'node:crypto';
import {
  cancelOrderSchema,
  cancelSaleSchema,
  computeSaleTotals,
  createOrderSchema,
  deliverOrderSchema,
  orderDepositSchema,
  createCustomerSchema,
  createSaleSchema,
  createMeasurementSchema,
  setFittingSchema,
  workshopStepOf,
  workshopStepSchema,
  customerRepaymentSchema,
  deviceTicketPrefix,
  registerDeviceSchema,
  syncCheckSchema,
  syncRequestSchema,
  paymentProblem,
  roleHasPermission,
  updateCustomerSchema,
  appointmentSchema,
  orderLinesSchema,
  salonStepSchema,
} from '@nagaw/shared';
import {
  appointmentTaken,
  handleSalon,
  resetSalon,
  salonOrderDto,
  salonState,
} from './fake-salon.mjs';
import { documentsState } from './fake-documents.mjs';
import {
  handleWorksites,
  resetWorksites,
  worksiteBeforeSale,
  worksiteOrderDto,
} from './fake-worksites.mjs';
import {
  handleTelephony,
  repairLine,
  repairOrderDto,
  resetTelephony,
} from './fake-telephony.mjs';
import {
  closeMeal,
  handleRestaurant,
  mealOrderDto,
  resetRestaurant,
} from './fake-restaurant.mjs';
import { handlePharmacy, resetPharmacy } from './fake-pharmacy.mjs';
import { handleSchool, resetSchool } from './fake-school.mjs';
import { catalogState, paged, readRaw } from './fake-catalog.mjs';
import { shopSettings } from './fake-notifications.mjs';

const stockOf = (productId) =>
  Math.round(
    catalogState()
      .movements.filter((m) => m.productId === productId)
      .reduce((sum, m) => sum + m.quantity, 0) * 1000,
  ) / 1000;

const ACME = '11111111-1111-4111-8111-111111111111';
const AWA = 'aaaaaaaa-0000-4000-8000-000000000001';

function seed() {
  return {
    nextNumber: {},
    sales: [],
    customers: [
      {
        id: 'eeeeeeee-0000-4000-8000-000000000001',
        organizationId: ACME,
        name: 'Fatou Ndiaye',
        phone: '77 111 22 33',
        email: '',
        address: 'Rue 12, Médina, Dakar',
        taxId: '',
        notes: '',
        creditLimit: null,
        status: 'active',
        createdAt: '2026-10-02T09:00:00.000Z',
        updatedAt: '2026-10-02T09:00:00.000Z',
        createdBy: AWA,
      },
    ],
    repayments: [],
    devices: [],
    /** `${orgId}|${productId}` → 'later' | 'never' (ADR-070). */
    dismissed: {},
    /** Customer orders (ADR-072). */
    orders: [],
    /** Of the customers of a workshop (ADR-087). */
    measurements: [],
  };
}

let state = seed();
export function resetSales() {
  resetSalon();
  resetWorksites();
  resetTelephony();
  resetRestaurant();
  resetSchool();
  resetPharmacy();
  state = seed();
}
export const salesState = () => state;

const today = (timeZone) =>
  new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
const dayOf = (iso, timeZone) =>
  new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(iso));

function balance(customerId) {
  const credit = state.sales
    .filter((s) => s.customerId === customerId && s.status === 'completed')
    .flatMap((s) => s.payments)
    .filter((p) => p.method === 'credit')
    .reduce((sum, p) => sum + p.amount, 0);
  const repaid = state.repayments
    .filter((r) => r.customerId === customerId)
    .reduce((sum, r) => sum + r.amount, 0);
  return credit - repaid;
}

const customerDto = (c) => ({
  id: c.id,
  name: c.name,
  phone: c.phone,
  email: c.email,
  address: c.address,
  taxId: c.taxId,
  notes: c.notes,
  creditLimit: c.creditLimit,
  wholesale: c.wholesale ?? false,
  balance: balance(c.id),
  status: c.status,
  createdAt: c.createdAt,
  updatedAt: c.updatedAt,
});

function saleDto(sale, userById) {
  const customer = state.customers.find((c) => c.id === sale.customerId);
  return {
    id: sale.id,
    saleNumber: sale.saleNumber,
    status: sale.status,
    customer: customer
      ? { id: customer.id, name: customer.name, phone: customer.phone }
      : null,
    seller: { userId: sale.sellerId, email: userById(sale.sellerId).email },
    lines: sale.lines,
    payments: sale.payments,
    subtotal: sale.subtotal,
    discount: sale.discount,
    total: sale.total,
    taxTotal: sale.taxTotal,
    cashReceived: sale.cashReceived,
    changeGiven: sale.changeGiven,
    occurredAt: sale.occurredAt,
    deviceTicket: sale.deviceTicket ?? null,
    priceReview: sale.priceReview ?? false,
    stockReview: sale.stockReview ?? false,
    orderNumber: state.orders.find((o) => o.saleId === sale.id)?.number ?? null,
    cancellation: sale.cancellation
      ? {
          ...sale.cancellation,
          by: {
            userId: sale.cancellation.by,
            email: userById(sale.cancellation.by).email,
          },
        }
      : null,
  };
}

const deviceDto = (d, userById) => ({
  id: d.id,
  label: d.label,
  ticketPrefix: d.ticketPrefix,
  user: { userId: d.userId, email: userById(d.userId).email },
  lastSyncedAt: d.lastSyncedAt,
  revokedAt: d.revokedAt,
  createdAt: d.createdAt,
});

/** A sale of today for a very large amount (tiles, on a 360 px phone). */
export function addLargeSale(organizationId, sellerId, count = 1) {
  const total = 9_987_654_321;
  for (let n = 0; n < count; n += 1)
    state.sales.push({
      id: `ffffffff-0000-4000-8000-${String(n).padStart(12, '0')}`,
      organizationId,
      saleNumber: 900 + n,
      status: 'completed',
      sellerId,
      customerId: null,
      lines: [],
      payments: [{ method: 'cash', amount: total }],
      subtotal: total,
      discount: 0,
      total,
      taxTotal: 0,
      occurredAt: new Date().toISOString(),
    });
}

/** Moussa Diop owes 18 000 F to the shop of the mock-ups (ADR-085). */
export function seedDebtor() {
  const moussa = {
    ...state.customers[0],
    id: 'eeeeeeee-0000-4000-8000-000000000101',
    name: 'Moussa Diop',
    phone: '77 222 33 44',
  };
  state.customers.push(moussa);
  addLargeSale(ACME, AWA);
  Object.assign(state.sales.at(-1), {
    customerId: moussa.id,
    payments: [{ method: 'credit', amount: 18_000 }],
    cashReceived: null,
    changeGiven: null,
    subtotal: 18_000,
    total: 18_000,
    lines: [
      {
        position: 0,
        productId: catalogState().products[0].id,
        label: 'Riz 5 kg',
        unit: 'sac',
        productUnitId: null,
        unitLabel: null,
        unitFactor: 1,
        priceBasis: 'unit',
        unitPrice: 3_000,
        quantity: 6,
        baseQuantity: 6,
        listTotal: 18_000,
        lineTotal: 18_000,
        taxRateBasisPoints: null,
      },
    ],
  });
}

/** The customer's page of an order (ADR-088), by its token. */
export function publicOrder(token, timeZone = 'Africa/Dakar') {
  const o = state.orders.find(
    (order) => order.id.replace(/-/g, '').padEnd(40, '0') === token,
  );
  if (!o) return null;
  const customer = state.customers.find((c) => c.id === o.customerId);
  const paid = o.payments.reduce(
    (t, p) => t + (p.kind === 'deposit' ? p.amount : -p.amount),
    0,
  );
  const open = !['delivered', 'cancelled'].includes(o.status);
  return {
    shopName: 'Atelier Fatou',
    whatsapp: '221770000001',
    number: o.number,
    firstName: customer.name.split(' ')[0],
    state: open ? 'open' : o.status,
    step: workshopStepOf(o.status, o.workshopStep ?? null),
    outfits: o.lines.map((l) => ({
      label: l.label,
      color: l.fabric?.color ?? null,
    })),
    dueOn: o.dueOn,
    fitting: o.fitting ?? null,
    remaining: open ? o.itemsTotal - paid : 0,
    currency: 'XOF',
    today: today(timeZone),
  };
}

/** The eight outfits of the mock-ups of Couture (ADR-087). */
export function seedWorkshop() {
  const day = (shift) =>
    new Date(Date.now() + shift * 86_400_000).toISOString().slice(0, 10);
  const people = [
    ['Mme Sarr', 'Grand boubou brodé', 'Bazin', 'blue', 'sewing', 45, 20, 2],
    ['Ousmane Ba', 'Ensemble tunique', '', 'green', 'sewing', 25, 15, 4],
    ['Aminata Sy', 'Robe de cérémonie', 'Wax', 'red', 'sewing', 35, 35, -1],
    ['Rokhaya Fall', 'Robe droite', 'Wax', 'purple', 'measures', 30, 0, 5],
    ['Modou Seck', 'Caftan homme', 'Lin', 'brown', 'cutting', 25, 0, 3],
    ['Bébé de Coumba', 'Ensemble baptême', '', 'sky', 'cutting', 12, 0, 4],
    ['Khady Diop', 'Robe longue', '', 'gold', 'ready', 30, 15, 0],
    ['Astou Kane', 'Jupe et haut', '', 'pink', 'ready', 20, 20, 1],
  ];
  state.customers = [];
  for (const [
    index,
    [name, label, fabric, color, step, price, paid, due],
  ] of people.entries()) {
    const id = `eeeeeeee-0000-4000-8000-0000000002${String(index).padStart(2, '0')}`;
    const at = new Date(Date.now() - (9 - index) * 3_600_000).toISOString();
    state.customers.push({
      id,
      organizationId: ACME,
      name,
      phone: index === 5 ? '' : `77 222 33 4${index}`,
      email: '',
      address: '',
      taxId: '',
      notes: '',
      creditLimit: null,
      status: 'active',
      createdAt: at,
      updatedAt: at,
      createdBy: AWA,
    });
    const measured = [];
    if (index < 3)
      for (const waist of [86, 88]) {
        const m = {
          id: randomUUID(),
          organizationId: ACME,
          customerId: id,
          measures: {
            shoulders: 44,
            chest: 102,
            waist,
            hips: 110,
            length: 148,
          },
          note: '',
          clientOperationId: randomUUID(),
          takenAt: at,
        };
        measured.push(m);
        state.measurements.push(m);
      }
    state.orderNumber = (state.orderNumber ?? 34) + 1;
    state.orders.push({
      id: `dddddddd-0000-4000-8000-0000000000${String(index).padStart(2, '0')}`,
      organizationId: ACME,
      number: `C-2026-00${state.orderNumber}`,
      status:
        { measures: 'received', ready: 'ready' }[step] ?? 'in_preparation',
      workshopStep: ['cutting', 'sewing'].includes(step) ? step : null,
      customerId: id,
      lines: [
        {
          productId: null,
          label,
          unit: 'piece',
          quantity: 1,
          unitPrice: price * 1000,
          lineTotal: price * 1000,
          note: '',
          fabric: { name: fabric, color, meters: 5, fromCustomer: true },
        },
      ],
      itemsTotal: price * 1000,
      deliveryFee: 0,
      dueOn: day(due),
      dueTime: null,
      fulfilment: 'pickup',
      deliveryAddress: '',
      deliveryLandmark: '',
      deliveryPhone: '',
      note: '',
      fitting: index === 0 ? { on: day(0), time: '16:00' } : null,
      measurementId: measured.at(-1)?.id ?? null,
      history: ['cutting', 'sewing', 'ready']
        .slice(0, { measures: 0, cutting: 1, sewing: 2, ready: 3 }[step])
        .map((s) => ({ step: s, at, by: 'awa@acme.test' })),
      payments: paid
        ? [
            {
              id: randomUUID(),
              kind: 'deposit',
              method: 'cash',
              provider: null,
              reference: null,
              amount: paid * 1000,
              createdAt: at,
            },
          ]
        : [],
      source: 'counter',
      requester: null,
      saleId: null,
      deliveredAt: null,
      cancellation: null,
      clientOperationId: randomUUID(),
      createdAt: at,
    });
  }
}

/**
 * Handles sales and customer routes; returns false for other paths.
 * `ctx` as for handleCatalog, plus `role` and `timeZone`.
 */
export async function handleSales(ctx) {
  const { req, res, path, url, user, orgId, role, timeZone, send, apiError } =
    ctx;
  const mine = (item) => item.organizationId === orgId;
  const manager = role === 'owner' || role === 'admin';
  const seesAll = manager || role === 'viewer';
  const reply = (status, body) => {
    send(res, status, body);
    return true;
  };
  const fail = (status, code, message) => {
    apiError(res, status, code, message);
    return true;
  };
  const invalid = (issues) =>
    reply(400, {
      error: {
        code: 'VALIDATION_FAILED',
        message: 'Données invalides.',
        details: issues.map((i) => ({
          path: Array.isArray(i.path) ? i.path.join('.') : i.path,
          message: i.message,
        })),
      },
    });
  const deny = () => {
    ctx.forbidden(res);
    return true;
  };
  const visibleSales = () =>
    state.sales.filter((s) => mine(s) && (seesAll || s.sellerId === user.id));

  if (path === '/api/v1/sales' && req.method === 'GET') {
    const day = url.searchParams.get('day') ?? today(timeZone);
    // A whole month (ADR-082), in the shop's time zone.
    const month = url.searchParams.get('month');
    const listed = paged(
      visibleSales()
        .filter(
          (s) =>
            url.searchParams.get('all') === 'true' ||
            (month
              ? dayOf(s.occurredAt, timeZone).startsWith(`${month}-`)
              : dayOf(s.occurredAt, timeZone) === day),
        )
        .reverse(),
      url,
    );
    return reply(
      200,
      listed.map((s) => ({
        id: s.id,
        saleNumber: s.saleNumber,
        status: s.status,
        customerName:
          state.customers.find((c) => c.id === s.customerId)?.name ?? null,
        sellerEmail: ctx.userById(s.sellerId).email,
        itemCount: s.lines.length,
        total: s.total,
        methods: [...new Set(s.payments.map((p) => p.method))],
        occurredAt: s.occurredAt,
        deviceTicket: s.deviceTicket ?? null,
        priceReview: s.priceReview ?? false,
        stockReview: s.stockReview ?? false,
      })),
    );
  }
  if (path.startsWith('/api/v1/salon/'))
    return handleSalon(ctx, {
      sales: state.sales.filter(mine),
      customers: state.customers.filter(mine),
      orders: state.orders.filter(mine),
      manager,
      today: today(timeZone),
      dayOf: (iso) => dayOf(iso, timeZone),
      reply,
      fail,
      invalid,
      deny,
    });
  // Customer orders (ADR-072), as the real API does, simply.
  const orderOf = (id) => state.orders.find((o) => mine(o) && o.id === id);
  const measurementDto = (m) => ({
    id: m.id,
    customerId: m.customerId,
    measures: m.measures,
    note: m.note,
    takenAt: m.takenAt,
  });
  const measuredOf = (customerId) =>
    state.measurements
      .filter((m) => mine(m) && m.customerId === customerId)
      .reverse();
  if (path === '/api/v1/measurements' && req.method === 'GET') {
    const q = (url.searchParams.get('q') ?? '').toLowerCase();
    return reply(
      200,
      state.customers
        .filter(
          (c) =>
            mine(c) &&
            c.name.toLowerCase().includes(q) &&
            measuredOf(c.id).length > 0,
        )
        .map((c) => ({
          customer: { id: c.id, name: c.name, phone: c.phone },
          last: measurementDto(measuredOf(c.id)[0]),
        })),
    );
  }
  const measurePath = /^\/api\/v1\/customers\/([^/]+)\/measurements$/.exec(
    path,
  );
  if (measurePath) {
    const customer = state.customers.find(
      (c) => mine(c) && c.id === measurePath[1],
    );
    if (!customer)
      return fail(404, 'CUSTOMER_NOT_FOUND', 'Client introuvable.');
    if (req.method === 'GET')
      return reply(200, measuredOf(customer.id).map(measurementDto));
    if (role === 'viewer') return deny();
    const parsed = createMeasurementSchema.safeParse(await ctx.readJson(req));
    if (!parsed.success) return invalid(parsed.error.issues);
    const replay = state.measurements.find(
      (m) => mine(m) && m.clientOperationId === parsed.data.clientOperationId,
    );
    if (replay) return reply(200, measurementDto(replay));
    const measurement = {
      id: randomUUID(),
      organizationId: orgId,
      customerId: customer.id,
      takenAt: new Date().toISOString(),
      ...parsed.data,
    };
    state.measurements.push(measurement);
    return reply(201, measurementDto(measurement));
  }
  const orderDto = (o) => {
    const customer = state.customers.find((c) => c.id === o.customerId);
    const paid = o.payments.reduce(
      (t, p) => t + (p.kind === 'deposit' ? p.amount : -p.amount),
      0,
    );
    const total = o.itemsTotal + o.deliveryFee;
    const open = !['delivered', 'cancelled'].includes(o.status);
    return {
      ...o,
      organizationId: undefined,
      customerId: undefined,
      // Nobody gives their name to sit down (ADR-092).
      customer: customer
        ? { id: customer.id, name: customer.name, phone: customer.phone }
        : null,
      total,
      paid,
      remaining: Math.max(total - paid, 0),
      late: open && o.dueOn < today(timeZone),
      step: workshopStepOf(o.status, o.workshopStep ?? null),
      fitting: o.fitting ?? null,
      measurementId: o.measurementId ?? null,
      history: o.history ?? [],
      photos: (o.photos ?? []).map(({ id, addedAt }) => ({ id, addedAt })),
      ...salonOrderDto(o, ctx.organization?.trade),
      ...worksiteOrderDto(o, documentsState().quotes),
      ...repairOrderDto(o),
      ...mealOrderDto(o),
      trackingToken: o.id.replace(/-/g, '').padEnd(40, '0'),
    };
  };
  const linesOf = (input) => {
    const catalog = catalogState();
    const lines = [];
    for (const [index, line] of input.entries()) {
      if (!line.productId) {
        lines.push({
          productId: null,
          label: line.label,
          unit: 'piece',
          quantity: line.quantity,
          unitPrice: Math.round(line.agreedTotal / line.quantity),
          lineTotal: line.agreedTotal,
          note: line.note,
          fabric: line.fabric,
          shade: line.shade,
          service: true,
        });
        continue;
      }
      const product = catalog.products.find(
        (p) => mine(p) && p.id === line.productId && !p.systemRole,
      );
      if (!product)
        return {
          problem: {
            path: ['lines', index, 'productId'],
            message: 'Produit inconnu.',
          },
        };
      lines.push({
        productId: product.id,
        label: product.name,
        unit: product.unit,
        quantity: line.quantity,
        unitPrice: product.salePrice,
        lineTotal:
          line.agreedTotal ?? Math.round(product.salePrice * line.quantity),
        note: line.note,
        fabric: line.fabric,
        shade: line.shade,
        service: product.kind === 'service',
      });
    }
    return { lines };
  };
  const orderOpen = (o) => !['delivered', 'cancelled'].includes(o.status);
  const worksite = await handleWorksites(ctx, {
    orders: state.orders.filter(mine),
    quotes: documentsState().quotes.filter(mine),
    customers: state.customers,
    today: today(timeZone),
    orderDto,
    addOrder: (fields) => {
      state.orderNumber = (state.orderNumber ?? 0) + 1;
      const order = {
        id: randomUUID(),
        organizationId: orgId,
        number: `C-2026-${String(state.orderNumber).padStart(4, '0')}`,
        status: 'received',
        history: [],
        payments: [],
        source: 'counter',
        requester: null,
        saleId: null,
        deliveredAt: null,
        cancellation: null,
        createdAt: new Date().toISOString(),
        ...fields,
      };
      state.orders.push(order);
      return order;
    },
    manager,
    reply,
    fail,
    invalid,
    deny,
  });
  if (worksite !== null) return worksite;
  if (path === '/api/v1/orders' && req.method === 'GET') {
    const closed = url.searchParams.get('state') === 'closed';
    const all = url.searchParams.get('state') === 'all';
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    return reply(
      200,
      state.orders
        .filter(
          (o) =>
            mine(o) &&
            (all || orderOpen(o) !== closed) &&
            (!from || o.dueOn >= from) &&
            (!to || o.dueOn <= to) &&
            (!url.searchParams.get('customerId') ||
              o.customerId === url.searchParams.get('customerId')),
        )
        .sort((a, b) => a.dueOn.localeCompare(b.dueOn))
        .map(orderDto),
    );
  }
  if (path === '/api/v1/orders/summary' && req.method === 'GET') {
    const open = state.orders.filter((o) => mine(o) && orderOpen(o));
    const day = today(timeZone);
    return reply(200, {
      dueNow: open.filter((o) => o.dueOn <= day).length,
      late: open.filter((o) => o.dueOn < day).length,
      waitingReady: 0,
      toConfirm: 0,
      open: open.length,
      fittingsNow: open.filter(
        (o) => o.fitting && o.fitting.on <= day && o.status !== 'ready',
      ).length,
    });
  }
  if (path === '/api/v1/orders' && req.method === 'POST') {
    if (role === 'viewer') return deny();
    if (!ctx.organization?.ordersEnabled)
      return fail(
        403,
        'ORDERS_DISABLED',
        'Les commandes ne sont pas activées.',
      );
    const parsed = createOrderSchema.safeParse(await ctx.readJson(req));
    if (!parsed.success) return invalid(parsed.error.issues);
    const input = parsed.data;
    const replay = state.orders.find(
      (o) => mine(o) && o.clientOperationId === input.clientOperationId,
    );
    if (replay) return reply(200, orderDto(replay));
    const { lines, problem } = linesOf(input.lines);
    if (problem) return invalid([problem]);
    if (input.repair && lines.length === 0) lines.push(repairLine());
    if (appointmentTaken(state.orders, input, null))
      return fail(
        409,
        'SLOT_TAKEN',
        'Cette personne est déjà prise à cette heure.',
      );
    const itemsTotal = lines.reduce((t, l) => t + l.lineTotal, 0);
    if (input.deposit && input.deposit.amount > itemsTotal + input.deliveryFee)
      return invalid([
        {
          path: ['deposit', 'amount'],
          message: 'L’avance ne peut pas dépasser le total.',
        },
      ]);
    state.orderNumber = (state.orderNumber ?? 0) + 1;
    const now = new Date().toISOString();
    const o = {
      id: randomUUID(),
      organizationId: orgId,
      number: `C-${today(timeZone).slice(0, 4)}-${String(state.orderNumber).padStart(4, '0')}`,
      status: 'received',
      customerId: input.customerId,
      lines,
      itemsTotal,
      deliveryFee: input.deliveryFee,
      dueOn: input.dueOn,
      dueTime: input.dueTime,
      fulfilment: input.fulfilment,
      deliveryAddress: input.deliveryAddress,
      deliveryLandmark: input.deliveryLandmark,
      deliveryPhone: input.deliveryPhone,
      note: input.note,
      ...(input.repair && { repair: input.repair }),
      fitting: input.fitting,
      measurementId: input.measurementId,
      durationMinutes: input.durationMinutes,
      staffId: input.staffId,
      history: [],
      payments: input.deposit
        ? [
            {
              id: randomUUID(),
              kind: 'deposit',
              ...input.deposit,
              createdAt: now,
            },
          ]
        : [],
      saleId: null,
      deliveredAt: null,
      cancellation: null,
      clientOperationId: input.clientOperationId,
      createdAt: now,
    };
    state.orders.push(o);
    return reply(201, orderDto(o));
  }
  const photoMatch = /^\/api\/v1\/orders\/([^/]+)\/photos\/([^/]+)$/.exec(path);
  if (photoMatch) {
    const o = orderOf(photoMatch[1]);
    const photo = o?.photos?.find((p) => p.id === photoMatch[2]);
    if (!photo) return fail(404, 'PHOTO_NOT_FOUND', 'Photo introuvable.');
    if (req.method === 'DELETE') {
      o.photos = o.photos.filter((p) => p !== photo);
      return reply(200, orderDto(o));
    }
    res.writeHead(200, { 'Content-Type': 'image/webp' });
    res.end(photo.data);
    return true;
  }
  const orderMatch =
    /^\/api\/v1\/orders\/([^/]+)(?:\/(payments|status|step|salon-step|appointment|lines|fitting|photos|deliver|cancel))?$/.exec(
      path,
    );
  if (orderMatch && path !== '/api/v1/orders/summary') {
    const o = orderOf(orderMatch[1]);
    if (!o) return fail(404, 'ORDER_NOT_FOUND', 'Commande introuvable.');
    const step = orderMatch[2];
    if (!step && req.method === 'GET') return reply(200, orderDto(o));
    if (req.method !== 'POST') return false;
    if (role === 'viewer') return deny();
    if (step === 'cancel' && !manager) return deny();
    const body =
      step === 'photos' ? await readRaw(req) : await ctx.readJson(req);
    if (!orderOpen(o))
      return fail(
        409,
        'ORDER_CLOSED',
        'Cette commande est déjà remise ou annulée.',
      );
    const now = new Date().toISOString();
    if (step === 'status') {
      o.status = body.status;
      return reply(200, orderDto(o));
    }
    if (step === 'step') {
      const parsed = workshopStepSchema.safeParse(body);
      if (!parsed.success) return invalid(parsed.error.issues);
      const to = parsed.data.step;
      o.status =
        { measures: 'received', ready: 'ready' }[to] ?? 'in_preparation';
      o.workshopStep = o.status === 'in_preparation' ? to : null;
      o.history = [...(o.history ?? []), { step: to, at: now, by: user.email }];
      return reply(200, orderDto(o));
    }
    if (step === 'salon-step') {
      const parsed = salonStepSchema.safeParse(body);
      if (!parsed.success) return invalid(parsed.error.issues);
      const to = parsed.data.step;
      o.status = to === 'serving' ? 'in_preparation' : 'received';
      o.arrivedAt = to === 'planned' ? null : (o.arrivedAt ?? now);
      return reply(200, orderDto(o));
    }
    if (step === 'appointment') {
      const parsed = appointmentSchema.safeParse(body);
      if (!parsed.success) return invalid(parsed.error.issues);
      if (appointmentTaken(state.orders, parsed.data, o.id))
        return fail(
          409,
          'SLOT_TAKEN',
          'Cette personne est déjà prise à cette heure.',
        );
      Object.assign(o, parsed.data);
      return reply(200, orderDto(o));
    }
    if (step === 'lines') {
      const parsed = orderLinesSchema.safeParse(body);
      if (!parsed.success) return invalid(parsed.error.issues);
      const { lines, problem } = linesOf(parsed.data.lines);
      if (problem) return invalid([problem]);
      o.lines = lines;
      o.itemsTotal = lines.reduce((t, l) => t + l.lineTotal, 0);
      return reply(200, orderDto(o));
    }
    if (step === 'photos') {
      o.photos = [
        ...(o.photos ?? []),
        { id: randomUUID(), addedAt: now, data: body },
      ];
      return reply(201, orderDto(o));
    }
    if (step === 'fitting') {
      const parsed = setFittingSchema.safeParse(body);
      if (!parsed.success) return invalid(parsed.error.issues);
      o.fitting = parsed.data.fitting;
      return reply(200, orderDto(o));
    }
    if (step === 'payments') {
      const parsed = orderDepositSchema.safeParse(body);
      if (!parsed.success) return invalid(parsed.error.issues);
      if (parsed.data.amount > orderDto(o).remaining)
        return invalid([
          { path: ['amount'], message: 'L’avance ne peut pas dépasser.' },
        ]);
      const { clientOperationId, ...payment } = parsed.data;
      if (!o.payments.some((p) => p.clientOperationId === clientOperationId))
        o.payments.push({
          id: randomUUID(),
          kind: 'deposit',
          clientOperationId,
          ...payment,
          createdAt: now,
        });
      return reply(201, orderDto(o));
    }
    if (step === 'cancel') {
      const parsed = cancelOrderSchema.safeParse(body);
      if (!parsed.success) return invalid(parsed.error.issues);
      const paid = orderDto(o).paid;
      if (paid > 0 && !parsed.data.refund)
        return invalid([
          { path: ['refund'], message: 'Comment rendre l’avance ?' },
        ]);
      if (paid > 0)
        o.payments.push({
          id: randomUUID(),
          kind: 'refund',
          ...parsed.data.refund,
          amount: paid,
          createdAt: now,
        });
      o.status = 'cancelled';
      closeMeal(o);
      o.cancellation = { at: now, reason: parsed.data.reason };
      return reply(200, orderDto(o));
    }
    // The handover: an ordinary sale, the deposits first.
    const parsed = deliverOrderSchema.safeParse(body);
    if (!parsed.success) return invalid(parsed.error.issues);
    if (o.lines.some((line) => line.priceToSet))
      return fail(409, 'PRICE_MISSING', 'Donnez d’abord le prix.');
    if (!worksiteBeforeSale(o, user.id))
      return fail(409, 'NOT_ALL_DELIVERED', 'Il reste des articles à livrer.');
    const dto = orderDto(o);
    const fresh = parsed.data.payments;
    if (fresh.reduce((t, p) => t + p.amount, 0) !== dto.remaining)
      return invalid([
        {
          path: ['payments'],
          message: 'Le total des paiements doit être égal au montant à payer.',
        },
      ]);
    const catalog = catalogState();
    state.nextNumber[orgId] = (state.nextNumber[orgId] ?? 0) + 1;
    const sale = {
      id: randomUUID(),
      organizationId: orgId,
      saleNumber: state.nextNumber[orgId],
      status: 'completed',
      customerId: o.customerId,
      sellerId: user.id,
      lines: [
        ...o.lines,
        ...(o.deliveryFee > 0
          ? [
              {
                productId: null,
                label: 'Frais de livraison',
                unit: 'piece',
                quantity: 1,
                unitPrice: o.deliveryFee,
                lineTotal: o.deliveryFee,
              },
            ]
          : []),
      ].map((l, index) => ({
        position: index + 1,
        productId: l.productId,
        label: l.label,
        unit: l.unit,
        unitPrice: l.unitPrice,
        quantity: l.quantity,
        lineTotal: l.lineTotal,
        listTotal: l.lineTotal,
        taxRateBasisPoints: null,
        taxAmount: 0,
      })),
      payments: [
        ...o.payments
          .filter((p) => p.kind === 'deposit')
          .map((p) => ({
            method: p.method,
            provider: p.provider ?? null,
            reference: p.reference ?? null,
            amount: p.amount,
            fromOrder: true,
          })),
        ...fresh.map((p) => ({
          method: p.method,
          provider: p.provider,
          reference: p.reference,
          amount: p.amount,
        })),
      ],
      subtotal: dto.total,
      discount: 0,
      total: dto.total,
      taxTotal: 0,
      cashReceived: parsed.data.cashReceived,
      changeGiven:
        parsed.data.cashReceived === null
          ? null
          : parsed.data.cashReceived -
            fresh
              .filter((p) => p.method === 'cash')
              .reduce((t, p) => t + p.amount, 0),
      clientOperationId: o.id,
      occurredAt: now,
      deviceTicket: null,
      priceReview: false,
      stockReview: false,
      cancellation: null,
    };
    state.sales.push(sale);
    for (const l of o.lines) {
      const product = catalog.products.find((p) => p.id === l.productId);
      if (product?.trackStock)
        catalog.movements.push({
          id: randomUUID(),
          organizationId: orgId,
          productId: product.id,
          kind: 'sale',
          quantity: -l.quantity,
          countedQuantity: null,
          unitCost: null,
          supplierId: null,
          reason: null,
          clientOperationId: randomUUID(),
          createdBy: user.id,
          occurredAt: now,
        });
    }
    o.commissionBasisPoints =
      salonState().staff.find((p) => p.id === o.staffId)
        ?.commissionBasisPoints ?? null;
    o.status = 'delivered';
    closeMeal(o);
    o.saleId = sale.id;
    o.deliveredAt = now;
    return reply(200, orderDto(o));
  }

  // « Compter le stock ? » (ADR-070): two sales are enough here.
  if (path === '/api/v1/stock/suggestions' && req.method === 'GET') {
    if (!manager) return deny();
    const counts = new Map();
    for (const sale of state.sales.filter(
      (s) => mine(s) && s.status === 'completed',
    ))
      for (const id of new Set(sale.lines.map((l) => l.productId)))
        counts.set(id, (counts.get(id) ?? 0) + 1);
    const list = catalogState()
      .products.filter(
        (p) =>
          mine(p) &&
          p.status === 'active' &&
          (p.kind ?? 'product') === 'product' &&
          !p.trackStock &&
          !p.systemRole &&
          (counts.get(p.id) ?? 0) >= 2 &&
          !state.dismissed[`${orgId}|${p.id}`],
      )
      .map((p) => ({
        productId: p.id,
        name: p.name,
        unit: p.unit,
        sales: counts.get(p.id),
        windowDays: 14,
      }))
      .slice(0, 3);
    return reply(200, list);
  }
  const dismissMatch = /^\/api\/v1\/stock\/suggestions\/([^/]+)\/dismiss$/.exec(
    path,
  );
  if (dismissMatch && req.method === 'POST') {
    if (!manager) return deny();
    const body = await ctx.readJson(req);
    if (!['later', 'never'].includes(body?.choice))
      return invalid([{ path: ['choice'], message: 'Choix inconnu' }]);
    if (
      !catalogState().products.some((p) => mine(p) && p.id === dismissMatch[1])
    )
      return fail(404, 'PRODUCT_NOT_FOUND', 'Produit introuvable.');
    state.dismissed[`${orgId}|${dismissMatch[1]}`] = body.choice;
    res.writeHead(204);
    res.end();
    return true;
  }
  if (path === '/api/v1/sales/summary' && req.method === 'GET') {
    const month = url.searchParams.get('month');
    const day = month
      ? `${month}-01`
      : (url.searchParams.get('day') ?? today(timeZone));
    const ofDay = visibleSales().filter((s) =>
      month
        ? dayOf(s.occurredAt, timeZone).startsWith(`${month}-`)
        : dayOf(s.occurredAt, timeZone) === day,
    );
    const done = ofDay.filter((s) => s.status === 'completed');
    const byMethod = { cash: 0, mobile_money: 0, card: 0, credit: 0 };
    for (const p of done.flatMap((s) => s.payments))
      byMethod[p.method] += p.amount;
    return reply(200, {
      day,
      month,
      count: done.length,
      total: done.reduce((sum, s) => sum + s.total, 0),
      byMethod,
      cancelledCount: ofDay.length - done.length,
    });
  }
  // Shared by POST /sales and the device sales of POST /sync (ADR-020):
  // online, prices come from the catalogue; from a device, the prices the
  // customer paid are kept and flagged when they differ.
  const refusal = (status, code, message, path) => ({
    ok: false,
    status,
    code,
    message,
    details: path ? [{ path, message }] : undefined,
  });
  function record(input, device) {
    const replay = state.sales.find(
      (s) => mine(s) && s.clientOperationId === input.clientOperationId,
    );
    if (replay) return { ok: true, status: 200, sale: replay };
    const catalog = catalogState();
    const lines = [];
    for (const [index, line] of input.lines.entries()) {
      const product = catalog.products.find(
        (p) =>
          mine(p) &&
          p.id === line.productId &&
          (device || p.status === 'active'),
      );
      if (!product)
        return refusal(
          400,
          'VALIDATION_FAILED',
          'Produit inconnu ou archivé.',
          `lines.${index}.productId`,
        );
      if (line.label && product.systemRole !== 'open_sale')
        return refusal(
          400,
          'VALIDATION_FAILED',
          `« ${product.name} » garde son nom sur le ticket.`,
          `lines.${index}.label`,
        );
      // A price typed at each sale (ADR-069).
      const typed = product.openPrice
        ? device
          ? line.unitPrice
          : line.agreedTotal === null
            ? null
            : line.agreedTotal / line.quantity
        : null;
      if (product.openPrice && !(typed > 0))
        return refusal(
          400,
          'VALIDATION_FAILED',
          `Tapez le prix de « ${line.label ?? product.name} ».`,
          `lines.${index}.agreedTotal`,
        );
      lines.push({
        product,
        quantity: line.quantity,
        label: line.label ?? product.name,
        unitPrice: product.openPrice
          ? typed
          : device
            ? line.unitPrice
            : product.salePrice,
      });
    }
    const rate = (product) =>
      catalog.taxRates.find((t) => t.id === product.taxRateId)
        ?.rateBasisPoints ?? null;
    const totals = computeSaleTotals(
      lines.map(({ product, quantity, unitPrice }) => ({
        unitPrice,
        quantity,
        taxRateBasisPoints: rate(product),
      })),
      input.discount,
    );
    if (!device && totals.total !== input.expectedTotal)
      return refusal(
        409,
        'PRICE_CHANGED',
        'Les prix ont changé : rechargez la caisse.',
      );
    const problem = paymentProblem({
      total: totals.total,
      payments: input.payments,
      cashReceived: input.cashReceived,
      customerId: input.customerId,
    });
    if (problem)
      return refusal(400, 'VALIDATION_FAILED', problem.message, problem.path);
    if (
      input.customerId &&
      !state.customers.some((c) => mine(c) && c.id === input.customerId)
    )
      return refusal(400, 'VALIDATION_FAILED', 'Client inconnu.', 'customerId');
    const cash = input.payments
      .filter((p) => p.method === 'cash')
      .reduce((sum, p) => sum + p.amount, 0);
    state.nextNumber[orgId] = (state.nextNumber[orgId] ?? 0) + 1;
    const sale = {
      id: randomUUID(),
      organizationId: orgId,
      saleNumber: state.nextNumber[orgId],
      status: 'completed',
      customerId: input.customerId,
      sellerId: device?.soldBy ?? user.id,
      lines: lines.map(({ product, quantity, unitPrice, label }, index) => ({
        position: index + 1,
        productId: product.id,
        label,
        unit: product.unit,
        unitPrice,
        quantity,
        lineTotal: totals.lines[index].lineTotal,
        taxRateBasisPoints: rate(product),
        taxAmount: totals.lines[index].taxAmount,
      })),
      payments: input.payments.map((p) => ({
        method: p.method,
        provider: p.provider,
        reference: p.reference,
        amount: p.amount,
      })),
      subtotal: totals.subtotal,
      discount: totals.discount,
      total: totals.total,
      taxTotal: totals.taxTotal,
      cashReceived: input.cashReceived,
      changeGiven:
        input.cashReceived === null ? null : input.cashReceived - cash,
      clientOperationId: input.clientOperationId,
      occurredAt: device?.occurredAt ?? new Date().toISOString(),
      deviceTicket: device?.deviceTicket ?? null,
      priceReview: lines.some(
        (l) => !l.product.openPrice && l.unitPrice !== l.product.salePrice,
      ),
      // More than the known stock: accepted, flagged (ADR-036).
      stockReview: lines.some(
        (l) => l.product.trackStock && l.quantity > stockOf(l.product.id),
      ),
      cancellation: null,
    };
    state.sales.push(sale);
    for (const { product, quantity } of lines.filter(
      (l) => l.product.trackStock,
    ))
      catalog.movements.push({
        id: randomUUID(),
        organizationId: orgId,
        productId: product.id,
        kind: 'sale',
        quantity: -quantity,
        countedQuantity: null,
        unitCost: null,
        supplierId: null,
        reason: null,
        clientOperationId: randomUUID(),
        createdBy: user.id,
        occurredAt: sale.occurredAt,
        saleId: sale.id,
      });
    return { ok: true, status: 201, sale };
  }
  const answer = (result) =>
    result.ok
      ? reply(result.status, saleDto(result.sale, ctx.userById))
      : reply(result.status, {
          error: {
            code: result.code,
            message: result.message,
            details: result.details,
          },
        });

  const pharmacy = await handlePharmacy(ctx, {
    sales: state.sales,
    customers: state.customers,
    record: (input) => record(input, null),
    answer,
    repay: (payment) =>
      state.repayments.push({
        id: randomUUID(),
        organizationId: orgId,
        at: new Date().toISOString(),
        ...payment,
      }),
    manager,
    reply,
    fail,
    invalid,
    deny,
  });
  if (pharmacy !== null) return pharmacy;
  const school = await handleSchool(ctx, {
    sales: state.sales,
    customers: state.customers,
    nextSale: () => {
      state.nextNumber[orgId] = (state.nextNumber[orgId] ?? 0) + 1;
      return state.nextNumber[orgId];
    },
    saleDto,
    manager,
    reply,
    fail,
    invalid,
    deny,
  });
  if (school !== null) return school;
  const meals = await handleRestaurant(ctx, {
    orders: state.orders,
    nextNumber: () => {
      state.orderNumber = (state.orderNumber ?? 0) + 1;
      return `C-2026-${String(state.orderNumber).padStart(4, '0')}`;
    },
    orderDto,
    manager,
    reply,
    fail,
    invalid,
    deny,
  });
  if (meals !== null) return meals;
  const phones = await handleTelephony(ctx, {
    orders: state.orders,
    sales: state.sales,
    customers: state.customers,
    name: ctx.organization?.name ?? '',
    balance,
    orderDto,
    record,
    answer,
    manager,
    reply,
    fail,
    invalid,
    deny,
  });
  if (phones !== null) return phones;
  if (path === '/api/v1/sales' && req.method === 'POST') {
    if (role === 'viewer') return deny();
    const parsed = createSaleSchema.safeParse(await ctx.readJson(req));
    if (!parsed.success) return invalid(parsed.error.issues);
    return answer(record(parsed.data, null));
  }

  if (path === '/api/v1/devices' && req.method === 'GET')
    return reply(
      200,
      state.devices
        .filter((d) => mine(d) && (manager || d.userId === user.id))
        .map((d) => deviceDto(d, ctx.userById)),
    );
  if (path === '/api/v1/devices' && req.method === 'POST') {
    if (role === 'viewer') return deny();
    const parsed = registerDeviceSchema.safeParse(await ctx.readJson(req));
    if (!parsed.success) return invalid(parsed.error.issues);
    const replay = state.devices.find(
      (d) => mine(d) && d.clientOperationId === parsed.data.clientOperationId,
    );
    if (replay) return reply(200, deviceDto(replay, ctx.userById));
    const count = state.devices.filter(mine).length;
    const device = {
      id: randomUUID(),
      organizationId: orgId,
      userId: user.id,
      label: parsed.data.label,
      ticketPrefix: deviceTicketPrefix(count + 1),
      clientOperationId: parsed.data.clientOperationId,
      lastSyncedAt: null,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    };
    state.devices.push(device);
    return reply(201, deviceDto(device, ctx.userById));
  }
  const revoke = /^\/api\/v1\/devices\/([^/]+)\/revoke$/.exec(path);
  if (revoke && req.method === 'POST') {
    if (!manager) return deny();
    const device = state.devices.find((d) => mine(d) && d.id === revoke[1]);
    if (!device) return fail(404, 'DEVICE_NOT_FOUND', 'Appareil introuvable.');
    device.revokedAt ??= new Date().toISOString();
    return reply(200, deviceDto(device, ctx.userById));
  }
  const restore = /^\/api\/v1\/devices\/([^/]+)\/restore$/.exec(path);
  if (restore && req.method === 'POST') {
    if (!manager) return deny();
    const device = state.devices.find((d) => mine(d) && d.id === restore[1]);
    if (!device) return fail(404, 'DEVICE_NOT_FOUND', 'Appareil introuvable.');
    device.revokedAt = null;
    return reply(200, deviceDto(device, ctx.userById));
  }
  if (path === '/api/v1/sync/check' && req.method === 'POST') {
    if (role === 'viewer') return deny();
    const parsed = syncCheckSchema.safeParse(await ctx.readJson(req));
    if (!parsed.success) return invalid(parsed.error.issues);
    if (!state.devices.some((d) => mine(d) && d.id === parsed.data.deviceId))
      return fail(404, 'DEVICE_NOT_FOUND', 'Appareil introuvable.');
    return reply(200, {
      unknown: parsed.data.clientOperationIds.filter(
        (id) => !state.sales.some((s) => mine(s) && s.clientOperationId === id),
      ),
    });
  }
  if (path === '/api/v1/sync' && req.method === 'POST') {
    if (role === 'viewer') return deny();
    const parsed = syncRequestSchema.safeParse(await ctx.readJson(req));
    if (!parsed.success) return invalid(parsed.error.issues);
    const device = state.devices.find(
      (d) => mine(d) && d.id === parsed.data.deviceId,
    );
    if (!device) return fail(404, 'DEVICE_NOT_FOUND', 'Appareil introuvable.');
    if (device.revokedAt)
      return fail(403, 'DEVICE_REVOKED', 'Cet appareil a été retiré.');
    const results = [];
    for (const op of parsed.data.operations) {
      if (op.type === 'customer') {
        let customer = state.customers.find(
          (c) => mine(c) && c.clientOperationId === op.clientOperationId,
        );
        const duplicate = Boolean(customer);
        if (!customer) {
          customer = {
            id: randomUUID(),
            organizationId: orgId,
            status: 'active',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            createdBy: user.id,
            clientOperationId: op.clientOperationId,
            ...op.data,
          };
          state.customers.push(customer);
        }
        results.push({
          clientOperationId: op.clientOperationId,
          status: duplicate ? 'duplicate' : 'accepted',
          customerId: customer.id,
        });
        continue;
      }
      if (op.type === 'stock_correction') {
        const catalog = catalogState();
        const previous = catalog.movements.find(
          (m) => mine(m) && m.clientOperationId === op.clientOperationId,
        );
        const product = catalog.products.find(
          (p) => mine(p) && p.id === op.data.productId,
        );
        const max = shopSettings(orgId).sellerStockCorrectionMax;
        const refuse = (code, message) =>
          results.push({
            clientOperationId: op.clientOperationId,
            status: 'rejected',
            error: { code, message },
          });
        if (previous) {
          results.push({
            clientOperationId: op.clientOperationId,
            status: 'duplicate',
            stockQuantity: stockOf(previous.productId),
          });
        } else if (!product) {
          refuse('PRODUCT_NOT_FOUND', 'Produit introuvable.');
        } else if (!roleHasPermission(role, 'stock.correct')) {
          refuse(
            'PERMISSION_DENIED',
            'Votre rôle ne permet pas de corriger le stock.',
          );
        } else if (
          !roleHasPermission(role, 'stock.move') &&
          Math.abs(op.data.quantity) > max
        ) {
          refuse(
            'STOCK_CORRECTION_TOO_LARGE',
            `Une correction de plus de ${max} doit être faite par le propriétaire ou un gérant.`,
          );
        } else {
          catalog.movements.push({
            id: randomUUID(),
            organizationId: orgId,
            productId: product.id,
            kind: 'adjustment',
            quantity: op.data.quantity,
            countedQuantity: null,
            unitCost: null,
            supplierId: null,
            reason: op.data.reason,
            clientOperationId: op.clientOperationId,
            createdBy: user.id,
            occurredAt: op.data.occurredAt,
          });
          results.push({
            clientOperationId: op.clientOperationId,
            status: 'accepted',
            stockQuantity: stockOf(product.id),
          });
        }
        continue;
      }
      const data = op.data;
      const customerId = data.customerOperationId
        ? (state.customers.find(
            (c) => mine(c) && c.clientOperationId === data.customerOperationId,
          )?.id ?? null)
        : data.customerId;
      const result = record(
        {
          clientOperationId: op.clientOperationId,
          customerId,
          lines: data.lines,
          discount: data.discount,
          payments: data.payments,
          cashReceived: data.cashReceived,
        },
        {
          occurredAt: data.occurredAt,
          deviceTicket: data.deviceTicket,
          soldBy: data.recordedBy ?? undefined,
        },
      );
      results.push(
        result.ok
          ? {
              clientOperationId: op.clientOperationId,
              status: result.status === 200 ? 'duplicate' : 'accepted',
              saleId: result.sale.id,
              saleNumber: result.sale.saleNumber,
              priceReview: result.sale.priceReview,
              stockReview: result.sale.stockReview,
            }
          : {
              clientOperationId: op.clientOperationId,
              status: 'rejected',
              error: { code: result.code, message: result.message },
            },
      );
    }
    device.lastSyncedAt = new Date().toISOString();
    return reply(200, { results });
  }
  if (path === '/api/v1/sales/my-stats' && req.method === 'GET') {
    // The caller's own sales of the last 7 days (ADR-036).
    const todayKey = today(timeZone);
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(`${todayKey}T12:00:00Z`);
      date.setUTCDate(date.getUTCDate() - (6 - index));
      return date.toISOString().slice(0, 10);
    });
    const own = state.sales.filter(
      (s) =>
        mine(s) &&
        s.sellerId === user.id &&
        s.status === 'completed' &&
        days.includes(dayOf(s.occurredAt, timeZone)),
    );
    const byDay = days.map((day) => {
      const list = own.filter((s) => dayOf(s.occurredAt, timeZone) === day);
      return {
        day,
        count: list.length,
        total: list.reduce((sum, s) => sum + s.total, 0),
      };
    });
    const top = new Map();
    for (const s of own)
      for (const l of s.lines) {
        const row = top.get(l.productId) ?? {
          productId: l.productId,
          label: l.label,
          quantity: 0,
          total: 0,
        };
        row.quantity += l.quantity;
        row.total += l.lineTotal;
        top.set(l.productId, row);
      }
    const count = own.length;
    const total = own.reduce((sum, s) => sum + s.total, 0);
    return reply(200, {
      today: byDay[6],
      days: byDay,
      week: {
        count,
        total,
        averageBasket: count > 0 ? Math.round(total / count) : 0,
      },
      topProducts: [...top.values()]
        .sort((a, b) => b.total - a.total)
        .slice(0, 5),
    });
  }
  const saleMatch = /^\/api\/v1\/sales\/([^/]+)(\/cancel)?$/.exec(path);
  if (saleMatch) {
    const sale = visibleSales().find((s) => s.id === saleMatch[1]);
    if (!sale) return fail(404, 'SALE_NOT_FOUND', 'Vente introuvable.');
    if (!saleMatch[2] && req.method === 'GET')
      return reply(200, saleDto(sale, ctx.userById));
    if (saleMatch[2] && req.method === 'POST') {
      if (!manager) return deny();
      const parsed = cancelSaleSchema.safeParse(await ctx.readJson(req));
      if (!parsed.success) return invalid(parsed.error.issues);
      if (sale.status === 'cancelled')
        return fail(
          409,
          'SALE_ALREADY_CANCELLED',
          'Cette vente est déjà annulée.',
        );
      sale.status = 'cancelled';
      sale.cancellation = {
        at: new Date().toISOString(),
        by: user.id,
        reason: parsed.data.reason,
      };
      const catalog = catalogState();
      for (const m of catalog.movements.filter(
        (m) => m.saleId === sale.id && m.kind === 'sale',
      ))
        catalog.movements.push({
          ...m,
          id: randomUUID(),
          kind: 'return',
          quantity: -m.quantity,
          reason: `Vente n° ${sale.saleNumber} annulée`,
          clientOperationId: randomUUID(),
          createdBy: user.id,
        });
      return reply(200, saleDto(sale, ctx.userById));
    }
  }

  if (path === '/api/v1/customers' && req.method === 'GET') {
    const q = (url.searchParams.get('q') ?? '').toLowerCase();
    const owing = url.searchParams.get('owing') === 'true';
    return reply(
      200,
      paged(
        state.customers
          .filter((c) => mine(c) && c.status === 'active')
          .filter(
            (c) =>
              !q ||
              c.name.toLowerCase().includes(q) ||
              c.phone.replace(/\s/g, '').includes(q.replace(/\s/g, '')),
          )
          .map(customerDto)
          .filter((c) => !owing || c.balance > 0)
          .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
        url,
      ),
    );
  }
  if (path === '/api/v1/customers' && req.method === 'POST') {
    if (role === 'viewer') return deny();
    const parsed = createCustomerSchema.safeParse(await ctx.readJson(req));
    if (!parsed.success) return invalid(parsed.error.issues);
    const replay = state.customers.find(
      (c) => mine(c) && c.clientOperationId === parsed.data.clientOperationId,
    );
    if (replay) return reply(200, customerDto(replay));
    const customer = {
      id: randomUUID(),
      organizationId: orgId,
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: user.id,
      ...parsed.data,
    };
    state.customers.push(customer);
    return reply(201, customerDto(customer));
  }
  const customerMatch = /^\/api\/v1\/customers\/([^/]+)(\/payments)?$/.exec(
    path,
  );
  if (customerMatch) {
    const customer = state.customers.find(
      (c) => mine(c) && c.id === customerMatch[1],
    );
    if (!customer)
      return fail(404, 'CUSTOMER_NOT_FOUND', 'Client introuvable.');
    if (!customerMatch[2] && req.method === 'GET') {
      const activity = [
        ...state.sales
          .filter(
            (s) => s.customerId === customer.id && s.status === 'completed',
          )
          .flatMap((s) =>
            s.payments
              .filter((p) => p.method === 'credit')
              .map((p) => ({
                kind: 'credit_sale',
                id: s.id,
                saleNumber: s.saleNumber,
                amount: p.amount,
                method: 'credit',
                at: s.occurredAt,
              })),
          ),
        ...state.repayments
          .filter((r) => r.customerId === customer.id)
          .map((r) => ({
            kind: 'repayment',
            id: r.id,
            saleNumber: null,
            amount: r.amount,
            method: r.method,
            at: r.at,
          })),
      ].sort((a, b) => b.at.localeCompare(a.at));
      return reply(200, { ...customerDto(customer), activity });
    }
    if (role === 'viewer') return deny();
    if (!customerMatch[2] && req.method === 'PATCH') {
      const parsed = updateCustomerSchema.safeParse(await ctx.readJson(req));
      if (!parsed.success) return invalid(parsed.error.issues);
      if (
        parsed.data.status === 'archived' &&
        customer.status !== 'archived' &&
        balance(customer.id) > 0
      )
        return fail(
          409,
          'CUSTOMER_STILL_OWES',
          'Ce client vous doit encore de l’argent : enregistrez son remboursement avant de le supprimer.',
        );
      for (const [key, value] of Object.entries(parsed.data))
        if (value !== undefined) customer[key] = value;
      customer.updatedAt = new Date().toISOString();
      return reply(200, customerDto(customer));
    }
    if (customerMatch[2] && req.method === 'POST') {
      const parsed = customerRepaymentSchema.safeParse(await ctx.readJson(req));
      if (!parsed.success) return invalid(parsed.error.issues);
      if (
        state.repayments.some(
          (r) => r.clientOperationId === parsed.data.clientOperationId,
        )
      )
        return reply(200, customerDto(customer));
      if (parsed.data.amount > balance(customer.id))
        return fail(
          409,
          'REPAYMENT_TOO_HIGH',
          'Ce montant dépasse ce que le client doit.',
        );
      state.repayments.push({
        id: randomUUID(),
        customerId: customer.id,
        at: new Date().toISOString(),
        ...parsed.data,
      });
      return reply(201, customerDto(customer));
    }
  }
  return false;
}

/** The day of the mock-ups of Beauté, and older visits (ADR-089). */
export function seedSalon() {
  const now = Date.now();
  const day = (shift) =>
    new Date(now + shift * 86_400_000).toISOString().slice(0, 10);
  const [awa, bineta] = salonState().staff;
  const services = catalogState().products;
  // Name, visits already made, weeks between two, weeks since the last.
  const people = [
    ['Khady Diouf', 8, 5, 5],
    ['Fatou Gueye', 2, 4, 4],
    ['Mariama Ba', 1, 0, 3],
    ['Ndèye Sow', 10, 3, 3],
    ['Rama Fall', 0, 0, 0],
    ['Aïda Niang', 4, 4, 9],
    ['Coumba Faye', 1, 0, 7],
    ['Sokhna Mbaye', 5, 3, 6],
  ];
  state.customers = people.map(([name], n) => ({
    id: `eeeeeeee-0000-4000-8000-0000000003${String(n).padStart(2, '0')}`,
    organizationId: ACME,
    name,
    phone: name === 'Coumba Faye' ? '' : `77 333 44 0${n}`,
    email: '',
    address: '',
    taxId: '',
    notes: '',
    creditLimit: null,
    status: 'active',
    createdAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
    createdBy: AWA,
  }));
  for (const [n, [, visits, every, since]] of people.entries())
    for (let v = 0; v < visits; v += 1)
      state.sales.push({
        id: `ffffffff-0000-4000-8000-0000000${String(n * 100 + v).padStart(5, '3')}`,
        organizationId: ACME,
        saleNumber: 100 + n * 20 + v,
        status: 'completed',
        sellerId: AWA,
        customerId: state.customers[n].id,
        lines: [],
        payments: [{ method: 'cash', amount: 5000 }],
        subtotal: 5000,
        discount: 0,
        total: 5000,
        taxTotal: 0,
        occurredAt: new Date(
          now - (since + v * every) * 7 * 86_400_000,
        ).toISOString(),
      });
  const line = (name, shade = null) => {
    const product = services.find((p) => p.name === name);
    return {
      productId: product.id,
      label: product.name,
      unit: product.unit,
      quantity: 1,
      unitPrice: product.salePrice,
      lineTotal: product.salePrice,
      note: '',
      fabric: null,
      shade,
      service: product.kind === 'service',
    };
  };
  const rows = [
    [0, 0, '11:00', 180, awa, ['Tresses', 'Soin hydratant'], 'in_preparation'],
    [1, 0, '09:00', 90, awa, ['Défrisage'], 'received'],
    [2, 0, '09:30', 60, bineta, ['Manucure'], 'received'],
    [3, 0, '11:30', 120, bineta, ['Coloration'], 'received'],
    [4, 0, '14:00', 60, bineta, ['Coupe'], 'received'],
    [1, 1, '10:00', 60, awa, ['Soin hydratant'], 'received'],
    [4, 1, '15:00', 120, bineta, ['Coloration'], 'received'],
    // Honey, three weeks ago.
    [3, -21, '10:00', 120, bineta, ['Coloration'], 'delivered', 'honey'],
  ];
  for (const [n, row] of rows.entries()) {
    const [who, shift, dueTime, durationMinutes, person, names, status, shade] =
      row;
    const lines = names.map((name) => line(name, shade));
    state.orderNumber = (state.orderNumber ?? 0) + 1;
    state.orders.push({
      id: `dddddddd-0000-4000-8000-00000000040${n}`,
      organizationId: ACME,
      number: `C-2026-${String(state.orderNumber).padStart(4, '0')}`,
      status,
      arrivedAt:
        status === 'in_preparation' ? new Date(now).toISOString() : null,
      customerId: state.customers[who].id,
      lines,
      itemsTotal: lines.reduce((t, l) => t + l.lineTotal, 0),
      deliveryFee: 0,
      dueOn: day(shift),
      dueTime,
      durationMinutes,
      staffId: person.id,
      fulfilment: 'pickup',
      deliveryAddress: '',
      deliveryLandmark: '',
      deliveryPhone: '',
      note: n === 0 ? 'Cuir chevelu sensible. Elle préfère peu serré.' : '',
      history: [],
      payments: [],
      source: 'counter',
      requester: null,
      saleId: null,
      deliveredAt: null,
      cancellation: null,
      clientOperationId: randomUUID(),
      createdAt: new Date(now).toISOString(),
    });
  }
}

/** M. Gueye and his wall, a quote sent and one worksite on its way. */
export function seedWorksites(addQuote) {
  const day = (shift) =>
    new Date(Date.now() + shift * 86_400_000).toISOString().slice(0, 10);
  const customer = (n, name, wholesale) => ({
    id: `eeeeeeee-0000-4000-8000-00000000040${n}`,
    organizationId: ACME,
    name,
    wholesale,
    phone: `77 444 55 0${n}`,
    email: '',
    address: n === 0 ? 'Route de Rufisque' : '',
    taxId: '',
    notes: '',
    creditLimit: null,
    status: 'active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: AWA,
  });
  state.customers = [
    customer(0, 'M. Gueye', true),
    customer(1, 'Ibou Maçon', false),
    customer(2, 'Sofia Ndour', false),
  ];
  const [blocks, cement, iron] = catalogState().products.slice(1);
  const line = (product, quantity, unitPrice = product.salePrice) => ({
    productId: product.id,
    label: product.name,
    unit: product.unit,
    quantity,
    unitPrice,
    taxRateBasisPoints: null,
  });
  const free = (label, unit, quantity, unitPrice) => ({
    productId: null,
    label,
    unit,
    quantity,
    unitPrice,
    taxRateBasisPoints: null,
  });
  const wall = [
    line(blocks, 525, 350),
    line(cement, 10),
    free('Sable', 'm3', 1, 15_000),
    free('Livraison', 'prestation', 1, 10_000),
  ];
  addQuote({
    n: 0,
    customerId: state.customers[0].id,
    subject: 'Mur de clôture, 40 m²',
    status: 'sent',
    lines: wall,
  });
  const going = addQuote({
    n: 1,
    customerId: state.customers[2].id,
    subject: 'Dalle de 5 m sur 4 m, 20 m², 10 cm',
    status: 'accepted',
    lines: [line(iron, 20), line(cement, 4)],
  });
  state.orderNumber = 118;
  state.orders.push({
    id: 'dddddddd-0000-4000-8000-000000000600',
    organizationId: ACME,
    number: 'C-2026-0118',
    status: 'received',
    quoteId: going.id,
    customerId: going.customerId,
    lines: going.lines.map((l) => ({
      ...l,
      lineTotal: l.quantity * l.unitPrice,
      note: '',
      service: false,
    })),
    itemsTotal: 86_000,
    deliveryFee: 0,
    dueOn: day(0),
    dueTime: null,
    fulfilment: 'delivery',
    deliveryAddress: 'Keur Massar',
    deliveryLandmark: 'Face à l’école',
    deliveryPhone: '',
    note: '',
    history: [],
    payments: [],
    deliveries: [
      {
        id: 'dddddddd-0000-4000-8000-000000000700',
        number: 1,
        status: 'planned',
        plannedOn: day(0),
        lines: [
          { key: iron.id, quantity: 12 },
          { key: cement.id, quantity: 4 },
        ],
        note: 'Avant midi',
        clientOperationId: randomUUID(),
      },
    ],
    source: 'counter',
    requester: null,
    saleId: null,
    deliveredAt: null,
    cancellation: null,
    clientOperationId: randomUUID(),
    createdAt: new Date().toISOString(),
  });
}
