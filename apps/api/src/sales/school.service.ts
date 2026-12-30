import { HttpStatus, Injectable } from '@nestjs/common';
import {
  dueOf,
  familyName,
  familyStateOf,
  feesOf,
  formatAmount,
  lateOf,
  ofMonth,
  SCHOOL_DEFAULTS,
  schoolYearLabel,
  schoolYearOf,
  shareFees,
  yearMonths,
  type EnrollInput,
  type FamilyDto,
  type FamilySummaryDto,
  type FeePart,
  type PayFeesInput,
  type PupilDto,
  type RegistrationsDto,
  type RollCallInput,
  type SaleDto,
  type SchoolClassDto,
  type SchoolClassInput,
  type SchoolClassPageDto,
  type SchoolDto,
  type SchoolSettingsDto,
  type SchoolSettingsInput,
  type UpdateEnrollmentInput,
  type UpdateSchoolClassInput,
} from '@nagaw/shared';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service.js';
import {
  conflict,
  invalid,
  lockOrganization,
  nameTaken,
  notFound,
  toNumber,
  UUID_RE,
  type Executor,
} from '../catalog/catalog.errors.js';
import { ApiException } from '../common/api-exception.js';
import type { AuthContext, TenantContext } from '../common/request-context.js';
import { today } from '../common/today.js';
import { DatabaseService } from '../database/database.service.js';
import { pgErrorCode, UNIQUE_VIOLATION } from '../database/pg-errors.js';
import { SalesService } from './sales.service.js';

const MAX_CLASSES = 100;
const OWING_SHOWN = 3;
const RECEIPTS_SHOWN = 12;

const classNotFound = () => notFound('CLASS_NOT_FOUND', 'Classe introuvable.');
const familyNotFound = () =>
  notFound('FAMILY_NOT_FOUND', 'Famille introuvable.');
const pupilNotFound = () => notFound('PUPIL_NOT_FOUND', 'Élève introuvable.');

/** The school year as the shop lives it. */
interface Year {
  settings: SchoolSettingsDto;
  year: number;
  months: string[];
  today: string;
  currency: string;
}

const partsKey = (parts: readonly FeePart[]) =>
  parts.map((p) => `${p.enrollmentId}|${p.month}|${p.amount}`).join(';');

/**
 * A school (ADR-093). What a family owes is never stored: it follows the
 * classes, the months gone by and the sales that paid them.
 */
@Injectable()
export class SchoolService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly sales: SalesService,
  ) {}

  // --- The year -------------------------------------------------------------

  private async year(
    executor: Executor,
    organizationId: string,
    writes = false,
  ): Promise<Year> {
    const [shop, row] = await Promise.all([
      executor
        .selectFrom('app.organizations')
        .select(['timezone', 'trade', 'default_currency'])
        .where('id', '=', organizationId)
        .executeTakeFirstOrThrow(),
      executor
        .selectFrom('app.school_settings')
        .select(['start_month', 'months', 'due_day'])
        .where('organization_id', '=', organizationId)
        .executeTakeFirst(),
    ]);
    if (writes && shop.trade !== 'ecole')
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'TRADE_NOT_ALLOWED',
        'Les classes et les élèves sont réservés aux écoles (Paramètres › Mon métier).',
      );
    const settings = row
      ? { startMonth: row.start_month, months: row.months, dueDay: row.due_day }
      : SCHOOL_DEFAULTS;
    const day = today(shop.timezone);
    const year = schoolYearOf(day, settings);
    return {
      settings,
      year,
      months: yearMonths(year, settings),
      today: day,
      currency: shop.default_currency,
    };
  }

  async updateSettings(
    tenant: TenantContext,
    user: AuthContext,
    input: SchoolSettingsInput,
    requestId: string | null,
  ): Promise<SchoolSettingsDto> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const values = {
        start_month: input.startMonth,
        months: input.months,
        due_day: input.dueDay,
        updated_by: user.userId,
      };
      await trx
        .insertInto('app.school_settings')
        .values({ organization_id: organizationId, ...values })
        .onConflict((oc) => oc.column('organization_id').doUpdateSet(values))
        .execute();
      await this.record(
        trx,
        tenant,
        user,
        'school.settings_updated',
        ['organization', organizationId],
        { ...input },
        requestId,
      );
    });
    return input;
  }

  private record(
    trx: Executor,
    tenant: TenantContext,
    user: AuthContext,
    action: string,
    [targetType, targetId]: [string, string],
    metadata: Record<string, unknown>,
    requestId: string | null,
  ) {
    return this.audit.record(trx, {
      organizationId: tenant.organizationId,
      actorType: 'user',
      actorId: user.userId,
      action,
      targetType,
      targetId,
      metadata,
      requestId,
    });
  }

  // --- The pupils -----------------------------------------------------------

  private async pupils(
    executor: Executor,
    organizationId: string,
    { year, settings, today: day }: Year,
    only: { customerId?: string; classId?: string; enrollmentId?: string } = {},
  ): Promise<PupilDto[]> {
    const rows = await executor
      .selectFrom('app.enrollments as e')
      .innerJoin('app.students as s', (join) =>
        join
          .onRef('s.organization_id', '=', 'e.organization_id')
          .onRef('s.id', '=', 'e.student_id'),
      )
      .innerJoin('app.school_classes as c', (join) =>
        join
          .onRef('c.organization_id', '=', 'e.organization_id')
          .onRef('c.id', '=', 'e.class_id'),
      )
      .innerJoin('app.customers as p', (join) =>
        join
          .onRef('p.organization_id', '=', 's.organization_id')
          .onRef('p.id', '=', 's.customer_id'),
      )
      .select([
        'e.id',
        'e.student_id',
        'e.status',
        'e.monthly_fee',
        'e.registration_fee',
        'e.created_at',
        's.first_name',
        's.last_name',
        'c.id as class_id',
        'c.name as class_name',
        'p.id as parent_id',
        'p.name as parent_name',
        'p.phone as parent_phone',
        sql<string>`to_char(e.first_month, 'YYYY-MM')`.as('first_month'),
        sql<string | null>`to_char(e.last_month, 'YYYY-MM')`.as('last_month'),
        sql<string>`to_char(e.created_at at time zone (select timezone from app.organizations where id = e.organization_id), 'YYYY-MM-DD')`.as(
          'since',
        ),
      ])
      .where('e.organization_id', '=', organizationId)
      .where('e.school_year', '=', year)
      .where('e.status', '<>', 'cancelled')
      .$if(only.customerId !== undefined, (q) =>
        q.where('s.customer_id', '=', only.customerId!),
      )
      .$if(only.classId !== undefined, (q) =>
        q.where('e.class_id', '=', only.classId!),
      )
      .$if(only.enrollmentId !== undefined, (q) =>
        q.where('e.id', '=', only.enrollmentId!),
      )
      .orderBy('s.first_name')
      .orderBy('s.last_name')
      .orderBy('e.id')
      .execute();
    if (rows.length === 0) return [];
    const payments = await executor
      .selectFrom('app.school_payments as f')
      .innerJoin('app.sales as v', (join) =>
        join
          .onRef('v.organization_id', '=', 'f.organization_id')
          .onRef('v.id', '=', 'f.sale_id'),
      )
      .select(['f.enrollment_id', 'f.amount', 'f.price', 'v.status'])
      .select(sql<string | null>`to_char(f.month, 'YYYY-MM')`.as('month'))
      .where('f.organization_id', '=', organizationId)
      .where(
        'f.enrollment_id',
        'in',
        rows.map((row) => row.id),
      )
      .execute();
    const byPupil = new Map<string, typeof payments>();
    for (const payment of payments)
      byPupil.set(payment.enrollment_id, [
        ...(byPupil.get(payment.enrollment_id) ?? []),
        payment,
      ]);
    return rows.map((row): PupilDto => {
      const pupil = {
        monthlyFee: toNumber(row.monthly_fee),
        registrationFee: toNumber(row.registration_fee),
        firstMonth: row.first_month,
        lastMonth: row.last_month,
      };
      const status = row.status as 'pending' | 'active';
      // Nothing is asked before the school said yes.
      const fees =
        status === 'pending'
          ? []
          : feesOf(
              { ...pupil, since: row.since },
              (byPupil.get(row.id) ?? []).map((p) => ({
                month: p.month,
                amount: toNumber(p.amount),
                price: toNumber(p.price),
                cancelled: p.status === 'cancelled',
              })),
              year,
              settings,
              day,
            );
      return {
        enrollmentId: row.id,
        studentId: row.student_id,
        firstName: row.first_name,
        lastName: row.last_name,
        class: { id: row.class_id, name: row.class_name },
        status,
        ...pupil,
        parent: {
          id: row.parent_id,
          name: row.parent_name,
          phone: row.parent_phone,
        },
        fees,
        late: lateOf(fees),
        due: dueOf(fees),
      };
    });
  }

  /** In a class today: registered, and not gone. */
  private static present(pupil: PupilDto, day: string): boolean {
    return (
      pupil.status === 'active' &&
      (pupil.lastMonth === null || pupil.lastMonth >= day.slice(0, 7))
    );
  }

  private async summaries(
    executor: Executor,
    organizationId: string,
    year: Year,
    pupils: readonly PupilDto[],
  ): Promise<FamilySummaryDto[]> {
    const families = new Map<string, PupilDto[]>();
    for (const pupil of pupils)
      if (pupil.status === 'active')
        families.set(pupil.parent.id, [
          ...(families.get(pupil.parent.id) ?? []),
          pupil,
        ]);
    if (families.size === 0) return [];
    const ids = [...families.keys()];
    const [promises, reminders] = await Promise.all([
      executor
        .selectFrom('app.school_promises as r')
        .innerJoin('app.sales as v', (join) =>
          join
            .onRef('v.organization_id', '=', 'r.organization_id')
            .onRef('v.id', '=', 'r.sale_id'),
        )
        .distinctOn('r.customer_id')
        .select(['r.customer_id', 'r.amount'])
        .select(sql<string>`r.due_on::text`.as('due_on'))
        .where('r.organization_id', '=', organizationId)
        .where('r.customer_id', 'in', ids)
        .where('v.status', '=', 'completed')
        .orderBy('r.customer_id')
        .orderBy('r.created_at', 'desc')
        .execute(),
      executor
        .selectFrom('app.school_reminders as r')
        .innerJoin('app.organizations as o', 'o.id', 'r.organization_id')
        .select('r.customer_id')
        .select(
          sql<string>`to_char(max(r.created_at) at time zone o.timezone, 'YYYY-MM-DD')`.as(
            'day',
          ),
        )
        .where('r.organization_id', '=', organizationId)
        .where('r.customer_id', 'in', ids)
        .groupBy(['r.customer_id', 'o.timezone'])
        .execute(),
    ]);
    const promised = new Map(promises.map((row) => [row.customer_id, row]));
    const reminded = new Map(
      reminders.map((row) => [row.customer_id, row.day]),
    );
    return [...families]
      .map(([customerId, children]): FamilySummaryDto => {
        const late = children.reduce((sum, child) => sum + child.late, 0);
        const due = children.reduce((sum, child) => sum + child.due, 0);
        const said = promised.get(customerId);
        // A promise lives until its day, or until all is paid.
        const promise =
          said && due > 0 && said.due_on >= year.today
            ? { amount: toNumber(said.amount), dueOn: said.due_on }
            : null;
        const { parent } = children[0]!;
        return {
          customerId,
          name: familyName(parent.name, children),
          parent: { name: parent.name, phone: parent.phone },
          children: children.map((child) => ({
            firstName: child.firstName,
            className: child.class.name,
          })),
          late,
          due,
          state: familyStateOf({ late, due, promise, today: year.today }),
          promise,
          remindedOn: reminded.get(customerId) ?? null,
        };
      })
      .sort(
        (a, b) =>
          b.late - a.late ||
          b.due - a.due ||
          a.name.localeCompare(b.name, 'fr'),
      );
  }

  private classes(executor: Executor, organizationId: string, id?: string) {
    return executor
      .selectFrom('app.school_classes')
      .select(['id', 'name', 'section', 'monthly_fee', 'registration_fee'])
      .where('organization_id', '=', organizationId)
      .where('archived_at', 'is', null)
      .$if(id !== undefined, (q) => q.where('id', '=', id!))
      .orderBy('position')
      .orderBy('created_at')
      .orderBy('id')
      .execute();
  }

  private static classDto(
    row: Awaited<ReturnType<SchoolService['classes']>>[number],
    pupils: readonly PupilDto[],
    lateFamilies: ReadonlySet<string>,
  ): SchoolClassDto {
    const mine = pupils.filter((pupil) => pupil.class.id === row.id);
    return {
      id: row.id,
      name: row.name,
      section: row.section,
      monthlyFee: toNumber(row.monthly_fee),
      registrationFee: toNumber(row.registration_fee),
      pupils: mine.length,
      late: mine.filter(
        (pupil) => pupil.late > 0 && lateFamilies.has(pupil.parent.id),
      ).length,
    };
  }

  async overview(organizationId: string): Promise<SchoolDto> {
    const db = this.database.db;
    const year = await this.year(db, organizationId);
    const [classes, all] = await Promise.all([
      this.classes(db, organizationId),
      this.pupils(db, organizationId, year),
    ]);
    const families = await this.summaries(db, organizationId, year, all);
    const late = new Set(
      families.flatMap((f) => (f.state === 'late' ? [f.customerId] : [])),
    );
    const present = all.filter((p) => SchoolService.present(p, year.today));
    const month = year.today.slice(0, 7);
    return {
      settings: year.settings,
      year: schoolYearLabel(year.year, year.settings),
      months: year.months,
      month: year.months.includes(month) ? month : year.months[0]!,
      today: year.today,
      classes: classes.map((row) => SchoolService.classDto(row, present, late)),
      pupils: present.length,
      latePupils: present.filter(
        (pupil) => pupil.late > 0 && late.has(pupil.parent.id),
      ).length,
      lateFamilies: late.size,
      pending: all.filter((pupil) => pupil.status === 'pending'),
      owing: families.filter((f) => f.due > 0).slice(0, OWING_SHOWN),
    };
  }

  async families(organizationId: string): Promise<FamilySummaryDto[]> {
    const db = this.database.db;
    const year = await this.year(db, organizationId);
    return this.summaries(
      db,
      organizationId,
      year,
      await this.pupils(db, organizationId, year),
    );
  }

  async family(organizationId: string, id: string): Promise<FamilyDto> {
    if (!UUID_RE.test(id)) throw familyNotFound();
    const db = this.database.db;
    const year = await this.year(db, organizationId);
    const pupils = await this.pupils(db, organizationId, year, {
      customerId: id,
    });
    const [first] = pupils;
    if (!first) throw familyNotFound();
    const [summary] = await this.summaries(db, organizationId, year, pupils);
    const receipts = await db
      .selectFrom('app.sales as v')
      .select(['v.id', 'v.sale_number', 'v.status', 'v.occurred_at', 'v.total'])
      .where('v.organization_id', '=', organizationId)
      .where('v.customer_id', '=', id)
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('app.school_payments as f')
            .select('f.id')
            .whereRef('f.organization_id', '=', 'v.organization_id')
            .whereRef('f.sale_id', '=', 'v.id'),
        ),
      )
      .orderBy('v.occurred_at', 'desc')
      .limit(RECEIPTS_SHOWN)
      .execute();
    return {
      // Every child still « À valider »: nothing is asked yet.
      ...(summary ?? {
        customerId: id,
        name: familyName(first.parent.name, pupils),
        parent: { name: first.parent.name, phone: first.parent.phone },
        children: [],
        late: 0,
        due: 0,
        state: 'ok' as const,
        promise: null,
        remindedOn: null,
      }),
      pupils,
      months: year.months,
      settings: year.settings,
      today: year.today,
      receipts: receipts.map((sale) => ({
        saleId: sale.id,
        number: sale.sale_number,
        amount: toNumber(sale.total),
        at: sale.occurred_at.toISOString(),
        cancelled: sale.status === 'cancelled',
      })),
    };
  }

  // --- The classes ----------------------------------------------------------

  async classPage(
    organizationId: string,
    id: string,
  ): Promise<SchoolClassPageDto> {
    if (!UUID_RE.test(id)) throw classNotFound();
    const db = this.database.db;
    const [row] = await this.classes(db, organizationId, id);
    if (!row) throw classNotFound();
    const year = await this.year(db, organizationId);
    const [all, rollCall] = await Promise.all([
      this.pupils(db, organizationId, year, { classId: id }),
      db
        .selectFrom('app.school_roll_calls')
        .select(['absent', 'updated_at'])
        .where('organization_id', '=', organizationId)
        .where('class_id', '=', id)
        .where('day', '=', sql<Date>`${year.today}::date`)
        .executeTakeFirst(),
    ]);
    const pupils = all.filter((p) => SchoolService.present(p, year.today));
    // A family that gave a day is not late, whatever the class says.
    const late = new Set(
      (await this.summaries(db, organizationId, year, pupils)).flatMap((f) =>
        f.state === 'late' ? [f.customerId] : [],
      ),
    );
    return {
      class: SchoolService.classDto(row, pupils, late),
      pupils,
      rollCall: rollCall
        ? {
            day: year.today,
            absent: rollCall.absent,
            takenAt: rollCall.updated_at.toISOString(),
          }
        : null,
      today: year.today,
    };
  }

  async createClass(
    tenant: TenantContext,
    user: AuthContext,
    input: SchoolClassInput,
    requestId: string | null,
  ): Promise<void> {
    const organizationId = tenant.organizationId;
    try {
      await this.database.db.transaction().execute(async (trx) => {
        await lockOrganization(trx, organizationId);
        await this.year(trx, organizationId, true);
        const { count, last } = await trx
          .selectFrom('app.school_classes')
          .select((eb) => [
            eb.fn.countAll<string>().as('count'),
            eb.fn.max('position').as('last'),
          ])
          .where('organization_id', '=', organizationId)
          .where('archived_at', 'is', null)
          .executeTakeFirstOrThrow();
        if (Number(count) >= MAX_CLASSES)
          throw invalid('name', `${MAX_CLASSES} classes au plus.`);
        const { id } = await trx
          .insertInto('app.school_classes')
          .values({
            organization_id: organizationId,
            name: input.name,
            section: input.section,
            monthly_fee: input.monthlyFee,
            registration_fee: input.registrationFee,
            position: (last ?? 0) + 1,
            created_by: user.userId,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await this.record(
          trx,
          tenant,
          user,
          'school.class_created',
          ['school_class', id],
          { ...input },
          requestId,
        );
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION)
        throw nameTaken('Une autre classe');
      throw error;
    }
  }

  async updateClass(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: UpdateSchoolClassInput,
    requestId: string | null,
  ): Promise<void> {
    if (!UUID_RE.test(id)) throw classNotFound();
    const organizationId = tenant.organizationId;
    try {
      await this.database.db.transaction().execute(async (trx) => {
        const row = await trx
          .selectFrom('app.school_classes')
          .select(['id', 'name'])
          .where('organization_id', '=', organizationId)
          .where('id', '=', id)
          .where('archived_at', 'is', null)
          .forUpdate()
          .executeTakeFirst();
        if (!row) throw classNotFound();
        if (input.archived) {
          const year = await this.year(trx, organizationId);
          const pupils = await this.pupils(trx, organizationId, year, {
            classId: id,
          });
          if (pupils.length > 0)
            throw conflict(
              'CLASS_NOT_EMPTY',
              'Cette classe a encore des élèves : changez-les d’abord de classe.',
            );
        }
        await trx
          .updateTable('app.school_classes')
          .set({
            ...(input.name !== undefined && { name: input.name }),
            ...(input.section && { section: input.section }),
            ...(input.monthlyFee !== undefined && {
              monthly_fee: input.monthlyFee,
            }),
            ...(input.registrationFee !== undefined && {
              registration_fee: input.registrationFee,
            }),
            ...(input.archived && { archived_at: new Date() }),
          })
          .where('organization_id', '=', organizationId)
          .where('id', '=', id)
          .execute();
        await this.record(
          trx,
          tenant,
          user,
          input.archived ? 'school.class_removed' : 'school.class_updated',
          ['school_class', id],
          { was: row.name, ...input },
          requestId,
        );
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION)
        throw nameTaken('Une autre classe');
      throw error;
    }
  }

  /** « Appel en un geste »: today, only the absent. */
  async callRoll(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: RollCallInput,
    requestId: string | null,
  ): Promise<SchoolClassPageDto> {
    const organizationId = tenant.organizationId;
    const page = await this.classPage(organizationId, id);
    const known = new Set(page.pupils.map((pupil) => pupil.studentId));
    const absent = [...new Set(input.absent)];
    if (absent.some((student) => !known.has(student)))
      throw invalid('absent', 'Un élève n’est plus dans cette classe.');
    await this.database.db.transaction().execute(async (trx) => {
      await this.year(trx, organizationId, true);
      const values = {
        absent: JSON.stringify(absent),
        pupils: known.size,
        taken_by: user.userId,
      };
      await trx
        .insertInto('app.school_roll_calls')
        .values({
          organization_id: organizationId,
          class_id: id,
          day: page.today,
          ...values,
        })
        .onConflict((oc) =>
          oc
            .columns(['organization_id', 'class_id', 'day'])
            .doUpdateSet(values),
        )
        .execute();
      await this.record(
        trx,
        tenant,
        user,
        'school.roll_called',
        ['school_class', id],
        { day: page.today, absent: absent.length, pupils: known.size },
        requestId,
      );
    });
    return this.classPage(organizationId, id);
  }

  // --- The registrations ----------------------------------------------------

  async registrations(organizationId: string): Promise<RegistrationsDto> {
    const db = this.database.db;
    const year = await this.year(db, organizationId);
    const [all, former] = await Promise.all([
      this.pupils(db, organizationId, year),
      db
        .selectFrom('app.enrollments as e')
        .innerJoin('app.students as s', (join) =>
          join
            .onRef('s.organization_id', '=', 'e.organization_id')
            .onRef('s.id', '=', 'e.student_id'),
        )
        .innerJoin('app.school_classes as c', (join) =>
          join
            .onRef('c.organization_id', '=', 'e.organization_id')
            .onRef('c.id', '=', 'e.class_id'),
        )
        .innerJoin('app.customers as p', (join) =>
          join
            .onRef('p.organization_id', '=', 's.organization_id')
            .onRef('p.id', '=', 's.customer_id'),
        )
        .select([
          's.id',
          's.first_name',
          's.last_name',
          'c.name as class_name',
          'p.id as parent_id',
          'p.name as parent_name',
          'p.phone as parent_phone',
        ])
        .where('e.organization_id', '=', organizationId)
        .where('e.school_year', '=', year.year - 1)
        .where('e.status', '=', 'active')
        .where('e.last_month', 'is', null)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom('app.enrollments as n')
                .select('n.id')
                .whereRef('n.organization_id', '=', 'e.organization_id')
                .whereRef('n.student_id', '=', 'e.student_id')
                .where('n.school_year', '=', year.year)
                .where('n.status', '<>', 'cancelled'),
            ),
          ),
        )
        .orderBy('c.position')
        .orderBy('s.first_name')
        .execute(),
    ]);
    return {
      year: schoolYearLabel(year.year, year.settings),
      months: year.months,
      pending: all.filter((pupil) => pupil.status === 'pending'),
      former: former.map((row) => ({
        studentId: row.id,
        firstName: row.first_name,
        lastName: row.last_name,
        className: row.class_name,
        parent: {
          id: row.parent_id,
          name: row.parent_name,
          phone: row.parent_phone,
        },
      })),
    };
  }

  private async openClass(trx: Executor, organizationId: string, id: string) {
    const [row] = await this.classes(trx, organizationId, id);
    if (!row) throw invalid('classId', 'Classe inconnue ou retirée.');
    return row;
  }

  async enroll(
    tenant: TenantContext,
    user: AuthContext,
    input: EnrollInput,
    requestId: string | null,
  ): Promise<{ customerId: string; replayed: boolean }> {
    const organizationId = tenant.organizationId;
    const previous = () =>
      this.database.db
        .selectFrom('app.enrollments as e')
        .innerJoin('app.students as s', 's.id', 'e.student_id')
        .select('s.customer_id')
        .where('e.organization_id', '=', organizationId)
        .where('e.client_operation_id', '=', input.clientOperationId)
        .executeTakeFirst();
    const known = await previous();
    if (known) return { customerId: known.customer_id, replayed: true };
    try {
      return await this.database.db.transaction().execute(async (trx) => {
        const year = await this.year(trx, organizationId, true);
        const schoolClass = await this.openClass(
          trx,
          organizationId,
          input.classId,
        );
        const month = year.today.slice(0, 7);
        const firstMonth =
          input.firstMonth ??
          (year.months.includes(month) ? month : year.months[0]!);
        if (!year.months.includes(firstMonth))
          throw invalid('firstMonth', 'Ce mois n’est pas dans l’année.');
        let student: { id: string; customer_id: string } | undefined;
        if (input.studentId) {
          student = await trx
            .selectFrom('app.students')
            .select(['id', 'customer_id'])
            .where('organization_id', '=', organizationId)
            .where('id', '=', input.studentId)
            .executeTakeFirst();
          if (!student) throw invalid('studentId', 'Élève inconnu.');
        } else {
          const parent = await trx
            .selectFrom('app.customers')
            .select('status')
            .where('organization_id', '=', organizationId)
            .where('id', '=', input.customerId!)
            .executeTakeFirst();
          if (parent?.status !== 'active')
            throw invalid('customerId', 'Parent inconnu.');
          student = await trx
            .insertInto('app.students')
            .values({
              organization_id: organizationId,
              customer_id: input.customerId!,
              first_name: input.firstName,
              last_name: input.lastName,
              created_by: user.userId,
            })
            .returning(['id', 'customer_id'])
            .executeTakeFirstOrThrow();
        }
        const { id } = await trx
          .insertInto('app.enrollments')
          .values({
            organization_id: organizationId,
            student_id: student.id,
            class_id: input.classId,
            school_year: year.year,
            status: input.pending ? 'pending' : 'active',
            monthly_fee: input.monthlyFee ?? toNumber(schoolClass.monthly_fee),
            registration_fee:
              input.registrationFee ?? toNumber(schoolClass.registration_fee),
            first_month: `${firstMonth}-01`,
            client_operation_id: input.clientOperationId,
            created_by: user.userId,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        // No name of a child in the journal: who looks finds it on the page.
        await this.record(
          trx,
          tenant,
          user,
          'school.enrolled',
          ['enrollment', id],
          {
            class: schoolClass.name,
            year: schoolYearLabel(year.year, year.settings),
            pending: input.pending,
          },
          requestId,
        );
        return { customerId: student.customer_id, replayed: false };
      });
    } catch (error) {
      if (pgErrorCode(error) !== UNIQUE_VIOLATION) throw error;
      const same = await previous();
      if (same) return { customerId: same.customer_id, replayed: true };
      throw conflict(
        'ALREADY_ENROLLED',
        'Cet élève est déjà inscrit cette année.',
      );
    }
  }

  async updateEnrollment(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: UpdateEnrollmentInput,
    requestId: string | null,
  ): Promise<string> {
    if (!UUID_RE.test(id)) throw pupilNotFound();
    const organizationId = tenant.organizationId;
    return this.database.db.transaction().execute(async (trx) => {
      const row = await trx
        .selectFrom('app.enrollments')
        .select(['id', 'student_id', 'status'])
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .where('status', '<>', 'cancelled')
        .forUpdate()
        .executeTakeFirst();
      if (!row) throw pupilNotFound();
      const year = await this.year(trx, organizationId, true);
      const [pupil] = await this.pupils(trx, organizationId, year, {
        enrollmentId: id,
      });
      // An earlier year is closed.
      if (!pupil) throw pupilNotFound();
      if (input.classId)
        await this.openClass(trx, organizationId, input.classId);
      if (input.status === 'cancelled' && pupil.fees.some((f) => f.paid > 0))
        throw conflict(
          'ALREADY_PAID',
          'Cette inscription a déjà été payée : dites plutôt que l’élève quitte l’école.',
        );
      if (input.lastMonth) {
        if (
          !year.months.includes(input.lastMonth) ||
          input.lastMonth < pupil.firstMonth
        )
          throw invalid('lastMonth', 'Ce mois n’est pas dans son année.');
        const after = pupil.fees.find(
          (fee) =>
            fee.month !== null && fee.month > input.lastMonth! && fee.paid > 0,
        );
        if (after)
          throw invalid(
            'lastMonth',
            `Le mois ${ofMonth(after.month!)} est déjà payé.`,
          );
      }
      const changes = {
        ...(input.status && { status: input.status }),
        ...(input.classId && { class_id: input.classId }),
        ...(input.monthlyFee !== undefined && {
          monthly_fee: input.monthlyFee,
        }),
        ...(input.lastMonth !== undefined && {
          last_month: input.lastMonth && `${input.lastMonth}-01`,
        }),
      };
      if (Object.keys(changes).length > 0)
        await trx
          .updateTable('app.enrollments')
          .set(changes)
          .where('organization_id', '=', organizationId)
          .where('id', '=', id)
          .execute();
      if (input.firstName || input.lastName)
        await trx
          .updateTable('app.students')
          .set({
            ...(input.firstName && { first_name: input.firstName }),
            ...(input.lastName && { last_name: input.lastName }),
          })
          .where('organization_id', '=', organizationId)
          .where('id', '=', row.student_id)
          .execute();
      await this.record(
        trx,
        tenant,
        user,
        'school.enrollment_updated',
        ['enrollment', id],
        {
          class: pupil.class.name,
          ...(input.status && { status: input.status }),
          ...(input.monthlyFee !== undefined && {
            monthlyFee: input.monthlyFee,
          }),
          ...(input.lastMonth !== undefined && { lastMonth: input.lastMonth }),
          fields: Object.keys(input),
        },
        requestId,
      );
      return pupil.parent.id;
    });
  }

  // --- The money ------------------------------------------------------------

  /** One payment, several children, one receipt: an ordinary sale. */
  async pay(
    tenant: TenantContext,
    user: AuthContext,
    customerId: string,
    input: PayFeesInput,
    requestId: string | null,
  ): Promise<{ sale: SaleDto; replayed: boolean }> {
    if (!UUID_RE.test(customerId)) throw familyNotFound();
    const organizationId = tenant.organizationId;
    const db = this.database.db;
    const year = await this.year(db, organizationId, true);
    const read = async (executor: Executor) => {
      const all = await this.pupils(executor, organizationId, year, {
        customerId,
      });
      if (all.length === 0) throw familyNotFound();
      const chosen = all.filter((p) =>
        input.enrollmentIds.includes(p.enrollmentId),
      );
      if (chosen.length !== new Set(input.enrollmentIds).size)
        throw invalid('enrollmentIds', 'Un enfant n’est pas de cette famille.');
      return { chosen, parts: shareFees(input.payment.amount, chosen) };
    };
    const previous = await db
      .selectFrom('app.sales')
      .select('id')
      .where('organization_id', '=', organizationId)
      .where('client_operation_id', '=', input.clientOperationId)
      .executeTakeFirst();
    const { chosen, parts } = await read(db);
    // Sent twice: the first receipt answers, nothing is shared again.
    if (!parts && !previous)
      throw invalid(
        'amount',
        `C’est plus que l’année entière : ${formatAmount(
          chosen.reduce(
            (sum, p) => sum + p.fees.reduce((s, f) => s + f.remaining, 0),
            0,
          ),
          year.currency,
        )} restent à payer.`,
      );
    if (input.restOn && input.restOn < year.today)
      throw invalid('restOn', 'Choisissez un jour à venir.');
    const product = await db
      .selectFrom('app.products')
      .select('id')
      .where('organization_id', '=', organizationId)
      .where('system_role', '=', 'open_sale')
      .where('status', '=', 'active')
      .executeTakeFirst();
    if (!product)
      throw conflict(
        'OPEN_SALE_MISSING',
        '« Vente au montant » est retirée de la caisse : remettez-la pour encaisser.',
      );
    const byId = new Map(chosen.map((pupil) => [pupil.enrollmentId, pupil]));
    return this.sales.create(
      tenant,
      user,
      {
        clientOperationId: input.clientOperationId,
        customerId,
        lines: (
          parts ?? [{ ...PLACEHOLDER, amount: input.payment.amount }]
        ).map((part) => ({
          productId: product.id,
          productUnitId: null,
          conversion: null,
          quantity: 1,
          agreedTotal: part.amount,
          label: labelOf(part, byId.get(part.enrollmentId)),
        })),
        discount: 0,
        payments: [input.payment],
        cashReceived: null,
        expectedTotal: input.payment.amount,
      },
      requestId,
      undefined,
      {
        deposits: 0,
        onRecorded: async (trx, saleId) => {
          // The sales of a school are one after the other: what was read
          // before may have been paid on another phone.
          const now = await read(trx);
          if (!parts || !now.parts || partsKey(now.parts) !== partsKey(parts))
            throw conflict(
              'FEES_CHANGED',
              'Cette famille vient de payer sur un autre téléphone. Rechargez la page.',
            );
          await trx
            .insertInto('app.school_payments')
            .values(
              parts.map((part) => ({
                organization_id: organizationId,
                sale_id: saleId,
                enrollment_id: part.enrollmentId,
                month: part.month && `${part.month}-01`,
                amount: part.amount,
                price: part.price,
              })),
            )
            .execute();
          const rest =
            now.chosen.reduce((sum, p) => sum + p.due, 0) -
            input.payment.amount;
          if (input.restOn && rest > 0)
            await trx
              .insertInto('app.school_promises')
              .values({
                organization_id: organizationId,
                customer_id: customerId,
                sale_id: saleId,
                amount: rest,
                due_on: input.restOn,
              })
              .execute();
        },
      },
    );
  }

  /** « Rappelé »: said when WhatsApp opens. */
  async remind(
    tenant: TenantContext,
    user: AuthContext,
    customerId: string,
    requestId: string | null,
  ): Promise<void> {
    const organizationId = tenant.organizationId;
    // Of this school, or nobody.
    await this.family(organizationId, customerId);
    await this.database.db.transaction().execute(async (trx) => {
      await trx
        .insertInto('app.school_reminders')
        .values({
          organization_id: organizationId,
          customer_id: customerId,
          created_by: user.userId,
        })
        .execute();
      await this.record(
        trx,
        tenant,
        user,
        'school.family_reminded',
        ['customer', customerId],
        {},
        requestId,
      );
    });
  }
}

/** Only for a replay, which never writes its lines. */
const PLACEHOLDER: FeePart = {
  enrollmentId: '',
  month: null,
  amount: 0,
  price: 0,
  settled: false,
};

/** « Mensualité de décembre, Fatou (CM1) », as the receipt reads it. */
function labelOf(part: FeePart, pupil: PupilDto | undefined): string {
  if (!pupil) return 'Scolarité';
  const what = part.month ? `mensualité ${ofMonth(part.month)}` : 'inscription';
  const words = part.settled ? what : `acompte, ${what}`;
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}, ${pupil.firstName} (${pupil.class.name})`.slice(
    0,
    120,
  );
}
