import { Module } from '@nestjs/common';
import { PlatformAdminGuard } from '../admin/platform-admin.guard.js';
import {
  AdminLoginAdsController,
  PublicLoginAdsController,
} from './login-ads.controller.js';
import { LoginAdsService } from './login-ads.service.js';

/** Announcements of the sign-in page (ADR-081). */
@Module({
  controllers: [PublicLoginAdsController, AdminLoginAdsController],
  providers: [LoginAdsService, PlatformAdminGuard],
})
export class LoginAdsModule {}
