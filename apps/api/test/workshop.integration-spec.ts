import { randomUUID } from 'node:crypto';
import type { TestContext, TestUser } from './support/app.js';
import { createTestContext } from './support/app.js';

/** Tailoring: measurements, steps and fittings (ADR-087). */
describe('A workshop', () => {
  let ctx: TestContext;
  let fatou: TestUser; // owner of the workshop
  let bob: TestUser; // owner of another shop
  let ibrahima: TestUser; // tailor of the workshop
  let dan: TestUser; // reader of the workshop
  let shopId: string;
  let otherId: string;
  let sarr: { id: string };
  let sy: { id: string };
  let stranger: { id: string };
  let day: string;

  const as = (user: TestUser, orgId: string) => ({
    Authorization: `Bearer ${user.token}`,
    'X-Organization-Id': orgId,
  });
  const get = (user: TestUser, orgId: string, path: string) =>
    ctx.http().get(`/api/v1${path}`).set(as(user, orgId));
  const post = (user: TestUser, orgId: string, path: string, body: object) =>
    ctx.http().post(`/api/v1${path}`).set(as(user, orgId)).send(body);
  const measure = (
    customerId: string,
    measures: object,
    user = fatou,
    clientOperationId = randomUUID(),
  ) =>
    post(user, shopId, `/customers/${customerId}/measurements`, {
      clientOperationId,
      measures,
    });
  const order = (body: object = {}, user = fatou) =>
    post(user, shopId, '/orders', {
      clientOperationId: randomUUID(),
      customerId: sarr.id,
      lines: [
        {
          productId: null,
          label: 'Grand boubou brodé',
          quantity: 1,
          agreedTotal: 45_000,
          fabric: { name: 'Bazin', color: 'blue', meters: 5 },
        },
      ],
      dueOn: day,
      fulfilment: 'pickup',
      ...body,
    });

  beforeAll(async () => {
    ctx = await createTestContext();
    [fatou, bob, ibrahima, dan] = await Promise.all([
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
    shopId = await createOrg(fatou, 'Atelier Fatou');
    otherId = await createOrg(bob, 'Globex');
    await ctx.admin.query(
      `insert into app.organization_memberships (organization_id, user_id, role)
       values ($1, $2, 'member'), ($1, $3, 'viewer')`,
      [shopId, ibrahima.id, dan.id],
    );
    const customer = async (user: TestUser, orgId: string, name: string) =>
      (
        await post(user, orgId, '/customers', {
          name,
          phone: '',
          clientOperationId: randomUUID(),
        }).expect(201)
      ).body as { id: string };
    sarr = await customer(fatou, shopId, 'Mme Sarr');
    sy = await customer(fatou, shopId, 'Aminata Sy');
    stranger = await customer(bob, otherId, 'Client de Globex');
    day = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Dakar',
    }).format(new Date());
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('takes orders as soon as the shop is a workshop', async () => {
    await order().expect(403);
    const shop = await ctx
      .http()
      .patch('/api/v1/organizations/current')
      .set(as(fatou, shopId))
      .send({ trade: 'couture' })
      .expect(200);
    expect(shop.body).toMatchObject({ trade: 'couture', ordersEnabled: true });
    await order().expect(201);
  });

  it('keeps every measurement, the last first', async () => {
    const operation = randomUUID();
    await measure(sarr.id, { shoulders: 44, waist: 86 }).expect(201);
    const first = await measure(
      sarr.id,
      { shoulders: 44, waist: 88.5 },
      ibrahima,
      operation,
    ).expect(201);
    // Sent twice, taken once.
    const again = await measure(
      sarr.id,
      { shoulders: 44, waist: 88.5 },
      ibrahima,
      operation,
    ).expect(200);
    expect(again.body.id).toBe(first.body.id);
    await measure(sy.id, { waist: 70 }, fatou, operation).expect(409);

    const all = await get(
      dan,
      shopId,
      `/customers/${sarr.id}/measurements`,
    ).expect(200);
    expect(
      (all.body as { measures: { waist: number } }[]).map(
        (m) => m.measures.waist,
      ),
    ).toEqual([88.5, 86]);
    const list = await get(fatou, shopId, '/measurements').expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({
      customer: { name: 'Mme Sarr' },
      last: { measures: { waist: 88.5 } },
    });
    expect(
      (await get(fatou, shopId, '/measurements?q=aminata').expect(200)).body,
    ).toEqual([]);
  });

  it('refuses what a tape does not show', async () => {
    await measure(sarr.id, {}).expect(400);
    await measure(sarr.id, { waist: 88.3 }).expect(400);
    await measure(sarr.id, { waist: 88 }, dan).expect(403);
  });

  it('never changes a measurement, even in the database', async () => {
    await expect(
      ctx.admin.query(
        `update app.customer_measurements set note = 'x' where organization_id = $1`,
        [shopId],
      ),
    ).rejects.toThrow();
  });

  it('follows an outfit from the measurements to the handover', async () => {
    const taken = await measure(sarr.id, { waist: 88 }).expect(201);
    // The measurements of someone else do not go on this order.
    await order({
      customerId: sy.id,
      measurementId: taken.body.id,
    }).expect(400);
    const created = await order({
      measurementId: taken.body.id,
      fitting: { on: day, time: '16:00' },
      deposit: { method: 'cash', amount: 20_000 },
    }).expect(201);
    const { id } = created.body as { id: string };
    expect(created.body).toMatchObject({
      step: 'measures',
      fitting: { on: day, time: '16:00' },
      measurementId: taken.body.id,
      remaining: 25_000,
      history: [],
      lines: [{ fabric: { name: 'Bazin', color: 'blue', fromCustomer: true } }],
    });
    expect(
      (await get(fatou, shopId, '/orders/summary').expect(200)).body,
    ).toMatchObject({ open: 2, fittingsNow: 1 });

    const step = (name: string, user = ibrahima) =>
      post(user, shopId, `/orders/${id}/step`, { step: name });
    await step('cutting', dan).expect(403);
    await step('brodé').expect(400);
    await step('cutting').expect(200);
    // Touched twice: one line in the history.
    await step('cutting').expect(200);
    const sewing = await step('sewing').expect(200);
    expect(sewing.body).toMatchObject({
      status: 'in_preparation',
      step: 'sewing',
    });
    expect(
      (sewing.body.history as { step: string }[]).map((e) => e.step),
    ).toEqual(['cutting', 'sewing']);
    expect(sewing.body.history[1].by).toBeTruthy();

    await post(fatou, shopId, `/orders/${id}/fitting`, {
      fitting: null,
    }).expect(200);
    const ready = await step('ready').expect(200);
    expect(ready.body).toMatchObject({
      status: 'ready',
      step: 'ready',
      fitting: null,
    });
    const done = await post(fatou, shopId, `/orders/${id}/deliver`, {
      payments: [{ method: 'cash', amount: 25_000 }],
    }).expect(200);
    expect(done.body).toMatchObject({ status: 'delivered', step: null });
    const late = await step('sewing').expect(409);
    expect(late.body.error.code).toBe('ORDER_CLOSED');
  });

  it('takes its fabric out of the stock when it is cut, once', async () => {
    const wax = (
      await post(fatou, shopId, '/products', {
        name: 'Wax or et vert',
        categoryId: null,
        unit: 'metre',
        salePrice: 3000,
        purchasePrice: null,
        taxRateId: null,
        barcode: null,
        trackStock: true,
        lowStockThreshold: 5,
        initialStock: 12,
        clientOperationId: randomUUID(),
      }).expect(201)
    ).body as { id: string };
    const stock = async () =>
      (await get(fatou, shopId, `/products/${wax.id}`).expect(200)).body
        .stockQuantity as number;
    const line = (fabric: object) => ({
      lines: [
        {
          productId: null,
          label: 'Robe',
          quantity: 1,
          agreedTotal: 30_000,
          fabric: { color: 'gold', ...fabric },
        },
      ],
    });
    // From the stock: how much is needed, and not from the customer.
    await order(line({ productId: wax.id, fromCustomer: false })).expect(400);
    await order(line({ productId: wax.id, meters: 4 })).expect(400);
    await order(
      line({ productId: sarr.id, meters: 4, fromCustomer: false }),
    ).expect(400);

    const created = await order(
      line({ productId: wax.id, meters: 4.5, fromCustomer: false }),
    ).expect(201);
    expect(created.body.lines[0].fabric.name).toBe('Wax or et vert');
    const { id } = created.body as { id: string };
    const step = (name: string) =>
      post(ibrahima, shopId, `/orders/${id}/step`, { step: name }).expect(200);
    expect(await stock()).toBe(12);
    await step('cutting');
    expect(await stock()).toBe(7.5);
    await step('sewing');
    expect(await stock()).toBe(7.5);
    // Too fast: the fabric was not cut after all.
    await step('measures');
    expect(await stock()).toBe(12);
    await post(fatou, shopId, `/orders/${id}/deliver`, {
      payments: [{ method: 'cash', amount: 30_000 }],
    }).expect(200);
    expect(await stock()).toBe(7.5);
  });

  it('keeps a few photos of an order', async () => {
    const { id } = (await order().expect(201)).body as { id: string };
    const image = (last: number) =>
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, last]);
    const send = (
      user: TestUser,
      orgId: string,
      data: Buffer,
      type = 'image/jpeg',
    ) =>
      ctx
        .http()
        .post(`/api/v1/orders/${id}/photos`)
        .set(as(user, orgId))
        .set('Content-Type', type)
        .send(data);
    await send(dan, shopId, image(0)).expect(403);
    await send(bob, otherId, image(0)).expect(404);
    await send(fatou, shopId, Buffer.from('pas une photo')).expect(400);
    for (const last of [1, 2, 2, 3, 4])
      await send(ibrahima, shopId, image(last)).expect(201);
    const full = await send(fatou, shopId, image(5)).expect(409);
    expect(full.body.error.code).toBe('PHOTO_LIMIT');
    const { photos } = (await get(dan, shopId, `/orders/${id}`).expect(200))
      .body as { photos: { id: string }[] };
    expect(photos).toHaveLength(4);
    const path = `/orders/${id}/photos/${photos[0]!.id}`;
    const read = await get(dan, shopId, path).expect(200);
    expect(read.headers['content-type']).toBe('image/jpeg');
    await get(bob, otherId, path).expect(404);
    const remove = (user: TestUser, orgId: string) =>
      ctx.http().delete(`/api/v1${path}`).set(as(user, orgId));
    await remove(bob, otherId).expect(404);
    await remove(dan, shopId).expect(403);
    expect((await remove(fatou, shopId).expect(200)).body.photos).toHaveLength(
      3,
    );
    await get(dan, shopId, path).expect(404);
  });

  it('gives the customer a page of their own, and nothing more', async () => {
    const created = await order({
      note: 'Cliente difficile',
      fitting: { on: day, time: '16:00' },
      deposit: { method: 'cash', amount: 20_000 },
    }).expect(201);
    const { id, trackingToken } = created.body as {
      id: string;
      trackingToken: string;
    };
    expect(trackingToken).toMatch(/^[0-9a-f]{40}$/);
    const page = (token: string) =>
      ctx.http().get(`/api/v1/public/orders/${token}`);
    const seen = await page(trackingToken).expect(200);
    expect(seen.body).toMatchObject({
      shopName: 'Atelier Fatou',
      // « Mme » is not a first name.
      firstName: '',
      state: 'open',
      step: 'measures',
      outfits: [{ label: 'Grand boubou brodé', color: 'blue' }],
      remaining: 25_000,
      fitting: { on: day, time: '16:00' },
    });
    expect(JSON.stringify(seen.body)).not.toMatch(/difficile|Sarr/);
    await page('0'.repeat(40)).expect(404);
    await page('n-importe-quoi').expect(404);
    await post(fatou, shopId, `/orders/${id}/cancel`, {
      reason: 'Tissu abîmé',
      refund: { method: 'cash' },
    }).expect(200);
    const closed = await page(trackingToken).expect(200);
    expect(closed.body).toMatchObject({ state: 'cancelled', remaining: 0 });
    expect(JSON.stringify(closed.body)).not.toContain('abîmé');
  });

  it('shows nothing of a workshop to another shop', async () => {
    const id = (await order().expect(201)).body.id as string;
    await get(bob, shopId, '/measurements').expect(404);
    expect((await get(bob, otherId, '/measurements').expect(200)).body).toEqual(
      [],
    );
    await get(bob, otherId, `/customers/${sarr.id}/measurements`).expect(404);
    await post(bob, otherId, `/customers/${sarr.id}/measurements`, {
      clientOperationId: randomUUID(),
      measures: { waist: 80 },
    }).expect(404);
    await measure(stranger.id, { waist: 80 }).expect(404);
    await post(bob, otherId, `/orders/${id}/step`, { step: 'ready' }).expect(
      404,
    );
    await post(bob, otherId, `/orders/${id}/fitting`, {
      fitting: null,
    }).expect(404);
  });
});
