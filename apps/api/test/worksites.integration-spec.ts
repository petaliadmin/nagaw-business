import { randomUUID } from 'node:crypto';
import type { TestContext, TestUser } from './support/app.js';
import { createTestContext } from './support/app.js';

/** Hardware shops: rates, quotes that become orders, deliveries (ADR-090). */
describe('A hardware shop', () => {
  let ctx: TestContext;
  let modou: TestUser; // owner of the shop
  let bob: TestUser; // owner of another shop
  let awa: TestUser; // seller of the shop
  let dan: TestUser; // reader of the shop
  let shopId: string;
  let otherId: string;
  let gueye: { id: string; wholesale: boolean };
  let blocks: { id: string };
  let cement: { id: string };
  let day: string;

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

  const stockOf = async (id: string) =>
    (await get(modou, `/products/${id}`).expect(200)).body
      .stockQuantity as number;
  const quote = async (body: object = {}) =>
    (
      await post(awa, '/quotes', {
        clientOperationId: randomUUID(),
        customerId: gueye.id,
        subject: 'Mur de clôture, 40 m²',
        lines: [
          {
            productId: blocks.id,
            label: 'Parpaings',
            unit: 'piece',
            quantity: 525,
            unitPrice: 350,
          },
          {
            productId: cement.id,
            label: 'Ciment 50 kg',
            unit: 'sac',
            quantity: 10,
            unitPrice: 4000,
          },
          { label: 'Sable', unit: 'm3', quantity: 1.5, unitPrice: 10_000 },
          {
            label: 'Livraison',
            unit: 'prestation',
            quantity: 1,
            unitPrice: 10_000,
          },
        ],
        ...body,
      }).expect(201)
    ).body as { id: string; subject: string; totals: { total: number } };
  const accept = (id: string, user = awa, body: object = {}) =>
    post(user, `/quotes/${id}/order`, {
      clientOperationId: randomUUID(),
      dueOn: day,
      deliveryAddress: 'Route de Rufisque',
      deliveryLandmark: 'Près du château d’eau',
      ...body,
    });
  const order = async (body?: object) =>
    (await accept((await quote(body)).id).expect(201)).body as {
      id: string;
      number: string;
      total: number;
    };
  const load = (orderId: string, lines: [string, number][], user = awa) =>
    post(user, `/orders/${orderId}/deliveries`, {
      clientOperationId: randomUUID(),
      plannedOn: day,
      lines: lines.map(([key, quantity]) => ({ key, quantity })),
    });

  beforeAll(async () => {
    ctx = await createTestContext();
    [modou, bob, awa, dan] = await Promise.all([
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
    shopId = await createOrg(modou, 'Quincaillerie Modou');
    otherId = await createOrg(bob, 'Globex');
    await ctx.admin.query(
      `insert into app.organization_memberships (organization_id, user_id, role)
       values ($1, $2, 'member'), ($1, $3, 'viewer')`,
      [shopId, awa.id, dan.id],
    );
    await patch(modou, '/organizations/current', {
      trade: 'quincaillerie',
    }).expect(200);
    const product = async (body: object) =>
      (
        await post(modou, '/products', {
          categoryId: null,
          purchasePrice: null,
          taxRateId: null,
          barcode: null,
          lowStockThreshold: null,
          trackStock: true,
          clientOperationId: randomUUID(),
          ...body,
        }).expect(201)
      ).body as { id: string; wholesalePrice: number | null };
    const made = await product({
      name: 'Parpaings',
      unit: 'piece',
      salePrice: 400,
      wholesalePrice: 350,
      initialStock: 600,
    });
    expect(made.wholesalePrice).toBe(350);
    blocks = made;
    cement = await product({
      name: 'Ciment 50 kg',
      unit: 'sac',
      salePrice: 4000,
      initialStock: 100,
    });
    gueye = (
      await post(modou, '/customers', {
        name: 'M. Gueye',
        phone: '77 111 22 33',
        wholesale: true,
        clientOperationId: randomUUID(),
      }).expect(201)
    ).body;
    day = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Dakar',
    }).format(new Date());
  });
  afterAll(() => ctx.close());

  it('keeps two prices, and who has the wholesale one', async () => {
    expect(gueye.wholesale).toBe(true);
    const changed = await patch(modou, `/customers/${gueye.id}`, {
      wholesale: false,
    }).expect(200);
    expect(changed.body.wholesale).toBe(false);
    await patch(modou, `/customers/${gueye.id}`, { wholesale: true });
    const sand = await post(modou, '/products', {
      name: 'Gravier',
      categoryId: null,
      unit: 'm3',
      salePrice: 18_000,
      purchasePrice: null,
      taxRateId: null,
      barcode: null,
      trackStock: true,
      lowStockThreshold: null,
      initialStock: 2.5,
      clientOperationId: randomUUID(),
    }).expect(201);
    expect(sand.body).toMatchObject({ unit: 'm3', stockQuantity: 2.5 });
  });

  it('lets the owner set the rates, one recipe at a time', async () => {
    const before = (await get(dan, '/worksites/settings').expect(200)).body;
    expect(before.recipes.wall.wasteBasisPoints).toBe(500);
    const recipe = {
      wasteBasisPoints: 800,
      materials: [
        {
          label: 'Parpaings',
          productId: blocks.id,
          unit: 'piece',
          per: 'm2',
          quantity: 13,
        },
      ],
    };
    await patch(awa, '/worksites/settings', { kind: 'wall', recipe }).expect(
      403,
    );
    const after = await patch(modou, '/worksites/settings', {
      kind: 'wall',
      recipe,
    }).expect(200);
    expect(after.body.recipes.wall).toEqual(recipe);
    expect(after.body.recipes.roof).toEqual(before.recipes.roof);
    // A product of another shop is not known here.
    await patch(
      bob,
      '/worksites/settings',
      { kind: 'wall', recipe },
      otherId,
    ).expect(400);
  });

  it('turns a quote into one order, with the total of the quote', async () => {
    const made = await quote({ discount: 748 });
    expect(made.subject).toBe('Mur de clôture, 40 m²');
    expect(made.totals.total).toBe(248_002);
    await accept(made.id, dan).expect(403);
    await accept(made.id, awa, { dueOn: '2020-01-01' }).expect(400);
    const first = await accept(made.id).expect(201);
    expect(first.body).toMatchObject({
      total: 248_002,
      worksiteStep: 'accepted',
      fulfilment: 'delivery',
      quote: { id: made.id, subject: 'Mur de clôture, 40 m²' },
      deliveries: [],
    });
    expect(
      first.body.lines.reduce(
        (sum: number, line: { lineTotal: number }) => sum + line.lineTotal,
        0,
      ),
    ).toBe(248_002);
    // Touched twice.
    const again = await accept(made.id).expect(200);
    expect(again.body.id).toBe(first.body.id);
    const read = await get(awa, `/quotes/${made.id}`).expect(200);
    expect(read.body).toMatchObject({
      status: 'accepted',
      order: { id: first.body.id },
    });
    // The same money is not counted twice.
    const invoice = await post(modou, `/quotes/${made.id}/invoice`, {
      clientOperationId: randomUUID(),
    }).expect(409);
    expect(invoice.body.error.code).toBe('QUOTE_ORDERED');
  });

  it('does not order a quote refused, or already invoiced', async () => {
    const refused = await quote();
    await post(awa, `/quotes/${refused.id}/status`, { status: 'refused' });
    await accept(refused.id).expect(409);
    const invoiced = await quote();
    await post(awa, `/quotes/${invoiced.id}/status`, { status: 'accepted' });
    await post(modou, `/quotes/${invoiced.id}/invoice`, {
      clientOperationId: randomUUID(),
    }).expect(201);
    const answer = await accept(invoiced.id).expect(409);
    expect(answer.body.error.code).toBe('QUOTE_ALREADY_INVOICED');
  });

  it('lowers the stock with what is delivered, once in all', async () => {
    const [blocksBefore, cementBefore] = [
      await stockOf(blocks.id),
      await stockOf(cement.id),
    ];
    const made = await order();
    const first = await load(made.id, [
      [blocks.id, 300],
      [cement.id, 10],
    ]).expect(201);
    expect(first.body).toMatchObject({ number: 1, status: 'planned' });
    expect(await stockOf(blocks.id)).toBe(blocksBefore);
    // 225 are left: not 300 again, nor half a block.
    await load(made.id, [[blocks.id, 300]]).expect(400);
    await load(made.id, [[blocks.id, 1.5]]).expect(400);
    await load(made.id, [['libre:Livraison', 1]]).expect(400);

    const signature = [[10, 20, 30, 40]];
    const done = await post(awa, `/deliveries/${first.body.id}/done`, {
      receiverName: 'M. Gueye',
      signature,
    }).expect(200);
    expect(done.body).toMatchObject({
      status: 'delivered',
      receiverName: 'M. Gueye',
      signature,
    });
    // Sent twice by a weak network: taken once.
    await post(awa, `/deliveries/${first.body.id}/done`, {}).expect(200);
    expect(await stockOf(blocks.id)).toBe(blocksBefore - 300);
    expect(await stockOf(cement.id)).toBe(cementBefore - 10);

    // Not paid before the end.
    const pay = {
      payments: [{ method: 'cash', amount: made.total }],
    };
    const early = await post(awa, `/orders/${made.id}/deliver`, pay).expect(
      409,
    );
    expect(early.body.error.code).toBe('NOT_ALL_DELIVERED');
    // Nor cancelled over goods already there.
    await post(modou, `/orders/${made.id}/cancel`, { reason: 'Erreur' }).expect(
      409,
    );

    const second = await load(made.id, [
      [blocks.id, 225],
      ['libre:Sable', 1.5],
    ]).expect(201);
    expect(second.body.count).toBe(2);
    await post(awa, `/deliveries/${second.body.id}/done`, {}).expect(200);
    const ready = await get(awa, `/orders/${made.id}`).expect(200);
    expect(ready.body.worksiteStep).toBe('delivered');

    const paid = await post(awa, `/orders/${made.id}/deliver`, pay).expect(200);
    expect(paid.body.worksiteStep).toBe('paid');
    expect(await stockOf(blocks.id)).toBe(blocksBefore - 525);
    expect(await stockOf(cement.id)).toBe(cementBefore - 10);
    const sale = await get(modou, `/sales/${paid.body.saleId}`).expect(200);
    expect(sale.body.stockReview).toBe(false);
    expect(
      sale.body.lines.map((line: { label: string }) => line.label),
    ).toContain('Sable, 1,5 m³');
    // The sale cancelled, everything comes back.
    await post(modou, `/sales/${paid.body.saleId}/cancel`, {
      reason: 'Erreur',
    }).expect(200);
    expect(await stockOf(blocks.id)).toBe(blocksBefore);
    expect(await stockOf(cement.id)).toBe(cementBefore);
  });

  it('takes a delivery back, only for the managers', async () => {
    const before = await stockOf(blocks.id);
    const made = await order();
    const loaded = await load(made.id, [[blocks.id, 100]]).expect(201);
    const changed = await patch(awa, `/deliveries/${loaded.body.id}`, {
      plannedOn: day,
      lines: [{ key: blocks.id, quantity: 120 }],
      note: 'Avant midi',
    }).expect(200);
    expect(changed.body).toMatchObject({ note: 'Avant midi' });
    await post(awa, `/deliveries/${loaded.body.id}/done`, {}).expect(200);
    expect(await stockOf(blocks.id)).toBe(before - 120);
    await patch(awa, `/deliveries/${loaded.body.id}`, {
      plannedOn: day,
      lines: [{ key: blocks.id, quantity: 1 }],
    }).expect(409);
    await post(awa, `/deliveries/${loaded.body.id}/cancel`).expect(403);
    await post(modou, `/deliveries/${loaded.body.id}/cancel`).expect(200);
    expect(await stockOf(blocks.id)).toBe(before);
    // Everything is back: the order may be cancelled, and nothing moves.
    await post(modou, `/orders/${made.id}/cancel`, {
      reason: 'Chantier arrêté',
    }).expect(200);
    expect(await stockOf(blocks.id)).toBe(before);
  });

  it('stops at what was delivered, never under what is paid', async () => {
    const made = await order();
    await post(modou, `/orders/${made.id}/stop`).expect(409);
    const loaded = await load(made.id, [[blocks.id, 100]]).expect(201);
    await post(awa, `/deliveries/${loaded.body.id}/done`, {}).expect(200);
    await load(made.id, [[cement.id, 10]]).expect(201);
    // 100 blocks and the delivery: 45 000 F.
    const deposit = (amount: number) =>
      post(awa, `/orders/${made.id}/payments`, {
        clientOperationId: randomUUID(),
        method: 'cash',
        amount,
      });
    await deposit(45_000).expect(201);
    await post(awa, `/orders/${made.id}/stop`).expect(403);
    const stopped = await post(modou, `/orders/${made.id}/stop`).expect(200);
    expect(stopped.body).toMatchObject({
      total: 45_000,
      remaining: 0,
      worksiteStep: 'delivered',
    });
    expect(
      stopped.body.deliveries.map((d: { status: string }) => d.status),
    ).toEqual(['delivered', 'cancelled']);
    await post(awa, `/orders/${made.id}/deliver`, {}).expect(200);

    const other = await order();
    const truck = await load(other.id, [[blocks.id, 1]]).expect(201);
    await post(awa, `/deliveries/${truck.body.id}/done`, {}).expect(200);
    await post(awa, `/orders/${other.id}/payments`, {
      clientOperationId: randomUUID(),
      method: 'cash',
      amount: 100_000,
    }).expect(201);
    const refused = await post(modou, `/orders/${other.id}/stop`).expect(409);
    expect(refused.body.error.code).toBe('PAID_MORE');
  });

  it('shows what leaves, and what nobody planned', async () => {
    const made = await order();
    const board = async () =>
      (await get(dan, '/deliveries').expect(200)).body as {
        planned: { order: { id: string; subject: string }; late: boolean }[];
        toPlan: { order: { id: string }; left: number }[];
        recent: unknown[];
      };
    expect(
      (await board()).toPlan.find((row) => row.order.id === made.id)?.left,
    ).toBe(3);
    await load(made.id, [
      [blocks.id, 525],
      [cement.id, 10],
      ['libre:Sable', 1.5],
    ]).expect(201);
    const after = await board();
    expect(after.toPlan.some((row) => row.order.id === made.id)).toBe(false);
    expect(after.planned.find((row) => row.order.id === made.id)).toMatchObject(
      { late: false, order: { subject: 'Mur de clôture, 40 m²' } },
    );
    expect(after.recent.length).toBeGreaterThan(0);
  });

  it('never opens to another shop', async () => {
    const made = await quote();
    await accept(made.id, bob).expect(404);
    const elsewhere = (path: string, body: object = {}) =>
      post(bob, path, body, otherId);
    await elsewhere(`/quotes/${made.id}/order`, {
      clientOperationId: randomUUID(),
      dueOn: day,
      deliveryAddress: '',
    }).expect(404);
    const mine = (await accept(made.id).expect(201)).body;
    const truck = (await load(mine.id, [[blocks.id, 1]]).expect(201)).body;
    await get(bob, `/deliveries/${truck.id}`, otherId).expect(404);
    await elsewhere(`/deliveries/${truck.id}/done`).expect(404);
    await elsewhere(`/deliveries/${truck.id}/cancel`).expect(404);
    await elsewhere(`/orders/${mine.id}/stop`).expect(404);
    await elsewhere(`/orders/${mine.id}/deliveries`, {
      clientOperationId: randomUUID(),
      plannedOn: day,
      lines: [{ key: blocks.id, quantity: 1 }],
    }).expect(404);
    await patch(
      bob,
      `/deliveries/${truck.id}`,
      { plannedOn: day, lines: [{ key: blocks.id, quantity: 1 }] },
      otherId,
    ).expect(404);
    const board = await get(bob, '/deliveries', otherId).expect(200);
    expect(board.body).toEqual({ planned: [], toPlan: [], recent: [] });
  });
});
