import { randomUUID } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import type { TestContext, TestUser } from './support/app.js';
import { createTestContext } from './support/app.js';

/**
 * The text drawn in a PDF made by pdf-lib: its content streams are
 * compressed, and the standard fonts write each text as hexadecimal
 * WinAnsi bytes (`<…> Tj`).
 */
function pdfTextOf(pdf: Buffer): string {
  const raw = pdf.toString('latin1');
  const texts: string[] = [];
  // Content streams are deflated; object streams too, with no text drawn.
  // pdf-lib ends them with \n alone: a last byte equal to \r is data.
  for (const match of raw.matchAll(
    /\/FlateDecode[^>]*>>\s*stream\r?\n([\s\S]*?)\nendstream/g,
  )) {
    const content = inflateSync(Buffer.from(match[1]!, 'latin1')).toString(
      'latin1',
    );
    for (const text of content.matchAll(/<([0-9A-Fa-f]*)>\s*Tj/g))
      texts.push(Buffer.from(text[1]!, 'hex').toString('latin1'));
  }
  return texts.join('\n');
}

/**
 * Sales of a month and the monthly sales report (ADR-082): the month in
 * the shop's time zone, the report only for those who read the figures,
 * never anything of another shop.
 */
describe('Sales of a month and their report', () => {
  let ctx: TestContext;
  let alice: TestUser; // owner of Pétalia
  let bob: TestUser; // owner of another shop
  let carol: TestUser; // seller of Pétalia
  let shopId: string;
  let otherId: string;
  let month: string;

  const as = (user: TestUser, orgId: string) => ({
    Authorization: `Bearer ${user.token}`,
    'X-Organization-Id': orgId,
  });
  const get = (user: TestUser, orgId: string, path: string) =>
    ctx.http().get(`/api/v1${path}`).set(as(user, orgId));
  const post = (user: TestUser, orgId: string, path: string, body: object) =>
    ctx.http().post(`/api/v1${path}`).set(as(user, orgId)).send(body);
  const report = (user: TestUser, orgId: string, m: string) =>
    get(user, orgId, `/stats/report/pdf?month=${m}`)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });

  const product = async (user: TestUser, orgId: string, name: string) =>
    (
      await post(user, orgId, '/products', {
        name,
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
    ).body as { id: string };
  const sell = (
    user: TestUser,
    orgId: string,
    productId: string,
    quantity: number,
  ) =>
    post(user, orgId, '/sales', {
      clientOperationId: randomUUID(),
      lines: [{ productId, quantity }],
      payments: [{ method: 'cash', amount: quantity * 1000 }],
      expectedTotal: quantity * 1000,
    }).expect(201);

  beforeAll(async () => {
    ctx = await createTestContext();
    [alice, bob, carol] = await Promise.all([
      ctx.createUser(),
      ctx.createUser(),
      ctx.createUser(),
    ]);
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
    otherId = await shop(bob, 'Autre boutique');
    await ctx.admin.query(
      `insert into app.organization_memberships (organization_id, user_id, role)
       values ($1, $2, 'member')`,
      [shopId, carol.id],
    );
    month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Dakar' })
      .format(new Date())
      .slice(0, 7);

    const soap = await product(alice, shopId, 'Savon Pétalia');
    const rice = await product(bob, otherId, 'Riz Concurrent');
    await sell(alice, shopId, soap.id, 2); // 2 000 F
    await sell(carol, shopId, soap.id, 3); // 3 000 F
    await sell(bob, otherId, rice.id, 7); // 7 000 F
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('lists and sums the sales of a month, none of another month', async () => {
    const list = (await get(alice, shopId, `/sales?month=${month}`).expect(200))
      .body as { total: number }[];
    expect(list.map((s) => s.total).sort()).toEqual([2000, 3000]);
    const summary = (
      await get(alice, shopId, `/sales/summary?month=${month}`).expect(200)
    ).body;
    expect(summary).toMatchObject({
      month,
      day: `${month}-01`,
      count: 2,
      total: 5000,
      byMethod: { cash: 5000 },
    });
    expect(
      (await get(alice, shopId, '/sales?month=2020-01').expect(200)).body,
    ).toEqual([]);
    await get(alice, shopId, '/sales?month=2026-13').expect(400);
    await get(alice, shopId, `/sales?month=${month}&all=true`).expect(400);
  });

  it('shows a seller only their own sales of the month', async () => {
    const list = (await get(carol, shopId, `/sales?month=${month}`).expect(200))
      .body as { total: number }[];
    expect(list.map((s) => s.total)).toEqual([3000]);
    expect(
      (await get(carol, shopId, `/sales/summary?month=${month}`).expect(200))
        .body.total,
    ).toBe(3000);
  });

  it('makes the report of the month as a PDF with the figures of the shop', async () => {
    const res = await report(alice, shopId, month).expect(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toContain(
      `rapport-ventes-${month}.pdf`,
    );
    expect(res.headers['cache-control']).toBe('private, no-store');
    const text = pdfTextOf(res.body as Buffer);
    expect(text).toContain('RAPPORT DES VENTES');
    expect(text).toContain('Savon Pétalia');
    expect(text.replace(/\s/g, ' ')).toContain('5 000 F CFA');
  });

  it('never gives the report to a seller, nor for a wrong month', async () => {
    await report(carol, shopId, month).expect(403);
    await get(alice, shopId, '/stats/report/pdf').expect(400);
    await get(alice, shopId, '/stats/report/pdf?month=2026-1').expect(400);
  });

  it('keeps each shop to its own sales and report', async () => {
    // Not a member: as if the shop did not exist, nothing is read.
    await report(bob, shopId, month).expect(404);
    await get(bob, shopId, `/sales?month=${month}`).expect(404);
    // In their own shop, nothing of Pétalia.
    const list = (await get(bob, otherId, `/sales?month=${month}`).expect(200))
      .body as { total: number }[];
    expect(list.map((s) => s.total)).toEqual([7000]);
    const text = pdfTextOf(
      (await report(bob, otherId, month).expect(200)).body as Buffer,
    );
    expect(text).toContain('Riz Concurrent');
    expect(text).not.toContain('Savon Pétalia');
    expect(text).not.toContain('Pétalia');
  });
});
