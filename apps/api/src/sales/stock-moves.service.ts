import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { toNumber, type Executor } from '../catalog/catalog.errors.js';
import { AlertsService } from '../notifications/alerts.service.js';

const round3 = (value: number) => Math.round(value * 1000) / 1000;

/**
 * Goods that leave or come back before the sale of an order: a fabric cut
 * (ADR-088), a delivery (ADR-090); or with a sale, the ingredients of
 * a dish (ADR-092). Only products whose stock is counted.
 */
@Injectable()
export class StockMovesService {
  constructor(private readonly alerts: AlertsService) {}

  async move(
    trx: Executor,
    organizationId: string,
    userId: string,
    /** Signed: minus leaves the stock. */
    moves: readonly { productId: string; quantity: number }[],
    reason: string,
    deliveryId: string | null = null,
    /** With a sale, they come back if it is cancelled (ADR-092). */
    saleId: string | null = null,
  ): Promise<void> {
    if (moves.length === 0) return;
    const products = await trx
      .selectFrom('app.products')
      .select(['id', 'name', 'unit', 'track_stock', 'low_stock_threshold'])
      .where('organization_id', '=', organizationId)
      .where('id', 'in', [...new Set(moves.map((move) => move.productId))])
      .orderBy('id')
      .forUpdate()
      .execute();
    for (const product of products.filter((p) => p.track_stock)) {
      const quantity = round3(
        moves
          .filter((move) => move.productId === product.id)
          .reduce((sum, move) => sum + move.quantity, 0),
      );
      if (quantity === 0) continue;
      const { left } = await trx
        .selectFrom('app.stock_movements')
        .select((eb) =>
          eb.fn.coalesce(eb.fn.sum<string>('quantity'), sql`0`).as('left'),
        )
        .where('organization_id', '=', organizationId)
        .where('product_id', '=', product.id)
        .executeTakeFirstOrThrow();
      const before = toNumber(left as string);
      await trx
        .insertInto('app.stock_movements')
        .values({
          organization_id: organizationId,
          product_id: product.id,
          kind: saleId ? 'sale' : 'adjustment',
          quantity,
          reason: saleId ? null : reason,
          sale_id: saleId,
          delivery_id: deliveryId,
          client_operation_id: randomUUID(),
          created_by: userId,
        })
        .execute();
      await this.alerts.stockChanged(trx, organizationId, [
        {
          productId: product.id,
          name: product.name,
          unit: product.unit,
          threshold:
            product.low_stock_threshold === null
              ? null
              : toNumber(product.low_stock_threshold),
          before,
          after: round3(before + quantity),
        },
      ]);
    }
  }
}
