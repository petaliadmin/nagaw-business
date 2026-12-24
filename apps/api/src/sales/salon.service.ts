import { Injectable } from '@nestjs/common';
import {
  SALON_DEFAULTS,
  usualWeeksOf,
  type AppointmentShareDto,
  type CreateStaffInput,
  type CustomerVisitsDto,
  type SalonSettingsDto,
  type SalonSettingsInput,
  type StaffDto,
  type StaffEarningsDto,
  type UpdateStaffInput,
} from '@nagaw/shared';
import { sql, type Selectable } from 'kysely';
import { AuditService } from '../audit/audit.service.js';
import {
  conflict,
  invalid,
  notFound,
  toNumber,
  UUID_RE,
  type Executor,
} from '../catalog/catalog.errors.js';
import type { AuthContext, TenantContext } from '../common/request-context.js';
import { DatabaseService } from '../database/database.service.js';
import { pgErrorCode, UNIQUE_VIOLATION } from '../database/pg-errors.js';
import type { StaffTable } from '../database/schema.js';
import { customerNotFound } from './customers.service.js';

const staffNotFound = () =>
  notFound('STAFF_NOT_FOUND', 'Personne introuvable dans l’équipe.');
const nameTaken = () =>
  conflict('STAFF_NAME_TAKEN', 'Quelqu’un de l’équipe porte déjà ce prénom.');

/** Customers to call back shown at once: the longest away first. */
const RECALLS_SHOWN = 100;

const toStaff = (
  row: Pick<
    Selectable<StaffTable>,
    'id' | 'name' | 'commission_basis_points' | 'status'
  >,
): StaffDto => ({
  id: row.id,
  name: row.name,
  commissionBasisPoints: row.commission_basis_points,
  status: row.status,
});

/** Who serves, their share, the habits of the customers (ADR-089). */
@Injectable()
export class SalonService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  // --- Settings -------------------------------------------------------------

  async settings(
    organizationId: string,
    executor: Executor = this.database.db,
  ): Promise<SalonSettingsDto> {
    const row = await executor
      .selectFrom('app.salon_settings')
      .selectAll()
      .where('organization_id', '=', organizationId)
      .executeTakeFirst();
    if (!row) return SALON_DEFAULTS;
    return {
      opensAt: row.opens_at.slice(0, 5),
      closesAt: row.closes_at.slice(0, 5),
      returnAfterWeeks: row.return_after_weeks,
      loyaltyVisits: row.loyalty_visits,
      loyaltyReward: row.loyalty_reward,
    };
  }

  async updateSettings(
    tenant: TenantContext,
    user: AuthContext,
    input: SalonSettingsInput,
    requestId: string | null,
  ): Promise<SalonSettingsDto> {
    const organizationId = tenant.organizationId;
    return this.database.db.transaction().execute(async (trx) => {
      const before = await this.settings(organizationId, trx);
      const after = { ...before, ...input };
      if (after.closesAt <= after.opensAt)
        throw invalid('closesAt', 'La fermeture vient après l’ouverture.');
      const values = {
        opens_at: after.opensAt,
        closes_at: after.closesAt,
        return_after_weeks: after.returnAfterWeeks,
        loyalty_visits: after.loyaltyVisits,
        loyalty_reward: after.loyaltyReward,
        updated_by: user.userId,
      };
      await trx
        .insertInto('app.salon_settings')
        .values({ organization_id: organizationId, ...values })
        .onConflict((oc) => oc.column('organization_id').doUpdateSet(values))
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'salon.settings_updated',
        targetType: 'organization',
        targetId: organizationId,
        metadata: { ...input },
        requestId,
      });
      return this.settings(organizationId, trx);
    });
  }

  // --- Staff ----------------------------------------------------------------

  /** Everyone, the active ones first: past days keep their names. */
  async staff(organizationId: string): Promise<StaffDto[]> {
    const rows = await this.database.db
      .selectFrom('app.staff')
      .select(['id', 'name', 'commission_basis_points', 'status'])
      .where('organization_id', '=', organizationId)
      .orderBy('status')
      .orderBy('created_at')
      .orderBy('id')
      .execute();
    return rows.map(toStaff);
  }

  async createStaff(
    tenant: TenantContext,
    user: AuthContext,
    input: CreateStaffInput,
    requestId: string | null,
  ): Promise<{ staff: StaffDto; replayed: boolean }> {
    const organizationId = tenant.organizationId;
    try {
      return await this.database.db.transaction().execute(async (trx) => {
        const previous = await trx
          .selectFrom('app.staff')
          .selectAll()
          .where('organization_id', '=', organizationId)
          .where('client_operation_id', '=', input.clientOperationId)
          .executeTakeFirst();
        if (previous) return { staff: toStaff(previous), replayed: true };
        const row = await trx
          .insertInto('app.staff')
          .values({
            organization_id: organizationId,
            name: input.name,
            commission_basis_points: input.commissionBasisPoints,
            client_operation_id: input.clientOperationId,
            created_by: user.userId,
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        await this.audit.record(trx, {
          organizationId,
          actorType: 'user',
          actorId: user.userId,
          action: 'staff.created',
          targetType: 'staff',
          targetId: row.id,
          metadata: {
            name: row.name,
            commissionBasisPoints: row.commission_basis_points,
          },
          requestId,
        });
        return { staff: toStaff(row), replayed: false };
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) throw nameTaken();
      throw error;
    }
  }

  async updateStaff(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: UpdateStaffInput,
    requestId: string | null,
  ): Promise<StaffDto> {
    const organizationId = tenant.organizationId;
    if (!UUID_RE.test(id)) throw staffNotFound();
    try {
      return await this.database.db.transaction().execute(async (trx) => {
        const row = await trx
          .updateTable('app.staff')
          .set({
            name: input.name,
            commission_basis_points: input.commissionBasisPoints,
            status: input.status,
          })
          .where('organization_id', '=', organizationId)
          .where('id', '=', id)
          .returningAll()
          .executeTakeFirst();
        if (!row) throw staffNotFound();
        await this.audit.record(trx, {
          organizationId,
          actorType: 'user',
          actorId: user.userId,
          action: 'staff.updated',
          targetType: 'staff',
          targetId: id,
          metadata: { ...input, name: row.name },
          requestId,
        });
        return toStaff(row);
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) throw nameTaken();
      throw error;
    }
  }

  /**
   * What each did from one day to another: appointments paid, their
   * services and her share as frozen that day. A cancelled sale earns
   * nothing.
   */
  async earnings(
    organizationId: string,
    from: string,
    to: string,
  ): Promise<StaffEarningsDto[]> {
    const staff = await this.staff(organizationId);
    const { rows } = await sql<{
      staff_id: string;
      appointments: string;
      services: string;
      commission: string;
    }>`
      select o.staff_id,
             count(*) as appointments,
             coalesce(sum((
               select sum((line->>'lineTotal')::bigint)
                 from jsonb_array_elements(o.lines) as line
                where (line->>'service')::boolean
             )), 0) as services,
             coalesce(sum(o.commission_amount), 0) as commission
        from app.orders o
        join app.organizations g on g.id = o.organization_id
        join app.sales s
          on s.organization_id = o.organization_id and s.id = o.sale_id
       where o.organization_id = ${organizationId}
         and o.staff_id is not null
         and o.status = 'delivered'
         and s.status = 'completed'
         and (o.delivered_at at time zone g.timezone)::date
             between ${from}::date and ${to}::date
       group by o.staff_id`.execute(this.database.db);
    const byStaff = new Map(rows.map((row) => [row.staff_id, row]));
    return staff
      .map((person) => {
        const row = byStaff.get(person.id);
        return {
          staff: person,
          appointments: toNumber(row?.appointments ?? 0),
          services: toNumber(row?.services ?? 0),
          commission: toNumber(row?.commission ?? 0),
        };
      })
      .filter((e) => e.staff.status === 'active' || e.appointments > 0);
  }

  async share(
    organizationId: string,
    orderId: string,
  ): Promise<AppointmentShareDto | null> {
    const row = UUID_RE.test(orderId)
      ? await this.database.db
          .selectFrom('app.orders as o')
          .leftJoin('app.staff as t', (join) =>
            join
              .onRef('t.organization_id', '=', 'o.organization_id')
              .onRef('t.id', '=', 'o.staff_id'),
          )
          .select([
            'o.lines',
            'o.items_total',
            'o.commission_basis_points',
            'o.commission_amount',
            't.name',
          ])
          .where('o.organization_id', '=', organizationId)
          .where('o.id', '=', orderId)
          .executeTakeFirst()
      : undefined;
    if (!row) throw notFound('ORDER_NOT_FOUND', 'Rendez-vous introuvable.');
    if (row.commission_basis_points === null || row.name === null) return null;
    const commission = toNumber(row.commission_amount ?? 0);
    return {
      name: row.name,
      basisPoints: row.commission_basis_points,
      services: row.lines
        .filter((line) => line.service)
        .reduce((sum, line) => sum + line.lineTotal, 0),
      commission,
      salon: toNumber(row.items_total) - commission,
    };
  }

  // --- Visits ---------------------------------------------------------------

  /** Days with a purchase, at the till or by appointment. */
  private async visitRows(
    organizationId: string,
    customerId: string | null,
    awaited: boolean,
  ) {
    const { rows } = await sql<{
      id: string;
      name: string;
      phone: string;
      visits: string;
      first_on: string | null;
      last_on: string | null;
      today: string;
    }>`
      select c.id, c.name, c.phone,
             count(distinct (s.occurred_at at time zone g.timezone)::date) as visits,
             min((s.occurred_at at time zone g.timezone)::date)::text as first_on,
             max((s.occurred_at at time zone g.timezone)::date)::text as last_on,
             (now() at time zone g.timezone)::date::text as today
        from app.customers c
        join app.organizations g on g.id = c.organization_id
        left join app.sales s
          on s.organization_id = c.organization_id
         and s.customer_id = c.id and s.status = 'completed'
       where c.organization_id = ${organizationId}
         and c.status = 'active'
         ${customerId ? sql`and c.id = ${customerId}` : sql``}
         ${
           awaited
             ? sql`and not exists (
                 select 1 from app.orders o
                  where o.organization_id = c.organization_id
                    and o.customer_id = c.id
                    and o.status in ('received', 'in_preparation', 'ready'))`
             : sql``
         }
       group by c.id, c.name, c.phone, g.timezone`.execute(this.database.db);
    return rows;
  }

  private toVisits(
    row: Awaited<ReturnType<SalonService['visitRows']>>[number],
    settings: SalonSettingsDto,
    lastShade: CustomerVisitsDto['lastShade'],
  ): CustomerVisitsDto {
    const visits = toNumber(row.visits);
    const usualWeeks = usualWeeksOf(visits, row.first_on, row.last_on);
    return {
      customer: { id: row.id, name: row.name, phone: row.phone },
      visits,
      lastVisitOn: row.last_on,
      usualWeeks,
      returnWeeks: usualWeeks ?? settings.returnAfterWeeks,
      lastShade,
    };
  }

  async visits(
    organizationId: string,
    customerId: string,
  ): Promise<CustomerVisitsDto> {
    if (!UUID_RE.test(customerId)) throw customerNotFound();
    const [[row], settings, shade] = await Promise.all([
      this.visitRows(organizationId, customerId, false),
      this.settings(organizationId),
      sql<{ shade: string; day: string }>`
        select line->>'shade' as shade, o.due_on::text as day
          from app.orders o, jsonb_array_elements(o.lines) as line
         where o.organization_id = ${organizationId}
           and o.customer_id = ${customerId}
           and o.status = 'delivered'
           and line->>'shade' is not null
         order by o.due_on desc, o.created_at desc
         limit 1`.execute(this.database.db),
    ]);
    if (!row) throw customerNotFound();
    const last = shade.rows[0];
    return this.toVisits(
      row,
      settings,
      last
        ? {
            shade: last.shade as NonNullable<
              CustomerVisitsDto['lastShade']
            >['shade'],
            on: last.day,
          }
        : null,
    );
  }

  /**
   * Customers whose usual time has passed, without an appointment to come:
   * those away for the longest first.
   */
  async recalls(organizationId: string): Promise<CustomerVisitsDto[]> {
    const [rows, settings] = await Promise.all([
      this.visitRows(organizationId, null, true),
      this.settings(organizationId),
    ]);
    return rows
      .filter((row) => row.last_on)
      .map((row) => ({ row, dto: this.toVisits(row, settings, null) }))
      .filter(
        ({ row, dto }) =>
          (Date.parse(row.today) - Date.parse(row.last_on!)) / 86_400_000 >=
          dto.returnWeeks * 7,
      )
      .sort((a, b) => a.row.last_on!.localeCompare(b.row.last_on!))
      .slice(0, RECALLS_SHOWN)
      .map(({ dto }) => dto);
  }

  /** Everyone who came, the most faithful first: the loyalty cards. */
  async regulars(organizationId: string): Promise<CustomerVisitsDto[]> {
    const [rows, settings] = await Promise.all([
      this.visitRows(organizationId, null, false),
      this.settings(organizationId),
    ]);
    return rows
      .map((row) => this.toVisits(row, settings, null))
      .filter((dto) => dto.visits > 0)
      .sort(
        (a, b) =>
          b.visits - a.visits || a.customer.name.localeCompare(b.customer.name),
      )
      .slice(0, RECALLS_SHOWN);
  }
}
