// The school of the fake API (ADR-093): classes, families, monthly fees and
// roll call. Same shared rules as the API. Its day never changes: the squares
// of the year are those of the mock-ups.
import { randomUUID } from 'node:crypto';
import {
  dueOf,
  enrollSchema,
  familyName,
  familyStateOf,
  feesOf,
  lateOf,
  ofMonth,
  payFeesSchema,
  rollCallSchema,
  SCHOOL_DEFAULTS,
  schoolClassSchema,
  schoolSettingsSchema,
  schoolYearLabel,
  schoolYearOf,
  shareFees,
  updateEnrollmentSchema,
  updateSchoolClassSchema,
  yearMonths,
} from '@nagaw/shared';

const DAY = '2026-12-29';

const seed = () => ({
  settings: { ...SCHOOL_DEFAULTS },
  classes: [],
  pupils: [],
  former: [],
  /** One by month paid, with its sale. */
  payments: [],
  promises: [],
  reminded: new Map(),
  rolls: new Map(),
});
let state = seed();
export function resetSchool() {
  state = seed();
}

const year = () => schoolYearOf(DAY, state.settings);
const isCancelled = (sales, saleId) =>
  sales.some((s) => s.id === saleId && s.status === 'cancelled');

function pupilDto(pupil, { sales, customers }) {
  const { parentId, classId, ...fields } = pupil;
  const parent = customers.find((c) => c.id === parentId);
  const fees =
    pupil.status === 'pending'
      ? []
      : feesOf(
          pupil,
          state.payments
            .filter((p) => p.enrollmentId === pupil.enrollmentId)
            .map((p) => ({ ...p, cancelled: isCancelled(sales, p.saleId) })),
          year(),
          state.settings,
          DAY,
        );
  return {
    ...fields,
    since: undefined,
    class: {
      id: classId,
      name: state.classes.find((c) => c.id === classId).name,
    },
    parent: { id: parent.id, name: parent.name, phone: parent.phone },
    fees,
    late: lateOf(fees),
    due: dueOf(fees),
  };
}

function summaries(pupils, { sales }) {
  const families = new Map();
  for (const pupil of pupils.filter((p) => p.status === 'active'))
    families.set(pupil.parent.id, [
      ...(families.get(pupil.parent.id) ?? []),
      pupil,
    ]);
  return [...families]
    .map(([customerId, children]) => {
      const late = children.reduce((sum, c) => sum + c.late, 0);
      const due = children.reduce((sum, c) => sum + c.due, 0);
      const said = state.promises
        .filter(
          (p) => p.customerId === customerId && !isCancelled(sales, p.saleId),
        )
        .at(-1);
      const promise =
        said && due > 0 && said.dueOn >= DAY
          ? { amount: said.amount, dueOn: said.dueOn }
          : null;
      const { parent } = children[0];
      return {
        customerId,
        name: familyName(parent.name, children),
        parent: { name: parent.name, phone: parent.phone },
        children: children.map((c) => ({
          firstName: c.firstName,
          className: c.class.name,
        })),
        late,
        due,
        state: familyStateOf({ late, due, promise, today: DAY }),
        promise,
        remindedOn: state.reminded.get(customerId) ?? null,
      };
    })
    .sort(
      (a, b) =>
        b.late - a.late || b.due - a.due || a.name.localeCompare(b.name, 'fr'),
    );
}

export async function handleSchool(ctx, tools) {
  const { req, path, orgId, role, user } = ctx;
  const { sales, manager, reply, fail, invalid, deny } = tools;
  if (path !== '/api/v1/school' && !path.startsWith('/api/v1/school/'))
    return null;
  const rest = path.slice('/api/v1/school'.length).replace(/^\//, '');
  const all = () =>
    state.pupils
      .filter((p) => p.status !== 'cancelled')
      .map((p) => pupilDto(p, tools));
  const months = yearMonths(year(), state.settings);
  const classDto = (item, pupils) => {
    const lateIds = summaries(pupils, tools).flatMap((f) =>
      f.state === 'late' ? [f.customerId] : [],
    );
    const mine = pupils.filter(
      (p) => p.class.id === item.id && p.status === 'active',
    );
    return {
      ...item,
      pupils: mine.length,
      late: mine.filter((p) => p.late > 0 && lateIds.includes(p.parent.id))
        .length,
    };
  };
  const overview = () => {
    const pupils = all();
    const families = summaries(pupils, tools);
    const classes = state.classes.map((item) => classDto(item, pupils));
    return {
      settings: state.settings,
      year: schoolYearLabel(year(), state.settings),
      months,
      month: DAY.slice(0, 7),
      today: DAY,
      classes,
      pupils: classes.reduce((sum, c) => sum + c.pupils, 0),
      latePupils: classes.reduce((sum, c) => sum + c.late, 0),
      lateFamilies: families.filter((f) => f.state === 'late').length,
      pending: pupils.filter((p) => p.status === 'pending'),
      owing: families.filter((f) => f.due > 0).slice(0, 3),
    };
  };
  const family = (id) => {
    const pupils = all().filter((p) => p.parent.id === id);
    if (pupils.length === 0) return null;
    const [summary] = summaries(pupils, tools);
    const { parent } = pupils[0];
    return {
      ...(summary ?? {
        customerId: id,
        name: familyName(parent.name, pupils),
        parent: { name: parent.name, phone: parent.phone },
        children: [],
        late: 0,
        due: 0,
        state: 'ok',
        promise: null,
        remindedOn: null,
      }),
      pupils,
      months,
      settings: state.settings,
      today: DAY,
      receipts: sales
        .filter(
          (s) =>
            s.customerId === id &&
            state.payments.some((p) => p.saleId === s.id),
        )
        .map((s) => ({
          saleId: s.id,
          number: s.saleNumber,
          amount: s.total,
          at: s.occurredAt,
          cancelled: s.status === 'cancelled',
        }))
        .reverse(),
    };
  };
  const classPage = (item) => {
    const pupils = all().filter(
      (p) => p.class.id === item.id && p.status === 'active',
    );
    return {
      class: classDto(item, pupils),
      pupils: pupils.sort((a, b) => a.firstName.localeCompare(b.firstName)),
      rollCall: state.rolls.get(item.id) ?? null,
      today: DAY,
    };
  };
  const registrations = () => ({
    year: schoolYearLabel(year(), state.settings),
    months,
    pending: all().filter((p) => p.status === 'pending'),
    former: state.former.filter(
      (f) => !state.pupils.some((p) => p.studentId === f.studentId),
    ),
  });
  const familyMatch = /^families\/([^/]+)(\/payments|\/reminders)?$/.exec(rest);
  const classMatch = /^classes\/([^/]+)(\/roll-call)?$/.exec(rest);
  const noFamily = () => fail(404, 'FAMILY_NOT_FOUND', 'Famille introuvable.');
  const noClass = () => fail(404, 'CLASS_NOT_FOUND', 'Classe introuvable.');
  const item = classMatch && state.classes.find((c) => c.id === classMatch[1]);

  if (req.method === 'GET') {
    if (rest === '') return reply(200, overview());
    if (rest === 'families') return reply(200, summaries(all(), tools));
    if (rest === 'registrations') return reply(200, registrations());
    if (familyMatch) {
      const found = family(familyMatch[1]);
      return found ? reply(200, found) : noFamily();
    }
    if (classMatch) return item ? reply(200, classPage(item)) : noClass();
    return null;
  }
  if (role === 'viewer') return deny();
  const body = await ctx.readJson(req);
  const read = (schema) => {
    const parsed = schema.safeParse(body);
    return parsed.success
      ? { data: parsed.data }
      : { refused: invalid(parsed.error.issues) };
  };

  if (rest === 'settings') {
    if (!manager) return deny();
    const { data, refused } = read(schoolSettingsSchema);
    if (!data) return refused;
    state.settings = data;
    return reply(200, data);
  }
  const taken = (name, but) =>
    state.classes.some((c) => c !== but && c.name === name);
  const nameTaken = () =>
    fail(409, 'NAME_TAKEN', 'Une autre classe porte déjà ce nom.');
  if (rest === 'classes') {
    if (!manager) return deny();
    const { data, refused } = read(schoolClassSchema);
    if (!data) return refused;
    if (taken(data.name)) return nameTaken();
    state.classes.push({ id: randomUUID(), ...data });
    return reply(201, overview());
  }
  if (classMatch) {
    if (!item) return noClass();
    if (classMatch[2]) {
      const { data, refused } = read(rollCallSchema);
      if (!data) return refused;
      state.rolls.set(item.id, {
        day: DAY,
        absent: data.absent,
        takenAt: new Date().toISOString(),
      });
      return reply(200, classPage(item));
    }
    if (!manager) return deny();
    const { data, refused } = read(updateSchoolClassSchema);
    if (!data) return refused;
    if (data.name && taken(data.name, item)) return nameTaken();
    if (data.archived) {
      if (classPage(item).pupils.length > 0)
        return fail(
          409,
          'CLASS_NOT_EMPTY',
          'Cette classe a encore des élèves : changez-les d’abord de classe.',
        );
      state.classes = state.classes.filter((c) => c !== item);
    } else Object.assign(item, data);
    return reply(200, overview());
  }

  if (rest === 'registrations') {
    const { data, refused } = read(enrollSchema);
    if (!data) return refused;
    const { clientOperationId, pending, ...fields } = data;
    const known = state.pupils.find((p) => p.operationId === clientOperationId);
    if (known) return reply(200, family(known.parentId));
    const room = state.classes.find((c) => c.id === data.classId);
    if (!room) return fail(400, 'VALIDATION_ERROR', 'Classe inconnue.');
    const former = state.former.find((f) => f.studentId === data.studentId);
    const pupil = {
      enrollmentId: randomUUID(),
      studentId: former?.studentId ?? randomUUID(),
      firstName: former?.firstName ?? fields.firstName,
      lastName: former?.lastName ?? fields.lastName,
      parentId: former?.parent.id ?? fields.customerId,
      classId: room.id,
      status: pending ? 'pending' : 'active',
      monthlyFee: fields.monthlyFee ?? room.monthlyFee,
      registrationFee: fields.registrationFee ?? room.registrationFee,
      firstMonth: fields.firstMonth ?? DAY.slice(0, 7),
      lastMonth: null,
      since: DAY,
      operationId: clientOperationId,
    };
    state.pupils.push(pupil);
    return reply(201, family(pupil.parentId));
  }
  const pupilMatch = /^registrations\/([^/]+)$/.exec(rest);
  if (pupilMatch) {
    const pupil = state.pupils.find((p) => p.enrollmentId === pupilMatch[1]);
    if (!pupil) return fail(404, 'PUPIL_NOT_FOUND', 'Élève introuvable.');
    const { data, refused } = read(updateEnrollmentSchema);
    if (!data) return refused;
    if (data.status === 'active') pupil.since = DAY;
    Object.assign(pupil, data);
    return reply(204);
  }

  if (familyMatch) {
    const [, id, what] = familyMatch;
    const found = family(id);
    if (!found) return noFamily();
    if (what === '/reminders') {
      state.reminded.set(id, new Date().toISOString().slice(0, 10));
      return reply(204);
    }
    const { data, refused } = read(payFeesSchema);
    if (!data) return refused;
    const known = sales.find(
      (s) => s.clientOperationId === data.clientOperationId,
    );
    if (known) return reply(200, tools.saleDto(known, ctx.userById));
    const chosen = found.pupils.filter((p) =>
      data.enrollmentIds.includes(p.enrollmentId),
    );
    const { amount } = data.payment;
    const parts = shareFees(amount, chosen);
    if (!parts)
      return fail(400, 'VALIDATION_ERROR', 'C’est plus que l’année entière.');
    const sale = saleOf({
      organizationId: orgId,
      saleNumber: tools.nextSale(),
      sellerId: user.id,
      customerId: id,
      clientOperationId: data.clientOperationId,
      payments: [data.payment],
      total: amount,
      lines: parts.map((part) => {
        const pupil = chosen.find((p) => p.enrollmentId === part.enrollmentId);
        const fee = part.month
          ? `mensualité ${ofMonth(part.month)}`
          : 'inscription';
        const words = part.settled ? fee : `acompte, ${fee}`;
        return [
          `${words[0].toUpperCase()}${words.slice(1)}, ${pupil.firstName} (${pupil.class.name})`,
          part.amount,
        ];
      }),
    });
    sales.push(sale);
    state.payments.push(...parts.map((p) => ({ ...p, saleId: sale.id })));
    const left = chosen.reduce((sum, p) => sum + p.due, 0) - amount;
    if (data.restOn && left > 0)
      state.promises.push({
        customerId: id,
        saleId: sale.id,
        amount: left,
        dueOn: data.restOn,
      });
    return reply(201, tools.saleDto(sale, ctx.userById));
  }
  return null;
}

function saleOf({ total, lines, ...fields }) {
  return {
    id: randomUUID(),
    status: 'completed',
    subtotal: total,
    discount: 0,
    total,
    taxTotal: 0,
    cashReceived: null,
    changeGiven: null,
    cancellation: null,
    occurredAt: new Date().toISOString(),
    ...fields,
    lines: lines.map(([label, amount]) => ({
      productId: null,
      label,
      quantity: 1,
      unit: 'piece',
      unitPrice: amount,
      discount: 0,
      lineTotal: amount,
      taxRateBps: 0,
      taxAmount: 0,
      packaging: null,
    })),
  };
}

const CHILDREN = `Aïda Babacar Cheikh Dieynaba El-Hadj Fama Gora Hawa Idrissa
Khady Lamine Maguette Ngoné Ousmane Penda Rokhaya Saliou Tening Yacine
Zeynab Bineta Demba Ndeye Pape Sokhna Thierno Astou Moussa Coumba
Daouda`.split(/\s+/);
const NAMES =
  'Ba Camara Diallo Diop Faye Gueye Kane Mbaye Niang Sarr Seck Sy Thiam Touré Wade'.split(
    ' ',
  );

/** The day of the mock-ups: December to pay, one child to register. */
export function seedPupils({ customers }) {
  const id = (n) => `dddddddd-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const [aCustomer] = customers;
  const parent = (n, name, phone) => {
    customers.push({ ...aCustomer, id: id(900 + n), name, phone, address: '' });
    return id(900 + n);
  };
  const room = (n, name, section, monthlyFee) => {
    state.classes.push({
      id: id(100 + n),
      name,
      section,
      monthlyFee,
      registrationFee: 10_000,
    });
    return id(100 + n);
  };
  const ci = room(1, 'CI', 'primary', 15_000);
  const cp = room(2, 'CP', 'primary', 15_000);
  const ce1 = room(3, 'CE1', 'primary', 15_000);
  const ce2 = room(4, 'CE2', 'primary', 15_000);
  const cm1 = room(5, 'CM1', 'primary', 15_000);
  const cm2 = room(6, 'CM2', 'primary', 15_000);
  const small = room(7, 'Grande section', 'nursery', 12_500);
  let count = 0;
  const pupil = (firstName, lastName, parentId, classId, paid, more = {}) => {
    count += 1;
    const { monthlyFee } = state.classes.find((c) => c.id === classId);
    state.pupils.push({
      enrollmentId: id(1000 + count),
      studentId: id(2000 + count),
      firstName,
      lastName,
      parentId,
      classId,
      status: 'active',
      monthlyFee,
      registrationFee: 0,
      firstMonth: '2026-10',
      lastMonth: null,
      since: '2026-09-28',
      ...more,
    });
    for (const month of ['2026-10', '2026-11', '2026-12'].slice(0, paid))
      state.payments.push({
        enrollmentId: id(1000 + count),
        month,
        amount: monthlyFee,
        price: monthlyFee,
        settled: true,
        saleId: 'avant',
      });
  };
  const mariama = parent(1, 'Mariama Ndiaye', '77 123 45 67');
  pupil('Fatou', 'Ndiaye', mariama, cm1, 2);
  pupil('Ibrahima', 'Ndiaye', mariama, ce2, 2);
  pupil('Awa', 'Ndiaye', mariama, cp, 2);
  pupil('Awa', 'Fall', parent(2, 'Ndèye Fall', '78 222 11 00'), cp, 0, {
    status: 'pending',
    registrationFee: 10_000,
    firstMonth: '2027-01',
  });
  const old = parent(3, 'Alioune Sène', '76 555 44 33');
  state.former.push({
    studentId: id(2900),
    firstName: 'Seynabou',
    lastName: 'Sène',
    className: 'CP',
    parent: { id: old, name: 'Alioune Sène', phone: '76 555 44 33' },
  });
  let n = 0;
  for (const [classId, size, late] of [
    [ci, 8, 1],
    [cp, 15, 2],
    [ce1, 9, 1],
    [ce2, 7, 1],
    [cm1, 7, 0],
    [cm2, 6, 0],
    [small, 5, 0],
  ])
    for (let i = 0; i < size; i += 1) {
      const name = NAMES[n % NAMES.length];
      pupil(
        CHILDREN[n % CHILDREN.length],
        name,
        // One of them left no number.
        parent(10 + n, `Oumou ${name}`, n === 0 ? '' : `77 600 10 ${10 + n}`),
        classId,
        i < late ? 2 : 3,
      );
      n += 1;
    }
}
