import { createHash } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ORDER_PHOTOS_MAX,
  PRODUCT_PHOTO_MAX_BYTES,
  type ProductPhotoType,
} from '@nagaw/shared';
import { AuditService } from '../audit/audit.service.js';
import {
  conflict,
  invalid,
  notFound,
  UUID_RE,
} from '../catalog/catalog.errors.js';
import { detectImageType } from '../catalog/products.service.js';
import { ApiException } from '../common/api-exception.js';
import type { AuthContext, TenantContext } from '../common/request-context.js';
import { DatabaseService } from '../database/database.service.js';

const orderNotFound = () =>
  notFound('ORDER_NOT_FOUND', 'Commande introuvable.');
const photoNotFound = () => notFound('PHOTO_NOT_FOUND', 'Photo introuvable.');

/** Photos of an order: the model, the fabric, the outfit (ADR-088). */
@Injectable()
export class OrderPhotosService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async read(
    organizationId: string,
    orderId: string,
    photoId: string,
  ): Promise<{ contentType: ProductPhotoType; data: Buffer }> {
    if (!UUID_RE.test(orderId) || !UUID_RE.test(photoId)) throw photoNotFound();
    const row = await this.database.db
      .selectFrom('app.order_photos')
      .select(['content_type', 'data'])
      .where('organization_id', '=', organizationId)
      .where('order_id', '=', orderId)
      .where('id', '=', photoId)
      .executeTakeFirst();
    if (!row?.data) throw photoNotFound();
    return { contentType: row.content_type, data: row.data };
  }

  async add(
    tenant: TenantContext,
    user: AuthContext,
    orderId: string,
    declaredType: string | undefined,
    data: unknown,
    requestId: string | null,
  ): Promise<void> {
    if (!UUID_RE.test(orderId)) throw orderNotFound();
    if (!Buffer.isBuffer(data) || data.length === 0)
      throw invalid('photo', 'Envoyez une photo WebP, JPEG ou PNG.');
    if (data.length > PRODUCT_PHOTO_MAX_BYTES)
      throw new ApiException(
        HttpStatus.PAYLOAD_TOO_LARGE,
        'PHOTO_TOO_LARGE',
        'Photo trop lourde : 512 Ko au plus.',
      );
    const contentType = detectImageType(data);
    if (!contentType || contentType !== declaredType?.split(';')[0]?.trim())
      throw invalid('photo', 'Envoyez une photo WebP, JPEG ou PNG.');
    const sha256 = createHash('sha256').update(data).digest('hex');
    await this.database.db.transaction().execute(async (trx) => {
      // Locked: two photos sent together do not pass the limit.
      const order = await trx
        .selectFrom('app.orders')
        .select(['id', 'number'])
        .where('organization_id', '=', tenant.organizationId)
        .where('id', '=', orderId)
        .forUpdate()
        .executeTakeFirst();
      if (!order) throw orderNotFound();
      const known = await trx
        .selectFrom('app.order_photos')
        .select('sha256')
        .where('organization_id', '=', tenant.organizationId)
        .where('order_id', '=', orderId)
        .where('removed_at', 'is', null)
        .execute();
      if (known.some((photo) => photo.sha256 === sha256)) return;
      if (known.length >= ORDER_PHOTOS_MAX)
        throw conflict(
          'PHOTO_LIMIT',
          `${ORDER_PHOTOS_MAX} photos au plus par commande : retirez-en une d’abord.`,
        );
      await trx
        .insertInto('app.order_photos')
        .values({
          organization_id: tenant.organizationId,
          order_id: orderId,
          content_type: contentType,
          data,
          sha256,
          created_by: user.userId,
        })
        .execute();
      await this.audit.record(trx, {
        organizationId: tenant.organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.photo_added',
        targetType: 'order',
        targetId: orderId,
        metadata: { number: order.number, contentType, bytes: data.length },
        requestId,
      });
    });
  }

  async remove(
    tenant: TenantContext,
    user: AuthContext,
    orderId: string,
    photoId: string,
    requestId: string | null,
  ): Promise<void> {
    if (!UUID_RE.test(orderId) || !UUID_RE.test(photoId)) throw photoNotFound();
    await this.database.db.transaction().execute(async (trx) => {
      const removed = await trx
        .updateTable('app.order_photos')
        .set({ data: null, removed_at: new Date() })
        .where('organization_id', '=', tenant.organizationId)
        .where('order_id', '=', orderId)
        .where('id', '=', photoId)
        .where('removed_at', 'is', null)
        .returning('id')
        .executeTakeFirst();
      if (!removed) throw photoNotFound();
      await this.audit.record(trx, {
        organizationId: tenant.organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.photo_removed',
        targetType: 'order',
        targetId: orderId,
        metadata: {},
        requestId,
      });
    });
  }
}
