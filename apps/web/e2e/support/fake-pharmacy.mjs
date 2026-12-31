// The pharmacy of the fake API (ADR-094): lots, prescriptions, insurances.
// Same shared rules as the API; what is left of a lot follows the stock.
import { randomUUID } from 'node:crypto';
import {
  countLotSchema,
  createInsurerSchema,
  createPrescriptionSchema,
  daysUntil,
  insuranceShare,
  lotsAfter,
  lotValue,
  PHARMACY_DEFAULTS,
  pharmacySettingsSchema,
  receiveLotSchema,
  roleHasPermission,
  servePrescriptionSchema,
  settleClaimsSchema,
  updateInsurerSchema,
  updateLotSchema,
  updatePrescriptionSchema,
  verifyPrescriptionSchema,
  WITHDRAW_LABELS,
  withdrawLotSchema,
} from '@nagaw/shared';
import { catalogState, productDto, readRaw } from './fake-catalog.mjs';

const id = (n) => `dddddddd-0000-4000-8000-${String(n).padStart(12, '0')}`;
const inDays = (n) =>
  new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const seed = () => ({
  settings: { ...PHARMACY_DEFAULTS },
  lots: [],
  /** Product → what its lots held when somebody looked. */
  counts: new Map(),
  prescriptions: [],
  insurers: [],
  claims: [],
  operations: new Set(),
});
let state = seed();
export function resetPharmacy() {
  state = seed();
}

const productOf = (productId) =>
  productDto(catalogState().products.find((p) => p.id === productId));

function current(productId) {
  const { stockQuantity } = productOf(productId);
  const known = state.counts.get(productId) ?? {
    levels: {},
    loose: Math.max(0, stockQuantity),
  };
  return lotsAfter(
    {
      loose: known.loose,
      lots: Object.entries(known.levels).map(([lotId, quantity]) => ({
        id: lotId,
        quantity,
        expiresOn: state.lots.find((l) => l.id === lotId).expiresOn,
      })),
    },
    [{ day: inDays(0), in: 0, out: 0 }],
    stockQuantity,
  );
}
const save = (productId, { lots, loose }) =>
  state.counts.set(productId, {
    loose,
    levels: Object.fromEntries(lots.map((l) => [l.id, l.quantity])),
  });

function lotDtos() {
  return [...state.counts.keys()]
    .flatMap((productId) => current(productId).lots)
    .filter((level) => level.quantity > 0)
    .map((level) => {
      const { productId, supplierId, ...lot } = state.lots.find(
        (l) => l.id === level.id,
      );
      const { name, unit, salePrice } = productOf(productId);
      const supplier = catalogState().suppliers.find(
        (s) => s.id === supplierId,
      );
      return {
        ...lot,
        quantity: level.quantity,
        product: { id: productId, name, unit, salePrice },
        supplier: supplier
          ? { id: supplier.id, name: supplier.name, phone: supplier.phone }
          : null,
      };
    })
    .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
}

function productLots(productId) {
  const all = lotDtos();
  const places = {};
  for (const { place } of all)
    if (place) places[place] = (places[place] ?? 0) + 1;
  return {
    product: productOf(productId),
    lots: all.filter((lot) => lot.product.id === productId),
    loose: current(productId).loose,
    settings: state.settings,
    places,
    today: inDays(0),
  };
}

export async function handlePharmacy(ctx, tools) {
  const { req, path, url, orgId, role, user } = ctx;
  const { sales, customers, reply, fail, invalid, deny, manager } = tools;
  if (path !== '/api/v1/pharmacy' && !path.startsWith('/api/v1/pharmacy/'))
    return null;
  const rest = path.slice('/api/v1/pharmacy'.length).replace(/^\//, '');
  const get = req.method === 'GET';
  const can = (permission) => roleHasPermission(role, permission);
  const [first, second, third, fourth] = rest.split('/');
  const completed = (saleId) =>
    sales.some((s) => s.id === saleId && s.status === 'completed');
  const waiting = () =>
    state.claims.filter((k) => !k.settledAt && completed(k.saleId));

  const stepOf = (p) => {
    if (p.cancelled) return 'cancelled';
    if (completed(p.saleId))
      return waiting().some((k) => k.saleId === p.saleId)
        ? 'served'
        : 'settled';
    return p.verified ? 'verified' : 'received';
  };
  const summary = (p) => {
    const patient = customers.find((c) => c.id === p.customerId);
    return {
      id: p.id,
      patient: { id: patient.id, name: patient.name, phone: patient.phone },
      step: stepOf(p),
      medicines: p.lines.length,
      receivedAt: p.receivedAt,
    };
  };
  const canVerify =
    state.settings.pharmacists.length > 0
      ? state.settings.pharmacists.includes(user.id)
      : role === 'owner';
  const detail = (p) => {
    const lines = p.lines.map(({ productId, quantity }) => {
      const product = productOf(productId);
      return {
        productId,
        label: product.name,
        unit: product.unit,
        quantity,
        unitPrice: product.salePrice,
        lineTotal: product.salePrice * quantity,
        stockQuantity: product.stockQuantity,
        missing: product.stockQuantity < quantity,
        low: product.stockLevel === 'low',
      };
    });
    const total = lines.reduce((sum, l) => sum + l.lineTotal, 0);
    const { insurance, patient } = insuranceShare(total, p.coveragePercent);
    const insurer = customers.find((c) => c.id === p.insurerId);
    return {
      ...summary(p),
      version: p.version,
      prescriber: p.prescriber,
      prescribedOn: p.prescribedOn,
      lines,
      total,
      insurer: insurer ? { id: insurer.id, name: insurer.name } : null,
      coveragePercent: p.coveragePercent,
      policyNumber: p.policyNumber,
      insurance,
      patientShare: patient,
      verified: p.verified,
      saleId: completed(p.saleId) ? p.saleId : null,
      photos: p.photos.map((photo) => ({ id: photo.id })),
      canVerify,
    };
  };
  const insurerDto = ({ customerId, coveragePercent }) => {
    const customer = customers.find((c) => c.id === customerId);
    const files = waiting().filter((k) => k.insurerId === customerId);
    return {
      id: customerId,
      name: customer.name,
      phone: customer.phone,
      coveragePercent,
      pending: files.length,
      pendingAmount: files.reduce((sum, k) => sum + k.amount, 0),
    };
  };
  const insurerPage = (insurer) => ({
    ...insurerDto(insurer),
    claims: state.claims
      .filter((k) => k.insurerId === insurer.customerId && completed(k.saleId))
      .map((k) => {
        const p = state.prescriptions.find((x) => x.id === k.prescriptionId);
        return {
          saleId: k.saleId,
          saleNumber: sales.find((s) => s.id === k.saleId).saleNumber,
          prescriptionId: p.id,
          patient: customers.find((c) => c.id === p.customerId).name,
          policyNumber: p.policyNumber,
          amount: k.amount,
          servedAt: k.servedAt,
          settledAt: k.settledAt,
        };
      }),
  });

  if (get && rest === '') {
    const lots = lotDtos();
    const left = (lot) => daysUntil(lot.expiresOn, inDays(0));
    const soon = lots.filter(
      (lot) => left(lot) >= 0 && left(lot) <= state.settings.alertDays,
    );
    const open = state.prescriptions.filter((p) =>
      ['received', 'verified'].includes(stepOf(p)),
    );
    return reply(200, {
      today: inDays(0),
      settings: state.settings,
      soon: {
        lots: soon.length,
        value: soon.reduce((sum, lot) => sum + lotValue(lot), 0),
        until: soon.at(-1)?.expiresOn ?? null,
      },
      expired: lots.filter((lot) => left(lot) < 0).length,
      prescriptions: can('sales.create')
        ? {
            open: open.length,
            toVerify: open
              .filter((p) => stepOf(p) === 'received')
              .map(summary)
              .slice(0, 2),
          }
        : null,
      claims: can('sales.create') ? waiting().length : null,
    });
  }
  if (get && rest === 'lots') return reply(200, lotDtos());
  if (get && rest === 'restock')
    return reply(
      200,
      catalogState()
        .products.filter((p) => !p.systemRole)
        .map(productDto)
        .filter(
          (p) =>
            p.trackStock &&
            p.lowStockThreshold !== null &&
            p.stockQuantity <= p.lowStockThreshold,
        )
        .map((p, index) => {
          const [supplier] = catalogState().suppliers;
          return {
            productId: p.id,
            name: p.name,
            unit: p.unit,
            stockQuantity: p.stockQuantity,
            threshold: p.lowStockThreshold,
            supplier:
              index === 0
                ? {
                    id: supplier.id,
                    name: supplier.name,
                    phone: supplier.phone,
                  }
                : null,
          };
        }),
    );

  const read = async (schema) => {
    const parsed = schema.safeParse(await ctx.readJson(req));
    return parsed.success
      ? { data: parsed.data }
      : { refused: invalid(parsed.error.issues) };
  };
  const wrong = (field, message) => invalid([{ path: [field], message }]);
  const move = (productId, kind, quantity, reason) =>
    catalogState().movements.push({
      ...catalogState().movements[0],
      id: randomUUID(),
      productId,
      kind,
      quantity,
      reason,
      unitCost: null,
      supplierId: null,
      saleId: undefined,
      clientOperationId: randomUUID(),
      createdBy: user.id,
      occurredAt: new Date().toISOString(),
    });

  if (rest === 'settings') {
    if (!manager) return deny();
    const { data, refused } = await read(pharmacySettingsSchema);
    if (!data) return refused;
    state.settings = data;
    return reply(200, data);
  }

  if (first === 'products') {
    if (!catalogState().products.some((p) => p.id === second))
      return fail(404, 'PRODUCT_NOT_FOUND', 'Produit introuvable.');
    if (get) return reply(200, productLots(second));
    if (!can('stock.receive')) return deny();
    const { data, refused } = await read(receiveLotSchema);
    if (!data) return refused;
    if (state.operations.has(data.clientOperationId))
      return reply(200, productLots(second));
    if (data.expiresOn < inDays(0))
      return wrong('expiresOn', 'Ce lot est déjà périmé : ne le rangez pas.');
    const now = current(second);
    if (data.fromStock && data.quantity > now.loose)
      return wrong('quantity', `Il n’en reste que ${now.loose} sans lot.`);
    let lot = state.lots.find(
      (l) => l.productId === second && l.code === data.code,
    );
    if (!lot) {
      lot = {
        id: randomUUID(),
        productId: second,
        code: data.code,
        expiresOn: data.expiresOn,
        place: data.place,
        front: false,
        supplierId: data.supplierId,
      };
      state.lots.push(lot);
    }
    const held = now.lots.find((l) => l.id === lot.id)?.quantity ?? 0;
    if (!data.fromStock) move(second, 'purchase', data.quantity, null);
    save(second, {
      loose: now.loose - (data.fromStock ? data.quantity : 0),
      lots: [
        ...now.lots.filter((l) => l.id !== lot.id),
        { id: lot.id, quantity: held + data.quantity },
      ],
    });
    state.operations.add(data.clientOperationId);
    return reply(201, productLots(second));
  }

  if (first === 'lots') {
    if (!can('stock.receive')) return deny();
    const lot = state.lots.find((l) => l.id === second);
    if (!lot) return fail(404, 'LOT_NOT_FOUND', 'Lot introuvable.');
    if (!third) {
      const { data, refused } = await read(updateLotSchema);
      if (!data) return refused;
      Object.assign(lot, data);
      return reply(204);
    }
    const now = current(lot.productId);
    const held = now.lots.find((l) => l.id === lot.id)?.quantity ?? 0;
    const others = now.lots.filter((l) => l.id !== lot.id);
    if (third === 'count') {
      const { data, refused } = await read(countLotSchema);
      if (!data) return refused;
      const { quantity } = data;
      if (quantity > held + now.loose)
        return wrong(
          'quantity',
          `Le stock n’en compte que ${held + now.loose}. Corrigez d’abord le stock du médicament.`,
        );
      save(lot.productId, {
        loose: now.loose + held - quantity,
        lots: [...others, { id: lot.id, quantity }],
      });
      return reply(204);
    }
    if (!can('stock.move')) return deny();
    const { data, refused } = await read(withdrawLotSchema);
    if (!data) return refused;
    if (data.quantity > held)
      return wrong('quantity', `Il n’en reste que ${held} dans ce lot.`);
    move(
      lot.productId,
      'loss',
      -data.quantity,
      `Lot ${lot.code} : ${WITHDRAW_LABELS[data.reason].toLowerCase()}`,
    );
    save(lot.productId, {
      loose: now.loose,
      lots: [...others, { id: lot.id, quantity: held - data.quantity }],
    });
    return reply(204);
  }

  if (first === 'prescriptions') {
    if (!can('sales.create')) return deny();
    if (!second && get)
      return reply(
        200,
        state.prescriptions
          .filter(
            (p) =>
              url.searchParams.get('state') === 'all' ||
              ['received', 'verified'].includes(stepOf(p)),
          )
          .map(summary),
      );
    if (!second) {
      const { data, refused } = await read(createPrescriptionSchema);
      if (!data) return refused;
      const known = state.prescriptions.find(
        (p) => p.clientOperationId === data.clientOperationId,
      );
      if (known) return reply(200, detail(known));
      const p = prescriptionOf(data);
      state.prescriptions.push(p);
      return reply(201, detail(p));
    }
    const p = state.prescriptions.find((x) => x.id === second);
    if (!p)
      return fail(404, 'PRESCRIPTION_NOT_FOUND', 'Ordonnance introuvable.');
    if (third === 'photos' && get) {
      const photo = p.photos.find((x) => x.id === fourth);
      if (!photo) return fail(404, 'PHOTO_NOT_FOUND', 'Photo introuvable.');
      ctx.res.writeHead(200, { 'Content-Type': photo.type });
      ctx.res.end(photo.data);
      return true;
    }
    if (get) return reply(200, detail(p));
    if (!['received', 'verified'].includes(stepOf(p)) && third !== 'serve')
      return fail(
        409,
        'PRESCRIPTION_CLOSED',
        'Cette ordonnance est déjà servie ou annulée : elle ne change plus.',
      );
    const unread = () => {
      p.version += 1;
      p.verified = null;
    };
    if (third === 'photos') {
      if (req.method === 'DELETE') {
        p.photos = p.photos.filter((x) => x.id !== fourth);
      } else {
        const data = await readRaw(req);
        p.photos.push({
          id: randomUUID(),
          type: req.headers['content-type'],
          data,
        });
      }
      unread();
      return reply(200, detail(p));
    }
    if (!third) {
      const { data, refused } = await read(updatePrescriptionSchema);
      if (!data) return refused;
      Object.assign(p, data);
      if (data.lines || data.prescriber !== undefined) unread();
      return reply(200, detail(p));
    }
    if (third === 'cancel') {
      p.cancelled = true;
      return reply(204);
    }
    if (third === 'verify') {
      const { data, refused } = await read(verifyPrescriptionSchema);
      if (!data) return refused;
      if (!canVerify)
        return fail(
          403,
          'PHARMACIST_ONLY',
          'Seul le pharmacien vérifie une ordonnance.',
        );
      if (data.version !== p.version)
        return fail(
          409,
          'PRESCRIPTION_CHANGED',
          'L’ordonnance vient de changer. Relisez-la avant de valider.',
        );
      p.verified = {
        by: user.email ?? user.phone ?? '',
        at: new Date().toISOString(),
      };
      return reply(200, detail(p));
    }
    const { data, refused } = await read(servePrescriptionSchema);
    if (!data) return refused;
    if (!p.verified)
      return fail(
        409,
        'PRESCRIPTION_NOT_VERIFIED',
        'Le pharmacien doit vérifier avant de servir.',
      );
    const seen = detail(p);
    const result = tools.record({
      clientOperationId: data.clientOperationId,
      customerId: seen.insurance > 0 ? p.insurerId : p.customerId,
      lines: p.lines.map((line) => ({
        ...line,
        productUnitId: null,
        conversion: null,
        agreedTotal: null,
        label: null,
      })),
      discount: 0,
      payments: [
        ...(data.payment && seen.patientShare > 0
          ? [{ ...data.payment, amount: seen.patientShare }]
          : []),
        ...(seen.insurance > 0
          ? [
              {
                method: 'credit',
                provider: null,
                reference: p.policyNumber || null,
                amount: seen.insurance,
              },
            ]
          : []),
      ],
      cashReceived: null,
      expectedTotal: seen.total,
    });
    if (result.ok && result.status === 201) {
      p.saleId = result.sale.id;
      if (seen.insurance > 0)
        state.claims.push({
          saleId: result.sale.id,
          prescriptionId: p.id,
          insurerId: p.insurerId,
          amount: seen.insurance,
          servedAt: new Date().toISOString(),
          settledAt: null,
        });
    }
    return tools.answer(result);
  }

  if (first === 'insurers') {
    if (!can('customers.manage')) return deny();
    if (!second && get) return reply(200, state.insurers.map(insurerDto));
    if (!second) {
      const { data, refused } = await read(createInsurerSchema);
      if (!data) return refused;
      const insurer = addInsurer(customers, randomUUID(), data);
      customers.at(-1).organizationId = orgId;
      return reply(201, insurerPage(insurer));
    }
    const insurer = state.insurers.find((i) => i.customerId === second);
    if (!insurer)
      return fail(404, 'INSURER_NOT_FOUND', 'Assurance introuvable.');
    if (get) return reply(200, insurerPage(insurer));
    if (!third) {
      const { data, refused } = await read(updateInsurerSchema);
      if (!data) return refused;
      Object.assign(insurer, data);
      return reply(200, insurerPage(insurer));
    }
    const { data, refused } = await read(settleClaimsSchema);
    if (!data) return refused;
    const files = waiting().filter((k) => data.saleIds.includes(k.saleId));
    for (const file of files) file.settledAt = new Date().toISOString();
    tools.repay({
      customerId: second,
      amount: files.reduce((sum, k) => sum + k.amount, 0),
      ...data.payment,
      clientOperationId: data.clientOperationId,
    });
    return reply(200, insurerPage(insurer));
  }
  return null;
}

const prescriptionOf = (fields) => ({
  id: randomUUID(),
  prescriber: '',
  prescribedOn: null,
  insurerId: null,
  coveragePercent: 0,
  policyNumber: '',
  version: 1,
  verified: null,
  saleId: null,
  cancelled: false,
  photos: [],
  receivedAt: new Date().toISOString(),
  ...fields,
});

function addInsurer(customers, customerId, { name, phone, coveragePercent }) {
  customers.push({ ...customers[0], id: customerId, name, phone, address: '' });
  const insurer = { customerId, coveragePercent };
  state.insurers.push(insurer);
  return insurer;
}

/** The day of the mock-ups: 86 000 F to save, M. Kane is waiting. */
export function seedMedicines({ customers }, pixel) {
  const goods = catalogState().products.filter((p) => !p.systemRole);
  const [paracetamol, serum, plasters, syrup, sun, amox, ors, vitamin] = goods;
  const supplierId = catalogState().suppliers[0].id;
  const lots = [
    [paracetamol, 'A214', 80, 36, 'B2'],
    [paracetamol, 'A377', 500, 40, 'R'],
    [serum, 'C033', 400, 20, 'A3'],
    [plasters, 'P108', 700, 15, 'C1'],
    [syrup, 'S051', 24, 10, 'D4'],
    [sun, 'K720', 50, 6, 'E1'],
    [amox, 'M900', 300, 12, 'A1'],
  ];
  lots.forEach(([product, code, days, quantity, place], n) => {
    state.lots.push({
      id: id(100 + n),
      productId: product.id,
      code,
      expiresOn: inDays(days),
      place,
      front: false,
      supplierId: code === 'S051' ? supplierId : null,
    });
    const known = state.counts.get(product.id) ?? { loose: 0, levels: {} };
    known.levels[id(100 + n)] = quantity;
    state.counts.set(product.id, known);
  });
  const person = (n, name, phone) => {
    customers.push({
      ...customers[0],
      id: id(900 + n),
      name,
      phone,
      address: '',
    });
    return id(900 + n);
  };
  addInsurer(customers, id(950), {
    name: 'IPM Santé Dakar',
    phone: '33 800 00 00',
    coveragePercent: 80,
  });
  state.prescriptions.push(
    prescriptionOf({
      id: id(600),
      customerId: person(1, 'M. Kane', '77 123 45 67'),
      prescriber: 'Dr Sall',
      prescribedOn: inDays(-1),
      lines: [
        { productId: amox.id, quantity: 3 },
        { productId: vitamin.id, quantity: 2 },
        { productId: ors.id, quantity: 1 },
      ],
      insurerId: id(950),
      coveragePercent: 80,
      policyNumber: 'IPM-4821',
      photos: [{ id: id(700), type: 'image/png', data: pixel }],
    }),
    prescriptionOf({
      id: id(601),
      customerId: person(2, 'Mme Ndour', '78 222 11 00'),
      lines: [{ productId: syrup.id, quantity: 1 }],
      verified: { by: 'awa@example.com', at: new Date().toISOString() },
    }),
  );
}
