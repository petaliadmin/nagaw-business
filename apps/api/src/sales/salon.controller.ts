import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  createStaffSchema,
  roleHasPermission,
  salonSettingsSchema,
  updateStaffSchema,
  type AppointmentShareDto,
  type CreateStaffInput,
  type CustomerVisitsDto,
  type SalonSettingsDto,
  type SalonSettingsInput,
  type StaffDto,
  type StaffEarningsDto,
  type UpdateStaffInput,
} from '@nagaw/shared';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthContext, TenantContext } from '../common/request-context.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  CurrentTenant,
  CurrentUser,
  RequestId,
} from '../tenancy/current.decorator.js';
import { RequirePermission } from '../tenancy/require-permission.decorator.js';
import { SalonService } from './salon.service.js';

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide (AAAA-MM-JJ)');
const periodSchema = z.object({ from: day, to: day }).strict();

/**
 * A salon (ADR-089). The shares of each are for those who read the money;
 * the names, for everyone who takes appointments.
 */
@Controller('salon')
export class SalonController {
  constructor(private readonly salon: SalonService) {}

  @Get('settings')
  @RequirePermission('orders.read')
  settings(@CurrentTenant() tenant: TenantContext): Promise<SalonSettingsDto> {
    return this.salon.settings(tenant.organizationId);
  }

  @Patch('settings')
  @RequirePermission('organization.update')
  updateSettings(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(salonSettingsSchema)) body: SalonSettingsInput,
    @RequestId() requestId: string | null,
  ): Promise<SalonSettingsDto> {
    return this.salon.updateSettings(tenant, user, body, requestId);
  }

  @Get('staff')
  @RequirePermission('orders.read')
  async staff(@CurrentTenant() tenant: TenantContext): Promise<StaffDto[]> {
    const staff = await this.salon.staff(tenant.organizationId);
    return roleHasPermission(tenant.role, 'treasury.read')
      ? staff
      : staff.map((person) => ({ ...person, commissionBasisPoints: null }));
  }

  /** The share of who served, on a paid appointment; null: nobody's. */
  @Get('appointments/:id/share')
  @RequirePermission('treasury.read')
  async share(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
  ): Promise<{ share: AppointmentShareDto | null }> {
    return { share: await this.salon.share(tenant.organizationId, id) };
  }

  @Post('staff')
  @RequirePermission('members.manage')
  async createStaff(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(createStaffSchema)) body: CreateStaffInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StaffDto> {
    const { staff, replayed } = await this.salon.createStaff(
      tenant,
      user,
      body,
      requestId,
    );
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return staff;
  }

  @Patch('staff/:id')
  @RequirePermission('members.manage')
  updateStaff(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateStaffSchema)) body: UpdateStaffInput,
    @RequestId() requestId: string | null,
  ): Promise<StaffDto> {
    return this.salon.updateStaff(tenant, user, id, body, requestId);
  }

  @Get('earnings')
  @RequirePermission('treasury.read')
  earnings(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(periodSchema))
    period: z.infer<typeof periodSchema>,
  ): Promise<StaffEarningsDto[]> {
    return this.salon.earnings(tenant.organizationId, period.from, period.to);
  }

  @Get('recalls')
  @RequirePermission('customers.read')
  recalls(
    @CurrentTenant() tenant: TenantContext,
  ): Promise<CustomerVisitsDto[]> {
    return this.salon.recalls(tenant.organizationId);
  }

  @Get('regulars')
  @RequirePermission('customers.read')
  regulars(
    @CurrentTenant() tenant: TenantContext,
  ): Promise<CustomerVisitsDto[]> {
    return this.salon.regulars(tenant.organizationId);
  }

  @Get('customers/:id')
  @RequirePermission('customers.read')
  visits(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
  ): Promise<CustomerVisitsDto> {
    return this.salon.visits(tenant.organizationId, id);
  }
}
