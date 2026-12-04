import { randomUUID } from 'node:crypto';
import type { TestContext, TestUser } from './support/app.js';
import { createTestContext } from './support/app.js';

/**
 * Invoices paid in the figures (ADR-080): in the revenue on the day of each
 * payment, never twice for the invoice of a sale, never in another shop.
 */
describe('Invoices paid in the statistics', () => {
  let ctx: TestContext;
  let alice: TestUser;
  let bob: TestUser;
  let shopId: string;
  let otherId: string;
  let day: string;
  let yesterday: string;

  const as = (user: TestUser, orgId: string) => ({
    Authorization: `Bearer ${user.token}`,
    'X-Organization-Id': orgId,
  });
  const get = (user: TestUser, orgId: string, path: string) =>
    ctx.http().get(`/api/v1${path}`).set(as(user, orgId));
  const post = (user: TestUser, orgId: string, path: string, body: object) =>
    ctx.http().post(`/api/v1${path}`).set(as(user, orgId)).send(body);
  const summary = async (user: TestUser, orgId: string, from: string) =>
    (
      await get(user, orgId, `/stats/summary?from=${from}&to=${day}`).expect(
        200,
      )
    ).body;

  beforeAll(async () => {
    ctx = await createTestContext();
    [alice, bob] = await Promise.all([ctx.createUser(), ctx.createUser()]);
    const shop = async (user: TestUser, name: string) =>
      (
        await ctx
          .http()
          .post('/api/v1/organizations')
          .set({ Authorization: `Bearer ${user.token}` })
          .send({ name, timezone: 'Africa/Dakar' })
          .expect(201)
      ).body.id as string;
    shopId = await shop(alice, 'Pétalia');
    otherId = await shop(bob, 'Autre');
    day = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Dakar',
    }).format(new Date());
    const d = new Date(`${day}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    yesterday = d.toISOString().slice(0, 10);

    const soap = (
      await post(alice, shopId, '/products', {
        name: 'Savon',
        unit: 'piece',
        salePrice: 1000,
        categoryId: null,
        purchasePrice: null,
        taxRateId: null,
        barcode: null,
        lowStockThreshold: null,
        trackStock: false,
        clientOperationId: randomUUID(),
      }).expect(201)
    ).body;
    const customer = (
      await post(alice, shopId, '/customers', {
        name: 'Fatou',
        clientOperationId: randomUUID(),
      }).expect(201)
    ).body;

    // A sale of the caisse: 2 000 F.
    const sale = (
      await post(alice, shopId, '/sales', {
        clientOperationId: randomUUID(),
        customerId: customer.id,
        lines: [{ productId: soap.id, quantity: 2 }],
        payments: [{ method: 'cash', amount: 2000 }],
        expectedTotal: 2000,
      }).expect(201)
    ).body;
    // Its invoice: its payment is the sale's, copied (from_sale).
    const ofSale = (
      await post(alice, shopId, `/invoices/from-sale/${sale.id}`, {
        customerId: customer.id,
        clientOperationId: randomUUID(),
      }).expect(201)
    ).body;
    await post(alice, shopId, `/invoices/${ofSale.id}/issue`, {}).expect(200);

    // An invoice of a free line (a service), 60 000 F paid by Wave in two
    // parts: yesterday and today.
    const invoice = (
      await post(alice, shopId, '/invoices', {
        customerId: customer.id,
        lines: [
          { label: 'Décoration', unit: 'piece', quantity: 1, unitPrice: 60000 },
        ],
        clientOperationId: randomUUID(),
      }).expect(201)
    ).body;
    await post(alice, shopId, `/invoices/${invoice.id}/issue`, {}).expect(200);
    for (const [paidOn, amount] of [
      [yesterday, 20000],
      [day, 40000],
    ] as const)
      await post(alice, shopId, `/invoices/${invoice.id}/payments`, {
        method: 'mobile_money',
        provider: 'wave',
        amount,
        paidOn,
        clientOperationId: randomUUID(),
      }).expect(201);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('counts the invoices paid in the revenue, on the day of each payment', async () => {
    const today = await summary(alice, shopId, day);
    expect(today).toMatchObject({
      salesCount: 1,
      salesRevenue: 2000,
      revenue: 42000,
      invoices: { count: 1, amount: 40000 },
      // The basket is the sales'.
      averageBasket: 2000,
      // The free line is a service (ADR-046).
      byKind: { product: 2000, service: 40000 },
    });
    // The sales by method stay the caisse's.
    expect(today.byMethod.cash).toBe(2000);
    expect(today.byMethod.mobile_money).toBe(0);
    expect(today.days).toEqual([{ day, revenue: 42000, count: 1 }]);

    const both = await summary(alice, shopId, yesterday);
    expect(both).toMatchObject({
      revenue: 62000,
      invoices: { count: 1, amount: 60000 },
    });
    expect(both.days).toEqual([
      { day: yesterday, revenue: 20000, count: 0 },
      { day, revenue: 42000, count: 1 },
    ]);
  });

  it('counts them on the home of every shop too', async () => {
    const shops = (
      await ctx
        .http()
        .get(`/api/v1/stats/shops?from=${yesterday}&to=${day}`)
        .set({ Authorization: `Bearer ${alice.token}` })
        .expect(200)
    ).body as {
      organizationId: string;
      today: { revenue: number; count: number };
      period: { revenue: number; count: number };
    }[];
    expect(shops.find((s) => s.organizationId === shopId)).toMatchObject({
      today: { revenue: 42000, count: 1 },
      period: { revenue: 62000, count: 1 },
    });
  });

  it('shows nothing of it to another shop', async () => {
    expect(await summary(bob, otherId, yesterday)).toMatchObject({
      revenue: 0,
      invoices: { count: 0, amount: 0 },
    });
    await get(bob, shopId, `/stats/summary?from=${yesterday}&to=${day}`).expect(
      404,
    );
  });
});
