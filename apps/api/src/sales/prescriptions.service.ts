import { createHash } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  insuranceShare,
  PRESCRIPTION_PHOTOS_MAX,
  PRODUCT_PHOTO_MAX_BYTES,
  stockLevel,
  daysUntil,
  lotValue,
  type ClaimDto,
  type CreateInsurerInput,
  type CreatePrescriptionInput,
  type InsurerDetailDto,
  type InsurerDto,
  type PharmacyDto,
  type PrescriptionDto,
  type PrescriptionStep,
  type PrescriptionSummaryDto,
  type ProductPhotoType,
  type SaleDto,
  type ServePrescriptionInput,
  type SettleClaimsInput,
  type Unit,
  type UpdateInsurerInput,
  type UpdatePrescriptionInput,
  type VerifyPrescriptionInput,
} from '@nagaw/shared';
import { roleHasPermission } from '@nagaw/shared';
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
import { detectImageType } from '../catalog/products.service.js';
import { ApiException } from '../common/api-exception.js';
import type { AuthContext, TenantContext } from '../common/request-context.js';
import { DatabaseService } from '../database/database.service.js';
import { pgErrorCode, UNIQUE_VIOLATION } from '../database/pg-errors.js';
import { CustomersService } from './customers.service.js';
import { LotsService } from './lots.service.js';
import { SalesService } from './sales.service.js';

const LIST_SHOWN = 200;
const CLAIMS_SHOWN = 200;
const SETTLED_SHOWN = 20;

const prescriptionNotFound = () =>
  notFound('PRESCRIPTION_NOT_FOUND', 'Ordonnance introuvable.');
const insurerNotFound = () =>
  notFound('INSURER_NOT_FOUND', 'Assurance introuvable.');
const photoNotFound = () => notFound('PHOTO_NOT_FOUND', 'Photo introuvable.');
const closed = () =>
  conflict(
    'PRESCRIPTION_CLOSED',
    'Cette ordonnance est déjà servie ou annulée : elle ne change plus.',
  );

interface Row {
  id: string;
  customer_id: string;
  patient_name: string;
  patient_phone: string;
  prescriber: string;
  prescribed_day: string | null;
  lines: { productId: string; quantity: number }[];
  insurer_id: string | null;
  insurer_name: string | null;
  coverage_percent: number;
  policy_number: string;
  version: number;
  verified_at: Date | null;
  verified_name: string | null;
  sale_id: string | null;
  sale_status: string | null;
  claim_open: boolean | null;
  cancelled_at: Date | null;
  created_at: Date;
}

const stepOf = (row: Row): PrescriptionStep => {
  if (row.cancelled_at) return 'cancelled';
  if (row.sale_id && row.sale_status === 'completed')
    return row.claim_open ? 'served' : 'settled';
  return row.verified_at ? 'verified' : 'received';
};

const toSummary = (row: Row): PrescriptionSummaryDto => ({
  id: row.id,
  patient: {
    id: row.customer_id,
    name: row.patient_name,
    phone: row.patient_phone,
  },
  step: stepOf(row),
  medicines: row.lines.length,
  receivedAt: row.created_at.toISOString(),
});

/**
 * The prescriptions of a pharmacy (ADR-094): nothing is served before the
 * pharmacist, and the share of the insurance is what it owes, as the
 * credit of any customer. The journal never names a medicine nor a patient.
 */
@Injectable()
export class PrescriptionsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly sales: SalesService,
    private readonly customers: CustomersService,
    private readonly lots: LotsService,
  ) {}

  private select(executor: Executor, organizationId: string) {
    return executor
      .selectFrom('app.prescriptions as r')
      .innerJoin('app.customers as c', (join) =>
        join
          .onRef('c.organization_id', '=', 'r.organization_id')
          .onRef('c.id', '=', 'r.customer_id'),
      )
      .leftJoin('app.customers as i', (join) =>
        join
          .onRef('i.organization_id', '=', 'r.organization_id')
          .onRef('i.id', '=', 'r.insurer_id'),
      )
      .leftJoin('app.sales as s', (join) =>
        join
          .onRef('s.organization_id', '=', 'r.organization_id')
          .onRef('s.id', '=', 'r.sale_id'),
      )
      .leftJoin('app.insurance_claims as k', (join) =>
        join
          .onRef('k.organization_id', '=', 'r.organization_id')
          .onRef('k.sale_id', '=', 'r.sale_id'),
      )
      .leftJoin('app.user_profiles as u', 'u.id', 'r.verified_by')
      .select([
        'r.id',
        'r.customer_id',
        'c.name as patient_name',
        'c.phone as patient_phone',
        'r.prescriber',
        sql<string | null>`r.prescribed_on::text`.as('prescribed_day'),
        'r.lines',
        'r.insurer_id',
        'i.name as insurer_name',
        'r.coverage_percent',
        'r.policy_number',
        'r.version',
        'r.verified_at',
        'u.contact as verified_name',
        'r.sale_id',
        's.status as sale_status',
        sql<
          boolean | null
        >`(k.sale_id is not null and k.settled_at is null)`.as('claim_open'),
        'r.cancelled_at',
        'r.created_at',
      ])
      .where('r.organization_id', '=', organizationId);
  }

  /** The pharmacists the owner chose; none: the owner. */
  private canVerify(
    tenant: TenantContext,
    user: AuthContext,
    pharmacists: readonly string[],
  ): boolean {
    return pharmacists.length > 0
      ? pharmacists.includes(user.userId)
      : tenant.role === 'owner';
  }

  async list(
    organizationId: string,
    state: 'open' | 'all',
  ): Promise<PrescriptionSummaryDto[]> {
    const rows = await this.select(this.database.db, organizationId)
      .$if(state === 'open', (qb) =>
        qb
          .where('r.cancelled_at', 'is', null)
          .where((eb) =>
            eb.or([
              eb('r.sale_id', 'is', null),
              eb('s.status', '!=', 'completed'),
            ]),
          ),
      )
      .orderBy('r.created_at', state === 'open' ? 'asc' : 'desc')
      .limit(LIST_SHOWN)
      .execute();
    return rows.map((row) => toSummary(row));
  }

  async get(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    executor: Executor = this.database.db,
  ): Promise<PrescriptionDto> {
    if (!UUID_RE.test(id)) throw prescriptionNotFound();
    const organizationId = tenant.organizationId;
    const row = await this.select(executor, organizationId)
      .where('r.id', '=', id)
      .executeTakeFirst();
    if (!row) throw prescriptionNotFound();
    const step = stepOf(row);
    const served = step === 'served' || step === 'settled';
    const [products, sold, photos, { settings }] = await Promise.all([
      this.medicines(executor, organizationId, row.lines),
      served
        ? executor
            .selectFrom('app.sale_lines')
            .select(['product_id', 'label', 'unit_price', 'line_total'])
            .where('organization_id', '=', organizationId)
            .where('sale_id', '=', row.sale_id!)
            .execute()
        : [],
      executor
        .selectFrom('app.prescription_photos')
        .select('id')
        .where('organization_id', '=', organizationId)
        .where('prescription_id', '=', id)
        .where('removed_at', 'is', null)
        .orderBy('created_at')
        .execute(),
      this.lots.shop(executor, organizationId),
    ]);
    const lines = row.lines.map(({ productId, quantity }) => {
      const product = products.get(productId)!;
      // Once served, what was paid that day.
      const line = sold.find((l) => l.product_id === productId);
      const unitPrice = line ? toNumber(line.unit_price) : product.salePrice;
      return {
        productId,
        label: product.name,
        unit: product.unit,
        quantity,
        unitPrice,
        lineTotal: line
          ? toNumber(line.line_total)
          : Math.round(unitPrice * quantity),
        stockQuantity: product.trackStock ? product.stockQuantity : null,
        missing: product.trackStock && product.stockQuantity < quantity,
        low: stockLevel(product) === 'low',
      };
    });
    const total = lines.reduce((sum, line) => sum + line.lineTotal, 0);
    const { insurance, patient } = insuranceShare(total, row.coverage_percent);
    return {
      ...toSummary(row),
      version: row.version,
      prescriber: row.prescriber,
      prescribedOn: row.prescribed_day,
      lines,
      total,
      insurer: row.insurer_id
        ? { id: row.insurer_id, name: row.insurer_name! }
        : null,
      coveragePercent: row.coverage_percent,
      policyNumber: row.policy_number,
      insurance,
      patientShare: patient,
      verified: row.verified_at
        ? {
            by: row.verified_name ?? '',
            at: row.verified_at.toISOString(),
          }
        : null,
      saleId: served ? row.sale_id : null,
      photos,
      canVerify: this.canVerify(tenant, user, settings.pharmacists),
    };
  }

  private async medicines(
    executor: Executor,
    organizationId: string,
    lines: readonly { productId: string }[],
  ) {
    const rows = await executor
      .selectFrom('app.products as p')
      .select([
        'p.id',
        'p.name',
        'p.unit',
        'p.sale_price',
        'p.track_stock',
        'p.low_stock_threshold',
        'p.status',
        'p.system_role',
        sql<string>`(select coalesce(sum(m.quantity), 0) from app.stock_movements m
          where m.organization_id = p.organization_id and m.product_id = p.id)`.as(
          'stock',
        ),
      ])
      .where('p.organization_id', '=', organizationId)
      .where(
        'p.id',
        'in',
        lines.map((line) => line.productId),
      )
      .execute();
    return new Map(
      rows.map((row) => [
        row.id,
        {
          name: row.name,
          unit: row.unit as Unit,
          salePrice: toNumber(row.sale_price),
          trackStock: row.track_stock,
          stockQuantity: toNumber(row.stock),
          lowStockThreshold: toNullableNumber(row.low_stock_threshold),
          sellable: row.status === 'active' && row.system_role === null,
        },
      ]),
    );
  }

  /** Every reference belongs to this pharmacy. */
  private async check(
    trx: Executor,
    organizationId: string,
    input: {
      customerId?: string;
      insurerId?: string | null;
      lines?: { productId: string }[];
    },
  ): Promise<void> {
    if (input.customerId) {
      const patient = await trx
        .selectFrom('app.customers')
        .select('id')
        .where('organization_id', '=', organizationId)
        .where('id', '=', input.customerId)
        .where('status', '=', 'active')
        .executeTakeFirst();
      if (!patient) throw invalid('customerId', 'Patient inconnu.');
    }
    if (input.insurerId) {
      const insurer = await trx
        .selectFrom('app.insurers')
        .select('customer_id')
        .where('organization_id', '=', organizationId)
        .where('customer_id', '=', input.insurerId)
        .executeTakeFirst();
      if (!insurer) throw invalid('insurerId', 'Assurance inconnue.');
    }
    if (input.lines) {
      const known = await this.medicines(trx, organizationId, input.lines);
      input.lines.forEach((line, index) => {
        if (!known.get(line.productId)?.sellable)
          throw invalid(
            `lines.${index}.productId`,
            'Médicament inconnu ou retiré.',
          );
      });
    }
  }

  async create(
    tenant: TenantContext,
    user: AuthContext,
    input: CreatePrescriptionInput,
    requestId: string | null,
  ): Promise<{ id: string; replayed: boolean }> {
    const organizationId = tenant.organizationId;
    const known = () =>
      this.database.db
        .selectFrom('app.prescriptions')
        .select('id')
        .where('organization_id', '=', organizationId)
        .where('client_operation_id', '=', input.clientOperationId)
        .executeTakeFirst();
    const previous = await known();
    if (previous) return { id: previous.id, replayed: true };
    try {
      return await this.database.db.transaction().execute(async (trx) => {
        await this.lots.shop(trx, organizationId, true);
        await this.check(trx, organizationId, input);
        const { id } = await trx
          .insertInto('app.prescriptions')
          .values({
            organization_id: organizationId,
            customer_id: input.customerId,
            prescriber: input.prescriber,
            prescribed_on: input.prescribedOn,
            lines: JSON.stringify(input.lines),
            insurer_id: input.insurerId,
            coverage_percent: input.coveragePercent,
            policy_number: input.policyNumber,
            client_operation_id: input.clientOperationId,
            created_by: user.userId,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await this.record(trx, tenant, user, 'created', id, requestId, {
          medicines: input.lines.length,
        });
        return { id, replayed: false };
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) {
        const first = await known();
        if (first) return { id: first.id, replayed: true };
      }
      throw error;
    }
  }

  private record(
    trx: Executor,
    tenant: TenantContext,
    user: AuthContext,
    what: string,
    id: string,
    requestId: string | null,
    metadata: Record<string, unknown> = {},
  ) {
    return this.audit.record(trx, {
      organizationId: tenant.organizationId,
      actorType: 'user',
      actorId: user.userId,
      action: `prescription.${what}`,
      targetType: 'prescription',
      targetId: id,
      metadata,
      requestId,
    });
  }

  /** Locked for a change; served or cancelled, it does not change. */
  private async lock(trx: Executor, organizationId: string, id: string) {
    if (!UUID_RE.test(id)) throw prescriptionNotFound();
    const row = await trx
      .selectFrom('app.prescriptions')
      .select([
        'id',
        'version',
        'verified_at',
        'sale_id',
        'cancelled_at',
        'insurer_id',
        'coverage_percent',
        'customer_id',
      ])
      .where('organization_id', '=', organizationId)
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!row) throw prescriptionNotFound();
    if (row.cancelled_at) throw closed();
    if (row.sale_id) {
      const sale = await trx
        .selectFrom('app.sales')
        .select('status')
        .where('organization_id', '=', organizationId)
        .where('id', '=', row.sale_id)
        .executeTakeFirstOrThrow();
      if (sale.status === 'completed') throw closed();
    }
    return row;
  }

  async update(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: UpdatePrescriptionInput,
    requestId: string | null,
  ): Promise<void> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const row = await this.lock(trx, organizationId, id);
      await this.check(trx, organizationId, input);
      const insurerId =
        input.insurerId === undefined ? row.insurer_id : input.insurerId;
      const percent = input.coveragePercent ?? row.coverage_percent;
      if (!insurerId && percent > 0 && input.insurerId === undefined)
        throw invalid('insurerId', 'Choisissez l’assurance');
      // The pharmacist reads again what they had not seen; the insurance
      // is not theirs to check.
      const read =
        input.lines !== undefined ||
        input.prescriber !== undefined ||
        input.prescribedOn !== undefined;
      await trx
        .updateTable('app.prescriptions')
        .set({
          ...(input.prescriber !== undefined && {
            prescriber: input.prescriber,
          }),
          ...(input.prescribedOn !== undefined && {
            prescribed_on: input.prescribedOn,
          }),
          ...(input.policyNumber !== undefined && {
            policy_number: input.policyNumber,
          }),
          ...(input.lines && { lines: JSON.stringify(input.lines) }),
          insurer_id: insurerId,
          coverage_percent: insurerId ? percent : 0,
          ...(read && {
            version: row.version + 1,
            verified_at: null,
            verified_by: null,
            // Its sale was cancelled: nothing is served any more.
            sale_id: null,
          }),
        })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await this.record(trx, tenant, user, 'updated', id, requestId, {
        fields: Object.keys(input),
      });
    });
  }

  /** « Valider comme pharmacien ». */
  async verify(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    { version }: VerifyPrescriptionInput,
    requestId: string | null,
  ): Promise<void> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const { settings } = await this.lots.shop(trx, organizationId, true);
      const row = await this.lock(trx, organizationId, id);
      if (!this.canVerify(tenant, user, settings.pharmacists))
        throw new ApiException(
          HttpStatus.FORBIDDEN,
          'PHARMACIST_ONLY',
          'Seul le pharmacien vérifie une ordonnance.',
        );
      if (row.version !== version)
        throw conflict(
          'PRESCRIPTION_CHANGED',
          'L’ordonnance vient de changer. Relisez-la avant de valider.',
        );
      if (row.verified_at) return;
      await trx
        .updateTable('app.prescriptions')
        .set({ verified_at: new Date(), verified_by: user.userId })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await this.record(trx, tenant, user, 'verified', id, requestId, {
        version,
      });
    });
  }

  async cancel(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    requestId: string | null,
  ): Promise<void> {
    await this.database.db.transaction().execute(async (trx) => {
      await this.lock(trx, tenant.organizationId, id);
      await trx
        .updateTable('app.prescriptions')
        .set({ cancelled_at: new Date() })
        .where('organization_id', '=', tenant.organizationId)
        .where('id', '=', id)
        .execute();
      await this.record(trx, tenant, user, 'cancelled', id, requestId);
    });
  }

  /** The medicines leave: an ordinary sale, shared with the insurance. */
  async serve(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: ServePrescriptionInput,
    requestId: string | null,
  ): Promise<{ sale: SaleDto; replayed: boolean }> {
    const organizationId = tenant.organizationId;
    const db = this.database.db;
    await this.lots.shop(db, organizationId, true);
    const seen = await this.get(tenant, user, id);
    const { insurance, patientShare: patient, total, insurer } = seen;
    const known = await db
      .selectFrom('app.sales')
      .select('id')
      .where('organization_id', '=', organizationId)
      .where('client_operation_id', '=', input.clientOperationId)
      .executeTakeFirst();
    if (!known) {
      if (total !== input.expectedTotal)
        throw conflict(
          'PRICE_CHANGED',
          'Le prix a changé. Regardez-le à nouveau.',
        );
      if (patient > 0 && !input.payment)
        throw invalid('payment.method', 'Dites comment le patient paie.');
    }
    return this.sales.create(
      tenant,
      user,
      {
        clientOperationId: input.clientOperationId,
        // Who owes: the insurance, when it pays a part.
        customerId: insurance > 0 ? insurer!.id : seen.patient.id,
        lines: seen.lines.map((line) => ({
          productId: line.productId,
          productUnitId: null,
          conversion: null,
          quantity: line.quantity,
          agreedTotal: null,
          label: null,
        })),
        discount: 0,
        payments: [
          ...(patient > 0 && input.payment
            ? [{ ...input.payment, amount: patient }]
            : []),
          ...(insurance > 0
            ? [
                {
                  method: 'credit' as const,
                  provider: null,
                  reference: seen.policyNumber || null,
                  amount: insurance,
                },
              ]
            : []),
        ],
        cashReceived: null,
        expectedTotal: total,
      },
      requestId,
      undefined,
      {
        deposits: 0,
        onStart: async (trx) => {
          const row = await this.lock(trx, organizationId, id);
          if (!row.verified_at)
            throw conflict(
              'PRESCRIPTION_NOT_VERIFIED',
              'Le pharmacien doit vérifier avant de servir.',
            );
          if (
            row.version !== seen.version ||
            row.insurer_id !== (insurer?.id ?? null) ||
            row.coverage_percent !== seen.coveragePercent
          )
            throw conflict(
              'PRESCRIPTION_CHANGED',
              'L’ordonnance vient de changer. Rechargez la page.',
            );
        },
        onRecorded: async (trx, saleId) => {
          await trx
            .updateTable('app.prescriptions')
            .set({ sale_id: saleId })
            .where('organization_id', '=', organizationId)
            .where('id', '=', id)
            .execute();
          if (insurance > 0)
            await trx
              .insertInto('app.insurance_claims')
              .values({
                organization_id: organizationId,
                sale_id: saleId,
                prescription_id: id,
                insurer_id: insurer!.id,
                amount: insurance,
                settled_by: null,
              })
              .execute();
          await this.record(trx, tenant, user, 'served', id, requestId, {
            saleId,
          });
        },
      },
    );
  }

  // --- The photos --------------------------------------------------------------

  async readPhoto(
    organizationId: string,
    id: string,
    photoId: string,
  ): Promise<{ contentType: ProductPhotoType; data: Buffer }> {
    if (!UUID_RE.test(id) || !UUID_RE.test(photoId)) throw photoNotFound();
    const row = await this.database.db
      .selectFrom('app.prescription_photos')
      .select(['content_type', 'data'])
      .where('organization_id', '=', organizationId)
      .where('prescription_id', '=', id)
      .where('id', '=', photoId)
      .executeTakeFirst();
    if (!row?.data) throw photoNotFound();
    return { contentType: row.content_type, data: row.data };
  }

  async addPhoto(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    declaredType: string | undefined,
    data: unknown,
    requestId: string | null,
  ): Promise<void> {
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
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const row = await this.lock(trx, organizationId, id);
      const known = await trx
        .selectFrom('app.prescription_photos')
        .select('sha256')
        .where('organization_id', '=', organizationId)
        .where('prescription_id', '=', id)
        .where('removed_at', 'is', null)
        .execute();
      if (known.some((photo) => photo.sha256 === sha256)) return;
      if (known.length >= PRESCRIPTION_PHOTOS_MAX)
        throw conflict(
          'PHOTO_LIMIT',
          `${PRESCRIPTION_PHOTOS_MAX} photos au plus par ordonnance : retirez-en une d’abord.`,
        );
      await trx
        .insertInto('app.prescription_photos')
        .values({
          organization_id: organizationId,
          prescription_id: id,
          content_type: contentType,
          data,
          sha256,
          created_by: user.userId,
        })
        .execute();
      await this.unread(trx, organizationId, id, row.version);
      await this.record(trx, tenant, user, 'photo_added', id, requestId, {
        bytes: data.length,
      });
    });
  }

  async removePhoto(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    photoId: string,
    requestId: string | null,
  ): Promise<void> {
    if (!UUID_RE.test(photoId)) throw photoNotFound();
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const row = await this.lock(trx, organizationId, id);
      const removed = await trx
        .updateTable('app.prescription_photos')
        .set({ data: null, removed_at: new Date() })
        .where('organization_id', '=', organizationId)
        .where('prescription_id', '=', id)
        .where('id', '=', photoId)
        .where('removed_at', 'is', null)
        .returning('id')
        .executeTakeFirst();
      if (!removed) throw photoNotFound();
      await this.unread(trx, organizationId, id, row.version);
      await this.record(trx, tenant, user, 'photo_removed', id, requestId);
    });
  }

  /** Another page to read: the pharmacist checks again. */
  private async unread(
    trx: Executor,
    organizationId: string,
    id: string,
    version: number,
  ): Promise<void> {
    await trx
      .updateTable('app.prescriptions')
      .set({
        version: version + 1,
        verified_at: null,
        verified_by: null,
        sale_id: null,
      })
      .where('organization_id', '=', organizationId)
      .where('id', '=', id)
      .execute();
  }

  // --- The insurances ------------------------------------------------------------

  private claims(executor: Executor, organizationId: string) {
    return executor
      .selectFrom('app.insurance_claims as k')
      .innerJoin('app.sales as s', (join) =>
        join
          .onRef('s.organization_id', '=', 'k.organization_id')
          .onRef('s.id', '=', 'k.sale_id'),
      )
      .where('k.organization_id', '=', organizationId)
      .where('s.status', '=', 'completed');
  }

  async insurers(
    organizationId: string,
    executor: Executor = this.database.db,
  ): Promise<InsurerDto[]> {
    const [rows, pending] = await Promise.all([
      executor
        .selectFrom('app.insurers as i')
        .innerJoin('app.customers as c', (join) =>
          join
            .onRef('c.organization_id', '=', 'i.organization_id')
            .onRef('c.id', '=', 'i.customer_id'),
        )
        .select(['c.id', 'c.name', 'c.phone', 'i.coverage_percent'])
        .where('i.organization_id', '=', organizationId)
        .orderBy('c.name')
        .execute(),
      this.claims(executor, organizationId)
        .where('k.settled_at', 'is', null)
        .select((eb) => [
          'k.insurer_id',
          eb.fn.countAll<string>().as('count'),
          eb.fn.sum<string>('k.amount').as('amount'),
        ])
        .groupBy('k.insurer_id')
        .execute(),
    ]);
    return rows.map((row) => {
      const waiting = pending.find((p) => p.insurer_id === row.id);
      return {
        id: row.id,
        name: row.name,
        phone: row.phone,
        coveragePercent: row.coverage_percent,
        pending: Number(waiting?.count ?? 0),
        pendingAmount: Number(waiting?.amount ?? 0),
      };
    });
  }

  async insurer(organizationId: string, id: string): Promise<InsurerDetailDto> {
    if (!UUID_RE.test(id)) throw insurerNotFound();
    const insurer = (await this.insurers(organizationId)).find(
      (item) => item.id === id,
    );
    if (!insurer) throw insurerNotFound();
    const query = () =>
      this.claims(this.database.db, organizationId)
        .innerJoin('app.prescriptions as r', (join) =>
          join
            .onRef('r.organization_id', '=', 'k.organization_id')
            .onRef('r.id', '=', 'k.prescription_id'),
        )
        .innerJoin('app.customers as c', (join) =>
          join
            .onRef('c.organization_id', '=', 'r.organization_id')
            .onRef('c.id', '=', 'r.customer_id'),
        )
        .select([
          'k.sale_id',
          's.sale_number',
          'k.prescription_id',
          'c.name as patient',
          'r.policy_number',
          'k.amount',
          'k.created_at',
          'k.settled_at',
        ])
        .where('k.insurer_id', '=', id);
    const [waiting, settled] = await Promise.all([
      query()
        .where('k.settled_at', 'is', null)
        .orderBy('k.created_at')
        .limit(CLAIMS_SHOWN)
        .execute(),
      query()
        .where('k.settled_at', 'is not', null)
        .orderBy('k.settled_at', 'desc')
        .limit(SETTLED_SHOWN)
        .execute(),
    ]);
    return {
      ...insurer,
      claims: [...waiting, ...settled].map((row): ClaimDto => ({
        saleId: row.sale_id,
        saleNumber: Number(row.sale_number),
        prescriptionId: row.prescription_id,
        patient: row.patient,
        policyNumber: row.policy_number,
        amount: toNumber(row.amount),
        servedAt: row.created_at.toISOString(),
        settledAt: row.settled_at?.toISOString() ?? null,
      })),
    };
  }

  /** An insurance is also a customer: its credit is what it owes. */
  async createInsurer(
    tenant: TenantContext,
    user: AuthContext,
    input: CreateInsurerInput,
    requestId: string | null,
  ): Promise<{ id: string; replayed: boolean }> {
    const organizationId = tenant.organizationId;
    return this.database.db.transaction().execute(async (trx) => {
      await this.lots.shop(trx, organizationId, true);
      const { customer, replayed } = await this.customers.create(
        trx,
        tenant,
        user,
        {
          clientOperationId: input.clientOperationId,
          name: input.name,
          phone: input.phone,
          notes: '',
          email: '',
          address: '',
          taxId: '',
          creditLimit: null,
          wholesale: false,
        },
        requestId,
      );
      if (replayed) return { id: customer.id, replayed };
      await trx
        .insertInto('app.insurers')
        .values({
          organization_id: organizationId,
          customer_id: customer.id,
          coverage_percent: input.coveragePercent,
          created_by: user.userId,
        })
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'insurer.created',
        targetType: 'customer',
        targetId: customer.id,
        metadata: { name: input.name, coveragePercent: input.coveragePercent },
        requestId,
      });
      return { id: customer.id, replayed: false };
    });
  }

  async updateInsurer(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    { coveragePercent }: UpdateInsurerInput,
    requestId: string | null,
  ): Promise<void> {
    if (!UUID_RE.test(id)) throw insurerNotFound();
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const changed = await trx
        .updateTable('app.insurers')
        .set({ coverage_percent: coveragePercent })
        .where('organization_id', '=', organizationId)
        .where('customer_id', '=', id)
        .returning('customer_id')
        .executeTakeFirst();
      if (!changed) throw insurerNotFound();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'insurer.updated',
        targetType: 'customer',
        targetId: id,
        metadata: { coveragePercent },
        requestId,
      });
    });
  }

  /** The insurance paid these files: its credit goes down as much. */
  async settle(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: SettleClaimsInput,
    requestId: string | null,
  ): Promise<void> {
    const organizationId = tenant.organizationId;
    const db = this.database.db;
    const saleIds = [...new Set(input.saleIds)];
    const insurer = await this.insurer(organizationId, id);
    const read = (executor: Executor) =>
      this.claims(executor, organizationId)
        .select(['k.sale_id', 'k.amount'])
        .where('k.insurer_id', '=', insurer.id)
        .where('k.sale_id', 'in', saleIds)
        .where('k.settled_at', 'is', null)
        .execute();
    const previous = await db
      .selectFrom('app.customer_payments')
      .select('id')
      .where('organization_id', '=', organizationId)
      .where('client_operation_id', '=', input.clientOperationId)
      .executeTakeFirst();
    if (previous) return;
    const claims = await read(db);
    const changed = () =>
      conflict(
        'CLAIMS_CHANGED',
        'Un de ces dossiers est déjà réglé ou annulé. Rechargez la page.',
      );
    if (claims.length !== saleIds.length) throw changed();
    const amount = claims.reduce((sum, k) => sum + toNumber(k.amount), 0);
    const close = async (trx: Executor) => {
      const done = await trx
        .updateTable('app.insurance_claims')
        .set({ settled_at: new Date(), settled_by: user.userId })
        .where('organization_id', '=', organizationId)
        .where('sale_id', 'in', saleIds)
        .where('settled_at', 'is', null)
        .returning('sale_id')
        .execute();
      if (done.length !== saleIds.length) throw changed();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'insurer.settled',
        targetType: 'customer',
        targetId: id,
        metadata: { files: saleIds.length, amount },
        requestId,
      });
    };
    // Part of it was already received as an ordinary repayment: only the
    // rest comes in now, and the files are closed all the same.
    const { balance } = await this.customers.get(organizationId, id);
    const received = Math.min(amount, Math.max(0, balance));
    if (received === 0) {
      await db.transaction().execute(close);
      return;
    }
    await this.customers.repay(
      tenant,
      user,
      id,
      {
        clientOperationId: input.clientOperationId,
        amount: received,
        ...input.payment,
      },
      requestId,
      close,
    );
  }

  // --- The home page ---------------------------------------------------------------

  async overview(tenant: TenantContext): Promise<PharmacyDto> {
    const organizationId = tenant.organizationId;
    const db = this.database.db;
    const shop = await this.lots.shop(db, organizationId);
    const { alertDays } = shop.settings;
    const reads = roleHasPermission(tenant.role, 'sales.create');
    const [{ lots }, open, claims] = await Promise.all([
      this.lots.lots(db, organizationId, shop.timezone),
      reads ? this.list(organizationId, 'open') : null,
      reads
        ? this.claims(db, organizationId)
            .where('k.settled_at', 'is', null)
            .select((eb) => eb.fn.countAll<string>().as('count'))
            .executeTakeFirstOrThrow()
        : null,
    ]);
    const left = (day: string) => daysUntil(day, shop.today);
    const soon = lots.filter(
      ({ expiresOn }) => left(expiresOn) >= 0 && left(expiresOn) <= alertDays,
    );
    return {
      today: shop.today,
      settings: shop.settings,
      soon: {
        lots: soon.length,
        value: soon.reduce((sum, lot) => sum + lotValue(lot), 0),
        until: soon.at(-1)?.expiresOn ?? null,
      },
      expired: lots.filter(({ expiresOn }) => left(expiresOn) < 0).length,
      prescriptions: open && {
        open: open.length,
        toVerify: open.filter((p) => p.step === 'received').slice(0, 2),
      },
      claims: claims && Number(claims.count),
    };
  }
}
