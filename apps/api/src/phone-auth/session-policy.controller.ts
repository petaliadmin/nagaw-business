import { Controller, Get } from '@nestjs/common';
import type { SessionPolicyDto } from '@nagaw/shared';
import { Public } from '../auth/public.decorator.js';
import { PhoneAuthService } from './phone-auth.service.js';

/**
 * How long a session survives outside the application (ADR-077): public,
 * the web app asks before knowing who is there. A setting, nothing about
 * any account.
 */
@Controller('auth/session-policy')
export class SessionPolicyController {
  constructor(private readonly phoneAuth: PhoneAuthService) {}

  @Public()
  @Get()
  policy(): Promise<SessionPolicyDto> {
    return this.phoneAuth.sessionPolicy();
  }
}
