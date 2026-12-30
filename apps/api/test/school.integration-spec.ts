import { randomUUID } from 'node:crypto';
import {
  schoolYearOf,
  yearMonths,
  SCHOOL_DEFAULTS,
  type FamilyDto,
  type FamilySummaryDto,
  type SaleDto,
  type SchoolClassPageDto,
  type SchoolDto,
} from '@nagaw/shared';
import type { TestContext, TestUser } from './support/app.js';
import { createTestContext } from './support/app.js';

/** A school: classes, families, monthly fees, roll call (ADR-093). */
describe('A school', () => {
  let ctx: TestContext;
  let owner: TestUser;
  let bob: TestUser; // owner of another school
  let awa: TestUser; // secretary
  let dan: TestUser; // reader
  let shopId: string;
  let otherId: string;
  let ndiaye: string;
  let settings = SCHOOL_DEFAULTS;
  const day = new Date().toISOString().slice(0, 10);
  /** A year of twelve months: the test runs on any day. */
  const month = day.slice(0, 7);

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

  const school = async () =>
    (await get(awa, '/school').expect(200)).body as SchoolDto;
  const family = async (id = ndiaye) =>
    (await get(awa, `/school/families/${id}`).expect(200)).body as FamilyDto;
  const classOf = async (name: string) =>
    (await school()).classes.find((c) => c.name === name)!;
  const parent = async (name: string, orgId = shopId, user = owner) =>
    (
      await call(
        'post',
        user,
        '/customers',
        { name, phone: '771234567', clientOperationId: randomUUID() },
        orgId,
      ).expect(201)
    ).body.id as string;
  const enroll = (body: object, user = awa, orgId?: string) =>
    call(
      'post',
      user,
      '/school/registrations',
      { clientOperationId: randomUUID(), firstMonth: month, ...body },
      orgId,
    );
  const pay = (
    enrollmentIds: string[],
    amount: number,
    more: object = {},
    id = ndiaye,
    user = awa,
  ) =>
    call('post', user, `/school/families/${id}/payments`, {
      clientOperationId: randomUUID(),
      enrollmentIds,
      payment: { method: 'cash', amount },
      ...more,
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
    shopId = await createOrg(owner, 'École Les Manguiers');
    otherId = await createOrg(bob, 'Globex');
    await ctx.admin.query(
      `insert into app.organization_memberships (organization_id, user_id, role)
       values ($1, $2, 'member'), ($1, $3, 'viewer')`,
      [shopId, awa.id, dan.id],
    );
    // Not a school yet: no class.
    const early = await call('post', owner, '/school/classes', {
      name: 'CP',
      section: 'primary',
      monthlyFee: 15_000,
    }).expect(403);
    expect(early.body.error.code).toBe('TRADE_NOT_ALLOWED');
    await call('patch', owner, '/organizations/current', {
      trade: 'ecole',
    }).expect(200);
    settings = {
      startMonth: Number(month.slice(5)),
      months: 12,
      dueDay: 28,
    };
    await call('put', owner, '/school/settings', settings).expect(200);
    for (const [name, fee] of [
      ['CP', 15_000],
      ['CM1', 15_000],
      ['Petite section', 12_000],
    ] as const)
      await call('post', owner, '/school/classes', {
        name,
        section: name === 'Petite section' ? 'nursery' : 'primary',
        monthlyFee: fee,
        registrationFee: 10_000,
      }).expect(201);
    ndiaye = await parent('Mariama Ndiaye');
  });
  afterAll(() => ctx.close());

  it('keeps its classes, each with its price', async () => {
    const { classes, months } = await school();
    expect(classes.map((c) => c.name)).toEqual(['CP', 'CM1', 'Petite section']);
    expect(months).toEqual(yearMonths(schoolYearOf(day, settings), settings));
    const cp = classes[0]!.id;
    expect(
      (
        await call('patch', owner, `/school/classes/${cp}`, {
          name: 'cm1',
        }).expect(409)
      ).body.error.code,
    ).toBe('NAME_TAKEN');
    await call('patch', owner, `/school/classes/${cp}`, {
      monthlyFee: 16_000,
    }).expect(200);
    expect((await classOf('CP')).monthlyFee).toBe(16_000);
    await call('patch', owner, `/school/classes/${cp}`, {
      monthlyFee: 15_000,
    }).expect(200);
  });

  it('registers brothers and sisters, once', async () => {
    const cm1 = (await classOf('CM1')).id;
    const cp = (await classOf('CP')).id;
    const fatou = {
      clientOperationId: randomUUID(),
      customerId: ndiaye,
      firstName: 'Fatou',
      lastName: 'Ndiaye',
      classId: cm1,
      registrationFee: 0,
    };
    await enroll(fatou).expect(201);
    await enroll(fatou).expect(200);
    await enroll({
      customerId: ndiaye,
      firstName: 'Awa',
      lastName: 'Ndiaye',
      classId: cp,
      monthlyFee: 10_000,
      registrationFee: 0,
    }).expect(201);
    const home = await family();
    expect(home).toMatchObject({
      name: 'Famille Ndiaye',
      due: 25_000,
      late: 0,
      state: 'due',
    });
    expect(home.pupils.map((p) => [p.firstName, p.class.name])).toEqual([
      ['Awa', 'CP'],
      ['Fatou', 'CM1'],
    ]);
    // The same child twice in a year.
    const again = await enroll({
      studentId: home.pupils[0]!.studentId,
      classId: cp,
    }).expect(409);
    expect(again.body.error.code).toBe('ALREADY_ENROLLED');
    await enroll({
      ...fatou,
      clientOperationId: randomUUID(),
      firstMonth: '2001-01',
    }).expect(400);
    await enroll({
      ...fatou,
      clientOperationId: randomUUID(),
      customerId: randomUUID(),
    }).expect(400);
    // The journal does not name a child.
    const { rows } = await ctx.admin.query(
      `select metadata::text as m from app.audit_logs
       where organization_id = $1 and action = 'school.enrolled'`,
      [shopId],
    );
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toContain('Fatou');
  });

  it('keeps a registration to validate, then asks for its fees', async () => {
    const id = await parent('Awa Fall');
    const cp = (await classOf('CP')).id;
    const created = (
      await enroll({
        customerId: id,
        firstName: 'Modou',
        lastName: 'Fall',
        classId: cp,
        pending: true,
      }).expect(201)
    ).body as FamilyDto;
    expect(created.due).toBe(0);
    expect((await school()).pending).toHaveLength(1);
    expect((await classOf('CP')).pupils).toBe(1);
    const enrollment = created.pupils[0]!.enrollmentId;
    await call('patch', awa, `/school/registrations/${enrollment}`, {
      status: 'active',
    }).expect(204);
    expect((await family(id)).due).toBe(25_000);
    // Paid: it is no longer cancelled, the child leaves instead.
    await pay([enrollment], 10_000, {}, id).expect(201);
    expect(
      (
        await call('patch', awa, `/school/registrations/${enrollment}`, {
          status: 'cancelled',
        }).expect(409)
      ).body.error.code,
    ).toBe('ALREADY_PAID');
    await call('patch', awa, `/school/registrations/${enrollment}`, {
      lastMonth: month,
    }).expect(204);
    const gone = await family(id);
    expect(gone.pupils[0]!.fees.map((f) => f.month)).toEqual([null, month]);
  });

  it('one payment, two children, one receipt', async () => {
    const before = await family();
    const ids = before.pupils.map((p) => p.enrollmentId);
    const soon = new Date(Date.now() + 5 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const body = { clientOperationId: randomUUID(), restOn: soon };
    const sale = (await pay(ids, 18_000, body).expect(201)).body as SaleDto;
    expect(sale.total).toBe(18_000);
    expect(sale.lines.map((l) => l.lineTotal)).toEqual([10_000, 8_000]);
    expect(sale.lines[0]!.label).toMatch(/^Mensualité .*, Awa \(CP\)$/);
    expect(sale.lines[1]!.label).toMatch(/^Acompte, .*, Fatou \(CM1\)$/);
    // Sent twice: the same receipt, nothing more is paid.
    expect((await pay(ids, 18_000, body).expect(200)).body.id).toBe(sale.id);
    const after = await family();
    expect(after).toMatchObject({
      due: 7_000,
      promise: { amount: 7_000, dueOn: soon },
    });
    expect(after.receipts).toEqual([
      expect.objectContaining({ saleId: sale.id, amount: 18_000 }),
    ]);

    // Cancelled from the sales: the family owes again.
    await call('post', owner, `/sales/${sale.id}/cancel`, {
      reason: 'Erreur',
    }).expect(200);
    const back = await family();
    expect(back).toMatchObject({ due: 25_000, promise: null });
    expect(back.receipts[0]!.cancelled).toBe(true);
  });

  it('never takes a month twice, nor more than the year', async () => {
    const { pupils } = await family();
    const [awaId, fatouId] = pupils.map((p) => p.enrollmentId);
    const answers = await Promise.all([
      pay([awaId!], 10_000),
      pay([awaId!], 10_000),
    ]);
    // Together: one is told that the other paid. One after the other, the
    // second would pay the next month.
    const states = answers.map((a) => a.status).sort();
    expect([
      [201, 201],
      [201, 409],
    ]).toContainEqual(states);
    const fees = (await family()).pupils[0]!.fees;
    expect(fees.every((f) => f.paid <= f.amount)).toBe(true);
    expect(fees.reduce((sum, f) => sum + f.paid, 0)).toBe(
      states[1] === 201 ? 20_000 : 10_000,
    );
    const { rows } = await ctx.admin.query(
      `select count(*)::int as n from app.sales
       where organization_id = $1 and customer_id = $2 and status = 'completed'`,
      [shopId, ndiaye],
    );
    expect(rows[0].n).toBe(states[1] === 201 ? 2 : 1);

    const more = await pay([fatouId!], 15_000 * 12 + 1).expect(400);
    expect(JSON.stringify(more.body)).toContain('plus que l’année entière');
    await pay([randomUUID()], 1_000).expect(400);
    await pay([fatouId!], 1_000, {
      payment: { method: 'credit', amount: 1_000 },
    }).expect(400);
    await pay([fatouId!], 1_000, { restOn: '2020-01-01' }).expect(400);
  });

  it('keeps the price of what was paid when the price changes', async () => {
    const { pupils } = await family();
    const fatou = pupils.find((p) => p.firstName === 'Fatou')!;
    await pay([fatou.enrollmentId], 15_000).expect(201);
    await call('patch', awa, `/school/registrations/${fatou.enrollmentId}`, {
      monthlyFee: 20_000,
    }).expect(204);
    const fees = (await family()).pupils.find(
      (p) => p.firstName === 'Fatou',
    )!.fees;
    expect(fees[0]).toMatchObject({ state: 'paid', amount: 15_000 });
    expect(fees[1]).toMatchObject({ amount: 20_000, remaining: 20_000 });
  });

  it('calls the roll with the absent only', async () => {
    const { id } = await classOf('CM1');
    const path = `/school/classes/${id}`;
    const page = (await get(awa, path).expect(200)).body as SchoolClassPageDto;
    expect(page.rollCall).toBeNull();
    const fatou = page.pupils[0]!.studentId;
    const taken = await call('put', awa, `${path}/roll-call`, {
      absent: [fatou],
    }).expect(200);
    expect(taken.body.rollCall).toMatchObject({ absent: [fatou] });
    // She came late: the same roll call, corrected.
    const fixed = await call('put', awa, `${path}/roll-call`, {
      absent: [],
    }).expect(200);
    expect(fixed.body.rollCall.absent).toEqual([]);
    await call('put', awa, `${path}/roll-call`, {
      absent: [randomUUID()],
    }).expect(400);
    expect(
      (await call('patch', owner, path, { archived: true }).expect(409)).body
        .error.code,
    ).toBe('CLASS_NOT_EMPTY');
    const empty = (await classOf('Petite section')).id;
    await call('patch', owner, `/school/classes/${empty}`, {
      archived: true,
    }).expect(200);
    expect((await school()).classes).toHaveLength(2);
  });

  it('remembers who was reminded', async () => {
    await call('post', awa, `/school/families/${ndiaye}/reminders`).expect(204);
    const all = (await get(awa, '/school/families').expect(200))
      .body as FamilySummaryDto[];
    expect(all.find((f) => f.customerId === ndiaye)!.remindedOn).toBe(day);
  });

  it('registers again the children of the last year', async () => {
    const id = await parent('Ousmane Ba');
    const cp = (await classOf('CP')).id;
    const old = (
      await enroll({
        customerId: id,
        firstName: 'Seynabou',
        lastName: 'Ba',
        classId: cp,
      }).expect(201)
    ).body as FamilyDto;
    await ctx.admin.query(
      `update app.enrollments set school_year = school_year - 1 where id = $1`,
      [old.pupils[0]!.enrollmentId],
    );
    const list = (await get(awa, '/school/registrations').expect(200)).body;
    expect(list.former).toEqual([
      expect.objectContaining({ firstName: 'Seynabou', className: 'CP' }),
    ]);
    // The last year is closed.
    await call(
      'patch',
      awa,
      `/school/registrations/${old.pupils[0]!.enrollmentId}`,
      { monthlyFee: 1 },
    ).expect(404);
    await enroll({
      studentId: old.pupils[0]!.studentId,
      classId: (await classOf('CM1')).id,
    }).expect(201);
    expect(
      (await get(awa, '/school/registrations').expect(200)).body.former,
    ).toEqual([]);
  });

  it('keeps each one in his role', async () => {
    const { id } = await classOf('CP');
    const { pupils } = await family();
    await call('put', awa, '/school/settings', SCHOOL_DEFAULTS).expect(403);
    await call('patch', awa, `/school/classes/${id}`, {
      monthlyFee: 1,
    }).expect(403);
    await get(dan, '/school').expect(200);
    await enroll(
      { customerId: ndiaye, firstName: 'X', lastName: 'Y', classId: id },
      dan,
    ).expect(403);
    await pay([pupils[0]!.enrollmentId], 1_000, {}, ndiaye, dan).expect(403);
    await call('put', dan, `/school/classes/${id}/roll-call`, {
      absent: [],
    }).expect(403);
  });

  it('never crosses schools', async () => {
    const { id } = await classOf('CP');
    const { pupils } = await family();
    const [pupil] = pupils;
    await call(
      'patch',
      bob,
      '/organizations/current',
      { trade: 'ecole' },
      otherId,
    ).expect(200);
    const strangers: ['post' | 'put' | 'patch', string, object][] = [
      ['patch', `/school/classes/${id}`, { monthlyFee: 1 }],
      ['put', `/school/classes/${id}/roll-call`, { absent: [] }],
      [
        'patch',
        `/school/registrations/${pupil!.enrollmentId}`,
        { monthlyFee: 1 },
      ],
      [
        'post',
        `/school/families/${ndiaye}/payments`,
        {
          clientOperationId: randomUUID(),
          enrollmentIds: [pupil!.enrollmentId],
          payment: { method: 'cash', amount: 1_000 },
        },
      ],
      ['post', `/school/families/${ndiaye}/reminders`, {}],
    ];
    for (const [verb, path, body] of strangers) {
      const own = await call(verb, bob, path, body, otherId);
      expect([path, own.status]).toEqual([path, 404]);
      const inside = await call(verb, bob, path, body);
      expect([path, inside.status]).toEqual([path, 404]);
    }
    for (const path of [`classes/${id}`, `families/${ndiaye}`]) {
      await get(bob, `/school/${path}`, otherId).expect(404);
      await get(bob, `/school/${path}`).expect(404);
    }
    for (const path of ['', '/families', '/registrations']) {
      await get(bob, `/school${path}`).expect(404);
      const mine = await get(bob, `/school${path}`, otherId).expect(200);
      expect(JSON.stringify(mine.body)).not.toContain('Ndiaye');
    }
    await call('put', bob, '/school/settings', SCHOOL_DEFAULTS).expect(404);
    await call('post', bob, '/school/classes', {
      name: 'X',
      section: 'other',
      monthlyFee: 1,
    }).expect(404);
    await enroll({ studentId: pupil!.studentId, classId: id }, bob).expect(404);

    // With a class of his own, he does not take our child nor our parent.
    const his = (
      await call(
        'post',
        bob,
        '/school/classes',
        { name: 'CP', section: 'primary', monthlyFee: 1_000 },
        otherId,
      ).expect(201)
    ).body as SchoolDto;
    const classId = his.classes[0]!.id;
    await enroll({ studentId: pupil!.studentId, classId }, bob, otherId).expect(
      400,
    );
    await enroll(
      { customerId: ndiaye, firstName: 'A', lastName: 'B', classId },
      bob,
      otherId,
    ).expect(400);
    const mine = await parent('Bob', otherId, bob);
    await enroll(
      { customerId: mine, firstName: 'A', lastName: 'B', classId: id },
      bob,
      otherId,
    ).expect(400);
  });
});
