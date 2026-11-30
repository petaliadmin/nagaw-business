import { Module } from '@nestjs/common';
import { PhoneAuthModule } from '../phone-auth/phone-auth.module.js';
import { PasskeysController } from './passkeys.controller.js';
import { PasskeysService } from './passkeys.service.js';
import { SimpleWebAuthn, WEBAUTHN } from './webauthn.js';

/** The fingerprint (ADR-076). */
@Module({
  imports: [PhoneAuthModule],
  controllers: [PasskeysController],
  providers: [PasskeysService, { provide: WEBAUTHN, useClass: SimpleWebAuthn }],
})
export class PasskeysModule {}
