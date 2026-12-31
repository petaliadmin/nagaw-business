import { HttpStatus, Injectable } from '@nestjs/common';
import {
  lotsAfter,
  PHARMACY_DEFAULTS,
  WITHDRAW_LABELS,
  type CountLotInput,
  type LotDay,
  type LotDto,
  type LotState,
  type PharmacySettingsDto,
  type PharmacySettingsInput,
  type ProductLotsDto,
  type ReceiveLotInput,
  type RestockDto,
  type Unit,
  type UpdateLotInput,
  type WithdrawLotInput,
} from '@nagaw/shared';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service.js';
import {
  conflict,
  invalid,
  notFound,
  toNumber,
  UUID_RE,
  type Executor,
} from '../catalog/catalog.errors.js';
import { ProductsService } from '../catalog/products.service.js';
import { StockService } from '../catalog/stock.service.js';
import { ApiException } from '../common/api-exception.js';
import type { AuthContext, TenantContext } from '../common/request-context.js';
import { today } from '../common/today.js';
import { DatabaseService } from '../database/database.service.js';
import { pgErrorCode, UNIQUE_VIOLATION } from '../database/pg-errors.js';

const round3 = (value: number) => Math.round(value * 1000) / 1000;
const RESTOCK_SHOWN = 300;

const lotNotFound = () => notFound('LOT_NOT_FOUND', 'Lot introuvable.');
const codeTaken = () =>
  conflict('LOT_KNOWN', 'Ce médicament a déjà un lot avec ce numéro.');

/** The pharmacy as it is set, and its day. */
export interface PharmacyShop {
  settings: PharmacySettingsDto;
  today: string;
  timezone: string;
}

/**
 * The lots of a pharmacy (ADR-094). A sale never writes here: what is left
 * of a lot follows the last count and the movements of the stock since.
 */
@Injectable()
export class LotsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly stock: StockService,
    private readonly products: ProductsService,
  ) {}

  async shop(
    executor: Executor,
    organizationId: string,
    writes = false,
  ): Promise<PharmacyShop> {
    const [shop, row] = await Promise.all([
      executor
        .selectFrom('app.organizations')
        .select(['timezone', 'trade'])
        .where('id', '=', organizationId)
        .executeTakeFirstOrThrow(),
      executor
        .selectFrom('app.pharmacy_settings')
        .select(['shelf_rows', 'shelf_columns', 'alert_days', 'pharmacists'])
        .where('organization_id', '=', organizationId)
        .executeTakeFirst(),
    ]);
    if (writes && shop.trade !== 'pharmacie')
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'TRADE_NOT_ALLOWED',
        'Les lots et les ordonnances sont réservés aux pharmacies (Paramètres › Mon métier).',
      );
    return {
      today: today(shop.timezone),
      timezone: shop.timezone,
      settings: row
        ? {
            rows: row.shelf_rows,
            columns: row.shelf_columns,
            alertDays: row.alert_days,
            pharmacists: row.pharmacists,
          }
        : PHARMACY_DEFAULTS,
    };
  }

  async updateSettings(
    tenant: TenantContext,
    user: AuthContext,
    input: PharmacySettingsInput,
    requestId: string | null,
  ): Promise<PharmacySettingsDto> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      await this.shop(trx, organizationId, true);
      const pharmacists = [...new Set(input.pharmacists)];
      if (pharmacists.length > 0) {
        const team = await trx
          .selectFrom('app.organization_memberships')
          .select('user_id')
          .where('organization_id', '=', organizationId)
          .where('user_id', 'in', pharmacists)
          .where('role', '!=', 'viewer')
          .execute();
        if (team.length !== pharmacists.length)
          throw invalid(
            'pharmacists',
            'Une personne n’est pas dans l’équipe, ou ne peut que regarder.',
          );
      }
      const values = {
        shelf_rows: input.rows,
        shelf_columns: input.columns,
        alert_days: input.alertDays,
        pharmacists,
        updated_by: user.userId,
      };
      await trx
        .insertInto('app.pharmacy_settings')
        .values({ organization_id: organizationId, ...values })
        .onConflict((oc) => oc.column('organization_id').doUpdateSet(values))
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'pharmacy.settings_updated',
        targetType: 'organization',
        targetId: organizationId,
        metadata: { ...input, pharmacists },
        requestId,
      });
    });
    return (await this.shop(this.database.db, organizationId)).settings;
  }

  // --- What is left ----------------------------------------------------------

  /** Each product that has lots, as it is now. */
  private async states(
    executor: Executor,
    organizationId: string,
    timezone: string,
    productId: string | null,
    /** A movement being written now: the state is the one before it. */
    except: string | null = null,
  ): Promise<Map<string, LotState>> {
    const only = productId
      ? sql`and c.product_id = ${productId}`
      : sql`and exists (select 1 from app.products p
              where p.organization_id = c.organization_id
                and p.id = c.product_id and p.status = 'active')`;
    const counted = except
      ? sql`and m.client_operation_id <> ${except}`
      : sql``;
    const { rows } = await sql<{
      product_id: string;
      loose: string;
      levels: Record<string, number>;
      stock: string;
      days: LotDay[];
    }>`
      with last as (
        select distinct on (c.product_id)
               c.product_id, c.loose, c.levels, c.created_at
          from app.lot_counts c
         where c.organization_id = ${organizationId} ${only}
         order by c.product_id, c.id desc
      ), moved as (
        select m.product_id, m.quantity, m.sale_id,
               -- A cancelled sale gives back what it took, the same day.
               (min(m.created_at) over (
                 partition by m.product_id, coalesce(m.sale_id, m.id)
               ) at time zone ${timezone})::date::text as day
          from app.stock_movements m
          join last on last.product_id = m.product_id
         where m.organization_id = ${organizationId}
           and m.created_at > last.created_at ${counted}
      ), daily as (
        select product_id, day,
               coalesce(sum(quantity) filter (where quantity > 0 and sale_id is null), 0) as received,
               -coalesce(sum(quantity) filter (where not (quantity > 0 and sale_id is null)), 0) as gone
          from moved
         group by product_id, day
      )
      select last.product_id, last.loose, last.levels,
             (select coalesce(sum(m.quantity), 0) from app.stock_movements m
               where m.organization_id = ${organizationId}
                 and m.product_id = last.product_id ${counted}) as stock,
             coalesce((select json_agg(json_build_object(
                         'day', d.day, 'in', d.received, 'out', d.gone))
                         from daily d where d.product_id = last.product_id),
                      '[]'::json) as days
        from last`.execute(executor);
    const ids = rows.flatMap((row) => Object.keys(row.levels));
    const dates = new Map(
      ids.length === 0
        ? []
        : (
            await executor
              .selectFrom('app.product_lots')
              .select(['id', sql<string>`expires_on::text`.as('expires')])
              .where('organization_id', '=', organizationId)
              .where('id', 'in', ids)
              .execute()
          ).map((lot) => [lot.id, lot.expires]),
    );
    return new Map(
      rows.map((row) => [
        row.product_id,
        lotsAfter(
          {
            loose: toNumber(row.loose),
            lots: Object.entries(row.levels).map(([id, quantity]) => ({
              id,
              quantity,
              expiresOn: dates.get(id)!,
            })),
          },
          row.days.map((d) => ({
            day: d.day,
            in: Number(d.in),
            out: Number(d.out),
          })),
          toNumber(row.stock),
        ),
      ]),
    );
  }

  /** The lots that still hold something, the first to expire first. */
  async lots(
    executor: Executor,
    organizationId: string,
    timezone: string,
    productId: string | null = null,
  ): Promise<{ lots: LotDto[]; states: Map<string, LotState> }> {
    const states = await this.states(
      executor,
      organizationId,
      timezone,
      productId,
    );
    const levels = new Map(
      [...states.values()].flatMap((state) =>
        state.lots
          .filter((lot) => lot.quantity > 0)
          .map((lot) => [lot.id, lot.quantity]),
      ),
    );
    if (levels.size === 0) return { lots: [], states };
    const rows = await executor
      .selectFrom('app.product_lots as l')
      .innerJoin('app.products as p', (join) =>
        join
          .onRef('p.organization_id', '=', 'l.organization_id')
          .onRef('p.id', '=', 'l.product_id'),
      )
      .leftJoin('app.suppliers as s', (join) =>
        join
          .onRef('s.organization_id', '=', 'l.organization_id')
          .onRef('s.id', '=', 'l.supplier_id'),
      )
      .select([
        'l.id',
        'l.code',
        sql<string>`l.expires_on::text`.as('expires'),
        'l.place',
        'l.front',
        'p.id as product_id',
        'p.name',
        'p.unit',
        'p.sale_price',
        's.id as supplier_id',
        's.name as supplier_name',
        's.phone as supplier_phone',
      ])
      .where('l.organization_id', '=', organizationId)
      .where('l.id', 'in', [...levels.keys()])
      .orderBy('l.expires_on')
      .orderBy('p.name')
      .execute();
    return {
      states,
      lots: rows.map((row) => ({
        id: row.id,
        code: row.code,
        expiresOn: row.expires,
        place: row.place,
        front: row.front,
        quantity: levels.get(row.id)!,
        product: {
          id: row.product_id,
          name: row.name,
          unit: row.unit,
          salePrice: toNumber(row.sale_price),
        },
        supplier: row.supplier_id
          ? {
              id: row.supplier_id,
              name: row.supplier_name!,
              phone: row.supplier_phone!,
            }
          : null,
      })),
    };
  }

  async all(organizationId: string): Promise<LotDto[]> {
    const { timezone } = await this.shop(this.database.db, organizationId);
    return (await this.lots(this.database.db, organizationId, timezone)).lots;
  }

  async productLots(
    organizationId: string,
    productId: string,
  ): Promise<ProductLotsDto> {
    const db = this.database.db;
    // 404 for a product of another shop.
    const product = await this.products.get(organizationId, productId);
    const shop = await this.shop(db, organizationId);
    const { lots } = await this.lots(db, organizationId, shop.timezone);
    const mine = lots.filter((lot) => lot.product.id === productId);
    const places: Record<string, number> = {};
    for (const { place } of lots)
      if (place) places[place] = (places[place] ?? 0) + 1;
    return {
      product: {
        id: product.id,
        name: product.name,
        unit: product.unit,
        salePrice: product.salePrice,
        stockQuantity: product.stockQuantity,
        trackStock: product.trackStock,
      },
      lots: mine,
      loose: round3(
        Math.max(
          0,
          product.stockQuantity -
            mine.reduce((sum, lot) => sum + lot.quantity, 0),
        ),
      ),
      settings: shop.settings,
      places,
      today: shop.today,
    };
  }

  // --- What a person does ------------------------------------------------------

  /** The state now, the product being locked by the caller. */
  private async current(
    trx: Executor,
    organizationId: string,
    timezone: string,
    productId: string,
    stock: number,
    except: string | null = null,
  ): Promise<LotState> {
    const states = await this.states(
      trx,
      organizationId,
      timezone,
      productId,
      except,
    );
    return (
      states.get(productId) ?? { lots: [], loose: round3(Math.max(0, stock)) }
    );
  }

  private async save(
    trx: Executor,
    organizationId: string,
    userId: string,
    productId: string,
    kind: 'received' | 'counted' | 'withdrawn',
    stock: number,
    state: LotState,
    clientOperationId: string | null = null,
  ): Promise<void> {
    await trx
      .insertInto('app.lot_counts')
      .values({
        organization_id: organizationId,
        product_id: productId,
        kind,
        stock,
        loose: state.loose,
        levels: JSON.stringify(
          Object.fromEntries(
            state.lots
              .filter((lot) => lot.quantity > 0)
              .map((lot) => [lot.id, lot.quantity]),
          ),
        ),
        client_operation_id: clientOperationId,
        created_by: userId,
      })
      .execute();
  }

  /** Boxes arrive, or those already on the shelf get their lot. */
  async receive(
    tenant: TenantContext,
    user: AuthContext,
    productId: string,
    input: ReceiveLotInput,
    requestId: string | null,
  ): Promise<void> {
    if (!UUID_RE.test(productId))
      throw notFound('PRODUCT_NOT_FOUND', 'Produit introuvable.');
    const organizationId = tenant.organizationId;
    const { timezone, today: day } = await this.shop(
      this.database.db,
      organizationId,
      true,
    );
    if (input.expiresOn < day)
      throw invalid('expiresOn', 'Ce lot est déjà périmé : ne le rangez pas.');
    const put = async (trx: Executor, stock: number, received: number) => {
      const known = await trx
        .selectFrom('app.product_lots')
        .select(['id', sql<string>`expires_on::text`.as('expires')])
        .where('organization_id', '=', organizationId)
        .where('product_id', '=', productId)
        .where('code', '=', input.code)
        .executeTakeFirst();
      if (known && known.expires !== input.expiresOn)
        throw invalid(
          'expiresOn',
          `Le lot ${input.code} est déjà connu avec une autre date. Vérifiez la boîte.`,
        );
      // As before the delivery: what comes in goes in its own lot.
      const state = await this.current(
        trx,
        organizationId,
        timezone,
        productId,
        stock - received,
        input.clientOperationId,
      );
      if (input.fromStock && input.quantity > state.loose)
        throw invalid(
          'quantity',
          state.loose > 0
            ? `Il n’en reste que ${state.loose} sans lot.`
            : 'Tout le stock a déjà son lot. Pour une livraison, choisissez « Je viens de recevoir ».',
        );
      const lotId = known
        ? known.id
        : (
            await trx
              .insertInto('app.product_lots')
              .values({
                organization_id: organizationId,
                product_id: productId,
                code: input.code,
                expires_on: input.expiresOn,
                place: input.place,
                supplier_id: input.supplierId,
                created_by: user.userId,
              })
              .returning('id')
              .executeTakeFirstOrThrow()
          ).id;
      if (known && (input.place || input.supplierId))
        await trx
          .updateTable('app.product_lots')
          .set({
            ...(input.place && { place: input.place }),
            ...(input.supplierId && { supplier_id: input.supplierId }),
          })
          .where('organization_id', '=', organizationId)
          .where('id', '=', lotId)
          .execute();
      const held = state.lots.find((lot) => lot.id === lotId);
      await this.save(
        trx,
        organizationId,
        user.userId,
        productId,
        'received',
        stock,
        {
          loose: round3(state.loose - (input.quantity - received)),
          lots: [
            ...state.lots.filter((lot) => lot.id !== lotId),
            {
              id: lotId,
              expiresOn: input.expiresOn,
              quantity: round3((held?.quantity ?? 0) + input.quantity),
            },
          ],
        },
        input.clientOperationId,
      );
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'lot.received',
        targetType: 'product',
        targetId: productId,
        metadata: {
          lot: input.code,
          expiresOn: input.expiresOn,
          quantity: input.quantity,
          fromStock: input.fromStock,
        },
        requestId,
      });
    };
    if (!input.fromStock) {
      await this.stock.record(
        tenant,
        user,
        productId,
        {
          kind: 'purchase',
          quantity: input.quantity,
          unitCost: input.unitCost,
          supplierId: input.supplierId,
          clientOperationId: input.clientOperationId,
        },
        requestId,
        (trx, after) => put(trx, after, input.quantity),
      );
      return;
    }
    await this.database.db.transaction().execute(async (trx) => {
      const product = await this.products.lock(trx, organizationId, productId);
      const done = await trx
        .selectFrom('app.lot_counts')
        .select('id')
        .where('organization_id', '=', organizationId)
        .where('client_operation_id', '=', input.clientOperationId)
        .executeTakeFirst();
      if (done) return;
      if (!product.trackStock)
        throw conflict(
          'STOCK_NOT_TRACKED',
          'Le stock de ce produit n’est pas suivi.',
        );
      await put(trx, product.stockQuantity, 0);
    });
  }

  private async lockLot(trx: Executor, organizationId: string, id: string) {
    if (!UUID_RE.test(id)) throw lotNotFound();
    const lot = await trx
      .selectFrom('app.product_lots')
      .select(['id', 'product_id', 'code'])
      .where('organization_id', '=', organizationId)
      .where('id', '=', id)
      .executeTakeFirst();
    if (!lot) throw lotNotFound();
    return lot;
  }

  async update(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: UpdateLotInput,
    requestId: string | null,
  ): Promise<void> {
    const organizationId = tenant.organizationId;
    try {
      await this.database.db.transaction().execute(async (trx) => {
        await this.shop(trx, organizationId, true);
        const lot = await this.lockLot(trx, organizationId, id);
        const { expiresOn, ...fields } = input;
        await trx
          .updateTable('app.product_lots')
          .set({ ...fields, ...(expiresOn && { expires_on: expiresOn }) })
          .where('organization_id', '=', organizationId)
          .where('id', '=', id)
          .execute();
        await this.audit.record(trx, {
          organizationId,
          actorType: 'user',
          actorId: user.userId,
          action: 'lot.updated',
          targetType: 'product',
          targetId: lot.product_id,
          metadata: { lot: lot.code, ...input },
          requestId,
        });
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) throw codeTaken();
      throw error;
    }
  }

  /** « Il y en a vraiment 12 »: the stock does not change, the lots do. */
  async count(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    { quantity }: CountLotInput,
    requestId: string | null,
  ): Promise<void> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const { timezone } = await this.shop(trx, organizationId, true);
      const lot = await this.lockLot(trx, organizationId, id);
      const product = await this.products.lock(
        trx,
        organizationId,
        lot.product_id,
      );
      const state = await this.current(
        trx,
        organizationId,
        timezone,
        lot.product_id,
        product.stockQuantity,
      );
      const total = round3(
        state.lots.reduce((sum, l) => sum + l.quantity, state.loose),
      );
      if (quantity > total)
        throw invalid(
          'quantity',
          `Le stock n’en compte que ${total}. Corrigez d’abord le stock du médicament.`,
        );
      const held = state.lots.find((l) => l.id === id)?.quantity ?? 0;
      // More than thought: they were counted in no lot, or in a later one.
      let missing = round3(quantity - held);
      const others = state.lots
        .filter((l) => l.id !== id)
        .map((l) => ({ ...l }));
      const spare = Math.min(state.loose, Math.max(0, missing));
      missing = round3(missing - spare);
      for (const other of [...others].reverse()) {
        const taken = Math.min(other.quantity, Math.max(0, missing));
        other.quantity = round3(other.quantity - taken);
        missing = round3(missing - taken);
      }
      const { expires } = await trx
        .selectFrom('app.product_lots')
        .select(sql<string>`expires_on::text`.as('expires'))
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .executeTakeFirstOrThrow();
      await this.save(
        trx,
        organizationId,
        user.userId,
        lot.product_id,
        'counted',
        product.stockQuantity,
        {
          lots: [...others, { id, expiresOn: expires, quantity }],
          loose: round3(state.loose - spare + Math.max(0, held - quantity)),
        },
      );
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'lot.counted',
        targetType: 'product',
        targetId: lot.product_id,
        metadata: { lot: lot.code, before: held, after: quantity },
        requestId,
      });
    });
  }

  /** Expired, given back, damaged: out of the stock, from this lot. */
  async withdraw(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: WithdrawLotInput,
    requestId: string | null,
  ): Promise<void> {
    const organizationId = tenant.organizationId;
    const db = this.database.db;
    const { timezone } = await this.shop(db, organizationId, true);
    const lot = await this.lockLot(db, organizationId, id);
    await this.stock.record(
      tenant,
      user,
      lot.product_id,
      {
        kind: 'loss',
        quantity: input.quantity,
        reason: `Lot ${lot.code} : ${WITHDRAW_LABELS[input.reason].toLowerCase()}`,
        clientOperationId: input.clientOperationId,
      },
      requestId,
      async (trx, after) => {
        const taken = await this.current(
          trx,
          organizationId,
          timezone,
          lot.product_id,
          after + input.quantity,
          input.clientOperationId,
        );
        const held = taken.lots.find((l) => l.id === id)?.quantity ?? 0;
        if (input.quantity > held)
          throw invalid('quantity', `Il n’en reste que ${held} dans ce lot.`);
        await this.save(
          trx,
          organizationId,
          user.userId,
          lot.product_id,
          'withdrawn',
          after,
          {
            loose: taken.loose,
            lots: taken.lots.map((l) =>
              l.id === id
                ? { ...l, quantity: round3(l.quantity - input.quantity) }
                : l,
            ),
          },
          input.clientOperationId,
        );
      },
    );
  }

  /** Medicines at their threshold, with who sold them last. */
  async restock(organizationId: string): Promise<RestockDto[]> {
    const { rows } = await sql<{
      id: string;
      name: string;
      unit: Unit;
      stock: string;
      threshold: string;
      supplier_id: string | null;
      supplier_name: string | null;
      supplier_phone: string | null;
    }>`
      select p.id, p.name, p.unit, coalesce(q.stock, 0) as stock,
             p.low_stock_threshold as threshold,
             s.id as supplier_id, s.name as supplier_name, s.phone as supplier_phone
        from app.products p
        left join lateral (
          select sum(m.quantity) as stock from app.stock_movements m
           where m.organization_id = p.organization_id and m.product_id = p.id
        ) q on true
        left join lateral (
          select m.supplier_id from app.stock_movements m
           where m.organization_id = p.organization_id and m.product_id = p.id
             and m.supplier_id is not null
           order by m.created_at desc limit 1
        ) d on true
        left join app.suppliers s
          on s.organization_id = p.organization_id and s.id = d.supplier_id
             and s.status = 'active'
       where p.organization_id = ${organizationId}
         and p.status = 'active' and p.track_stock
         and p.low_stock_threshold is not null
         and coalesce(q.stock, 0) <= p.low_stock_threshold
       order by s.name nulls last, p.name
       limit ${RESTOCK_SHOWN}`.execute(this.database.db);
    return rows.map((row) => ({
      productId: row.id,
      name: row.name,
      unit: row.unit,
      stockQuantity: toNumber(row.stock),
      threshold: toNumber(row.threshold),
      supplier: row.supplier_id
        ? {
            id: row.supplier_id,
            name: row.supplier_name!,
            phone: row.supplier_phone!,
          }
        : null,
    }));
  }
}
