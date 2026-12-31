import { randomUUID } from 'node:crypto';
import type {
  InsurerDetailDto,
  LotDto,
  PharmacyDto,
  PrescriptionDto,
  ProductLotsDto,
  RestockDto,
  SaleDto,
} from '@nagaw/shared';
import type { TestContext, TestUser } from './support/app.js';
import { createTestContext } from './support/app.js';

/** A pharmacy: lots, prescriptions, insurances (ADR-094). */
describe('A pharmacy', () => {
  let ctx: TestContext;
  let owner: TestUser;
  let bob: TestUser; // owner of another pharmacy
  let awa: TestUser; // at the counter
  let dan: TestUser; // accountant, reads only
  let shopId: string;
  let otherId: string;
  let paracetamol: string;
  let syrup: string;
  let kane: string;
  let ipm: string;

  const inDays = (n: number) =>
    new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const as = (user: TestUser, orgId: string) => ({
    Authorization: `Bearer ${user.token}`,
    'X-Organization-Id': orgId,
  });
  const call = (
    verb: 'post' | 'put' | 'patch',
    user: TestUser,
    path: string,
    body: object = {},
    orgId = shopId,
  ) => ctx.http()[verb](`/api/v1${path}`).set(as(user, orgId)).send(body);
  const get = (user: TestUser, path: string, orgId = shopId) =>
    ctx.http().get(`/api/v1${path}`).set(as(user, orgId));

  const product = async (
    name: string,
    salePrice: number,
    initialStock: number | null,
    more: object = {},
  ) =>
    (
      await call('post', owner, '/products', {
        name,
        unit: 'piece',
        categoryId: null,
        purchasePrice: null,
        taxRateId: null,
        barcode: null,
        lowStockThreshold: null,
        salePrice,
        trackStock: true,
        initialStock,
        clientOperationId: randomUUID(),
        ...more,
      }).expect(201)
    ).body.id as string;
  const lotsOf = async (id: string) =>
    (await get(awa, `/pharmacy/products/${id}/lots`).expect(200))
      .body as ProductLotsDto;
  /** « A214:36 B1:40 +5 »: each lot, then what has none. */
  const held = async (id: string) => {
    const { lots, loose } = await lotsOf(id);
    return [...lots.map((l) => `${l.code}:${l.quantity}`), `+${loose}`].join(
      ' ',
    );
  };
  const receive = (
    id: string,
    code: string,
    expiresOn: string,
    quantity: number,
    more: object = {},
    user = awa,
  ) =>
    call('post', user, `/pharmacy/products/${id}/lots`, {
      clientOperationId: randomUUID(),
      code,
      expiresOn,
      quantity,
      ...more,
    });
  const sell = async (id: string, quantity: number, price: number) =>
    (
      await call('post', awa, '/sales', {
        clientOperationId: randomUUID(),
        lines: [{ productId: id, quantity }],
        payments: [{ method: 'cash', amount: quantity * price }],
        expectedTotal: quantity * price,
      }).expect(201)
    ).body as SaleDto;
  const lotId = async (id: string, code: string) =>
    (await lotsOf(id)).lots.find((l) => l.code === code)!.id;

  beforeAll(async () => {
    ctx = await createTestContext();
    [owner, bob, awa, dan] = await Promise.all([
      ctx.createUser(),
      ctx.createUser(),
      ctx.createUser(),
      ctx.createUser(),
    ]);
    const createOrg = async (user: TestUser, name: string) =>
      (
        await ctx
          .http()
          .post('/api/v1/organizations')
          .set({ Authorization: `Bearer ${user.token}` })
          .send({ name, timezone: 'Africa/Dakar' })
          .expect(201)
      ).body.id as string;
    shopId = await createOrg(owner, 'Pharmacie du Marché');
    otherId = await createOrg(bob, 'Globex');
    await ctx.admin.query(
      `insert into app.organization_memberships (organization_id, user_id, role)
       values ($1, $2, 'member'), ($1, $3, 'viewer')`,
      [shopId, awa.id, dan.id],
    );
    paracetamol = await product('Paracétamol 500 mg', 1_000, 10);
    syrup = await product('Sirop pour la toux', 2_000, null, {
      lowStockThreshold: 3,
    });
    const early = await receive(paracetamol, 'A214', inDays(80), 5).expect(403);
    expect(early.body.error.code).toBe('TRADE_NOT_ALLOWED');
    await call('patch', owner, '/organizations/current', {
      trade: 'pharmacie',
    }).expect(200);
    await call(
      'patch',
      bob,
      '/organizations/current',
      { trade: 'pharmacie' },
      otherId,
    ).expect(200);
    kane = (
      await call('post', awa, '/customers', {
        name: 'M. Kane',
        phone: '771234567',
        clientOperationId: randomUUID(),
      }).expect(201)
    ).body.id;
  });
  afterAll(() => ctx.close());

  it('puts boxes in their lot, received or already there', async () => {
    expect(await held(paracetamol)).toBe('+10');
    // The ten boxes on the shelf get their lot: the stock does not move.
    await receive(paracetamol, 'a214', inDays(80), 6, {
      fromStock: true,
      place: 'B2',
    }).expect(201);
    expect(await held(paracetamol)).toBe('A214:6 +4');
    const many = await receive(paracetamol, 'A215', inDays(90), 5, {
      fromStock: true,
    }).expect(400);
    expect(many.body.error.details[0].message).toContain('que 4 sans lot');
    // A delivery, sent twice by a bad network.
    const body = {
      clientOperationId: randomUUID(),
      code: 'A377',
      expiresOn: inDays(400),
      quantity: 40,
      place: 'R',
      unitCost: 700,
    };
    const path = `/pharmacy/products/${paracetamol}/lots`;
    await Promise.all([
      call('post', awa, path, body),
      call('post', awa, path, body),
    ]);
    await call('post', awa, path, body).expect(201);
    expect(await held(paracetamol)).toBe('A214:6 A377:40 +4');
    expect((await lotsOf(paracetamol)).product.stockQuantity).toBe(50);
    expect((await lotsOf(paracetamol)).places).toEqual({ B2: 1, R: 1 });
    // The same number with another date: somebody misread.
    await receive(paracetamol, 'A377', inDays(300), 1).expect(400);
    await receive(paracetamol, 'OLD', inDays(-1), 1).expect(400);
    // The same lot again: it grows.
    await receive(paracetamol, 'A377', inDays(400), 2).expect(201);
    expect(await held(paracetamol)).toBe('A214:6 A377:42 +4');
  });

  it('follows the sales without the checkout knowing it', async () => {
    const sale = await sell(paracetamol, 8, 1_000);
    expect(await held(paracetamol)).toBe('A377:40 +4');
    await call('post', owner, `/sales/${sale.id}/cancel`, {
      reason: 'Erreur',
    }).expect(200);
    expect(await held(paracetamol)).toBe('A214:6 A377:42 +4');
    await sell(paracetamol, 2, 1_000);
    expect(await held(paracetamol)).toBe('A214:4 A377:42 +4');
    // An ordinary delivery, without a lot.
    await call('post', owner, `/products/${paracetamol}/movements`, {
      kind: 'purchase',
      quantity: 3,
      clientOperationId: randomUUID(),
    }).expect(201);
    expect(await held(paracetamol)).toBe('A214:4 A377:42 +7');
  });

  it('is counted again when the shelf disagrees', async () => {
    const a = await lotId(paracetamol, 'A214');
    await call('post', awa, `/pharmacy/lots/${a}/count`, {
      quantity: 12,
    }).expect(204);
    // Seven had no lot, one was thought to be in the later one.
    expect(await held(paracetamol)).toBe('A214:12 A377:41 +0');
    await call('post', awa, `/pharmacy/lots/${a}/count`, {
      quantity: 10,
    }).expect(204);
    expect(await held(paracetamol)).toBe('A214:10 A377:41 +2');
    const high = await call('post', awa, `/pharmacy/lots/${a}/count`, {
      quantity: 99,
    }).expect(400);
    expect(high.body.error.details[0].message).toContain('que 53');
    await sell(paracetamol, 1, 1_000);
    expect(await held(paracetamol)).toBe('A214:9 A377:41 +2');
  });

  it('is moved, put in front, and taken out by a manager', async () => {
    const b = await lotId(paracetamol, 'A377');
    await call('patch', awa, `/pharmacy/lots/${b}`, {
      place: 'C1',
      front: true,
    }).expect(204);
    const moved = (await lotsOf(paracetamol)).lots.find((l) => l.id === b)!;
    expect(moved).toMatchObject({ place: 'C1', front: true });
    const out = {
      clientOperationId: randomUUID(),
      quantity: 5,
      reason: 'damaged',
    };
    await call('post', awa, `/pharmacy/lots/${b}/withdraw`, out).expect(403);
    await call('post', owner, `/pharmacy/lots/${b}/withdraw`, out).expect(204);
    await call('post', owner, `/pharmacy/lots/${b}/withdraw`, out).expect(204);
    // From this lot, not from the first to expire.
    expect(await held(paracetamol)).toBe('A214:9 A377:36 +2');
    expect((await lotsOf(paracetamol)).product.stockQuantity).toBe(47);
    await call('post', owner, `/pharmacy/lots/${b}/withdraw`, {
      ...out,
      clientOperationId: randomUUID(),
      quantity: 37,
    }).expect(400);
    expect((await lotsOf(paracetamol)).product.stockQuantity).toBe(47);
  });

  it('knows an expired lot is not sold', async () => {
    await receive(syrup, 'S051', inDays(24), 10).expect(201);
    await receive(syrup, 'S052', inDays(300), 5).expect(201);
    const old = await lotId(syrup, 'S051');
    await ctx.admin.query(
      `update app.product_lots set expires_on = current_date - 2 where id = $1`,
      [old],
    );
    await sell(syrup, 2, 2_000);
    expect(await held(syrup)).toBe('S051:10 S052:3 +0');
    const { soon, expired } = (await get(awa, '/pharmacy').expect(200))
      .body as PharmacyDto;
    expect(expired).toBe(1);
    // A214 only: nine boxes at 1 000 F.
    expect(soon).toEqual({ lots: 1, value: 9_000, until: inDays(80) });
    await call('post', owner, `/pharmacy/lots/${old}/withdraw`, {
      clientOperationId: randomUUID(),
      quantity: 10,
      reason: 'expired',
    }).expect(204);
    expect(await held(syrup)).toBe('S052:3 +0');
    const restock = (await get(awa, '/pharmacy/restock').expect(200))
      .body as RestockDto[];
    expect(restock).toMatchObject([
      { name: 'Sirop pour la toux', stockQuantity: 3, threshold: 3 },
    ]);
  });

  // --- The prescriptions ---------------------------------------------------------

  let prescription: PrescriptionDto;
  const read = async (id = prescription.id, user = awa) =>
    (await get(user, `/pharmacy/prescriptions/${id}`).expect(200))
      .body as PrescriptionDto;
  const verify = (user: TestUser, version: number, id = prescription.id) =>
    call('post', user, `/pharmacy/prescriptions/${id}/verify`, { version });
  const serve = (body: object = {}, id = prescription.id) =>
    call('post', awa, `/pharmacy/prescriptions/${id}/serve`, {
      clientOperationId: randomUUID(),
      expectedTotal: 4_000,
      payment: { method: 'cash' },
      ...body,
    });

  it('waits for the pharmacist before anything is served', async () => {
    const insurer = {
      clientOperationId: randomUUID(),
      name: 'IPM Santé',
      phone: '338000000',
      coveragePercent: 80,
    };
    ipm = (await call('post', awa, '/pharmacy/insurers', insurer).expect(201))
      .body.id;
    await call('post', awa, '/pharmacy/insurers', insurer).expect(200);
    const body = {
      clientOperationId: randomUUID(),
      customerId: kane,
      prescriber: 'Dr Sall',
      prescribedOn: inDays(-1),
      lines: [{ productId: paracetamol, quantity: 2 }],
      insurerId: ipm,
      coveragePercent: 80,
      policyNumber: 'IPM-42',
    };
    const created = await call(
      'post',
      awa,
      '/pharmacy/prescriptions',
      body,
    ).expect(201);
    prescription = created.body;
    await call('post', awa, '/pharmacy/prescriptions', body).expect(200);
    expect(prescription).toMatchObject({
      step: 'received',
      total: 2_000,
      insurance: 1_600,
      patientShare: 400,
      canVerify: false,
    });
    const early = await serve({ expectedTotal: 2_000 }).expect(409);
    expect(early.body.error.code).toBe('PRESCRIPTION_NOT_VERIFIED');
    // The owner chose nobody: the owner checks, not the counter.
    await verify(awa, 1).expect(403);
    await verify(owner, 1).expect(200);
    expect((await read()).step).toBe('verified');
    // Another list: the pharmacist reads again.
    await call('patch', awa, `/pharmacy/prescriptions/${prescription.id}`, {
      lines: [{ productId: paracetamol, quantity: 4 }],
    }).expect(200);
    expect(await read()).toMatchObject({ step: 'received', version: 2 });
    const stale = await verify(owner, 1).expect(409);
    expect(stale.body.error.code).toBe('PRESCRIPTION_CHANGED');
    // Awa is named pharmacist: the owner no longer checks.
    const settings = {
      rows: 5,
      columns: 4,
      alertDays: 90,
      pharmacists: [awa.id],
    };
    await call('put', awa, '/pharmacy/settings', settings).expect(403);
    await call('put', owner, '/pharmacy/settings', {
      ...settings,
      pharmacists: [bob.id],
    }).expect(400);
    await call('put', owner, '/pharmacy/settings', {
      ...settings,
      pharmacists: [dan.id],
    }).expect(400);
    await call('put', owner, '/pharmacy/settings', settings).expect(200);
    await verify(owner, 2).expect(403);
    await verify(awa, 2).expect(200);
  });

  it('serves once, and shares with the insurance', async () => {
    const price = await serve({ expectedTotal: 1 }).expect(409);
    expect(price.body.error.code).toBe('PRICE_CHANGED');
    await serve({ payment: null }).expect(400);
    // Two phones at once: one sale.
    const both = await Promise.all([serve(), serve()]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    const sale = both.find((r) => r.status === 201)!.body as SaleDto;
    expect(sale.total).toBe(4_000);
    expect(sale.customer?.id).toBe(ipm);
    expect(
      sale.payments.map(({ method, amount }) => [method, amount]).sort(),
    ).toEqual([
      ['cash', 800],
      ['credit', 3_200],
    ]);
    expect(await read()).toMatchObject({ step: 'served', saleId: sale.id });
    expect(await held(paracetamol)).toBe('A214:5 A377:36 +2');
    await call('patch', awa, `/pharmacy/prescriptions/${prescription.id}`, {
      prescriber: 'Dr X',
    }).expect(409);
    const owed = (await get(awa, `/customers/${ipm}`).expect(200)).body;
    expect(owed.balance).toBe(3_200);
    // Cancelled: nothing is owed, and it can be served again.
    await call('post', owner, `/sales/${sale.id}/cancel`, {
      reason: 'Erreur',
    }).expect(200);
    expect(await read()).toMatchObject({ step: 'verified', saleId: null });
    const insurer = (await get(awa, `/pharmacy/insurers/${ipm}`).expect(200))
      .body as InsurerDetailDto;
    expect(insurer).toMatchObject({ pending: 0, claims: [] });
    const operation = randomUUID();
    const again = await serve({ clientOperationId: operation }).expect(201);
    const replay = await serve({ clientOperationId: operation }).expect(200);
    expect(replay.body.id).toBe(again.body.id);
  });

  it('closes the files the insurance paid', async () => {
    const insurer = (await get(awa, `/pharmacy/insurers/${ipm}`).expect(200))
      .body as InsurerDetailDto;
    expect(insurer).toMatchObject({ pending: 1, pendingAmount: 3_200 });
    expect(insurer.claims[0]).toMatchObject({
      patient: 'M. Kane',
      policyNumber: 'IPM-42',
      amount: 3_200,
    });
    const body = {
      clientOperationId: randomUUID(),
      saleIds: [insurer.claims[0]!.saleId],
      payment: { method: 'card' },
    };
    const path = `/pharmacy/insurers/${ipm}/settlements`;
    await call('post', awa, path, body).expect(200);
    await call('post', awa, path, body).expect(200);
    const twice = await call('post', awa, path, {
      ...body,
      clientOperationId: randomUUID(),
    }).expect(409);
    expect(twice.body.error.code).toBe('CLAIMS_CHANGED');
    expect((await get(awa, `/customers/${ipm}`)).body.balance).toBe(0);
    expect((await read()).step).toBe('settled');
  });

  it('closes a file already paid as an ordinary credit', async () => {
    prescription = (
      await call('post', awa, '/pharmacy/prescriptions', {
        clientOperationId: randomUUID(),
        customerId: kane,
        lines: [{ productId: paracetamol, quantity: 1 }],
        insurerId: ipm,
        coveragePercent: 100,
      }).expect(201)
    ).body;
    await verify(awa, 1).expect(200);
    const sale = await serve({ expectedTotal: 1_000, payment: null }).expect(
      201,
    );
    await call('post', awa, `/customers/${ipm}/payments`, {
      clientOperationId: randomUUID(),
      amount: 1_000,
      method: 'cash',
    }).expect(201);
    await call('post', awa, `/pharmacy/insurers/${ipm}/settlements`, {
      clientOperationId: randomUUID(),
      saleIds: [sale.body.id],
      payment: { method: 'cash' },
    }).expect(200);
    expect((await read()).step).toBe('settled');
  });

  it('keeps the photo of a prescription private', async () => {
    prescription = (
      await call('post', awa, '/pharmacy/prescriptions', {
        clientOperationId: randomUUID(),
        customerId: kane,
        lines: [{ productId: syrup, quantity: 1 }],
      }).expect(201)
    ).body;
    await verify(awa, 1).expect(200);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      'base64',
    );
    const path = `/api/v1/pharmacy/prescriptions/${prescription.id}/photos`;
    const added = await ctx
      .http()
      .post(path)
      .set(as(awa, shopId))
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(201);
    // A page more: checked again.
    expect(added.body).toMatchObject({ step: 'received', version: 2 });
    const photo = `${path}/${added.body.photos[0].id}`;
    const seen = await ctx.http().get(photo).set(as(awa, shopId)).expect(200);
    expect(seen.headers['cache-control']).toContain('no-store');
    await ctx.http().get(photo).set(as(dan, shopId)).expect(403);
    await ctx.http().get(photo).set(as(bob, otherId)).expect(404);
    await ctx.http().delete(photo).set(as(awa, shopId)).expect(200);
    await ctx.http().get(photo).set(as(awa, shopId)).expect(404);
    await call(
      'post',
      awa,
      `/pharmacy/prescriptions/${prescription.id}/cancel`,
    ).expect(204);
    expect((await read()).step).toBe('cancelled');
  });

  it('writes no medicine and no patient in the journal', async () => {
    const { rows } = await ctx.admin.query(
      `select metadata::text as text from app.audit_logs
        where organization_id = $1 and action like 'prescription.%'`,
      [shopId],
    );
    expect(rows.length).toBeGreaterThan(5);
    const all = rows.map((r: { text: string }) => r.text).join(' ');
    expect(all).not.toMatch(/Kane|Paracétamol|Sirop|Sall/);
  });

  it('is closed to the other shops and to the accountant', async () => {
    const lot = await lotId(paracetamol, 'A214');
    const p = prescription.id;
    for (const path of [
      `/pharmacy/products/${paracetamol}/lots`,
      `/pharmacy/prescriptions/${p}`,
      `/pharmacy/insurers/${ipm}`,
    ]) {
      await get(bob, path, otherId).expect(404);
      await get(bob, path).expect(404);
    }
    const op = () => ({ clientOperationId: randomUUID() });
    const line = { productId: paracetamol, quantity: 1 };
    const tries: ['post' | 'patch', string, object, number][] = [
      [
        'post',
        `/pharmacy/products/${paracetamol}/lots`,
        { ...op(), code: 'X', expiresOn: inDays(9), quantity: 1 },
        404,
      ],
      ['patch', `/pharmacy/lots/${lot}`, { front: true }, 404],
      ['post', `/pharmacy/lots/${lot}/count`, { quantity: 1 }, 404],
      [
        'post',
        `/pharmacy/lots/${lot}/withdraw`,
        { ...op(), quantity: 1, reason: 'expired' },
        404,
      ],
      [
        'post',
        '/pharmacy/prescriptions',
        { ...op(), customerId: kane, lines: [line] },
        400,
      ],
      ['patch', `/pharmacy/prescriptions/${p}`, { prescriber: 'Dr X' }, 404],
      ['post', `/pharmacy/prescriptions/${p}/verify`, { version: 1 }, 404],
      [
        'post',
        `/pharmacy/prescriptions/${p}/serve`,
        { ...op(), expectedTotal: 1 },
        404,
      ],
      ['post', `/pharmacy/prescriptions/${p}/cancel`, {}, 404],
      ['patch', `/pharmacy/insurers/${ipm}`, { coveragePercent: 1 }, 404],
      [
        'post',
        `/pharmacy/insurers/${ipm}/settlements`,
        { ...op(), saleIds: [randomUUID()], payment: { method: 'cash' } },
        404,
      ],
    ];
    for (const [verb, path, body, status] of tries) {
      const answer = await call(verb, bob, path, body, otherId);
      expect(answer.status, `${verb} ${path}`).toBe(status);
    }
    expect(
      (await get(bob, '/pharmacy/lots', otherId).expect(200)).body as LotDto[],
    ).toEqual([]);
    // The accountant sees the dates, never the prescriptions.
    const seen = (await get(dan, '/pharmacy').expect(200)).body as PharmacyDto;
    expect(seen).toMatchObject({ prescriptions: null, claims: null });
    await get(dan, '/pharmacy/prescriptions').expect(403);
    await get(dan, '/pharmacy/insurers').expect(403);
    await receive(paracetamol, 'Z', inDays(9), 1, {}, dan).expect(403);
  });

  it('keeps its counts as they were written', async () => {
    await expect(
      ctx.admin.query(
        `update app.lot_counts set loose = 0 where organization_id = $1`,
        [shopId],
      ),
    ).rejects.toThrow();
  });
});
