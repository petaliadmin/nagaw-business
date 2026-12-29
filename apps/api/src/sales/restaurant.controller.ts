import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Res,
} from '@nestjs/common';
import {
  addRoundSchema,
  createMealSchema,
  createTablesSchema,
  dishSchema,
  dishTodaySchema,
  moveMealSchema,
  removeTicketLineSchema,
  restaurantSettingsSchema,
  ticketStepSchema,
  updateTableSchema,
  type AddRoundInput,
  type CreateMealInput,
  type CreateTablesInput,
  type DishDto,
  type DishInput,
  type DishTodayInput,
  type FloorDto,
  type KitchenDto,
  type MoveMealInput,
  type OrderDto,
  type RemoveTicketLineInput,
  type RestaurantSettingsDto,
  type RestaurantSettingsInput,
  type TicketStepInput,
  type UpdateTableInput,
} from '@nagaw/shared';
import type { Response } from 'express';
import type { AuthContext, TenantContext } from '../common/request-context.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  CurrentTenant,
  CurrentUser,
  RequestId,
} from '../tenancy/current.decorator.js';
import { RequirePermission } from '../tenancy/require-permission.decorator.js';
import { MealsService } from './meals.service.js';
import { OrdersService } from './orders.service.js';
import { RestaurantService } from './restaurant.service.js';

/** A restaurant (ADR-092): the room, the kitchen, the card. */
@Controller('restaurant')
export class RestaurantController {
  constructor(
    private readonly restaurant: RestaurantService,
    private readonly meals: MealsService,
    private readonly orders: OrdersService,
  ) {}

  // --- The room -------------------------------------------------------------

  @Get('floor')
  @RequirePermission('orders.read')
  floor(@CurrentTenant() tenant: TenantContext): Promise<FloorDto> {
    return this.restaurant.floor(tenant.organizationId);
  }

  @Put('settings')
  @RequirePermission('organization.update')
  updateSettings(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(restaurantSettingsSchema))
    body: RestaurantSettingsInput,
    @RequestId() requestId: string | null,
  ): Promise<RestaurantSettingsDto> {
    return this.restaurant.updateSettings(tenant, user, body, requestId);
  }

  @Post('tables')
  @RequirePermission('organization.update')
  async createTables(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(createTablesSchema)) body: CreateTablesInput,
    @RequestId() requestId: string | null,
  ): Promise<FloorDto> {
    await this.restaurant.createTables(tenant, user, body, requestId);
    return this.restaurant.floor(tenant.organizationId);
  }

  @Patch('tables/:id')
  @RequirePermission('organization.update')
  async updateTable(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateTableSchema)) body: UpdateTableInput,
    @RequestId() requestId: string | null,
  ): Promise<FloorDto> {
    await this.restaurant.updateTable(tenant, user, id, body, requestId);
    return this.restaurant.floor(tenant.organizationId);
  }

  // --- The meals ------------------------------------------------------------

  @Post('meals')
  @RequirePermission('orders.manage')
  async create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(createMealSchema)) body: CreateMealInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OrderDto> {
    const { id, replayed } = await this.meals.create(
      tenant,
      user,
      body,
      requestId,
    );
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return this.orders.get(tenant.organizationId, id);
  }

  @Patch('meals/:id')
  @RequirePermission('orders.manage')
  async change(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(moveMealSchema)) body: MoveMealInput,
    @RequestId() requestId: string | null,
  ): Promise<OrderDto> {
    await this.meals.change(tenant, user, id, body, requestId);
    return this.orders.get(tenant.organizationId, id);
  }

  @Post('meals/:id/rounds')
  @RequirePermission('orders.manage')
  async addRound(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addRoundSchema)) body: AddRoundInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OrderDto> {
    const { replayed } = await this.meals.addRound(
      tenant,
      user,
      id,
      body,
      requestId,
    );
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return this.orders.get(tenant.organizationId, id);
  }

  // --- The kitchen ----------------------------------------------------------

  @Get('kitchen')
  @RequirePermission('orders.read')
  kitchen(@CurrentTenant() tenant: TenantContext): Promise<KitchenDto> {
    return this.meals.kitchen(tenant.organizationId);
  }

  @Post('tickets/:id/step')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('orders.manage')
  async setTicketStep(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ticketStepSchema)) body: TicketStepInput,
    @RequestId() requestId: string | null,
  ): Promise<OrderDto> {
    const orderId = await this.meals.setTicketStep(
      tenant,
      user,
      id,
      body,
      requestId,
    );
    return this.orders.get(tenant.organizationId, orderId);
  }

  @Post('tickets/:id/remove-line')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('orders.manage')
  async removeLine(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(removeTicketLineSchema))
    body: RemoveTicketLineInput,
    @RequestId() requestId: string | null,
  ): Promise<OrderDto> {
    const orderId = await this.meals.removeLine(
      tenant,
      user,
      id,
      body,
      requestId,
    );
    return this.orders.get(tenant.organizationId, orderId);
  }

  // --- The card -------------------------------------------------------------

  @Get('menu')
  @RequirePermission('catalog.read')
  menu(@CurrentTenant() tenant: TenantContext): Promise<DishDto[]> {
    return this.restaurant.menu(tenant.organizationId);
  }

  @Put('dishes/:id')
  @RequirePermission('catalog.manage')
  setDish(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(dishSchema)) body: DishInput,
    @RequestId() requestId: string | null,
  ): Promise<DishDto> {
    return this.restaurant.setDish(tenant, user, id, body, requestId);
  }

  /** « Fini »: the kitchen says it as soon as the pot is empty. */
  @Put('dishes/:id/today')
  @RequirePermission('orders.manage')
  setToday(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(dishTodaySchema)) body: DishTodayInput,
    @RequestId() requestId: string | null,
  ): Promise<DishDto> {
    return this.restaurant.setToday(tenant, user, id, body, requestId);
  }
}
