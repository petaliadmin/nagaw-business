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
  UseGuards,
} from '@nestjs/common';
import {
  adminLoginAdQuerySchema,
  loginAdSchema,
  type AdminLoginAdDto,
  type AdminLoginAdQuery,
  type LoginAdInput,
  type PublicLoginAdsDto,
} from '@nagaw/shared';
import type { Response } from 'express';
import { PlatformAdminGuard } from '../admin/platform-admin.guard.js';
import { Public } from '../auth/public.decorator.js';
import type { AuthContext } from '../common/request-context.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { CurrentUser, RequestId } from '../tenancy/current.decorator.js';
import { LoginAdsService } from './login-ads.service.js';

/**
 * The sign-in page reads the announcements of the day (ADR-081): no
 * session, no shop, only what a visitor may see.
 */
@Public()
@Controller('public/login-ads')
export class PublicLoginAdsController {
  constructor(private readonly ads: LoginAdsService) {}

  @Get()
  shown(): Promise<PublicLoginAdsDto> {
    return this.ads.shown();
  }

  @Get(':id/image')
  async image(
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const image = await this.ads.publicImage(id);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('ETag', `"${image.sha256}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(image.data, { type: image.contentType });
  }
}

/** The platform writes the announcements (ADR-030, ADR-081). */
@Controller('admin/login-ads')
@UseGuards(PlatformAdminGuard)
export class AdminLoginAdsController {
  constructor(private readonly ads: LoginAdsService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(adminLoginAdQuerySchema))
    query: AdminLoginAdQuery,
  ): Promise<AdminLoginAdDto[]> {
    return this.ads.list(query.archived === 'include');
  }

  @Post()
  create(
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(loginAdSchema)) body: LoginAdInput,
    @RequestId() requestId: string | null,
  ): Promise<AdminLoginAdDto> {
    return this.ads.create(user, body, requestId);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(loginAdSchema)) body: LoginAdInput,
    @RequestId() requestId: string | null,
  ): Promise<AdminLoginAdDto> {
    return this.ads.update(user, id, body, requestId);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  archive(
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @RequestId() requestId: string | null,
  ): Promise<AdminLoginAdDto> {
    return this.ads.archive(user, id, requestId);
  }

  @Get(':id/image')
  async image(
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const image = await this.ads.adminImage(id);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('ETag', `"${image.sha256}"`);
    return new StreamableFile(image.data, { type: image.contentType });
  }

  /** Raw image body (WebP, JPEG or PNG), resized on the device. */
  @Put(':id/image')
  setImage(
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Headers('content-type') contentType: string | undefined,
    @Body() body: unknown,
    @RequestId() requestId: string | null,
  ): Promise<AdminLoginAdDto> {
    return this.ads.setImage(user, id, contentType, body, requestId);
  }

  @Delete(':id/image')
  removeImage(
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @RequestId() requestId: string | null,
  ): Promise<AdminLoginAdDto> {
    return this.ads.removeImage(user, id, requestId);
  }
}
