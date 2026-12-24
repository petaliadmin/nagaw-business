// The salon part of the fake API (ADR-089): the team, its shares, the
// habits of the customers. Same shared schemas as the real API.
import { randomUUID } from 'node:crypto';
import {
  commissionOf,
  createStaffSchema,
  DEFAULT_DURATION,
  minutesOf,
  overlaps,
  SALON_DEFAULTS,
  salonSettingsSchema,
  salonStepOf,
  updateStaffSchema,
  usualWeeksOf,
} from '@nagaw/shared';

const seed = () => ({
  settings: {
    ...SALON_DEFAULTS,
    loyaltyVisits: 10,
    loyaltyReward: 'Un soin offert',
  },
  staff: [
    ['Awa', 3000],
    ['Bineta', 4000],
  ].map(([name, commissionBasisPoints], n) => ({
    id: `abababab-0000-4000-8000-00000000000${n}`,
    name,
    commissionBasisPoints,
    status: 'active',
  })),
});
let state = seed();
export function resetSalon() {
  state = seed();
}
export const salonState = () => state;

const slotOf = (o) => ({
  start: minutesOf(o.dueTime),
  minutes: o.durationMinutes ?? DEFAULT_DURATION,
});
/** Someone cannot serve two people at once. */
export const appointmentTaken = (orders, input, ignoredId) =>
  Boolean(input.staffId && input.dueTime) &&
  orders.some(
    (o) =>
      o.id !== ignoredId &&
      o.staffId === input.staffId &&
      o.dueOn === input.dueOn &&
      o.dueTime &&
      o.status !== 'cancelled' &&
      overlaps(slotOf(o), slotOf(input)),
  );

export function salonOrderDto(o, trade) {
  const person = state.staff.find((p) => p.id === o.staffId);
  return {
    salonStep:
      trade === 'beaute'
        ? salonStepOf({ status: o.status, arrivedAt: o.arrivedAt ?? null })
        : null,
    durationMinutes: o.durationMinutes ?? null,
    staff: person ? { id: person.id, name: person.name } : null,
  };
}

const servicesOf = (o) =>
  o.lines.filter((l) => l.service).reduce((t, l) => t + l.lineTotal, 0);

export async function handleSalon(ctx, shop) {
  const { req, path, url, role } = ctx;
  const { reply, fail, invalid, deny, manager } = shop;
  const route = path.slice('/api/v1/salon/'.length);
  const visitsOf = (customer) => {
    const days = [
      ...new Set(
        shop.sales
          .filter(
            (s) => s.customerId === customer.id && s.status === 'completed',
          )
          .map((s) => shop.dayOf(s.occurredAt)),
      ),
    ].sort();
    const usualWeeks = usualWeeksOf(
      days.length,
      days[0] ?? null,
      days.at(-1) ?? null,
    );
    const shaded = shop.orders
      .filter((o) => o.customerId === customer.id && o.status === 'delivered')
      .filter((o) => o.lines.some((l) => l.shade))
      .sort((a, b) => b.dueOn.localeCompare(a.dueOn))[0];
    return {
      customer: {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
      },
      visits: days.length,
      lastVisitOn: days.at(-1) ?? null,
      usualWeeks,
      returnWeeks: usualWeeks ?? state.settings.returnAfterWeeks,
      lastShade: shaded
        ? {
            shade: shaded.lines.find((l) => l.shade).shade,
            on: shaded.dueOn,
          }
        : null,
    };
  };

  if (route === 'settings') {
    if (req.method === 'GET') return reply(200, state.settings);
    if (!manager) return deny();
    const parsed = salonSettingsSchema.safeParse(await ctx.readJson(req));
    if (!parsed.success) return invalid(parsed.error.issues);
    const after = { ...state.settings, ...parsed.data };
    if (after.closesAt <= after.opensAt)
      return invalid([
        {
          path: ['closesAt'],
          message: 'La fermeture vient après l’ouverture.',
        },
      ]);
    state.settings = after;
    return reply(200, after);
  }
  if (route === 'staff' && req.method === 'GET')
    return reply(
      200,
      state.staff.map((p) =>
        role === 'member' ? { ...p, commissionBasisPoints: null } : p,
      ),
    );
  const staffPath = /^staff(?:\/([^/]+))?$/.exec(route);
  if (staffPath) {
    if (!manager) return deny();
    const person = state.staff.find((p) => p.id === staffPath[1]);
    if (staffPath[1] && !person)
      return fail(404, 'STAFF_NOT_FOUND', 'Personne introuvable.');
    const parsed = (person ? updateStaffSchema : createStaffSchema).safeParse(
      await ctx.readJson(req),
    );
    if (!parsed.success) return invalid(parsed.error.issues);
    if (state.staff.some((p) => p !== person && p.name === parsed.data.name))
      return fail(
        409,
        'STAFF_NAME_TAKEN',
        'Quelqu’un de l’équipe porte déjà ce prénom.',
      );
    if (person) return reply(200, Object.assign(person, parsed.data));
    const { name, commissionBasisPoints } = parsed.data;
    const created = {
      id: randomUUID(),
      name,
      commissionBasisPoints,
      status: 'active',
    };
    state.staff.push(created);
    return reply(201, created);
  }
  const share = /^appointments\/([^/]+)\/share$/.exec(route);
  if (share) {
    if (!manager) return deny();
    const o = shop.orders.find((order) => order.id === share[1]);
    if (!o) return fail(404, 'ORDER_NOT_FOUND', 'Rendez-vous introuvable.');
    const person = state.staff.find((p) => p.id === o.staffId);
    if (!person || o.commissionBasisPoints == null)
      return reply(200, { share: null });
    const services = servicesOf(o);
    const commission = commissionOf(services, o.commissionBasisPoints);
    return reply(200, {
      share: {
        name: person.name,
        basisPoints: o.commissionBasisPoints,
        services,
        commission,
        salon: o.itemsTotal - commission,
      },
    });
  }
  if (route === 'earnings') {
    if (!manager) return deny();
    const [from, to] = ['from', 'to'].map((k) => url.searchParams.get(k));
    return reply(
      200,
      state.staff
        .filter((p) => p.status === 'active')
        .map((staff) => {
          const paid = shop.orders.filter(
            (o) =>
              o.staffId === staff.id &&
              o.deliveredAt &&
              shop.dayOf(o.deliveredAt) >= from &&
              shop.dayOf(o.deliveredAt) <= to,
          );
          return {
            staff,
            appointments: paid.length,
            services: paid.reduce((t, o) => t + servicesOf(o), 0),
            commission: paid.reduce(
              (t, o) =>
                t + commissionOf(servicesOf(o), o.commissionBasisPoints),
              0,
            ),
          };
        }),
    );
  }
  const everyone = shop.customers.map(visitsOf).filter((v) => v.visits > 0);
  if (route === 'regulars')
    return reply(
      200,
      everyone.sort((a, b) => b.visits - a.visits),
    );
  if (route === 'recalls')
    return reply(
      200,
      everyone
        .filter(
          (v) =>
            !shop.orders.some(
              (o) =>
                o.customerId === v.customer.id &&
                !['delivered', 'cancelled'].includes(o.status),
            ) &&
            (Date.parse(shop.today) - Date.parse(v.lastVisitOn)) / 86_400_000 >=
              v.returnWeeks * 7,
        )
        .sort((a, b) => a.lastVisitOn.localeCompare(b.lastVisitOn)),
    );
  const one = /^customers\/([^/]+)$/.exec(route);
  const customer = shop.customers.find((c) => c.id === one?.[1]);
  return customer
    ? reply(200, visitsOf(customer))
    : fail(404, 'CUSTOMER_NOT_FOUND', 'Client introuvable.');
}
