import { randomUUID } from 'node:crypto';
import { imeiCheckDigit, installmentPlan } from '@nagaw/shared';
import type { TestContext, TestUser } from './support/app.js';
import { createTestContext } from './support/app.js';

/** Phone shops: IMEI, guarantee, payments, repairs, passport (ADR-091). */
describe('A phone shop', () => {
  let ctx: TestContext;
  let owner: TestUser;
  let bob: TestUser; // owner of another shop
  let awa: TestUser; // seller
  let dan: TestUser; // reader
  let shopId: string;
  let otherId: string;
  let phone: { id: string };
  let screen: { id: string };
  let cheikh: { id: string };
  let day: string;
  let serial = 0;

  const as = (user: TestUser, orgId: string) => ({
    Authorization: `Bearer ${user.token}`,
    'X-Organization-Id': orgId,
  });
  const get = (user: TestUser, path: string, orgId = shopId) =>
    ctx.http().get(`/api/v1${path}`).set(as(user, orgId));
  const post = (
    user: TestUser,
    path: string,
    body: object = {},
    orgId = shopId,
  ) => ctx.http().post(`/api/v1${path}`).set(as(user, orgId)).send(body);
  const patch = (user: TestUser, path: string, body: object, orgId = shopId) =>
    ctx.http().patch(`/api/v1${path}`).set(as(user, orgId)).send(body);

  const imei = () => {
    serial += 1;
    const body = `3569380${String(serial).padStart(7, '0')}`;
    return `${body}${imeiCheckDigit(body)}`;
  };
  const stockOf = async (id: string) =>
    (await get(owner, `/products/${id}`).expect(200)).body
      .stockQuantity as number;
  const add = (body: object = {}, user = awa, orgId?: string) =>
    post(
      user,
      '/handsets',
      {
        clientOperationId: randomUUID(),
        productId: phone.id,
        imei: imei(),
        condition: 'refurbished',
        ...body,
      },
      orgId,
    );
  const sell = (id: string, body: object = {}, user = awa) =>
    post(user, `/handsets/${id}/sell`, {
      clientOperationId: randomUUID(),
      price: 95_000,
      warrantyMonths: 6,
      times: 1,
      method: 'cash',
      expectedFirst: 95_000,
      ...body,
    });
  const deposit = (body: object = {}, user = awa) =>
    post(user, '/orders', {
      clientOperationId: randomUUID(),
      customerId: cheikh.id,
      lines: [],
      repair: {
        device: 'Téléphone 64 Go noir',
        problem: 'Écran cassé, le tactile répond',
        accessories: ['charger'],
        backup: true,
      },
      dueOn: day,
      dueTime: '17:00',
      fulfilment: 'pickup',
      ...body,
    });
  const priced = (id: string, user = awa) =>
    post(user, `/orders/${id}/lines`, {
      lines: [
        { productId: screen.id, quantity: 1, agreedTotal: 25_000 },
        { label: 'Main d’œuvre', quantity: 1, agreedTotal: 5_000 },
      ],
    });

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
    shopId = await createOrg(owner, 'Touba Mobile');
    otherId = await createOrg(bob, 'Globex');
    await ctx.admin.query(
      `insert into app.organization_memberships (organization_id, user_id, role)
       values ($1, $2, 'member'), ($1, $3, 'viewer')`,
      [shopId, awa.id, dan.id],
    );
    await patch(owner, '/organizations/current', {
      trade: 'telephonie',
    }).expect(200);
    const product = async (body: object) =>
      (
        await post(owner, '/products', {
          categoryId: null,
          purchasePrice: null,
          taxRateId: null,
          barcode: null,
          lowStockThreshold: null,
          trackStock: true,
          unit: 'piece',
          clientOperationId: randomUUID(),
          ...body,
        }).expect(201)
      ).body as { id: string };
    phone = await product({
      name: 'Téléphone 128 Go, bleu',
      salePrice: 95_000,
      initialStock: 4,
    });
    screen = await product({
      name: 'Écran 64 Go',
      salePrice: 25_000,
      initialStock: 1,
    });
    cheikh = (
      await post(owner, '/customers', {
        name: 'Cheikh Mbaye',
        phone: '77 111 22 33',
        clientOperationId: randomUUID(),
      }).expect(201)
    ).body;
    day = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Dakar',
    }).format(new Date());
  });
  afterAll(() => ctx.close());

  it('keeps each phone by its IMEI, once', async () => {
    const number = imei();
    const operation = randomUUID();
    const body = { imei: number, clientOperationId: operation };
    const before = await stockOf(phone.id);
    const made = (await add(body).expect(201)).body;
    expect(made).toMatchObject({
      imei: number,
      condition: 'refurbished',
      sale: null,
      checked: null,
      product: { name: 'Téléphone 128 Go, bleu' },
    });
    // Sent twice, then typed again: one phone.
    expect((await add(body).expect(200)).body.id).toBe(made.id);
    expect((await add({ imei: number }).expect(409)).body.error.code).toBe(
      'HANDSET_KNOWN',
    );
    // Already counted: the stock did not move; new in the shop: it does.
    expect(await stockOf(phone.id)).toBe(before);
    await add({ addToStock: true }).expect(201);
    expect(await stockOf(phone.id)).toBe(before + 1);

    await add({ imei: '490154203237519' }).expect(400);
    await add({}, dan).expect(403);
    const found = await get(dan, `/handsets/imei/${number}`).expect(200);
    expect(found.body.handset.id).toBe(made.id);
    expect(
      (await get(awa, `/handsets/imei/${imei()}`).expect(200)).body.handset,
    ).toBeNull();
    const byEnd = await get(awa, `/handsets?q=${number.slice(-6)}`).expect(200);
    expect(byEnd.body).toHaveLength(1);
    // A sign of a search is only a sign.
    expect((await get(awa, '/handsets?q=%25').expect(200)).body).toEqual([]);
  });

  it('sells one phone, with its guarantee and its payments', async () => {
    const { id } = (await add({ origin: 'Acheté à M. Fall' })).body;
    await post(awa, `/handsets/${id}/events`, {
      kind: 'work',
      clientOperationId: randomUUID(),
      label: 'Batterie remplacée',
    }).expect(201);
    const check = {
      kind: 'check',
      clientOperationId: randomUUID(),
      points: ['touch', 'screen'],
    };
    expect(
      (await post(awa, `/handsets/${id}/events`, check).expect(201)).body
        .checked,
    ).toBe(2);
    await post(awa, `/handsets/${id}/events`, check).expect(200);

    const stock = await stockOf(phone.id);
    const plan = installmentPlan(95_000, 3, day);
    const input = {
      clientOperationId: randomUUID(),
      times: 3,
      customerId: cheikh.id,
      expectedFirst: 35_000,
    };
    await sell(id, { ...input, customerId: null }).expect(400);
    await sell(id, { ...input, times: 4 }).expect(400);
    await sell(id, { ...input, expectedFirst: 30_000 }).expect(409);
    await sell(id, input, dan).expect(403);
    const sold = (await sell(id, input).expect(201)).body;
    expect(sold.sale).toMatchObject({
      soldOn: day,
      total: 95_000,
      warrantyMonths: 6,
      installments: plan.later,
      customer: { name: 'Cheikh Mbaye' },
    });
    // Touched twice: one sale, one debt, one phone out of the stock.
    await sell(id, input).expect(200);
    expect(await stockOf(phone.id)).toBe(stock - 1);
    const customer = await get(owner, `/customers/${cheikh.id}`).expect(200);
    expect(customer.body.balance ?? customer.body.customer.balance).toBe(
      60_000,
    );
    expect((await sell(id).expect(409)).body.error.code).toBe('HANDSET_SOLD');
    expect(
      (await get(awa, '/handsets?state=stock').expect(200)).body.map(
        (h: { id: string }) => h.id,
      ),
    ).not.toContain(id);

    // Nothing is late today; a month later, one payment is.
    const today = async () =>
      (await get(awa, '/telephony/today').expect(200)).body;
    expect((await today()).dueInstallments).toEqual([]);
    await ctx.admin.query(
      `update app.handset_sales
          set installments = jsonb_set(installments, '{0,dueOn}', to_jsonb($2::text))
        where handset_id = $1`,
      [id, day],
    );
    expect((await today()).dueInstallments).toMatchObject([
      { amount: 30_000, handsetId: id, customer: { name: 'Cheikh Mbaye' } },
    ]);
    await post(awa, `/customers/${cheikh.id}/payments`, {
      clientOperationId: randomUUID(),
      method: 'cash',
      amount: 30_000,
    }).expect(201);
    expect((await today()).dueInstallments).toEqual([]);
  });

  it('shows a passport without the customer nor the whole number', async () => {
    const { id, imei: number } = (await add({ origin: 'M. Fall' })).body;
    await sell(id, { customerId: cheikh.id }).expect(201);
    const { passportToken } = (await get(awa, `/handsets/${id}`)).body;
    const read = (token: string) =>
      ctx.http().get(`/api/v1/public/handsets/${token}`);
    const passport = await read(passportToken).expect(200);
    expect(passport.body).toMatchObject({
      shopName: 'Touba Mobile',
      sold: true,
      imeiEnd: number.slice(-4),
      history: [{ kind: 'sold', on: day }],
    });
    const text = JSON.stringify(passport.body);
    for (const secret of ['Cheikh', 'Fall', '77 111', number, '95000'])
      expect(text).not.toContain(secret);
    await read('0'.repeat(40)).expect(404);
    await read('x').expect(404);
  });

  it('frees a phone whose sale is cancelled, takes back a sold one', async () => {
    const { id, imei: number } = (await add()).body;
    const first = (await sell(id).expect(201)).body.sale.saleId;
    await post(owner, `/sales/${first}/cancel`, { reason: 'Erreur' });
    expect((await get(awa, `/handsets/${id}`)).body.sale).toBeNull();
    await sell(id).expect(201);
    expect((await add({ imei: number }).expect(409)).body.error.code).toBe(
      'HANDSET_SOLD',
    );
    const back = await add({
      imei: number,
      takeBack: true,
      condition: 'used',
      addToStock: true,
    }).expect(201);
    expect(back.body).toMatchObject({ id, condition: 'used', sale: null });
    expect(back.body.history.map((e: { kind: string }) => e.kind)).toEqual([
      'taken_back',
      'sold',
    ]);
    await ctx
      .http()
      .delete(`/api/v1/handsets/${id}`)
      .set(as(awa, shopId))
      .expect(403);
    await ctx
      .http()
      .delete(`/api/v1/handsets/${id}`)
      .set(as(owner, shopId))
      .expect(204);
    await get(awa, `/handsets/${id}`).expect(404);
    // Typed by mistake: the number is free again.
    await add({ imei: number }).expect(201);
  });

  it('sells the same phone once, from two counters', async () => {
    const { id } = (await add()).body;
    const answers = await Promise.all([sell(id), sell(id, {}, owner)]);
    expect(answers.map((a) => a.status).sort()).toEqual([201, 409]);
  });

  it('repairs: the steps, the price agreed, the handover', async () => {
    const order = (await deposit().expect(201)).body;
    expect(order).toMatchObject({
      total: 0,
      lines: [{ label: 'Réparation', priceToSet: true }],
      repair: {
        device: 'Téléphone 64 Go noir',
        accessories: ['charger'],
        backup: true,
        step: 'received',
        accepted: null,
      },
    });
    const path = `/orders/${order.id}`;
    const step = (value: string, user = awa) =>
      post(user, `${path}/repair/step`, { step: value });
    expect((await step('diagnosis').expect(200)).body.repair.step).toBe(
      'diagnosis',
    );
    await step('ready', dan).expect(403);
    // No price yet: nothing to accept, nothing to pay.
    const pay = { payments: [{ method: 'cash', amount: 20_000 }] };
    expect(
      (await post(awa, `${path}/deliver`, pay).expect(409)).body.error.code,
    ).toBe('PRICE_MISSING');
    const link = (suffix = '') =>
      `/api/v1/public/repairs/${order.trackingToken}${suffix}`;
    await ctx.http().post(link('/accept')).send({ total: 0 }).expect(409);

    expect((await priced(order.id).expect(200)).body.total).toBe(30_000);
    const seen = await ctx.http().get(link()).expect(200);
    expect(seen.body).toMatchObject({
      shopName: 'Touba Mobile',
      firstName: 'Cheikh',
      total: 30_000,
      priced: true,
      acceptedAt: null,
      step: 'diagnosis',
    });
    expect(JSON.stringify(seen.body)).not.toContain('Mbaye');
    // Another price than the one shown is not accepted.
    await ctx.http().post(link('/accept')).send({ total: 25_000 }).expect(409);
    await ctx.http().post(link('/accept')).send({ total: 30_000 }).expect(200);
    expect((await get(awa, path)).body.repair.accepted.by).toBe('link');

    // The price moves: the yes was to the other one.
    await post(awa, `${path}/lines`, {
      lines: [{ productId: screen.id, quantity: 1, agreedTotal: 28_000 }],
    }).expect(200);
    expect((await get(awa, path)).body.repair.accepted).toBeNull();
    await priced(order.id).expect(200);
    await post(awa, `${path}/repair/accept`, { total: 30_000 }).expect(200);
    await post(awa, `${path}/payments`, {
      clientOperationId: randomUUID(),
      method: 'cash',
      amount: 10_000,
    }).expect(201);
    await step('repair').expect(200);
    const parts = (await get(awa, '/telephony/today').expect(200)).body;
    expect(parts.parts).toMatchObject([
      { product: { id: screen.id }, repairs: 1, needed: 1, stock: 1 },
    ]);
    await step('ready').expect(200);
    expect(
      (await get(awa, '/telephony/today')).body.ready.map(
        (r: { orderId: string }) => r.orderId,
      ),
    ).toEqual([order.id]);
    const done = await post(awa, `${path}/deliver`, pay).expect(200);
    expect(done.body).toMatchObject({
      status: 'delivered',
      saleId: expect.any(String),
      repair: { step: null },
    });
    expect(await stockOf(screen.id)).toBe(0);
    await step('repair').expect(409);
    await ctx.http().post(link('/accept')).send({ total: 30_000 }).expect(409);
  });

  it('repairs for free under the guarantee, and tells the passport', async () => {
    const { id, imei: number } = (await add()).body;
    await sell(id).expect(201);
    const order = (
      await deposit({
        repair: { device: 'Téléphone 128 Go, bleu', imei: number },
        lines: [
          { label: 'Batterie neuve', quantity: 1, agreedTotal: 15_000 },
          { label: 'Main d’œuvre', quantity: 1, agreedTotal: 5_000 },
        ],
      }).expect(201)
    ).body;
    const path = `/orders/${order.id}`;
    const free = (underWarranty: boolean, user = owner) =>
      post(user, `${path}/repair/warranty`, { underWarranty });
    await free(true, awa).expect(403);
    expect((await free(true).expect(200)).body).toMatchObject({
      total: 0,
      repair: { underWarranty: true },
    });
    // Back and forth: the price is not lost.
    expect((await free(false).expect(200)).body.total).toBe(20_000);
    await free(true).expect(200);
    await post(awa, `${path}/deliver`, { payments: [] }).expect(200);
    const history = (await get(awa, `/handsets/${id}`)).body.history;
    expect(history[0]).toMatchObject({
      kind: 'repaired',
      label: 'Batterie neuve',
    });
  });

  it('never keeps the code of a phone', async () => {
    await deposit({
      repair: { device: 'Téléphone', problem: 'Écran noir, code 4521' },
    }).expect(400);
    const { id } = (await deposit().expect(201)).body;
    await patch(awa, `/orders/${id}/repair`, { problem: 'PIN: 1234' }).expect(
      400,
    );
    expect(
      (
        await patch(awa, `/orders/${id}/repair`, {
          technician: 'Abdou',
          backup: false,
        }).expect(200)
      ).body.repair,
    ).toMatchObject({ technician: 'Abdou', backup: false });
  });

  it('lets the owner set the prices', async () => {
    expect((await get(dan, '/telephony/settings').expect(200)).body).toEqual({
      faultPrices: {},
      labour: null,
      warrantyMonths: 6,
      maxInstallments: 3,
    });
    const input = {
      faultPrices: { screen: 25_000, battery: 15_000 },
      labour: 5_000,
      maxInstallments: 2,
    };
    await patch(awa, '/telephony/settings', input).expect(403);
    await patch(owner, '/telephony/settings', input).expect(200);
    const after = await patch(owner, '/telephony/settings', {
      faultPrices: { battery: null },
    }).expect(200);
    expect(after.body).toEqual({
      faultPrices: { screen: 25_000 },
      labour: 5_000,
      warrantyMonths: 6,
      maxInstallments: 2,
    });
  });

  it('never opens the phones nor the repairs of another shop', async () => {
    const { id, imei: number } = (await add()).body;
    const order = (await deposit().expect(201)).body;
    const event = {
      kind: 'work',
      clientOperationId: randomUUID(),
      label: 'x',
    };
    // With their own shop in the header: not found.
    await get(bob, `/handsets/${id}`, otherId).expect(404);
    expect(
      (await get(bob, `/handsets/imei/${number}`, otherId)).body.handset,
    ).toBeNull();
    expect((await get(bob, '/handsets', otherId)).body).toEqual([]);
    await post(bob, `/handsets/${id}/events`, event, otherId).expect(404);
    await post(
      bob,
      `/handsets/${id}/sell`,
      {
        clientOperationId: randomUUID(),
        price: 1,
        warrantyMonths: 0,
        times: 1,
        method: 'cash',
        expectedFirst: 1,
      },
      otherId,
    ).expect(404);
    await ctx
      .http()
      .delete(`/api/v1/handsets/${id}`)
      .set(as(bob, otherId))
      .expect(404);
    for (const [path, body] of [
      ['step', { step: 'ready' }],
      ['accept', { total: 0 }],
      ['warranty', { underWarranty: true }],
    ] as const)
      await post(
        bob,
        `/orders/${order.id}/repair/${path}`,
        body,
        otherId,
      ).expect(404);
    await patch(
      bob,
      `/orders/${order.id}/repair`,
      { problem: 'x' },
      otherId,
    ).expect(404);
    // A product of the first shop cannot carry a phone of the second.
    await add({}, bob, otherId).expect(400);
    expect((await get(bob, '/telephony/today', otherId)).body).toEqual({
      openRepairs: 0,
      ready: [],
      parts: [],
      dueInstallments: [],
    });
    expect(
      (await get(bob, '/telephony/settings', otherId)).body.labour,
    ).toBeNull();
    // With the header of the first shop: nothing at all.
    await get(bob, '/handsets').expect(404);
    await get(bob, '/telephony/today').expect(404);
    await get(bob, '/telephony/settings').expect(404);
    // The same number may live in both shops.
    const theirs = (
      await post(
        bob,
        '/products',
        {
          name: 'Téléphone',
          unit: 'piece',
          salePrice: 1000,
          categoryId: null,
          purchasePrice: null,
          taxRateId: null,
          barcode: null,
          lowStockThreshold: null,
          trackStock: true,
          clientOperationId: randomUUID(),
        },
        otherId,
      ).expect(201)
    ).body;
    await add({ imei: number, productId: theirs.id }, bob, otherId).expect(201);
  });
});
