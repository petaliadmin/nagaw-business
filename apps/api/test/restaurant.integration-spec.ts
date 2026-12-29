import { randomUUID } from 'node:crypto';
import type { DishDto, FloorDto, OrderDto } from '@nagaw/shared';
import type { TestContext, TestUser } from './support/app.js';
import { createTestContext } from './support/app.js';

/** A restaurant: the room, the kitchen, the card, the bill (ADR-092). */
describe('A restaurant', () => {
  let ctx: TestContext;
  let owner: TestUser;
  let bob: TestUser; // owner of another shop
  let awa: TestUser; // waitress
  let dan: TestUser; // reader
  let shopId: string;
  let otherId: string;
  let rice: string;
  let fish: string;
  let thieb: string;
  let yassa: string;
  let bissap: string;
  let customerId: string;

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

  const floor = async () =>
    (await get(awa, '/restaurant/floor').expect(200)).body as FloorDto;
  const tables = async () => (await floor()).tables;
  const freeTable = async () =>
    (await tables()).find((table) => table.meal === null)!.id;
  const stockOf = async (id: string) =>
    (await get(owner, `/products/${id}`).expect(200)).body
      .stockQuantity as number;
  const dish = async (id: string) =>
    ((await get(awa, '/restaurant/menu').expect(200)).body as DishDto[]).find(
      (d) => d.productId === id,
    )!;
  const send = (body: object = {}, user = awa, orgId?: string) =>
    call(
      'post',
      user,
      '/restaurant/meals',
      {
        clientOperationId: randomUUID(),
        service: 'table',
        guests: 4,
        lines: [{ productId: thieb, quantity: 2 }],
        ...body,
      },
      orgId,
    );
  const seated = async (body: object = {}) =>
    (await send({ tableId: await freeTable(), ...body }).expect(201))
      .body as OrderDto;
  const step = (ticket: string, to: string, user = awa) =>
    call('post', user, `/restaurant/tickets/${ticket}/step`, { step: to });
  const pay = (id: string, amount: number, user = awa) =>
    call('post', user, `/orders/${id}/deliver`, {
      payments: [{ method: 'cash', provider: null, reference: null, amount }],
      cashReceived: amount,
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
    shopId = await createOrg(owner, 'Le Teranga');
    otherId = await createOrg(bob, 'Globex');
    await ctx.admin.query(
      `insert into app.organization_memberships (organization_id, user_id, role)
       values ($1, $2, 'member'), ($1, $3, 'viewer')`,
      [shopId, awa.id, dan.id],
    );
    await call('patch', owner, '/organizations/current', {
      trade: 'restaurant',
    }).expect(200);
    const product = async (body: object) =>
      (
        await call('post', owner, '/products', {
          categoryId: null,
          purchasePrice: null,
          taxRateId: null,
          barcode: null,
          lowStockThreshold: null,
          trackStock: false,
          unit: 'piece',
          clientOperationId: randomUUID(),
          ...body,
        }).expect(201)
      ).body.id as string;
    rice = await product({
      name: 'Riz brisé',
      unit: 'kg',
      salePrice: 600,
      purchasePrice: 500,
      trackStock: true,
      initialStock: 10,
      lowStockThreshold: 4,
    });
    fish = await product({
      name: 'Poisson',
      unit: 'kg',
      salePrice: 5_000,
      purchasePrice: 3_000,
    });
    thieb = await product({ name: 'Thiéboudienne', salePrice: 2_500 });
    yassa = await product({ name: 'Yassa poulet', salePrice: 3_000 });
    bissap = await product({ name: 'Bissap', salePrice: 500 });
    customerId = (
      await call('post', owner, '/customers', {
        name: 'Mme Sarr',
        phone: '771234567',
        clientOperationId: randomUUID(),
      }).expect(201)
    ).body.id as string;
    for (const id of [thieb, yassa, bissap])
      await call('put', owner, `/restaurant/dishes/${id}`, {
        onMenu: true,
        spicy: id !== bissap,
      }).expect(200);
    await call('put', owner, `/restaurant/dishes/${thieb}`, {
      minutes: 35,
      sides: ['Riz blanc', 'Riz rouge'],
      recipe: [
        { productId: rice, quantity: 0.2 },
        { productId: fish, quantity: 0.25 },
      ],
    }).expect(200);
    await call('post', owner, '/restaurant/tables', {
      count: 12,
      seats: 4,
    }).expect(201);
  });
  afterAll(() => ctx.close());

  it('numbers its tables, renames and removes them', async () => {
    const before = await tables();
    expect(before.map((t) => t.name)).toEqual(
      Array.from({ length: 12 }, (_, i) => String(i + 1)),
    );
    const last = before.at(-1)!.id;
    await call('patch', owner, `/restaurant/tables/${last}`, {
      name: 'Terrasse',
      seats: 8,
      shape: 'round',
    }).expect(200);
    const taken = await call('patch', owner, `/restaurant/tables/${last}`, {
      name: '3',
    }).expect(409);
    expect(taken.body.error.code).toBe('NAME_TAKEN');
    await call('post', owner, '/restaurant/tables', {
      count: 1,
      seats: 2,
    }).expect(201);
    const added = (await tables()).at(-1)!;
    expect(added.name).toBe('12');
    await call('patch', owner, `/restaurant/tables/${added.id}`, {
      archived: true,
    }).expect(200);
    expect(await tables()).toHaveLength(12);
  });

  it('serves a table, from the order to the bill', async () => {
    const tableId = await freeTable();
    const body = {
      clientOperationId: randomUUID(),
      tableId,
      lines: [
        { productId: thieb, quantity: 2, side: 'Riz blanc' },
        { productId: yassa, quantity: 1, spice: 'none' },
        { productId: bissap, quantity: 3 },
      ],
    };
    const order = (await send(body).expect(201)).body as OrderDto;
    expect(order).toMatchObject({
      status: 'in_preparation',
      customer: null,
      total: 9_500,
      meal: { name: 'Table 1', guests: 4, service: 'table' },
    });
    // The longest dish decides.
    const [ticket] = order.meal!.tickets;
    expect(ticket).toMatchObject({ step: 'cooking', minutes: 35 });
    expect(ticket!.lines[1]).toMatchObject({
      label: 'Yassa poulet',
      spice: 'none',
    });
    // Sent twice: the same meal.
    const again = await send(body).expect(200);
    expect(again.body.id).toBe(order.id);

    const kitchen = await get(awa, '/restaurant/kitchen').expect(200);
    expect(kitchen.body.cooking).toEqual([
      expect.objectContaining({ id: ticket!.id, name: 'Table 1' }),
    ]);

    await step(ticket!.id, 'ready').expect(200);
    expect((await tables())[0]!.meal!.state).toBe('ready');
    await step(ticket!.id, 'served').expect(200);

    // One more dish: the same line on the bill, another ticket.
    const round = {
      clientOperationId: randomUUID(),
      lines: [{ productId: thieb, quantity: 1 }],
    };
    const path = `/restaurant/meals/${order.id}/rounds`;
    const more = await call('post', awa, path, round).expect(201);
    expect(more.body).toMatchObject({
      total: 12_000,
      status: 'in_preparation',
    });
    expect((await call('post', awa, path, round).expect(200)).body.total).toBe(
      12_000,
    );
    expect(more.body.lines[0]).toMatchObject({
      label: 'Thiéboudienne',
      quantity: 3,
      lineTotal: 7_500,
    });
    const second = more.body.meal.tickets[1].id as string;
    await step(second, 'ready').expect(200);

    await call('patch', awa, `/restaurant/meals/${order.id}`, {
      billAsked: true,
    }).expect(200);
    await step(second, 'served').expect(200);
    expect((await tables())[0]!.meal).toMatchObject({
      state: 'bill',
      total: 12_000,
    });

    // Shared: two pay their part, the last one closes the table.
    const rice0 = await stockOf(rice);
    for (const amount of [4_000, 4_000])
      await call('post', awa, `/orders/${order.id}/payments`, {
        clientOperationId: randomUUID(),
        method: 'cash',
        provider: null,
        reference: null,
        amount,
      }).expect(201);
    const paid = (await pay(order.id, 4_000).expect(200)).body as OrderDto;
    expect(paid).toMatchObject({ status: 'delivered', paid: 8_000 });
    expect((await tables())[0]!.meal).toBeNull();

    // The rice of three plates left; it comes back with a cancelled sale.
    expect(await stockOf(rice)).toBeCloseTo(rice0 - 0.6, 3);
    const { rows } = await ctx.admin.query(
      `select unit_cost from app.sale_lines where sale_id = $1 and product_id = $2`,
      [paid.saleId, thieb],
    );
    expect(Number(rows[0].unit_cost)).toBe(850);
    await call('post', owner, `/sales/${paid.saleId}/cancel`, {
      reason: 'Erreur',
    }).expect(200);
    expect(await stockOf(rice)).toBeCloseTo(rice0, 3);
  });

  it('gives a table to one waiter only', async () => {
    const tableId = await freeTable();
    const answers = await Promise.all([send({ tableId }), send({ tableId })]);
    expect(answers.map((a) => a.status).sort()).toEqual([201, 409]);
    const refused = answers.find((a) => a.status === 409)!;
    expect(refused.body.error.code).toBe('TABLE_TAKEN');
    const kept = answers.find((a) => a.status === 201)!.body as OrderDto;

    const busy = await call('patch', owner, `/restaurant/tables/${tableId}`, {
      archived: true,
    }).expect(409);
    expect(busy.body.error.code).toBe('TABLE_TAKEN');

    // They move, and one more comes.
    const other = await freeTable();
    const moved = await call('patch', awa, `/restaurant/meals/${kept.id}`, {
      tableId: other,
      guests: 5,
    }).expect(200);
    expect(moved.body.meal).toMatchObject({ table: { id: other }, guests: 5 });
    const next = await seated({ tableId });
    await call('patch', awa, `/restaurant/meals/${next.id}`, {
      tableId: other,
    }).expect(409);

    // Cancelled: the table is free, the kitchen forgets.
    for (const id of [kept.id, next.id])
      await call('post', owner, `/orders/${id}/cancel`, {
        reason: 'Partis',
      }).expect(200);
    const after = await floor();
    expect(after.tables.every((t) => t.meal === null)).toBe(true);
    expect(after.kitchen).toEqual({ cooking: 0, ready: 0 });
  });

  it('does not sell the last plate twice', async () => {
    const before = await dish(thieb);
    const today = (portions: number | null, finished = false) =>
      call('put', awa, `/restaurant/dishes/${thieb}/today`, {
        portions,
        finished,
      });
    await today(before.sentToday + 3).expect(200);
    expect((await dish(thieb)).left).toBe(3);
    const takeaway = { service: 'takeaway', guests: null };
    const answers = await Promise.all([send(takeaway), send(takeaway)]);
    expect(answers.map((a) => a.status).sort()).toEqual([201, 409]);
    const refused = answers.find((a) => a.status === 409)!;
    expect(refused.body.error).toMatchObject({
      code: 'DISH_FINISHED',
      message: 'Il ne reste que 1 part de « Thiéboudienne ».',
    });
    await today(null, true).expect(200);
    const finished = await send(takeaway).expect(409);
    expect(finished.body.error.message).toContain('est fini');
    // Off the card: no longer sent at all.
    await call('put', owner, `/restaurant/dishes/${bissap}`, {
      onMenu: false,
    }).expect(200);
    await send({
      ...takeaway,
      lines: [{ productId: bissap, quantity: 1 }],
    }).expect(400);
    await call('put', owner, `/restaurant/dishes/${bissap}`, {
      onMenu: true,
    }).expect(200);
    await today(null).expect(200);
    const order = answers.find((a) => a.status === 201)!.body as OrderDto;
    expect(order.meal!.name).toMatch(/^À emporter \d+$/);

    // Paid first, cooked after: the kitchen still has it.
    await pay(order.id, 5_000).expect(200);
    const kitchen = await get(awa, '/restaurant/kitchen').expect(200);
    expect(kitchen.body.cooking).toHaveLength(1);
    const ticket = order.meal!.tickets[0]!.id;
    await step(ticket, 'ready').expect(200);
    const served = await step(ticket, 'served').expect(200);
    expect(served.body.status).toBe('delivered');
    expect((await floor()).kitchen).toEqual({ cooking: 0, ready: 0 });
  });

  it('takes a dish off, and asks a manager once it is cooked', async () => {
    const order = await seated({
      lines: [
        { productId: thieb, quantity: 1 },
        { productId: yassa, quantity: 1 },
      ],
    });
    const ticket = order.meal!.tickets[0]!.id;
    const remove = (line: number, user = awa) =>
      call('post', user, `/restaurant/tickets/${ticket}/remove-line`, { line });
    const less = await remove(1).expect(200);
    expect(less.body.total).toBe(2_500);
    expect(less.body.meal.tickets[0].lines[1].removed).toBe(true);
    // Twice: nothing more.
    expect((await remove(1).expect(200)).body.total).toBe(2_500);
    expect((await remove(0).expect(409)).body.error.code).toBe('LAST_LINE');

    const more = await call(
      'post',
      awa,
      `/restaurant/meals/${order.id}/rounds`,
      {
        clientOperationId: randomUUID(),
        lines: [{ productId: bissap, quantity: 2 }],
      },
    ).expect(201);
    await step(ticket, 'ready').expect(200);
    expect((await remove(0).expect(403)).body.error.code).toBe('DISH_COOKED');
    // Already paid in part: the bill cannot go under.
    await call('post', awa, `/orders/${order.id}/payments`, {
      clientOperationId: randomUUID(),
      method: 'cash',
      provider: null,
      reference: null,
      amount: 2_000,
    }).expect(201);
    expect((await remove(0, owner).expect(409)).body.error.code).toBe(
      'ALREADY_PAID',
    );
    // The common screens do not change a meal behind the kitchen.
    for (const [path, body] of [
      ['lines', { lines: [{ productId: yassa, quantity: 1 }] }],
      ['status', { status: 'received' }],
    ] as const)
      expect(
        (await call('post', awa, `/orders/${order.id}/${path}`, body)).body
          .error.code,
      ).toBe('MEAL_BY_KITCHEN');
    expect(more.body.meal.tickets).toHaveLength(2);
    await pay(order.id, 1_500).expect(200);
  });

  it('delivers to a customer', async () => {
    const delivery = {
      service: 'delivery',
      guests: null,
      customerId,
      deliveryAddress: 'Ouakam, près de la mosquée',
      deliveryPhone: '771234567',
      deliveryFee: 1_000,
    };
    await send({ ...delivery, customerId: null }).expect(400);
    await send({ ...delivery, customerId: randomUUID() }).expect(400);
    const order = (await send(delivery).expect(201)).body as OrderDto;
    expect(order).toMatchObject({ total: 6_000, fulfilment: 'delivery' });
    const { away } = await floor();
    expect(away).toEqual([
      expect.objectContaining({ orderId: order.id, customerName: 'Mme Sarr' }),
    ]);
    await call('post', awa, `/orders/${order.id}/status`, {
      status: 'out_for_delivery',
    }).expect(200);
    await pay(order.id, 6_000).expect(200);
    const listed = await get(awa, '/orders?state=closed').expect(200);
    expect(
      (listed.body as OrderDto[]).find((o) => o.id === order.id)!.meal!.name,
    ).toBe(order.meal!.name);
  });

  it('knows what a plate costs, and what to buy again', async () => {
    expect(await dish(thieb)).toMatchObject({ cost: 850, writtenCost: 850 });
    const product = (await get(owner, `/products/${fish}`).expect(200)).body;
    await call('patch', owner, `/products/${fish}`, {
      purchasePrice: 3_800,
      version: product.version,
    }).expect(200);
    expect(await dish(thieb)).toMatchObject({ cost: 1_050, writtenCost: 850 });
    expect((await floor()).toBuy).toEqual([]);
    const stock = await stockOf(rice);
    const count = Math.round((stock - 2.4) / 0.2);
    const order = await seated({
      lines: [{ productId: thieb, quantity: count }],
    });
    await pay(order.id, count * 2_500).expect(200);
    const { toBuy } = await floor();
    expect(toBuy).toEqual([
      expect.objectContaining({ productId: rice, name: 'Riz brisé' }),
    ]);
    expect([11, 12]).toContain(toBuy[0]!.plates);
    await call('put', owner, `/restaurant/dishes/${thieb}`, {
      recipe: [{ productId: thieb, quantity: 1 }],
    }).expect(400);
  });

  it('keeps the settings and the card for the managers', async () => {
    await call('put', owner, '/restaurant/settings', {
      dishMinutes: 15,
      warnMinutes: 3,
    }).expect(200);
    expect((await floor()).settings).toEqual({
      dishMinutes: 15,
      warnMinutes: 3,
    });
    const order = await seated({ lines: [{ productId: yassa, quantity: 1 }] });
    expect(order.meal!.tickets[0]!.minutes).toBe(15);
    await call('put', awa, '/restaurant/settings', {
      dishMinutes: 1,
      warnMinutes: 1,
    }).expect(403);
    await call('post', awa, '/restaurant/tables', {
      count: 1,
      seats: 2,
    }).expect(403);
    await call('put', awa, `/restaurant/dishes/${yassa}`, {
      onMenu: false,
    }).expect(403);
    // The reader looks, and changes nothing.
    await get(dan, '/restaurant/floor').expect(200);
    await send({ tableId: await freeTable() }, dan).expect(403);
    await step(order.meal!.tickets[0]!.id, 'ready', dan).expect(403);
    await pay(order.id, 3_000).expect(200);
  });

  it('never crosses shops', async () => {
    const order = await seated();
    const ticket = order.meal!.tickets[0]!.id;
    const tableId = order.meal!.table!.id;
    const strangers: ['get' | 'post' | 'put' | 'patch', string, object?][] = [
      ['patch', `/restaurant/tables/${tableId}`, { seats: 2 }],
      ['patch', `/restaurant/meals/${order.id}`, { guests: 2 }],
      [
        'post',
        `/restaurant/meals/${order.id}/rounds`,
        {
          clientOperationId: randomUUID(),
          lines: [{ productId: thieb, quantity: 1 }],
        },
      ],
      ['post', `/restaurant/tickets/${ticket}/step`, { step: 'ready' }],
      ['post', `/restaurant/tickets/${ticket}/remove-line`, { line: 0 }],
      ['put', `/restaurant/dishes/${thieb}`, { spicy: false }],
      [
        'put',
        `/restaurant/dishes/${thieb}/today`,
        { portions: null, finished: true },
      ],
    ];
    for (const [verb, path, body] of strangers) {
      // From his own shop, the identifiers of another are unknown.
      const own = await call(verb as 'post', bob, path, body, otherId);
      expect([path, own.status]).toEqual([path, 404]);
      // And he does not enter this one.
      const inside = await call(verb as 'post', bob, path, body);
      expect([path, inside.status]).toEqual([path, 404]);
    }
    for (const path of ['floor', 'kitchen', 'menu']) {
      await get(bob, `/restaurant/${path}`).expect(404);
      const mine = await get(bob, `/restaurant/${path}`, otherId).expect(200);
      expect(JSON.stringify(mine.body)).not.toContain('Thiéboudienne');
    }
    for (const [verb, path, body] of [
      ['put', '/restaurant/settings', { dishMinutes: 1, warnMinutes: 1 }],
      ['post', '/restaurant/tables', { count: 1, seats: 1 }],
      [
        'post',
        '/restaurant/meals',
        {
          clientOperationId: randomUUID(),
          service: 'takeaway',
          lines: [{ productId: thieb, quantity: 1 }],
        },
      ],
    ] as const)
      await call(verb, bob, path, body).expect(404);

    // Not a restaurant: no meal; once one, still not with our table.
    const refused = await send({ tableId }, bob, otherId).expect(403);
    expect(refused.body.error.code).toBe('TRADE_NOT_ALLOWED');
    await call(
      'patch',
      bob,
      '/organizations/current',
      { trade: 'restaurant' },
      otherId,
    ).expect(200);
    await send({ tableId }, bob, otherId).expect(400);
    await send({ service: 'takeaway', guests: null }, bob, otherId).expect(400);
    await pay(order.id, 5_000).expect(200);
  });
});
