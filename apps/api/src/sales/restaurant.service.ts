import { Injectable } from '@nestjs/common';
import {
  platesPossible,
  recipeCost,
  stockLevel,
  type CreateTablesInput,
  type DiningTableDto,
  type DishDto,
  type DishInput,
  type DishTodayInput,
  type FloorDto,
  type RestaurantSettingsDto,
  type RestaurantSettingsInput,
  type UpdateTableInput,
} from '@nagaw/shared';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service.js';
import {
  conflict,
  invalid,
  lockOrganization,
  nameTaken,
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
import { MealsService } from './meals.service.js';

/** A big room; more is a mistake of the finger. */
const MAX_TABLES = 200;
/** Ingredients to buy again, on the home page. */
const TO_BUY_SHOWN = 3;

const tableNotFound = () => notFound('TABLE_NOT_FOUND', 'Table introuvable.');
const dishNotFound = () => notFound('PRODUCT_NOT_FOUND', 'Plat introuvable.');

/** The room and the card of a restaurant (ADR-092). */
@Injectable()
export class RestaurantService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly meals: MealsService,
  ) {}

  // --- Settings -------------------------------------------------------------

  async updateSettings(
    tenant: TenantContext,
    user: AuthContext,
    input: RestaurantSettingsInput,
    requestId: string | null,
  ): Promise<RestaurantSettingsDto> {
    const organizationId = tenant.organizationId;
    return this.database.db.transaction().execute(async (trx) => {
      const values = {
        dish_minutes: input.dishMinutes,
        warn_minutes: input.warnMinutes,
        updated_by: user.userId,
      };
      await trx
        .insertInto('app.restaurant_settings')
        .values({ organization_id: organizationId, ...values })
        .onConflict((oc) => oc.column('organization_id').doUpdateSet(values))
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'restaurant.settings_updated',
        targetType: 'organization',
        targetId: organizationId,
        metadata: { ...input },
        requestId,
      });
      return this.meals.settings(trx, organizationId);
    });
  }

  // --- The room -------------------------------------------------------------

  async floor(organizationId: string): Promise<FloorDto> {
    const db = this.database.db;
    const [settings, tables, meals, kitchen, dishes] = await Promise.all([
      this.meals.settings(db, organizationId),
      db
        .selectFrom('app.dining_tables')
        .select(['id', 'name', 'seats', 'shape'])
        .where('organization_id', '=', organizationId)
        .where('archived_at', 'is', null)
        .orderBy('position')
        .orderBy('created_at')
        .orderBy('id')
        .execute(),
      this.meals.running(organizationId),
      this.meals.kitchen(organizationId),
      this.menu(organizationId),
    ]);
    const byTable = new Map(
      meals.flatMap(({ tableId, meal }) => (tableId ? [[tableId, meal]] : [])),
    );
    return {
      settings,
      tables: tables.map((table): DiningTableDto => ({
        ...table,
        meal: byTable.get(table.id) ?? null,
      })),
      away: meals.flatMap(({ tableId, meal }) => (tableId ? [] : [meal])),
      kitchen: {
        cooking: kitchen.cooking.length,
        ready: kitchen.ready.length,
      },
      toBuy: await this.toBuy(organizationId, dishes),
    };
  }

  /** What runs out, said in plates: « Riz brisé, pour 12 plats encore ». */
  private async toBuy(
    organizationId: string,
    dishes: readonly DishDto[],
  ): Promise<FloorDto['toBuy']> {
    const uses = new Map<string, { name: string; quantity: number }>();
    for (const dish of dishes.filter((d) => d.onMenu))
      for (const line of dish.recipe) {
        const known = uses.get(line.productId);
        if (!known || line.quantity > known.quantity)
          uses.set(line.productId, {
            name: line.name,
            quantity: line.quantity,
          });
      }
    if (uses.size === 0) return [];
    const stocks = await this.ingredients(organizationId, [...uses.keys()]);
    return [...uses]
      .flatMap(([productId, { name, quantity }]) => {
        const product = stocks.get(productId);
        if (!product) return [];
        const level = stockLevel(product);
        return level === 'low' || level === 'out'
          ? [
              {
                productId,
                name,
                plates:
                  platesPossible([
                    { quantity, stock: product.stockQuantity },
                  ]) ?? 0,
              },
            ]
          : [];
      })
      .sort((a, b) => a.plates - b.plates)
      .slice(0, TO_BUY_SHOWN);
  }

  private async ingredients(organizationId: string, ids: string[]) {
    const rows = await this.database.db
      .selectFrom('app.products as p')
      .leftJoin('app.stock_movements as m', (join) =>
        join
          .onRef('m.organization_id', '=', 'p.organization_id')
          .onRef('m.product_id', '=', 'p.id'),
      )
      .select(['p.id', 'p.track_stock', 'p.low_stock_threshold'])
      .select(sql<string>`coalesce(sum(m.quantity), 0)`.as('stock'))
      .where('p.organization_id', '=', organizationId)
      .where('p.id', 'in', ids)
      .groupBy(['p.id', 'p.track_stock', 'p.low_stock_threshold'])
      .execute();
    return new Map(
      rows.map((row) => [
        row.id,
        {
          trackStock: row.track_stock,
          lowStockThreshold: toNullableNumber(row.low_stock_threshold),
          stockQuantity: toNumber(row.stock),
        },
      ]),
    );
  }

  /** New tables take the next numbers. */
  async createTables(
    tenant: TenantContext,
    user: AuthContext,
    input: CreateTablesInput,
    requestId: string | null,
  ): Promise<void> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      await lockOrganization(trx, organizationId);
      const known = await trx
        .selectFrom('app.dining_tables')
        .select(['name', 'position'])
        .where('organization_id', '=', organizationId)
        .where('archived_at', 'is', null)
        .execute();
      if (known.length + input.count > MAX_TABLES)
        throw invalid('count', `${MAX_TABLES} tables au plus.`);
      const number = Math.max(
        0,
        ...known.map((t) => (/^\d{1,6}$/.test(t.name) ? Number(t.name) : 0)),
      );
      const position = Math.max(0, ...known.map((t) => t.position));
      await trx
        .insertInto('app.dining_tables')
        .values(
          Array.from({ length: input.count }, (_, index) => ({
            organization_id: organizationId,
            name: String(number + index + 1),
            seats: input.seats,
            shape: input.shape,
            position: position + index + 1,
            created_by: user.userId,
          })),
        )
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'restaurant.tables_created',
        targetType: 'organization',
        targetId: organizationId,
        metadata: { ...input },
        requestId,
      });
    });
  }

  async updateTable(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    { archived, ...fields }: UpdateTableInput,
    requestId: string | null,
  ): Promise<void> {
    if (!UUID_RE.test(id)) throw tableNotFound();
    const organizationId = tenant.organizationId;
    try {
      await this.database.db.transaction().execute(async (trx) => {
        const table = await trx
          .selectFrom('app.dining_tables')
          .select(['id', 'name'])
          .where('organization_id', '=', organizationId)
          .where('id', '=', id)
          .where('archived_at', 'is', null)
          .forUpdate()
          .executeTakeFirst();
        if (!table) throw tableNotFound();
        if (archived && (await this.meals.busy(trx, organizationId, id)))
          throw conflict(
            'TABLE_TAKEN',
            'Des clients sont à cette table : retirez-la quand ils ont payé.',
          );
        await trx
          .updateTable('app.dining_tables')
          .set({ ...fields, ...(archived && { archived_at: new Date() }) })
          .where('organization_id', '=', organizationId)
          .where('id', '=', id)
          .execute();
        await this.audit.record(trx, {
          organizationId,
          actorType: 'user',
          actorId: user.userId,
          action: archived
            ? 'restaurant.table_removed'
            : 'restaurant.table_updated',
          targetType: 'dining_table',
          targetId: id,
          metadata: { name: table.name, ...fields },
          requestId,
        });
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION)
        throw nameTaken('Une autre table');
      throw error;
    }
  }

  // --- The card -------------------------------------------------------------

  async menu(
    organizationId: string,
    productId?: string,
    executor: Executor = this.database.db,
  ): Promise<DishDto[]> {
    const { timezone } = await executor
      .selectFrom('app.organizations')
      .select('timezone')
      .where('id', '=', organizationId)
      .executeTakeFirstOrThrow();
    const day = today(timezone);
    const [rows, sent] = await Promise.all([
      executor
        .selectFrom('app.dishes as d')
        .innerJoin('app.products as p', (join) =>
          join
            .onRef('p.organization_id', '=', 'd.organization_id')
            .onRef('p.id', '=', 'd.product_id'),
        )
        .leftJoin('app.product_categories as c', (join) =>
          join
            .onRef('c.organization_id', '=', 'p.organization_id')
            .onRef('c.id', '=', 'p.category_id'),
        )
        .select([
          'p.id',
          'p.name',
          'p.sale_price',
          'c.name as section',
          'd.on_menu',
          'd.minutes',
          'd.spicy',
          'd.sides',
          'd.recipe',
          'd.portions',
          'd.finished',
          sql<string | null>`d.menu_day::text`.as('menu_day'),
        ])
        .where('d.organization_id', '=', organizationId)
        .where('p.status', '=', 'active')
        .$if(productId !== undefined, (q) => q.where('p.id', '=', productId!))
        .orderBy(sql`c.name nulls last`)
        .orderBy('p.name')
        .execute(),
      this.meals.sentOn(executor, organizationId, day, timezone),
    ]);
    const ids = [
      ...new Set(rows.flatMap((row) => row.recipe.map((l) => l.productId))),
    ];
    const products = new Map(
      ids.length === 0
        ? []
        : (
            await executor
              .selectFrom('app.products')
              .select(['id', 'name', 'unit', 'purchase_price'])
              .where('organization_id', '=', organizationId)
              .where('id', 'in', ids)
              .execute()
          ).map((p) => [p.id, p]),
    );
    return rows.map((row): DishDto => {
      const recipe = row.recipe.flatMap((line) => {
        const product = products.get(line.productId);
        return product
          ? [
              {
                productId: line.productId,
                name: product.name,
                unit: product.unit,
                quantity: line.quantity,
                unitCost: toNullableNumber(product.purchase_price),
                writtenCost: line.unitCost,
              },
            ]
          : [];
      });
      const current = row.menu_day === day;
      const portions = current ? row.portions : null;
      const sentToday = sent.get(row.id) ?? 0;
      return {
        productId: row.id,
        name: row.name,
        section: row.section,
        price: toNumber(row.sale_price),
        onMenu: row.on_menu,
        minutes: row.minutes,
        spicy: row.spicy,
        sides: row.sides,
        portions,
        finished: current && row.finished,
        sentToday,
        left: portions === null ? null : Math.max(0, portions - sentToday),
        recipe,
        cost: recipeCost(recipe),
        writtenCost: recipeCost(
          recipe.map((l) => ({
            quantity: l.quantity,
            unitCost: l.writtenCost,
          })),
        ),
      };
    });
  }

  private async product(trx: Executor, organizationId: string, id: string) {
    if (!UUID_RE.test(id)) throw dishNotFound();
    const product = await trx
      .selectFrom('app.products')
      .select(['id', 'name', 'open_price'])
      .where('organization_id', '=', organizationId)
      .where('id', '=', id)
      .where('status', '=', 'active')
      .where('system_role', 'is', null)
      .forUpdate()
      .executeTakeFirst();
    if (!product) throw dishNotFound();
    return product;
  }

  async setDish(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    { recipe, onMenu, sides, ...fields }: DishInput,
    requestId: string | null,
  ): Promise<DishDto> {
    const organizationId = tenant.organizationId;
    return this.database.db.transaction().execute(async (trx) => {
      const product = await this.product(trx, organizationId, id);
      if (product.open_price)
        throw invalid(
          'productId',
          'Un plat a un prix fixe : donnez-lui d’abord un prix.',
        );
      const values = {
        ...fields,
        ...(onMenu !== undefined && { on_menu: onMenu }),
        ...(sides && { sides: JSON.stringify(sides) }),
        ...(recipe && {
          recipe: JSON.stringify(
            await this.recipe(trx, organizationId, id, recipe),
          ),
        }),
      };
      await trx
        .insertInto('app.dishes')
        .values({
          organization_id: organizationId,
          product_id: id,
          sides: '[]',
          recipe: '[]',
          ...values,
        })
        .onConflict((oc) =>
          oc.columns(['organization_id', 'product_id']).doUpdateSet(values),
        )
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'dish.updated',
        targetType: 'product',
        targetId: id,
        metadata: {
          name: product.name,
          fields: Object.keys(values),
        },
        requestId,
      });
      return (await this.menu(organizationId, id, trx))[0]!;
    });
  }

  private async recipe(
    trx: Executor,
    organizationId: string,
    dishId: string,
    given: NonNullable<DishInput['recipe']>,
  ) {
    if (given.length === 0) return [];
    const products = new Map(
      (
        await trx
          .selectFrom('app.products')
          .select(['id', 'purchase_price'])
          .where('organization_id', '=', organizationId)
          .where(
            'id',
            'in',
            given.map((line) => line.productId),
          )
          .where('status', '=', 'active')
          .where('kind', '=', 'product')
          .where('system_role', 'is', null)
          .execute()
      ).map((p) => [p.id, p]),
    );
    return given.map((line, index) => {
      const product = products.get(line.productId);
      if (!product || line.productId === dishId)
        throw invalid(
          `recipe.${index}.productId`,
          'Ingrédient inconnu ou archivé.',
        );
      return {
        productId: line.productId,
        quantity: line.quantity,
        unitCost: toNullableNumber(product.purchase_price),
      };
    });
  }

  async setToday(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: DishTodayInput,
    requestId: string | null,
  ): Promise<DishDto> {
    const organizationId = tenant.organizationId;
    return this.database.db.transaction().execute(async (trx) => {
      const product = await this.product(trx, organizationId, id);
      const { timezone } = await trx
        .selectFrom('app.organizations')
        .select('timezone')
        .where('id', '=', organizationId)
        .executeTakeFirstOrThrow();
      const updated = await trx
        .updateTable('app.dishes')
        .set({
          menu_day: today(timezone),
          portions: input.portions,
          finished: input.finished,
        })
        .where('organization_id', '=', organizationId)
        .where('product_id', '=', id)
        .where('on_menu', '=', true)
        .returning('product_id')
        .executeTakeFirst();
      if (!updated) throw dishNotFound();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'dish.today_changed',
        targetType: 'product',
        targetId: id,
        metadata: { name: product.name, ...input },
        requestId,
      });
      return (await this.menu(organizationId, id, trx))[0]!;
    });
  }
}
