import { randomUUID } from 'node:crypto';
import type { TestContext, TestUser } from './support/app.js';
import { createTestContext } from './support/app.js';

/** Beauty salons: appointments, shares, visits (ADR-089). */
describe('A salon', () => {
  let ctx: TestContext;
  let bineta: TestUser; // owner of the salon
  let bob: TestUser; // owner of another shop
  let awa: TestUser; // seller of the salon
  let dan: TestUser; // reader of the salon
  let shopId: string;
  let otherId: string;
  let khady: { id: string };
  let braids: { id: string };
  let oil: { id: string };
  let staffId: string;
  let day: string;

  const as = (user: TestUser, orgId: string) => ({
    Authorization: `Bearer ${user.token}`,
    'X-Organization-Id': orgId,
  });
  const get = (user: TestUser, orgId: string, path: string) =>
    ctx.http().get(`/api/v1${path}`).set(as(user, orgId));
  const post = (user: TestUser, orgId: string, path: string, body: object) =>
    ctx.http().post(`/api/v1${path}`).set(as(user, orgId)).send(body);
  const patch = (user: TestUser, orgId: string, path: string, body: object) =>
    ctx.http().patch(`/api/v1${path}`).set(as(user, orgId)).send(body);
  const staff = (name: string, basisPoints = 3000, user = bineta) =>
    post(user, shopId, '/salon/staff', {
      name,
      commissionBasisPoints: basisPoints,
      clientOperationId: randomUUID(),
    });
  const book = (body: object = {}, user = awa) =>
    post(user, shopId, '/orders', {
      clientOperationId: randomUUID(),
      customerId: khady.id,
      lines: [{ productId: braids.id, quantity: 1 }],
      dueOn: day,
      dueTime: '11:00',
      durationMinutes: 180,
      staffId,
      fulfilment: 'pickup',
      ...body,
    });

  beforeAll(async () => {
    ctx = await createTestContext();
    [bineta, bob, awa, dan] = await Promise.all([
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
    shopId = await createOrg(bineta, 'Salon Bineta');
    otherId = await createOrg(bob, 'Globex');
    await ctx.admin.query(
      `insert into app.organization_memberships (organization_id, user_id, role)
       values ($1, $2, 'member'), ($1, $3, 'viewer')`,
      [shopId, awa.id, dan.id],
    );
    await patch(bineta, shopId, '/organizations/current', {
      trade: 'beaute',
    }).expect(200);
    const product = async (body: object) =>
      (
        await post(bineta, shopId, '/products', {
          categoryId: null,
          purchasePrice: null,
          taxRateId: null,
          barcode: null,
          lowStockThreshold: null,
          clientOperationId: randomUUID(),
          ...body,
        }).expect(201)
      ).body as { id: string; durationMinutes: number | null };
    const made = await product({
      name: 'Tresses longues',
      kind: 'service',
      unit: 'prestation',
      salePrice: 20_000,
      trackStock: false,
      durationMinutes: 180,
    });
    expect(made.durationMinutes).toBe(180);
    braids = made;
    oil = await product({
      name: 'Huile de coco 250 ml',
      unit: 'bouteille',
      salePrice: 3000,
      trackStock: true,
      initialStock: 5,
    });
    khady = (
      await post(bineta, shopId, '/customers', {
        name: 'Khady Diouf',
        phone: '77 222 33 44',
        clientOperationId: randomUUID(),
      }).expect(201)
    ).body;
    staffId = (await staff('Awa').expect(201)).body.id;
    day = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Dakar',
    }).format(new Date());
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('keeps its team, and hides the shares from the sellers', async () => {
    await staff('  awa ').expect(409);
    await staff('Rama', 3000, awa).expect(403);
    await staff('Rama', 10_001).expect(400);
    const seen = async (user: TestUser) =>
      (await get(user, shopId, '/salon/staff').expect(200)).body as {
        name: string;
        commissionBasisPoints: number | null;
      }[];
    expect((await seen(bineta))[0]).toMatchObject({
      name: 'Awa',
      commissionBasisPoints: 3000,
    });
    expect((await seen(awa))[0]!.commissionBasisPoints).toBeNull();
  });

  it('never gives the same hour twice to the same person', async () => {
    const first = await book().expect(201);
    expect(first.body).toMatchObject({
      dueTime: '11:00',
      durationMinutes: 180,
      staff: { name: 'Awa' },
      salonStep: 'planned',
      trackingToken: null,
    });
    const taken = await book({ dueTime: '13:00' }).expect(409);
    expect(taken.body.error).toMatchObject({
      code: 'SLOT_TAKEN',
      message: expect.stringMatching(/Awa est prise de 11 h à 14 h/),
    });
    // Right after, with someone else, or with nobody yet: fine.
    const after = await book({ dueTime: '14:00', durationMinutes: 60 }).expect(
      201,
    );
    const binetaId = (await staff('Bineta', 0).expect(201)).body.id as string;
    await book({ staffId: binetaId }).expect(201);
    await book({ staffId: null }).expect(201);

    const move = (body: object) =>
      post(awa, shopId, `/orders/${after.body.id}/appointment`, {
        dueOn: day,
        dueTime: '14:00',
        durationMinutes: 60,
        staffId,
        ...body,
      });
    await move({ dueTime: '12:30' }).expect(409);
    // It does not bother itself.
    await move({ dueTime: '14:30' }).expect(200);
    await post(dan, shopId, `/orders/${after.body.id}/appointment`, {
      dueOn: day,
      dueTime: '15:00',
      durationMinutes: 60,
      staffId,
    }).expect(403);

    const agenda = await get(
      dan,
      shopId,
      `/orders?state=all&from=${day}&to=${day}`,
    ).expect(200);
    expect(agenda.body).toHaveLength(4);
    await get(dan, shopId, '/orders?state=all').expect(400);

    // Gone from the team: no new appointment, the past keeps her name.
    await patch(bineta, shopId, `/salon/staff/${binetaId}`, {
      status: 'archived',
    }).expect(200);
    await book({ staffId: binetaId, dueTime: '17:00' }).expect(400);
  });

  it('goes from the arrival to the share of who served', async () => {
    const { id } = (
      await book({ dueTime: '08:00', durationMinutes: 60 }).expect(201)
    ).body as { id: string };
    const step = (name: string) =>
      post(awa, shopId, `/orders/${id}/salon-step`, { step: name });
    expect((await step('arrived').expect(200)).body.salonStep).toBe('arrived');
    expect((await step('serving').expect(200)).body.salonStep).toBe('serving');
    await step('paid').expect(400);
    // A product sold on the way: on the ticket, not in her share.
    await post(awa, shopId, `/orders/${id}/lines`, { lines: [] }).expect(400);
    const lines = await post(awa, shopId, `/orders/${id}/lines`, {
      lines: [
        { productId: braids.id, quantity: 1, shade: 'copper' },
        { productId: oil.id, quantity: 1 },
      ],
    }).expect(200);
    expect(lines.body.total).toBe(23_000);
    const share = (user: TestUser, orgId = shopId) =>
      get(user, orgId, `/salon/appointments/${id}/share`);
    expect((await share(bineta).expect(200)).body.share).toBeNull();
    const paid = await post(awa, shopId, `/orders/${id}/deliver`, {
      payments: [{ method: 'mobile_money', provider: 'wave', amount: 23_000 }],
    }).expect(200);
    expect(paid.body.salonStep).toBe('paid');
    expect((await share(bineta).expect(200)).body.share).toEqual({
      name: 'Awa',
      basisPoints: 3000,
      services: 20_000,
      commission: 6000,
      salon: 17_000,
    });
    await share(awa).expect(403);

    // A share changed later changes no past day.
    await patch(bineta, shopId, `/salon/staff/${staffId}`, {
      commissionBasisPoints: 5000,
    }).expect(200);
    const earned = async () =>
      (
        await get(
          bineta,
          shopId,
          `/salon/earnings?from=${day}&to=${day}`,
        ).expect(200)
      ).body[0] as object;
    expect(await earned()).toMatchObject({
      appointments: 1,
      services: 20_000,
      commission: 6000,
    });
    await get(awa, shopId, `/salon/earnings?from=${day}&to=${day}`).expect(403);

    const visits = await get(
      awa,
      shopId,
      `/salon/customers/${khady.id}`,
    ).expect(200);
    expect(visits.body).toMatchObject({
      visits: 1,
      lastVisitOn: day,
      usualWeeks: null,
      returnWeeks: 5,
      lastShade: { shade: 'copper', on: day },
    });

    await post(bineta, shopId, `/sales/${paid.body.saleId}/cancel`, {
      reason: 'Erreur',
    }).expect(200);
    expect(await earned()).toMatchObject({ appointments: 0, commission: 0 });
  });

  it('refuses to go under what is already paid', async () => {
    const { id } = (
      await book({
        dueTime: '18:00',
        durationMinutes: 30,
        deposit: { method: 'cash', amount: 15_000 },
      }).expect(201)
    ).body as { id: string };
    await post(awa, shopId, `/orders/${id}/lines`, {
      lines: [{ productId: oil.id, quantity: 1 }],
    }).expect(400);
  });

  it('says who should come back, with the habit of each', async () => {
    const back = (
      await post(bineta, shopId, '/customers', {
        name: 'Ndèye Sow',
        phone: '',
        clientOperationId: randomUUID(),
      }).expect(201)
    ).body as { id: string };
    // Three visits, three weeks apart; the last one four weeks ago.
    for (const weeks of [10, 7, 4])
      await ctx.admin.query(
        `insert into app.sales (organization_id, sale_number, customer_id, seller_id,
           subtotal, discount, total, tax_total, client_operation_id, occurred_at)
         values ($1, $2, $3, $4, 5000, 0, 5000, 0, gen_random_uuid(),
           now() - make_interval(weeks => $5))`,
        [shopId, 9000 + weeks, back.id, bineta.id, weeks],
      );
    const recalls = async () =>
      (await get(awa, shopId, '/salon/recalls').expect(200)).body as {
        customer: { name: string };
        returnWeeks: number;
      }[];
    expect(await recalls()).toMatchObject([
      { customer: { name: 'Ndèye Sow' }, visits: 3, returnWeeks: 3 },
    ]);
    // An appointment to come: nothing to remind.
    await book({ customerId: back.id, staffId: null }).expect(201);
    expect(await recalls()).toEqual([]);
    const regulars = await get(awa, shopId, '/salon/regulars').expect(200);
    expect(regulars.body[0]).toMatchObject({ visits: 3 });
  });

  it('keeps its own settings', async () => {
    const read = async (user: TestUser, orgId: string) =>
      (await get(user, orgId, '/salon/settings').expect(200)).body as object;
    expect(await read(dan, shopId)).toMatchObject({
      opensAt: '09:00',
      loyaltyVisits: null,
    });
    await patch(awa, shopId, '/salon/settings', {
      loyaltyVisits: 10,
    }).expect(403);
    await patch(bineta, shopId, '/salon/settings', {
      opensAt: '20:00',
    }).expect(400);
    await patch(bineta, shopId, '/salon/settings', {
      loyaltyVisits: 10,
      loyaltyReward: 'Un soin offert',
      closesAt: '20:30',
    }).expect(200);
    expect(await read(dan, shopId)).toEqual({
      opensAt: '09:00',
      closesAt: '20:30',
      returnAfterWeeks: 5,
      loyaltyVisits: 10,
      loyaltyReward: 'Un soin offert',
    });
    expect(await read(bob, otherId)).toMatchObject({ loyaltyVisits: null });
  });

  it('shows nothing of a salon to another shop', async () => {
    const { id } = (await book({ staffId: null }).expect(201)).body as {
      id: string;
    };
    expect((await get(bob, otherId, '/salon/staff').expect(200)).body).toEqual(
      [],
    );
    for (const path of ['staff', 'settings', 'recalls', 'regulars'])
      await get(bob, shopId, `/salon/${path}`).expect(404);
    await get(bob, otherId, `/salon/customers/${khady.id}`).expect(404);
    await get(bob, otherId, `/salon/appointments/${id}/share`).expect(404);
    await patch(bob, otherId, `/salon/staff/${staffId}`, {
      name: 'X',
    }).expect(404);
    for (const [path, body] of [
      ['salon-step', { step: 'arrived' }],
      ['lines', { lines: [{ productId: oil.id, quantity: 1 }] }],
      [
        'appointment',
        { dueOn: day, dueTime: '10:00', durationMinutes: 30, staffId: null },
      ],
    ] as const)
      await post(bob, otherId, `/orders/${id}/${path}`, body).expect(404);
    // Someone of another team is nobody here.
    const theirs = (
      await post(bob, otherId, '/salon/staff', {
        name: 'Awa',
        commissionBasisPoints: 0,
        clientOperationId: randomUUID(),
      }).expect(201)
    ).body as { id: string };
    await book({ staffId: theirs.id }).expect(400);
  });
});
