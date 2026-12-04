import { createHash } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  PRODUCT_PHOTO_MAX_BYTES,
  type AdminLoginAdDto,
  type LoginAdInput,
  type ProductPhotoType,
  type PublicLoginAdsDto,
} from '@nagaw/shared';
import { sql, type Selectable } from 'kysely';
import { AuditService } from '../audit/audit.service.js';
import {
  invalid,
  notFound,
  UUID_RE,
  type Executor,
} from '../catalog/catalog.errors.js';
import { detectImageType } from '../catalog/products.service.js';
import { ApiException } from '../common/api-exception.js';
import type { AuthContext } from '../common/request-context.js';
import { DatabaseService } from '../database/database.service.js';
import type { LoginAdsTable } from '../database/schema.js';

const adNotFound = () => notFound('LOGIN_AD_NOT_FOUND', 'Annonce introuvable.');

/**
 * Every column, the days read as text: `pg` would turn a calendar date
 * into a local midnight.
 */
const AD_COLUMNS = [
  'id',
  'title',
  'body',
  'link_url',
  'link_label',
  sql<string | null>`starts_on::text`.as('starts_on'),
  sql<string | null>`ends_on::text`.as('ends_on'),
  'active',
  'position',
  'image_sha256',
  'archived_at',
  'created_by',
  'updated_by',
  'created_at',
  'updated_at',
] as const;

/** Today in UTC, the time of Dakar: the days of an announcement are inclusive. */
const today = sql<string>`(now() at time zone 'utc')::date`;

function shownNow(row: Selectable<LoginAdsTable>, day: string): boolean {
  return (
    row.active &&
    row.archived_at === null &&
    (row.starts_on === null || row.starts_on <= day) &&
    (row.ends_on === null || row.ends_on >= day)
  );
}

function toAdminDto(
  row: Selectable<LoginAdsTable>,
  day: string,
): AdminLoginAdDto {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    linkUrl: row.link_url,
    linkLabel: row.link_label,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    active: row.active,
    position: row.position,
    imageVersion: row.image_sha256?.slice(0, 16) ?? null,
    shownNow: shownNow(row, day),
    archivedAt: row.archived_at ? row.archived_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

const columns = (input: LoginAdInput) => ({
  title: input.title,
  body: input.body,
  link_url: input.linkUrl,
  link_label: input.linkLabel,
  starts_on: input.startsOn,
  ends_on: input.endsOn,
  active: input.active,
  position: input.position,
});

/**
 * Announcements of the sign-in page (ADR-081). The platform writes them;
 * anyone may read those shown today, and only what a visitor may see.
 */
@Injectable()
export class LoginAdsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private async day(executor: Executor = this.database.db): Promise<string> {
    const row = await sql<{
      day: string;
    }>`select ${today}::text as day`.execute(executor);
    const day = row.rows[0]?.day;
    if (!day) throw new Error('Date du jour introuvable dans la base');
    return day;
  }

  /** Shown today, in their order, at most the platform's number. */
  async shown(): Promise<PublicLoginAdsDto> {
    const db = this.database.db;
    const settings = await db
      .selectFrom('app.platform_settings')
      .select(['login_ad_rotation_seconds', 'login_ad_max_shown'])
      .executeTakeFirstOrThrow();
    const rows = await db
      .selectFrom('app.login_ads')
      .select(['id', 'title', 'body', 'link_url', 'link_label', 'image_sha256'])
      .where('archived_at', 'is', null)
      .where('active', '=', true)
      .where((eb) =>
        eb.or([eb('starts_on', 'is', null), eb('starts_on', '<=', today)]),
      )
      .where((eb) =>
        eb.or([eb('ends_on', 'is', null), eb('ends_on', '>=', today)]),
      )
      .orderBy('position')
      .orderBy('created_at')
      .limit(settings.login_ad_max_shown)
      .execute();
    return {
      ads: rows.map((row) => ({
        id: row.id,
        title: row.title,
        body: row.body,
        linkUrl: row.link_url,
        linkLabel: row.link_label,
        imageVersion: row.image_sha256?.slice(0, 16) ?? null,
      })),
      rotationSeconds: settings.login_ad_rotation_seconds,
    };
  }

  /** The image of an announcement shown today; nothing of the others. */
  async publicImage(
    id: string,
  ): Promise<{ contentType: ProductPhotoType; data: Buffer; sha256: string }> {
    if (!UUID_RE.test(id)) throw adNotFound();
    const row = await this.database.db
      .selectFrom('app.login_ads as a')
      .innerJoin('app.login_ad_images as i', (join) =>
        join
          .onRef('i.ad_id', '=', 'a.id')
          .onRef('i.sha256', '=', 'a.image_sha256'),
      )
      .select(['i.content_type', 'i.data', 'i.sha256'])
      .where('a.id', '=', id)
      .where('a.archived_at', 'is', null)
      .where('a.active', '=', true)
      .where((eb) =>
        eb.or([eb('a.starts_on', 'is', null), eb('a.starts_on', '<=', today)]),
      )
      .where((eb) =>
        eb.or([eb('a.ends_on', 'is', null), eb('a.ends_on', '>=', today)]),
      )
      .executeTakeFirst();
    if (!row) throw adNotFound();
    return {
      contentType: row.content_type,
      data: row.data,
      sha256: row.sha256,
    };
  }

  /** For the administration, any announcement, archived or not. */
  async adminImage(
    id: string,
  ): Promise<{ contentType: ProductPhotoType; data: Buffer; sha256: string }> {
    if (!UUID_RE.test(id)) throw adNotFound();
    const row = await this.database.db
      .selectFrom('app.login_ads as a')
      .innerJoin('app.login_ad_images as i', (join) =>
        join
          .onRef('i.ad_id', '=', 'a.id')
          .onRef('i.sha256', '=', 'a.image_sha256'),
      )
      .select(['i.content_type', 'i.data', 'i.sha256'])
      .where('a.id', '=', id)
      .executeTakeFirst();
    if (!row) throw adNotFound();
    return {
      contentType: row.content_type,
      data: row.data,
      sha256: row.sha256,
    };
  }

  async list(includeArchived: boolean): Promise<AdminLoginAdDto[]> {
    let query = this.database.db.selectFrom('app.login_ads').select(AD_COLUMNS);
    if (!includeArchived) query = query.where('archived_at', 'is', null);
    const [rows, day] = await Promise.all([
      query
        .orderBy('archived_at', (ob) => ob.desc().nullsFirst())
        .orderBy('position')
        .orderBy('created_at')
        .limit(200)
        .execute(),
      this.day(),
    ]);
    return rows.map((row) => toAdminDto(row, day));
  }

  async create(
    admin: AuthContext,
    input: LoginAdInput,
    requestId: string | null,
  ): Promise<AdminLoginAdDto> {
    return this.database.db.transaction().execute(async (trx) => {
      const row = await trx
        .insertInto('app.login_ads')
        .values({
          ...columns(input),
          created_by: admin.userId,
          updated_by: admin.userId,
        })
        .returning(AD_COLUMNS)
        .executeTakeFirstOrThrow();
      await this.audit.record(trx, {
        organizationId: null,
        actorType: 'platform_admin',
        actorId: admin.userId,
        action: 'login_ad.created',
        targetType: 'login_ad',
        targetId: row.id,
        requestId,
      });
      return toAdminDto(row, await this.day(trx));
    });
  }

  async update(
    admin: AuthContext,
    id: string,
    input: LoginAdInput,
    requestId: string | null,
  ): Promise<AdminLoginAdDto> {
    if (!UUID_RE.test(id)) throw adNotFound();
    return this.database.db.transaction().execute(async (trx) => {
      const row = await trx
        .updateTable('app.login_ads')
        .set({ ...columns(input), updated_by: admin.userId })
        .where('id', '=', id)
        .where('archived_at', 'is', null)
        .returning(AD_COLUMNS)
        .executeTakeFirst();
      if (!row) throw adNotFound();
      await this.audit.record(trx, {
        organizationId: null,
        actorType: 'platform_admin',
        actorId: admin.userId,
        action: 'login_ad.updated',
        targetType: 'login_ad',
        targetId: id,
        requestId,
      });
      return toAdminDto(row, await this.day(trx));
    });
  }

  /** Archived: no longer shown nor editable, kept for the record. */
  async archive(
    admin: AuthContext,
    id: string,
    requestId: string | null,
  ): Promise<AdminLoginAdDto> {
    if (!UUID_RE.test(id)) throw adNotFound();
    return this.database.db.transaction().execute(async (trx) => {
      const row = await trx
        .updateTable('app.login_ads')
        .set({ archived_at: new Date(), updated_by: admin.userId })
        .where('id', '=', id)
        .where('archived_at', 'is', null)
        .returning(AD_COLUMNS)
        .executeTakeFirst();
      if (!row) throw adNotFound();
      await this.audit.record(trx, {
        organizationId: null,
        actorType: 'platform_admin',
        actorId: admin.userId,
        action: 'login_ad.archived',
        targetType: 'login_ad',
        targetId: id,
        requestId,
      });
      return toAdminDto(row, await this.day(trx));
    });
  }

  /** Raw image body (WebP, JPEG or PNG), resized on the device. */
  async setImage(
    admin: AuthContext,
    id: string,
    declaredType: string | undefined,
    data: unknown,
    requestId: string | null,
  ): Promise<AdminLoginAdDto> {
    if (!UUID_RE.test(id)) throw adNotFound();
    const refused = invalid('image', 'Envoyez une image WebP, JPEG ou PNG.');
    if (!Buffer.isBuffer(data) || data.length === 0) throw refused;
    if (data.length > PRODUCT_PHOTO_MAX_BYTES)
      throw new ApiException(
        HttpStatus.PAYLOAD_TOO_LARGE,
        'PHOTO_TOO_LARGE',
        'Image trop lourde : 512 Ko au plus.',
      );
    const contentType = detectImageType(data);
    if (!contentType || contentType !== declaredType?.split(';')[0]?.trim())
      throw refused;
    const sha256 = createHash('sha256').update(data).digest('hex');

    return this.database.db.transaction().execute(async (trx) => {
      const ad = await trx
        .selectFrom('app.login_ads')
        .select('id')
        .where('id', '=', id)
        .where('archived_at', 'is', null)
        .forUpdate()
        .executeTakeFirst();
      if (!ad) throw adNotFound();
      await trx
        .insertInto('app.login_ad_images')
        .values({
          ad_id: id,
          content_type: contentType,
          data,
          sha256,
          updated_by: admin.userId,
        })
        .onConflict((oc) =>
          oc.column('ad_id').doUpdateSet({
            content_type: contentType,
            data,
            sha256,
            updated_by: admin.userId,
            updated_at: new Date(),
          }),
        )
        .execute();
      const row = await trx
        .updateTable('app.login_ads')
        .set({ image_sha256: sha256, updated_by: admin.userId })
        .where('id', '=', id)
        .returning(AD_COLUMNS)
        .executeTakeFirstOrThrow();
      await this.audit.record(trx, {
        organizationId: null,
        actorType: 'platform_admin',
        actorId: admin.userId,
        action: 'login_ad.image_changed',
        targetType: 'login_ad',
        targetId: id,
        requestId,
      });
      return toAdminDto(row, await this.day(trx));
    });
  }

  /** Only the pointer is cleared, like a logo (ADR-044). */
  async removeImage(
    admin: AuthContext,
    id: string,
    requestId: string | null,
  ): Promise<AdminLoginAdDto> {
    if (!UUID_RE.test(id)) throw adNotFound();
    return this.database.db.transaction().execute(async (trx) => {
      const row = await trx
        .updateTable('app.login_ads')
        .set({ image_sha256: null, updated_by: admin.userId })
        .where('id', '=', id)
        .where('archived_at', 'is', null)
        .returning(AD_COLUMNS)
        .executeTakeFirst();
      if (!row) throw adNotFound();
      await this.audit.record(trx, {
        organizationId: null,
        actorType: 'platform_admin',
        actorId: admin.userId,
        action: 'login_ad.image_removed',
        targetType: 'login_ad',
        targetId: id,
        requestId,
      });
      return toAdminDto(row, await this.day(trx));
    });
  }
}
