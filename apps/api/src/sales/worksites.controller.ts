import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import {
  completeDeliverySchema,
  createDeliverySchema,
  orderFromQuoteSchema,
  updateDeliverySchema,
  worksiteRecipeSchema,
  type CompleteDeliveryInput,
  type CreateDeliveryInput,
  type DeliveryBoardDto,
  type DeliveryDetailDto,
  type OrderDto,
  type OrderFromQuoteInput,
  type UpdateDeliveryInput,
  type WorksiteRecipeInput,
  type WorksiteSettingsDto,
} from '@nagaw/shared';
import type { Response } from 'express';
import type { AuthContext, TenantContext } from '../common/request-context.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { AlertsService } from '../notifications/alerts.service.js';
import {
  CurrentTenant,
  CurrentUser,
  RequestId,
} from '../tenancy/current.decorator.js';
import { RequirePermission } from '../tenancy/require-permission.decorator.js';
import { OrdersService } from './orders.service.js';
import { WorksitesService } from './worksites.service.js';

/** Worksites of a hardware shop: rates, orders from quotes, deliveries. */
@Controller()
export class WorksitesController {
  constructor(
    private readonly worksites: WorksitesService,
    private readonly orders: OrdersService,
    private readonly alerts: AlertsService,
  ) {}

  @Get('worksites/settings')
  @RequirePermission('orders.read')
  settings(
    @CurrentTenant() tenant: TenantContext,
  ): Promise<WorksiteSettingsDto> {
    return this.worksites.settings(tenant.organizationId);
  }

  @Patch('worksites/settings')
  @RequirePermission('organization.update')
  updateRecipe(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(worksiteRecipeSchema))
    body: WorksiteRecipeInput,
    @RequestId() requestId: string | null,
  ): Promise<WorksiteSettingsDto> {
    return this.worksites.updateRecipe(tenant, user, body, requestId);
  }

  /** Needs `orders.manage` too, checked by the service. */
  @Post('quotes/:id/order')
  @RequirePermission('quotes.manage')
  async orderFromQuote(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(orderFromQuoteSchema))
    body: OrderFromQuoteInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OrderDto> {
    const { orderId, replayed } = await this.worksites.orderFromQuote(
      tenant,
      user,
      id,
      body,
      requestId,
    );
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return this.orders.get(tenant.organizationId, orderId);
  }

  @Get('deliveries')
  @RequirePermission('orders.read')
  board(@CurrentTenant() tenant: TenantContext): Promise<DeliveryBoardDto> {
    return this.worksites.board(tenant.organizationId);
  }

  @Get('deliveries/:id')
  @RequirePermission('orders.read')
  get(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
  ): Promise<DeliveryDetailDto> {
    return this.worksites.get(tenant.organizationId, id);
  }

  @Post('orders/:id/deliveries')
  @RequirePermission('orders.manage')
  async plan(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') orderId: string,
    @Body(new ZodValidationPipe(createDeliverySchema))
    body: CreateDeliveryInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<DeliveryDetailDto> {
    const { id, replayed } = await this.worksites.plan(
      tenant,
      user,
      orderId,
      body,
      requestId,
    );
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return this.worksites.get(tenant.organizationId, id);
  }

  @Post('orders/:id/stop')
  @RequirePermission('orders.cancel')
  async stop(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OrderDto> {
    res.status(HttpStatus.OK);
    await this.worksites.stopAtDelivered(tenant, user, id, requestId);
    return this.orders.get(tenant.organizationId, id);
  }

  @Patch('deliveries/:id')
  @RequirePermission('orders.manage')
  change(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateDeliverySchema))
    body: UpdateDeliveryInput,
    @RequestId() requestId: string | null,
  ): Promise<DeliveryDetailDto> {
    return this.worksites.change(tenant, user, id, body, requestId);
  }

  @Post('deliveries/:id/done')
  @RequirePermission('orders.manage')
  async done(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(completeDeliverySchema))
    body: CompleteDeliveryInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<DeliveryDetailDto> {
    res.status(HttpStatus.OK);
    const delivery = await this.worksites.complete(
      tenant,
      user,
      id,
      body,
      requestId,
    );
    // What left may cross the line of the stock alert.
    await this.alerts.flush(tenant.organizationId);
    return delivery;
  }

  @Post('deliveries/:id/cancel')
  @RequirePermission('orders.manage')
  async cancel(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<DeliveryDetailDto> {
    res.status(HttpStatus.OK);
    return this.worksites.cancel(tenant, user, id, requestId);
  }
}
