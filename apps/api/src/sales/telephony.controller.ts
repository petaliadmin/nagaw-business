import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  acceptPriceSchema,
  createHandsetSchema,
  handsetEventSchema,
  handsetListQuerySchema,
  imeiSchema,
  repairStepSchema,
  roleHasPermission,
  sellHandsetSchema,
  telephonySettingsSchema,
  updateRepairSchema,
  type AcceptPriceInput,
  type CreateHandsetInput,
  type HandsetDetailDto,
  type HandsetDto,
  type HandsetEventInput,
  type HandsetListQuery,
  type ImeiLookupDto,
  type OrderDto,
  type PublicHandsetDto,
  type PublicRepairDto,
  type RepairStepInput,
  type SellHandsetInput,
  type TelephonySettingsDto,
  type TelephonySettingsInput,
  type TelephonyTodayDto,
  type UpdateRepairInput,
} from '@nagaw/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { Public } from '../auth/public.decorator.js';
import type { AuthContext, TenantContext } from '../common/request-context.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { AlertsService } from '../notifications/alerts.service.js';
import {
  CurrentTenant,
  CurrentUser,
  RequestId,
} from '../tenancy/current.decorator.js';
import { RequirePermission } from '../tenancy/require-permission.decorator.js';
import { HandsetsService } from './handsets.service.js';
import { OrdersService } from './orders.service.js';
import { RepairsService } from './repairs.service.js';

const readsCustomers = (tenant: TenantContext) =>
  roleHasPermission(tenant.role, 'customers.read');
const warrantySchema = z.object({ underWarranty: z.boolean() }).strict();

/** A phone shop (ADR-091): its phones, their passport, the repairs. */
@Controller()
export class TelephonyController {
  constructor(
    private readonly handsets: HandsetsService,
    private readonly repairs: RepairsService,
    private readonly orders: OrdersService,
    private readonly alerts: AlertsService,
  ) {}

  @Get('telephony/settings')
  @RequirePermission('orders.read')
  settings(
    @CurrentTenant() tenant: TenantContext,
  ): Promise<TelephonySettingsDto> {
    return this.handsets.settings(tenant.organizationId);
  }

  @Patch('telephony/settings')
  @RequirePermission('organization.update')
  updateSettings(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(telephonySettingsSchema))
    body: TelephonySettingsInput,
    @RequestId() requestId: string | null,
  ): Promise<TelephonySettingsDto> {
    return this.handsets.updateSettings(tenant, user, body, requestId);
  }

  @Get('telephony/today')
  @RequirePermission('orders.read')
  today(@CurrentTenant() tenant: TenantContext): Promise<TelephonyTodayDto> {
    return this.handsets.today(tenant.organizationId, readsCustomers(tenant));
  }

  // --- Phones ---------------------------------------------------------------

  @Get('handsets')
  @RequirePermission('catalog.read')
  list(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(handsetListQuerySchema))
    query: HandsetListQuery,
  ): Promise<HandsetDto[]> {
    return this.handsets.list(
      tenant.organizationId,
      query,
      readsCustomers(tenant),
    );
  }

  @Get('handsets/imei/:imei')
  @RequirePermission('catalog.read')
  lookup(
    @CurrentTenant() tenant: TenantContext,
    @Param('imei', new ZodValidationPipe(imeiSchema)) imei: string,
  ): Promise<ImeiLookupDto> {
    return this.handsets.lookup(
      tenant.organizationId,
      imei,
      readsCustomers(tenant),
    );
  }

  @Get('handsets/:id')
  @RequirePermission('catalog.read')
  get(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
  ): Promise<HandsetDetailDto> {
    return this.handsets.get(tenant.organizationId, id, readsCustomers(tenant));
  }

  @Post('handsets')
  @RequirePermission('stock.receive')
  async create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(createHandsetSchema)) body: CreateHandsetInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<HandsetDetailDto> {
    const { id, replayed } = await this.handsets.create(
      tenant,
      user,
      body,
      requestId,
    );
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return this.get(tenant, id);
  }

  @Post('handsets/:id/events')
  @RequirePermission('stock.receive')
  async addEvent(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(handsetEventSchema)) body: HandsetEventInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<HandsetDetailDto> {
    const { replayed } = await this.handsets.addEvent(
      tenant,
      user,
      id,
      body,
      requestId,
    );
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return this.get(tenant, id);
  }

  @Post('handsets/:id/sell')
  @RequirePermission('sales.create')
  async sell(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(sellHandsetSchema)) body: SellHandsetInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<HandsetDetailDto> {
    const { replayed } = await this.handsets.sell(
      tenant,
      user,
      id,
      body,
      requestId,
    );
    await this.alerts.flush(tenant.organizationId);
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return this.get(tenant, id);
  }

  @Delete('handsets/:id')
  @RequirePermission('catalog.manage')
  async remove(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.handsets.remove(tenant, user, id, requestId);
    res.status(HttpStatus.NO_CONTENT);
  }

  // --- Repairs --------------------------------------------------------------

  @Patch('orders/:id/repair')
  @RequirePermission('orders.manage')
  async updateRepair(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateRepairSchema)) body: UpdateRepairInput,
    @RequestId() requestId: string | null,
  ): Promise<OrderDto> {
    await this.repairs.update(tenant, user, id, body, requestId);
    return this.orders.get(tenant.organizationId, id);
  }

  @Post('orders/:id/repair/step')
  @RequirePermission('orders.manage')
  async repairStep(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(repairStepSchema)) body: RepairStepInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OrderDto> {
    res.status(HttpStatus.OK);
    await this.repairs.setStep(tenant, user, id, body, requestId);
    return this.orders.get(tenant.organizationId, id);
  }

  /** « Il est d’accord », said at the counter or on the phone. */
  @Post('orders/:id/repair/accept')
  @RequirePermission('orders.manage')
  async accept(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(acceptPriceSchema)) body: AcceptPriceInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OrderDto> {
    res.status(HttpStatus.OK);
    await this.repairs.accept(tenant, user, id, body, requestId);
    return this.orders.get(tenant.organizationId, id);
  }

  /** Free work is a gift of the shop: the owner and the managers. */
  @Post('orders/:id/repair/warranty')
  @RequirePermission('orders.cancel')
  async warranty(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(warrantySchema))
    body: z.infer<typeof warrantySchema>,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OrderDto> {
    res.status(HttpStatus.OK);
    await this.repairs.setWarranty(
      tenant,
      user,
      id,
      body.underWarranty,
      requestId,
    );
    return this.orders.get(tenant.organizationId, id);
  }
}

/**
 * The two pages without a session (ADR-091): the customer's repair, and the
 * passport behind the QR of a phone. Each is found by 160 random bits.
 */
@Public()
@Controller('public')
export class PublicTelephonyController {
  constructor(
    private readonly handsets: HandsetsService,
    private readonly repairs: RepairsService,
  ) {}

  @Get('repairs/:token')
  repair(@Param('token') token: string): Promise<PublicRepairDto> {
    return this.repairs.publicRepair(token);
  }

  @Post('repairs/:token/accept')
  accept(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(acceptPriceSchema)) body: AcceptPriceInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PublicRepairDto> {
    res.status(HttpStatus.OK);
    return this.repairs.acceptByLink(token, body, requestId);
  }

  @Get('handsets/:token')
  passport(@Param('token') token: string): Promise<PublicHandsetDto> {
    return this.handsets.passport(token);
  }
}
