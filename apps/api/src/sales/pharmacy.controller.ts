import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  countLotSchema,
  createInsurerSchema,
  createPrescriptionSchema,
  pharmacySettingsSchema,
  receiveLotSchema,
  servePrescriptionSchema,
  settleClaimsSchema,
  updateInsurerSchema,
  updateLotSchema,
  updatePrescriptionSchema,
  verifyPrescriptionSchema,
  withdrawLotSchema,
  type CountLotInput,
  type CreateInsurerInput,
  type CreatePrescriptionInput,
  type InsurerDetailDto,
  type InsurerDto,
  type LotDto,
  type PharmacyDto,
  type PharmacySettingsDto,
  type PharmacySettingsInput,
  type PrescriptionDto,
  type PrescriptionSummaryDto,
  type ProductLotsDto,
  type ReceiveLotInput,
  type RestockDto,
  type SaleDto,
  type ServePrescriptionInput,
  type SettleClaimsInput,
  type UpdateInsurerInput,
  type UpdateLotInput,
  type UpdatePrescriptionInput,
  type VerifyPrescriptionInput,
  type WithdrawLotInput,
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
import { LotsService } from './lots.service.js';
import { PrescriptionsService } from './prescriptions.service.js';

/**
 * A pharmacy (ADR-094). The prescriptions are read by those who serve them
 * (`sales.create`): never by somebody who only looks at the accounts.
 */
@Controller('pharmacy')
export class PharmacyController {
  constructor(
    private readonly lots: LotsService,
    private readonly prescriptions: PrescriptionsService,
  ) {}

  @Get()
  @RequirePermission('catalog.read')
  overview(@CurrentTenant() tenant: TenantContext): Promise<PharmacyDto> {
    return this.prescriptions.overview(tenant);
  }

  @Put('settings')
  @RequirePermission('organization.update')
  updateSettings(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(pharmacySettingsSchema))
    body: PharmacySettingsInput,
    @RequestId() requestId: string | null,
  ): Promise<PharmacySettingsDto> {
    return this.lots.updateSettings(tenant, user, body, requestId);
  }

  // --- The lots -------------------------------------------------------------

  @Get('lots')
  @RequirePermission('catalog.read')
  allLots(@CurrentTenant() tenant: TenantContext): Promise<LotDto[]> {
    return this.lots.all(tenant.organizationId);
  }

  @Get('restock')
  @RequirePermission('catalog.read')
  restock(@CurrentTenant() tenant: TenantContext): Promise<RestockDto[]> {
    return this.lots.restock(tenant.organizationId);
  }

  @Get('products/:id/lots')
  @RequirePermission('catalog.read')
  productLots(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
  ): Promise<ProductLotsDto> {
    return this.lots.productLots(tenant.organizationId, id);
  }

  @Post('products/:id/lots')
  @RequirePermission('stock.receive')
  async receive(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(receiveLotSchema)) body: ReceiveLotInput,
    @RequestId() requestId: string | null,
  ): Promise<ProductLotsDto> {
    await this.lots.receive(tenant, user, id, body, requestId);
    return this.lots.productLots(tenant.organizationId, id);
  }

  @Patch('lots/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('stock.receive')
  updateLot(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateLotSchema)) body: UpdateLotInput,
    @RequestId() requestId: string | null,
  ): Promise<void> {
    return this.lots.update(tenant, user, id, body, requestId);
  }

  @Post('lots/:id/count')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('stock.receive')
  countLot(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(countLotSchema)) body: CountLotInput,
    @RequestId() requestId: string | null,
  ): Promise<void> {
    return this.lots.count(tenant, user, id, body, requestId);
  }

  @Post('lots/:id/withdraw')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('stock.move')
  withdraw(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(withdrawLotSchema)) body: WithdrawLotInput,
    @RequestId() requestId: string | null,
  ): Promise<void> {
    return this.lots.withdraw(tenant, user, id, body, requestId);
  }

  // --- The prescriptions ------------------------------------------------------

  @Get('prescriptions')
  @RequirePermission('sales.create')
  list(
    @CurrentTenant() tenant: TenantContext,
    @Query('state') state: string | undefined,
  ): Promise<PrescriptionSummaryDto[]> {
    return this.prescriptions.list(
      tenant.organizationId,
      state === 'all' ? 'all' : 'open',
    );
  }

  @Post('prescriptions')
  @RequirePermission('sales.create')
  async create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(createPrescriptionSchema))
    body: CreatePrescriptionInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PrescriptionDto> {
    const { id, replayed } = await this.prescriptions.create(
      tenant,
      user,
      body,
      requestId,
    );
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return this.prescriptions.get(tenant, user, id);
  }

  @Get('prescriptions/:id')
  @RequirePermission('sales.create')
  get(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ): Promise<PrescriptionDto> {
    return this.prescriptions.get(tenant, user, id);
  }

  @Patch('prescriptions/:id')
  @RequirePermission('sales.create')
  async update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePrescriptionSchema))
    body: UpdatePrescriptionInput,
    @RequestId() requestId: string | null,
  ): Promise<PrescriptionDto> {
    await this.prescriptions.update(tenant, user, id, body, requestId);
    return this.prescriptions.get(tenant, user, id);
  }

  /** The service checks that this person is a pharmacist of the shop. */
  @Post('prescriptions/:id/verify')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('sales.create')
  async verify(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(verifyPrescriptionSchema))
    body: VerifyPrescriptionInput,
    @RequestId() requestId: string | null,
  ): Promise<PrescriptionDto> {
    await this.prescriptions.verify(tenant, user, id, body, requestId);
    return this.prescriptions.get(tenant, user, id);
  }

  @Post('prescriptions/:id/serve')
  @RequirePermission('sales.create')
  async serve(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(servePrescriptionSchema))
    body: ServePrescriptionInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SaleDto> {
    const { sale, replayed } = await this.prescriptions.serve(
      tenant,
      user,
      id,
      body,
      requestId,
    );
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return sale;
  }

  @Post('prescriptions/:id/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('sales.create')
  cancel(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @RequestId() requestId: string | null,
  ): Promise<void> {
    return this.prescriptions.cancel(tenant, user, id, requestId);
  }

  @Get('prescriptions/:id/photos/:photoId')
  @RequirePermission('sales.create')
  async photo(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Param('photoId') photoId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const photo = await this.prescriptions.readPhoto(
      tenant.organizationId,
      id,
      photoId,
    );
    // Health: nothing stays in the cache of a shared phone.
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(photo.data, { type: photo.contentType });
  }

  /** Raw image body (WebP, JPEG or PNG), resized on the device. */
  @Post('prescriptions/:id/photos')
  @RequirePermission('sales.create')
  async addPhoto(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Headers('content-type') contentType: string | undefined,
    @Body() body: unknown,
    @RequestId() requestId: string | null,
  ): Promise<PrescriptionDto> {
    await this.prescriptions.addPhoto(
      tenant,
      user,
      id,
      contentType,
      body,
      requestId,
    );
    return this.prescriptions.get(tenant, user, id);
  }

  @Delete('prescriptions/:id/photos/:photoId')
  @RequirePermission('sales.create')
  async removePhoto(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Param('photoId') photoId: string,
    @RequestId() requestId: string | null,
  ): Promise<PrescriptionDto> {
    await this.prescriptions.removePhoto(tenant, user, id, photoId, requestId);
    return this.prescriptions.get(tenant, user, id);
  }

  // --- The insurances -----------------------------------------------------------

  @Get('insurers')
  @RequirePermission('customers.manage')
  insurers(@CurrentTenant() tenant: TenantContext): Promise<InsurerDto[]> {
    return this.prescriptions.insurers(tenant.organizationId);
  }

  @Post('insurers')
  @RequirePermission('customers.manage')
  async createInsurer(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(createInsurerSchema)) body: CreateInsurerInput,
    @RequestId() requestId: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<InsurerDetailDto> {
    const { id, replayed } = await this.prescriptions.createInsurer(
      tenant,
      user,
      body,
      requestId,
    );
    res.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return this.prescriptions.insurer(tenant.organizationId, id);
  }

  @Get('insurers/:id')
  @RequirePermission('customers.manage')
  insurer(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
  ): Promise<InsurerDetailDto> {
    return this.prescriptions.insurer(tenant.organizationId, id);
  }

  @Patch('insurers/:id')
  @RequirePermission('customers.manage')
  async updateInsurer(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateInsurerSchema)) body: UpdateInsurerInput,
    @RequestId() requestId: string | null,
  ): Promise<InsurerDetailDto> {
    await this.prescriptions.updateInsurer(tenant, user, id, body, requestId);
    return this.prescriptions.insurer(tenant.organizationId, id);
  }

  @Post('insurers/:id/settlements')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('customers.manage')
  async settle(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(settleClaimsSchema)) body: SettleClaimsInput,
    @RequestId() requestId: string | null,
  ): Promise<InsurerDetailDto> {
    await this.prescriptions.settle(tenant, user, id, body, requestId);
    return this.prescriptions.insurer(tenant.organizationId, id);
  }
}
