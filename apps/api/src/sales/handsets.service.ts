import { createHash, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  addMonths,
  formatAmount,
  imeiEnd,
  installmentPlan,
  internationalPhone,
  LABOUR_LINE,
  TELEPHONY_DEFAULTS,
  type CreateHandsetInput,
  type CreateSaleInput,
  type DueInstallmentDto,
  type HandsetCondition,
  type HandsetDetailDto,
  type HandsetDto,
  type HandsetEventDto,
  type HandsetEventInput,
  type HandsetListQuery,
  type ImeiLookupDto,
  type InstallmentDto,
  type PublicHandsetDto,
  type RepairFault,
  type RepairPartDto,
  type SellHandsetInput,
  type TelephonySettingsDto,
  type TelephonySettingsInput,
  type TelephonyTodayDto,
} from '@nagaw/shared';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service.js';
import {
  conflict,
  invalid,
  notFound,
  toNullableNumber,
  toNumber,
  UUID_RE,
  type Executor,
} from '../catalog/catalog.errors.js';
import type { AuthContext, TenantContext } from '../common/request-context.js';
import { today } from '../common/today.js';
import { DatabaseService } from '../database/database.service.js';
import { pgErrorCode, UNIQUE_VIOLATION } from '../database/pg-errors.js';
import type { StoredOrderLine } from '../database/schema.js';
import { balances } from './customers.service.js';
import { SalesService } from './sales.service.js';
import { StockMovesService } from './stock-moves.service.js';

const handsetNotFound = () =>
  notFound('HANDSET_NOT_FOUND', 'Téléphone introuvable.');
const passportLost = () =>
  notFound('HANDSET_NOT_FOUND', 'Passeport introuvable. Vérifiez le code.');
const alreadySold = () =>
  conflict(
    'HANDSET_SOLD',
    'Vous avez déjà vendu ce téléphone. S’il revient chez vous, reprenez-le d’abord.',
  );
const known = () =>
  conflict('HANDSET_KNOWN', 'Ce téléphone est déjà dans votre boutique.');

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');
/** As for the page of an order (ADR-088): derived, only its hash is kept. */
const passportToken = (clientOperationId: string, id: string) =>
  sha256(`handset-passport:${clientOperationId}:${id}`).slice(0, 40);

const HANDSETS_SHOWN = 200;

interface HandsetRow {
  id: string;
  imei: string;
  condition: HandsetCondition;
  origin: string;
  client_operation_id: string;
  created_at: Date;
  product_id: string;
  product_name: string;
  sale_price: string;
  stock: string;
  sale_id: string | null;
  sale_number: string | number | null;
  sold_on: string | null;
  total: string | null;
  warranty_months: number | null;
  warranty_until: string | null;
  installments: InstallmentDto[] | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  checked: number | null;
}

/**
 * The phones of a shop, one by one (ADR-091). Price, stock, money and debt
 * stay where they were: in the product, the sale and the customer.
 */
@Injectable()
export class HandsetsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly sales: SalesService,
    private readonly stock: StockMovesService,
  ) {}

  private async shop(executor: Executor, organizationId: string) {
    return executor
      .selectFrom('app.organizations')
      .select(['timezone', 'default_currency'])
      .where('id', '=', organizationId)
      .executeTakeFirstOrThrow();
  }

  // --- Settings -------------------------------------------------------------

  async settings(
    organizationId: string,
    executor: Executor = this.database.db,
  ): Promise<TelephonySettingsDto> {
    const row = await executor
      .selectFrom('app.telephony_settings')
      .selectAll()
      .where('organization_id', '=', organizationId)
      .executeTakeFirst();
    if (!row) return TELEPHONY_DEFAULTS;
    return {
      faultPrices: row.fault_prices,
      labour: toNullableNumber(row.labour),
      warrantyMonths: row.warranty_months,
      maxInstallments: row.max_installments,
    };
  }

  async updateSettings(
    tenant: TenantContext,
    user: AuthContext,
    input: TelephonySettingsInput,
    requestId: string | null,
  ): Promise<TelephonySettingsDto> {
    const organizationId = tenant.organizationId;
    return this.database.db.transaction().execute(async (trx) => {
      const before = await this.settings(organizationId, trx);
      const prices = { ...before.faultPrices };
      for (const [key, price] of Object.entries(input.faultPrices ?? {}) as [
        RepairFault,
        number | null | undefined,
      ][]) {
        if (price === null) delete prices[key];
        else if (price !== undefined) prices[key] = price;
      }
      const values = {
        fault_prices: JSON.stringify(prices),
        labour: input.labour === undefined ? before.labour : input.labour,
        warranty_months: input.warrantyMonths ?? before.warrantyMonths,
        max_installments: input.maxInstallments ?? before.maxInstallments,
        updated_by: user.userId,
      };
      await trx
        .insertInto('app.telephony_settings')
        .values({ organization_id: organizationId, ...values })
        .onConflict((oc) => oc.column('organization_id').doUpdateSet(values))
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'telephony.settings_updated',
        targetType: 'organization',
        targetId: organizationId,
        metadata: { ...input },
        requestId,
      });
      return this.settings(organizationId, trx);
    });
  }

  // --- Reading --------------------------------------------------------------

  private async rows(
    executor: Executor,
    organizationId: string,
    where: { id?: string; imei?: string } & Partial<HandsetListQuery> = {},
  ): Promise<HandsetRow[]> {
    const q = where.q?.trim();
    const digits = q?.replace(/\D/g, '') ?? '';
    const words = q ? `%${q.replace(/[\\%_]/g, '\\$&')}%` : null;
    const { rows } = await sql<HandsetRow>`
      select h.id, h.imei, h.condition, h.origin, h.client_operation_id,
             h.created_at, h.product_id, p.name as product_name, p.sale_price,
             coalesce((
               select sum(m.quantity) from app.stock_movements m
                where m.organization_id = h.organization_id
                  and m.product_id = h.product_id
             ), 0) as stock,
             s.sale_id, s.sale_number, s.sold_on, s.total, s.warranty_months,
             s.warranty_until, s.installments,
             c.id as customer_id, c.name as customer_name,
             c.phone as customer_phone,
             (select jsonb_array_length(e.points) from app.handset_events e
               where e.organization_id = h.organization_id
                 and e.handset_id = h.id and e.kind = 'check'
               order by e.created_at desc, e.id limit 1) as checked
        from app.handsets h
        join app.products p
          on p.organization_id = h.organization_id and p.id = h.product_id
        left join lateral (
          select x.sale_id, x.sold_on::text as sold_on, x.warranty_months,
                 x.warranty_until::text as warranty_until, x.installments,
                 v.sale_number, v.total, v.customer_id
            from app.handset_sales x
            join app.sales v
              on v.organization_id = x.organization_id and v.id = x.sale_id
           where x.organization_id = h.organization_id
             and x.handset_id = h.id
             and x.ended_at is null
             and v.status = 'completed'
           order by x.created_at desc
           limit 1
        ) s on true
        left join app.customers c
          on c.organization_id = h.organization_id and c.id = s.customer_id
       where h.organization_id = ${organizationId}
         and h.removed_at is null
         and (${where.id ?? null}::uuid is null or h.id = ${where.id ?? null}::uuid)
         and (${where.imei ?? null}::text is null or h.imei = ${where.imei ?? null}::text)
         and (${where.state ?? 'all'}::text = 'all'
              or (${where.state ?? 'all'}::text = 'sold') = (s.sale_id is not null))
         and (${words}::text is null
              or p.name ilike ${words}::text
              or (${digits}::text <> '' and h.imei like '%' || ${digits}::text))
       order by coalesce(s.sold_on, '') desc, h.created_at desc, h.id
       limit ${HANDSETS_SHOWN}`.execute(executor);
    return rows;
  }

  private toDto(row: HandsetRow, canReadCustomers: boolean): HandsetDto {
    return {
      id: row.id,
      imei: row.imei,
      product: {
        id: row.product_id,
        name: row.product_name,
        salePrice: toNumber(row.sale_price),
        stockQuantity: toNumber(row.stock),
      },
      condition: row.condition,
      origin: row.origin,
      sale: row.sale_id
        ? {
            saleId: row.sale_id,
            saleNumber: Number(row.sale_number),
            soldOn: row.sold_on!,
            total: toNumber(row.total),
            customer:
              canReadCustomers && row.customer_id
                ? {
                    id: row.customer_id,
                    name: row.customer_name ?? '',
                    phone: row.customer_phone ?? '',
                  }
                : null,
            warrantyMonths: row.warranty_months ?? 0,
            warrantyUntil: row.warranty_until,
            installments: row.installments ?? [],
          }
        : null,
      checked: row.checked === null ? null : Number(row.checked),
      createdAt: row.created_at.toISOString(),
    };
  }

  async list(
    organizationId: string,
    query: HandsetListQuery,
    canReadCustomers: boolean,
  ): Promise<HandsetDto[]> {
    const rows = await this.rows(this.database.db, organizationId, query);
    return rows.map((row) => this.toDto(row, canReadCustomers));
  }

  async lookup(
    organizationId: string,
    imei: string,
    canReadCustomers: boolean,
  ): Promise<ImeiLookupDto> {
    const [row] = await this.rows(this.database.db, organizationId, { imei });
    return { imei, handset: row ? this.toDto(row, canReadCustomers) : null };
  }

  /** Everything that happened to this phone here, newest first. */
  private async history(
    organizationId: string,
    id: string,
    imei: string,
    shopName: string,
    timezone: string,
  ): Promise<HandsetEventDto[]> {
    const db = this.database.db;
    const [events, sold, repaired] = await Promise.all([
      db
        .selectFrom('app.handset_events')
        .select(['kind', 'points', 'label', 'created_at'])
        .where('organization_id', '=', organizationId)
        .where('handset_id', '=', id)
        .execute(),
      db
        .selectFrom('app.handset_sales as x')
        .innerJoin('app.sales as v', (join) =>
          join
            .onRef('v.organization_id', '=', 'x.organization_id')
            .onRef('v.id', '=', 'x.sale_id'),
        )
        .select([
          'x.created_at',
          'x.ended_at',
          sql<string>`x.sold_on::text`.as('sold_day'),
        ])
        .where('x.organization_id', '=', organizationId)
        .where('x.handset_id', '=', id)
        .where('v.status', '=', 'completed')
        .execute(),
      db
        .selectFrom('app.order_repairs as r')
        .innerJoin('app.orders as o', (join) =>
          join
            .onRef('o.organization_id', '=', 'r.organization_id')
            .onRef('o.id', '=', 'r.order_id'),
        )
        .select(['o.lines', 'o.delivered_at'])
        .where('r.organization_id', '=', organizationId)
        .where('r.imei', '=', imei)
        .where('o.status', '=', 'delivered')
        .execute(),
    ]);
    const dayOf = (at: Date) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(at);
    const work = (lines: StoredOrderLine[]) =>
      lines
        .map((line) => line.label)
        .filter((label) => label !== LABOUR_LINE)
        .join(', ') || LABOUR_LINE;
    const all: { at: Date; event: HandsetEventDto }[] = [
      ...events.map((e) => ({
        at: e.created_at,
        event: {
          kind: e.kind,
          on: dayOf(e.created_at),
          label: e.label,
          points: e.points?.length ?? null,
        },
      })),
      ...sold.flatMap((s) => [
        {
          at: s.created_at,
          event: {
            kind: 'sold' as const,
            on: s.sold_day,
            label: shopName,
            points: null,
          },
        },
        ...(s.ended_at
          ? [
              {
                at: s.ended_at,
                event: {
                  kind: 'taken_back' as const,
                  on: dayOf(s.ended_at),
                  label: shopName,
                  points: null,
                },
              },
            ]
          : []),
      ]),
      ...repaired.map((r) => ({
        at: r.delivered_at!,
        event: {
          kind: 'repaired' as const,
          on: dayOf(r.delivered_at!),
          label: work(r.lines),
          points: null,
        },
      })),
    ];
    return all
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .map(({ event }) => event);
  }

  async get(
    organizationId: string,
    id: string,
    canReadCustomers: boolean,
  ): Promise<HandsetDetailDto> {
    if (!UUID_RE.test(id)) throw handsetNotFound();
    const db = this.database.db;
    const [row] = await this.rows(db, organizationId, { id });
    if (!row) throw handsetNotFound();
    const { name, timezone } = await db
      .selectFrom('app.organizations')
      .select(['name', 'timezone'])
      .where('id', '=', organizationId)
      .executeTakeFirstOrThrow();
    return {
      ...this.toDto(row, canReadCustomers),
      history: await this.history(organizationId, id, row.imei, name, timezone),
      passportToken: passportToken(row.client_operation_id, id),
    };
  }

  // --- Phones coming in -----------------------------------------------------

  async create(
    tenant: TenantContext,
    user: AuthContext,
    input: CreateHandsetInput,
    requestId: string | null,
  ): Promise<{ id: string; replayed: boolean }> {
    const organizationId = tenant.organizationId;
    try {
      return await this.database.db.transaction().execute(async (trx) => {
        const previous = await trx
          .selectFrom('app.handsets')
          .select('id')
          .where('organization_id', '=', organizationId)
          .where('client_operation_id', '=', input.clientOperationId)
          .executeTakeFirst();
        if (previous) return { id: previous.id, replayed: true };
        const product = await trx
          .selectFrom('app.products')
          .select(['id', 'status', 'kind', 'system_role'])
          .where('organization_id', '=', organizationId)
          .where('id', '=', input.productId)
          .executeTakeFirst();
        if (
          !product ||
          product.status !== 'active' ||
          product.kind !== 'product' ||
          product.system_role
        )
          throw invalid('productId', 'Produit inconnu ou archivé.');

        const existing = await trx
          .selectFrom('app.handsets')
          .select('id')
          .where('organization_id', '=', organizationId)
          .where('imei', '=', input.imei)
          .where('removed_at', 'is', null)
          .forUpdate()
          .executeTakeFirst();
        const values = {
          product_id: input.productId,
          condition: input.condition,
          origin: input.origin,
        };
        let id: string;
        if (existing) {
          id = existing.id;
          const sale = await this.currentSale(trx, organizationId, id);
          // Taken back twice: the same answer.
          if (!sale) {
            if (input.takeBack) return { id, replayed: true };
            throw known();
          }
          if (!input.takeBack) throw alreadySold();
          await trx
            .updateTable('app.handset_sales')
            .set({ ended_at: new Date() })
            .where('organization_id', '=', organizationId)
            .where('id', '=', sale.id)
            .execute();
          await trx
            .updateTable('app.handsets')
            .set(values)
            .where('organization_id', '=', organizationId)
            .where('id', '=', id)
            .execute();
        } else {
          id = randomUUID();
          await trx
            .insertInto('app.handsets')
            .values({
              id,
              organization_id: organizationId,
              ...values,
              imei: input.imei,
              passport_token_hash: sha256(
                passportToken(input.clientOperationId, id),
              ),
              client_operation_id: input.clientOperationId,
              created_by: user.userId,
            })
            .execute();
        }
        if (input.addToStock)
          await this.stock.move(
            trx,
            organizationId,
            user.userId,
            [{ productId: input.productId, quantity: 1 }],
            `Téléphone ${existing ? 'repris' : 'ajouté'}, IMEI finit par ${imeiEnd(input.imei)}`,
          );
        await this.audit.record(trx, {
          organizationId,
          actorType: 'user',
          actorId: user.userId,
          action: existing ? 'handset.taken_back' : 'handset.added',
          targetType: 'handset',
          targetId: id,
          metadata: {
            imeiEnd: imeiEnd(input.imei),
            condition: input.condition,
            addToStock: input.addToStock,
          },
          requestId,
        });
        return { id, replayed: false };
      });
    } catch (error) {
      // Scanned on two phones at once.
      if (pgErrorCode(error) === UNIQUE_VIOLATION) throw known();
      throw error;
    }
  }

  private async currentSale(
    trx: Executor,
    organizationId: string,
    handsetId: string,
  ) {
    return trx
      .selectFrom('app.handset_sales as x')
      .innerJoin('app.sales as v', (join) =>
        join
          .onRef('v.organization_id', '=', 'x.organization_id')
          .onRef('v.id', '=', 'x.sale_id'),
      )
      .select(['x.id', 'x.sale_id'])
      .where('x.organization_id', '=', organizationId)
      .where('x.handset_id', '=', handsetId)
      .where('x.ended_at', 'is', null)
      .where('v.status', '=', 'completed')
      .executeTakeFirst();
  }

  /** The phone, locked, and still in the shop. */
  private async lockInShop(trx: Executor, organizationId: string, id: string) {
    if (!UUID_RE.test(id)) throw handsetNotFound();
    const row = await trx
      .selectFrom('app.handsets')
      .select(['id', 'imei', 'product_id'])
      .where('organization_id', '=', organizationId)
      .where('id', '=', id)
      .where('removed_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();
    if (!row) throw handsetNotFound();
    if (await this.currentSale(trx, organizationId, id)) throw alreadySold();
    return row;
  }

  async addEvent(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: HandsetEventInput,
    requestId: string | null,
  ): Promise<{ replayed: boolean }> {
    const organizationId = tenant.organizationId;
    return this.database.db.transaction().execute(async (trx) => {
      const previous = await trx
        .selectFrom('app.handset_events')
        .select('handset_id')
        .where('organization_id', '=', organizationId)
        .where('client_operation_id', '=', input.clientOperationId)
        .executeTakeFirst();
      if (previous) {
        if (previous.handset_id !== id)
          throw conflict('OPERATION_REUSED', 'Opération déjà utilisée.');
        return { replayed: true };
      }
      await this.lockInShop(trx, organizationId, id);
      await trx
        .insertInto('app.handset_events')
        .values({
          organization_id: organizationId,
          handset_id: id,
          kind: input.kind,
          points: input.kind === 'check' ? JSON.stringify(input.points) : null,
          label: input.kind === 'work' ? input.label : '',
          client_operation_id: input.clientOperationId,
          created_by: user.userId,
        })
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: input.kind === 'check' ? 'handset.checked' : 'handset.worked',
        targetType: 'handset',
        targetId: id,
        metadata:
          input.kind === 'check'
            ? { points: input.points.length }
            : { label: input.label },
        requestId,
      });
      return { replayed: false };
    });
  }

  /** A number typed by mistake. The stock does not move. */
  async remove(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    requestId: string | null,
  ): Promise<void> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const row = await this.lockInShop(trx, organizationId, id);
      await trx
        .updateTable('app.handsets')
        .set({ removed_at: new Date() })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'handset.removed',
        targetType: 'handset',
        targetId: id,
        metadata: { imeiEnd: imeiEnd(row.imei) },
        requestId,
      });
    });
  }

  // --- Selling --------------------------------------------------------------

  /**
   * An ordinary sale of its product (ticket, stock, credit), which also
   * says which phone left, its guarantee and the days to pay.
   */
  async sell(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: SellHandsetInput,
    requestId: string | null,
  ): Promise<{ saleId: string; replayed: boolean }> {
    const organizationId = tenant.organizationId;
    const db = this.database.db;
    if (!UUID_RE.test(id)) throw handsetNotFound();
    const [handset, settings, shop] = await Promise.all([
      db
        .selectFrom('app.handsets as h')
        .innerJoin('app.products as p', (join) =>
          join
            .onRef('p.organization_id', '=', 'h.organization_id')
            .onRef('p.id', '=', 'h.product_id'),
        )
        .select(['h.product_id', 'h.imei', 'p.sale_price', 'p.open_price'])
        .where('h.organization_id', '=', organizationId)
        .where('h.id', '=', id)
        .where('h.removed_at', 'is', null)
        .executeTakeFirst(),
      this.settings(organizationId),
      this.shop(db, organizationId),
    ]);
    if (!handset) throw handsetNotFound();
    if (input.times > settings.maxInstallments)
      throw invalid(
        'times',
        settings.maxInstallments === 1
          ? 'Votre boutique ne vend pas en plusieurs fois.'
          : `${settings.maxInstallments} fois au plus dans votre boutique.`,
      );
    const day = today(shop.timezone);
    const plan = installmentPlan(input.price, input.times, day);
    if (plan.first !== input.expectedFirst)
      throw conflict(
        'PRICE_CHANGED',
        `Le premier paiement est de ${formatAmount(plan.first, shop.default_currency)}. Vérifiez, puis encaissez.`,
      );
    const later = input.price - plan.first;
    const sale: CreateSaleInput = {
      clientOperationId: input.clientOperationId,
      customerId: input.customerId,
      lines: [
        {
          productId: handset.product_id,
          productUnitId: null,
          conversion: null,
          quantity: 1,
          agreedTotal:
            handset.open_price || toNumber(handset.sale_price) !== input.price
              ? input.price
              : null,
          label: null,
        },
      ],
      discount: 0,
      payments: [
        {
          method: input.method,
          provider: input.provider,
          reference: input.reference,
          amount: plan.first,
        },
        ...(later > 0
          ? [
              {
                method: 'credit' as const,
                provider: null,
                reference: null,
                amount: later,
              },
            ]
          : []),
      ],
      cashReceived: null,
      expectedTotal: input.price,
    };
    const { sale: recorded, replayed } = await this.sales.create(
      tenant,
      user,
      sale,
      requestId,
      undefined,
      {
        deposits: 0,
        onStart: async (trx) => {
          const locked = await this.lockInShop(trx, organizationId, id);
          if (locked.product_id !== handset.product_id)
            throw conflict(
              'HANDSET_CHANGED',
              'Ce téléphone vient de changer. Ouvrez-le à nouveau.',
            );
        },
        onRecorded: async (trx, saleId) => {
          await trx
            .insertInto('app.handset_sales')
            .values({
              organization_id: organizationId,
              handset_id: id,
              sale_id: saleId,
              sold_on: day,
              warranty_months: input.warrantyMonths,
              warranty_until:
                input.warrantyMonths > 0
                  ? addMonths(day, input.warrantyMonths)
                  : null,
              installments: JSON.stringify(plan.later),
            })
            .execute();
          await this.audit.record(trx, {
            organizationId,
            actorType: 'user',
            actorId: user.userId,
            action: 'handset.sold',
            targetType: 'handset',
            targetId: id,
            metadata: {
              imeiEnd: imeiEnd(handset.imei),
              saleId,
              total: input.price,
              times: input.times,
              warrantyMonths: input.warrantyMonths,
            },
            requestId,
          });
        },
      },
    );
    return { saleId: recorded.id, replayed };
  }

  // --- The passport ---------------------------------------------------------

  async passport(token: string): Promise<PublicHandsetDto> {
    if (!/^[0-9a-f]{40}$/.test(token)) throw passportLost();
    const db = this.database.db;
    const found = await db
      .selectFrom('app.handsets as h')
      .innerJoin('app.organizations as g', 'g.id', 'h.organization_id')
      .select([
        'h.id',
        'h.organization_id',
        'g.name',
        'g.phone',
        'g.phone_country_code',
        'g.storefront_whatsapp',
        'g.timezone',
      ])
      .where('h.passport_token_hash', '=', sha256(token))
      .where('h.removed_at', 'is', null)
      .where('g.status', '=', 'active')
      .executeTakeFirst();
    if (!found) throw passportLost();
    const [row] = await this.rows(db, found.organization_id, { id: found.id });
    if (!row) throw passportLost();
    return {
      shopName: found.name,
      whatsapp: internationalPhone(
        found.storefront_whatsapp || found.phone,
        found.phone_country_code,
      ),
      name: row.product_name,
      condition: row.condition,
      imeiEnd: imeiEnd(row.imei),
      sold: row.sale_id !== null,
      soldOn: row.sold_on,
      warrantyUntil: row.warranty_until,
      history: await this.history(
        found.organization_id,
        found.id,
        row.imei,
        found.name,
        found.timezone,
      ),
      today: today(found.timezone),
    };
  }

  // --- The day --------------------------------------------------------------

  async today(
    organizationId: string,
    canReadCustomers: boolean,
  ): Promise<TelephonyTodayDto> {
    const db = this.database.db;
    const repairs = await db
      .selectFrom('app.orders as o')
      .innerJoin('app.order_repairs as r', (join) =>
        join
          .onRef('r.organization_id', '=', 'o.organization_id')
          .onRef('r.order_id', '=', 'o.id'),
      )
      .leftJoin('app.customers as c', (join) =>
        join
          .onRef('c.organization_id', '=', 'o.organization_id')
          .onRef('c.id', '=', 'o.customer_id'),
      )
      .select(['o.id', 'o.status', 'o.lines', 'c.name', 'r.device'])
      .where('o.organization_id', '=', organizationId)
      .where('o.status', 'not in', ['delivered', 'cancelled'])
      .orderBy('o.updated_at')
      .execute();
    return {
      openRepairs: repairs.length,
      ready: repairs
        .filter((r) => r.status === 'ready')
        .map((r) => ({
          orderId: r.id,
          customerName: r.name ?? '',
          label: r.device,
        })),
      parts: await this.parts(
        organizationId,
        repairs.map((r) => r.lines),
      ),
      dueInstallments: canReadCustomers
        ? await this.dueInstallments(organizationId)
        : [],
    };
  }

  /** What the open repairs need from the stock. */
  private async parts(
    organizationId: string,
    repairs: StoredOrderLine[][],
  ): Promise<RepairPartDto[]> {
    const needs = new Map<string, { repairs: number; needed: number }>();
    for (const lines of repairs)
      for (const id of new Set(lines.flatMap((l) => l.productId ?? []))) {
        const need = needs.get(id) ?? { repairs: 0, needed: 0 };
        needs.set(id, {
          repairs: need.repairs + 1,
          needed:
            need.needed +
            lines
              .filter((l) => l.productId === id)
              .reduce((sum, l) => sum + l.quantity, 0),
        });
      }
    if (needs.size === 0) return [];
    const products = await this.database.db
      .selectFrom('app.products as p')
      .leftJoin('app.stock_movements as m', (join) =>
        join
          .onRef('m.organization_id', '=', 'p.organization_id')
          .onRef('m.product_id', '=', 'p.id'),
      )
      .select([
        'p.id',
        'p.name',
        sql<string>`coalesce(sum(m.quantity), 0)`.as('stock'),
      ])
      .where('p.organization_id', '=', organizationId)
      .where('p.id', 'in', [...needs.keys()])
      .where('p.track_stock', '=', true)
      .groupBy(['p.id', 'p.name'])
      .execute();
    return products
      .map((p) => ({
        product: { id: p.id, name: p.name },
        ...needs.get(p.id)!,
        stock: toNumber(p.stock),
      }))
      .sort(
        (a, b) =>
          b.needed - b.stock - (a.needed - a.stock) ||
          a.product.name.localeCompare(b.product.name, 'fr'),
      );
  }

  /**
   * Payments promised whose day has come and that are not paid. A customer
   * repays the shop, not one phone (ADR-023): what they owe beyond the
   * payments still to come is late, the oldest being paid first.
   */
  private async dueInstallments(
    organizationId: string,
  ): Promise<DueInstallmentDto[]> {
    const db = this.database.db;
    const { timezone } = await this.shop(db, organizationId);
    const day = today(timezone);
    const rows = await db
      .selectFrom('app.handset_sales as x')
      .innerJoin('app.sales as v', (join) =>
        join
          .onRef('v.organization_id', '=', 'x.organization_id')
          .onRef('v.id', '=', 'x.sale_id'),
      )
      .innerJoin('app.customers as c', (join) =>
        join
          .onRef('c.organization_id', '=', 'v.organization_id')
          .onRef('c.id', '=', 'v.customer_id'),
      )
      .innerJoin(balances(db, organizationId).as('b'), 'b.customer_id', 'c.id')
      .select([
        'x.handset_id',
        'x.installments',
        'c.id as customer_id',
        'c.name',
        'c.phone',
        'b.balance',
      ])
      .where('x.organization_id', '=', organizationId)
      .where('v.status', '=', 'completed')
      .where(sql<boolean>`jsonb_array_length(x.installments) > 0`)
      .where(sql<boolean>`b.balance > 0`)
      .execute();
    const due: DueInstallmentDto[] = [];
    for (const customerId of new Set(rows.map((r) => r.customer_id))) {
      const theirs = rows.filter((r) => r.customer_id === customerId);
      const promised = theirs.flatMap((r) =>
        r.installments.map((i) => ({ ...i, handsetId: r.handset_id })),
      );
      let late =
        toNumber(theirs[0]!.balance) -
        promised
          .filter((i) => i.dueOn > day)
          .reduce((sum, i) => sum + i.amount, 0);
      for (const i of promised
        .filter((p) => p.dueOn <= day)
        .sort((a, b) => b.dueOn.localeCompare(a.dueOn))) {
        if (late <= 0) break;
        due.push({
          handsetId: i.handsetId,
          dueOn: i.dueOn,
          amount: Math.min(late, i.amount),
          customer: {
            id: customerId,
            name: theirs[0]!.name,
            phone: theirs[0]!.phone,
          },
        });
        late -= i.amount;
      }
    }
    return due.sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  }
}
