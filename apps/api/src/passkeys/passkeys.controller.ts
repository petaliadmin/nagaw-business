import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import {
  passkeyRegistrationSchema,
  passkeySignInSchema,
  type PasskeyConfigDto,
  type PasskeyDto,
  type PasskeyOptionsDto,
  type PasskeyRegistrationInput,
  type PasskeySessionDto,
  type PasskeySignInInput,
} from '@nagaw/shared';
import { Public } from '../auth/public.decorator.js';
import type { AuthContext } from '../common/request-context.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { CurrentUser, RequestId } from '../tenancy/current.decorator.js';
import { PasskeysService } from './passkeys.service.js';

/**
 * The fingerprint (ADR-076). Adding and removing a key need the session;
 * signing in with one opens it.
 */
@Controller('auth/passkeys')
export class PasskeysController {
  constructor(private readonly passkeys: PasskeysService) {}

  @Public()
  @Get('config')
  config(): PasskeyConfigDto {
    return this.passkeys.status();
  }

  @Public()
  @Post('sign-in/options')
  @HttpCode(HttpStatus.OK)
  signInOptions(): Promise<PasskeyOptionsDto> {
    return this.passkeys.signInOptions();
  }

  @Public()
  @Post('sign-in')
  @HttpCode(HttpStatus.OK)
  signIn(
    @Body(new ZodValidationPipe(passkeySignInSchema)) body: PasskeySignInInput,
  ): Promise<PasskeySessionDto> {
    return this.passkeys.signIn(body);
  }

  @Get()
  list(@CurrentUser() user: AuthContext): Promise<PasskeyDto[]> {
    return this.passkeys.list(user);
  }

  @Post('registration/options')
  @HttpCode(HttpStatus.OK)
  registrationOptions(
    @CurrentUser() user: AuthContext,
  ): Promise<PasskeyOptionsDto> {
    return this.passkeys.registrationOptions(user);
  }

  @Post('registration')
  register(
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(passkeyRegistrationSchema))
    body: PasskeyRegistrationInput,
    @RequestId() requestId: string | null,
  ): Promise<PasskeyDto> {
    return this.passkeys.register(user, body, requestId);
  }

  @Post(':id/remove')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @RequestId() requestId: string | null,
  ): Promise<void> {
    await this.passkeys.remove(user, id, requestId);
  }
}
