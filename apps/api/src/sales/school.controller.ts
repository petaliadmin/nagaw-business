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
  enrollSchema,
  payFeesSchema,
  rollCallSchema,
  schoolClassSchema,
  schoolSettingsSchema,
  updateEnrollmentSchema,
  updateSchoolClassSchema,
  type EnrollInput,
  type FamilyDto,
  type FamilySummaryDto,
  type PayFeesInput,
  type RegistrationsDto,
  type RollCallInput,
  type SaleDto,
  type SchoolClassInput,
  type SchoolClassPageDto,
  type SchoolDto,
  type SchoolSettingsDto,
  type SchoolSettingsInput,
  type UpdateEnrollmentInput,
  type UpdateSchoolClassInput,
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
import { SchoolService } from './school.service.js';

/** A school (ADR-093): the classes, the families, the monthly fees. */
@Controller('school')
export class SchoolController {
  constructor(private readonly school: SchoolService) {}

  @Get()
  @RequirePermission('customers.read')
  overview(@CurrentTenant() tenant: TenantContext): Promise<SchoolDto> {
    return this.school.overview(tenant.organizationId);
  }

  @Put('settings')
  @RequirePermission('organization.update')
  updateSettings(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(schoolSettingsSchema))
    body: SchoolSettingsInput,
    @RequestId() requestId: string | null,
  ): Promise<SchoolSettingsDto> {
    return this.school.updateSettings(tenant, user, body, requestId);
  }

  // --- The classes ----------------------------------------------------------

  @Post('classes')
  @RequirePermission('organization.update')
  async createClass(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(schoolClassSchema)) body: SchoolClassInput,
    @RequestId() requestId: string | null,
  ): Promise<SchoolDto> {
    await this.school.createClass(tenant, user, body, requestId);
    return this.school.overview(tenant.organizationId);
  }

  @Get('classes/:id')
  @RequirePermission('customers.read')
  classPage(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
  ): Promise<SchoolClassPageDto> {
    return this.school.classPage(tenant.organizationId, id);
  }

  @Patch('classes/:id')
  @RequirePermission('organization.update')
  async updateClass(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateSchoolClassSchema))
    body: UpdateSchoolClassInput,
    @RequestId() requestId: string | null,
  ): Promise<SchoolDto> {
    await this.school.updateClass(tenant, user, id, body, requestId);
    return this.school.overview(tenant.organizationId);
  }

  @Put('classes/:id/roll-call')
  @RequirePermission('customers.manage')
  callRoll(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(rollCallSchema)) body: RollCallInput,
    @RequestId() requestId: string | null,
  ): Promise<SchoolClassPageDto> {
    return this.school.callRoll(tenant, user, id, body, requestId);
  }

  // --- The registrations ----------------------------------------------------

  @Get('registrations')
  @RequirePermission('customers.read')
  registrations(
    @CurrentTenant() tenant: TenantContext,
  ): Promise<RegistrationsDto> {
    return this.school.registrations(tenant.organizationId);
  }

  @Post('registrations')
  @RequirePermission('customers.manage')
  async enroll(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(enrollSchema)) body: EnrollInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<FamilyDto> {
    const { customerId, replayed } = await this.school.enroll(
      tenant,
      user,
      body,
      requestId,
    );
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return this.school.family(tenant.organizationId, customerId);
  }

  @Patch('registrations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('customers.manage')
  async updateEnrollment(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateEnrollmentSchema))
    body: UpdateEnrollmentInput,
    @RequestId() requestId: string | null,
  ): Promise<void> {
    await this.school.updateEnrollment(tenant, user, id, body, requestId);
  }

  // --- The families ---------------------------------------------------------

  @Get('families')
  @RequirePermission('customers.read')
  families(
    @CurrentTenant() tenant: TenantContext,
  ): Promise<FamilySummaryDto[]> {
    return this.school.families(tenant.organizationId);
  }

  @Get('families/:id')
  @RequirePermission('customers.read')
  family(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
  ): Promise<FamilyDto> {
    return this.school.family(tenant.organizationId, id);
  }

  @Post('families/:id/payments')
  @RequirePermission('sales.create')
  async pay(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(payFeesSchema)) body: PayFeesInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SaleDto> {
    const { sale, replayed } = await this.school.pay(
      tenant,
      user,
      id,
      body,
      requestId,
    );
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return sale;
  }

  @Post('families/:id/reminders')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('customers.manage')
  remind(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @RequestId() requestId: string | null,
  ): Promise<void> {
    return this.school.remind(tenant, user, id, requestId);
  }
}
