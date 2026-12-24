import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  createMeasurementSchema,
  pageFields,
  type CreateMeasurementInput,
  type MeasuredCustomerDto,
  type MeasurementDto,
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
import { MeasurementsService } from './measurements.service.js';

const measuredListQuerySchema = z
  .object({ q: z.string().trim().max(120).optional(), ...pageFields })
  .strict();

/** The measurements of the customers of a workshop (ADR-087). */
@Controller()
export class MeasurementsController {
  constructor(private readonly measurements: MeasurementsService) {}

  @Get('measurements')
  @RequirePermission('customers.read')
  list(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(measuredListQuerySchema))
    query: z.infer<typeof measuredListQuerySchema>,
  ): Promise<MeasuredCustomerDto[]> {
    return this.measurements.list(tenant.organizationId, query);
  }

  @Get('customers/:id/measurements')
  @RequirePermission('customers.read')
  ofCustomer(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
  ): Promise<MeasurementDto[]> {
    return this.measurements.ofCustomer(tenant.organizationId, id);
  }

  @Post('customers/:id/measurements')
  @RequirePermission('orders.manage')
  async create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createMeasurementSchema))
    body: CreateMeasurementInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MeasurementDto> {
    const { measurement, replayed } = await this.measurements.create(
      tenant,
      user,
      id,
      body,
      requestId,
    );
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return measurement;
  }
}
