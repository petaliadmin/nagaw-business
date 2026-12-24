import { Injectable } from '@nestjs/common';
import type {
  CreateMeasurementInput,
  MeasuredCustomerDto,
  MeasurementDto,
  PageQuery,
} from '@nagaw/shared';
import { sql, type Selectable } from 'kysely';
import { AuditService } from '../audit/audit.service.js';
import { conflict, UUID_RE, type Executor } from '../catalog/catalog.errors.js';
import { pageOf } from '../common/page.js';
import type { AuthContext, TenantContext } from '../common/request-context.js';
import { DatabaseService } from '../database/database.service.js';
import type { CustomerMeasurementsTable } from '../database/schema.js';
import { customerNotFound } from './customers.service.js';

/** Past measurements shown for one customer. */
const SHOWN = 20;

const toDto = (row: Selectable<CustomerMeasurementsTable>): MeasurementDto => ({
  id: row.id,
  customerId: row.customer_id,
  measures: row.measures,
  note: row.note,
  takenAt: row.created_at.toISOString(),
});

/**
 * The measurements of the customers of a workshop (ADR-087): one line each
 * time someone is measured, never changed, so that an order keeps those it
 * was sewn with.
 */
@Injectable()
export class MeasurementsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private async customer(
    executor: Executor,
    organizationId: string,
    id: string,
  ) {
    if (!UUID_RE.test(id)) throw customerNotFound();
    const row = await executor
      .selectFrom('app.customers')
      .select(['id', 'name', 'status'])
      .where('organization_id', '=', organizationId)
      .where('id', '=', id)
      .executeTakeFirst();
    if (!row) throw customerNotFound();
    return row;
  }

  /** Those of one customer, the last first. */
  async ofCustomer(
    organizationId: string,
    customerId: string,
  ): Promise<MeasurementDto[]> {
    const db = this.database.db;
    await this.customer(db, organizationId, customerId);
    const rows = await db
      .selectFrom('app.customer_measurements')
      .selectAll()
      .where('organization_id', '=', organizationId)
      .where('customer_id', '=', customerId)
      .orderBy('created_at', 'desc')
      .orderBy('id')
      .limit(SHOWN)
      .execute();
    return rows.map(toDto);
  }

  /** The customers already measured, with their last measurements. */
  async list(
    organizationId: string,
    query: PageQuery & { q?: string },
  ): Promise<MeasuredCustomerDto[]> {
    const db = this.database.db;
    const last = db
      .selectFrom('app.customer_measurements')
      .distinctOn('customer_id')
      .selectAll()
      .where('organization_id', '=', organizationId)
      .orderBy('customer_id')
      .orderBy('created_at', 'desc')
      .as('m');
    let q = db
      .selectFrom(last)
      .innerJoin('app.customers as c', (join) =>
        join
          .onRef('c.organization_id', '=', 'm.organization_id')
          .onRef('c.id', '=', 'm.customer_id'),
      )
      .selectAll('m')
      .select(['c.name as customer_name', 'c.phone as customer_phone'])
      .where('c.organization_id', '=', organizationId)
      .where('c.status', '=', 'active')
      .orderBy(sql`lower(c.name)`)
      .orderBy('c.id');
    if (query.q) {
      const text = `%${query.q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      q = q.where((eb) =>
        eb.or([
          eb(sql`lower(c.name)`, 'like', text),
          eb(sql`replace(c.phone, ' ', '')`, 'like', text.replace(/\s/g, '')),
        ]),
      );
    }
    return (await pageOf(q, query, 500).execute()).map((row) => ({
      customer: {
        id: row.customer_id,
        name: row.customer_name,
        phone: row.customer_phone,
      },
      last: toDto(row),
    }));
  }

  async create(
    tenant: TenantContext,
    user: AuthContext,
    customerId: string,
    input: CreateMeasurementInput,
    requestId: string | null,
  ): Promise<{ measurement: MeasurementDto; replayed: boolean }> {
    const organizationId = tenant.organizationId;
    return this.database.db.transaction().execute(async (trx) => {
      const customer = await this.customer(trx, organizationId, customerId);
      const previous = await trx
        .selectFrom('app.customer_measurements')
        .selectAll()
        .where('organization_id', '=', organizationId)
        .where('client_operation_id', '=', input.clientOperationId)
        .executeTakeFirst();
      if (previous) {
        if (previous.customer_id !== customerId)
          throw conflict('OPERATION_REUSED', 'Opération déjà utilisée.');
        return { measurement: toDto(previous), replayed: true };
      }
      if (customer.status !== 'active') throw customerNotFound();
      const row = await trx
        .insertInto('app.customer_measurements')
        .values({
          organization_id: organizationId,
          customer_id: customerId,
          measures: JSON.stringify(input.measures),
          note: input.note,
          client_operation_id: input.clientOperationId,
          created_by: user.userId,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
      // That someone was measured, never the figures: they are personal.
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'customer.measured',
        targetType: 'customer',
        targetId: customerId,
        metadata: { count: Object.keys(input.measures).length },
        requestId,
      });
      return { measurement: toDto(row), replayed: false };
    });
  }
}
