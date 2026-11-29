import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  PasskeyConfigDto,
  PasskeyDto,
  PasskeyOptionsDto,
  PasskeyRegistrationInput,
  PasskeySessionDto,
  PasskeySignInInput,
} from '@nagaw/shared';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service.js';
import { conflict, notFound, UUID_RE } from '../catalog/catalog.errors.js';
import { ApiException } from '../common/api-exception.js';
import type { AuthContext } from '../common/request-context.js';
import { ENV, type Env } from '../config/env.js';
import { DatabaseService } from '../database/database.service.js';
import { AUTH_ADMIN, type AuthAdmin } from '../phone-auth/auth-admin.js';
import { PhoneAuthService } from '../phone-auth/phone-auth.service.js';
import { seal, unseal } from './vault.js';
import { WEBAUTHN, type WebAuthn } from './webauthn.js';

const notConfigured = () =>
  new ApiException(
    HttpStatus.SERVICE_UNAVAILABLE,
    'PASSKEYS_NOT_CONFIGURED',
    'La connexion par empreinte n’est pas encore disponible. Utilisez votre code secret.',
  );

/** One answer for every refused fingerprint: nothing to learn from it. */
const refused = () =>
  new ApiException(
    HttpStatus.UNAUTHORIZED,
    'PASSKEY_REFUSED',
    'Empreinte non reconnue. Réessayez, ou tapez votre code secret.',
  );

const expiredKey = () =>
  new ApiException(
    HttpStatus.UNAUTHORIZED,
    'PASSKEY_EXPIRED',
    'Votre code secret a changé : tapez-le, puis réactivez l’empreinte.',
  );

/**
 * Sign-in with the fingerprint (ADR-076). The phone keeps a WebAuthn key
 * unlocked by its sensor; the API keeps its public part and checks each
 * signature. A key is added only by a signed-in person who types her
 * secret code again (counted like any sign-in, ADR-058), and the
 * password the code gives is kept sealed to open her next sessions.
 */
@Injectable()
export class PasskeysService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly phoneAuth: PhoneAuthService,
    @Inject(AUTH_ADMIN) private readonly authAdmin: AuthAdmin,
    @Inject(WEBAUTHN) private readonly webAuthn: WebAuthn,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private config() {
    const key = this.env.PASSKEY_VAULT_KEY;
    const rpId = this.env.WEBAUTHN_RP_ID;
    const origins = (this.env.WEBAUTHN_ORIGINS ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);
    if (!key || !rpId || origins.length === 0) return null;
    return { key: Buffer.from(key, 'base64'), rpId, origins };
  }

  private required() {
    const config = this.config();
    if (!config) throw notConfigured();
    return config;
  }

  status(): PasskeyConfigDto {
    return { enabled: this.config() !== null };
  }

  private async newChallenge(
    purpose: 'register' | 'sign_in',
    userId: string | null,
    challenge: string,
  ): Promise<string> {
    const { passkey_challenge_seconds: seconds } = await this.database.db
      .selectFrom('app.platform_settings')
      .select('passkey_challenge_seconds')
      .executeTakeFirstOrThrow();
    const row = await this.database.db
      .insertInto('app.passkey_challenges')
      .values({
        purpose,
        user_id: userId,
        challenge,
        expires_at: sql<Date>`now() + make_interval(secs => ${seconds})`,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  }

  /**
   * Takes a challenge once: used, it is marked in the same statement, so
   * two answers to one challenge cannot both pass.
   */
  private async takeChallenge(
    id: string,
    purpose: 'register' | 'sign_in',
    userId: string | null,
  ): Promise<string | null> {
    if (!UUID_RE.test(id)) return null;
    let query = this.database.db
      .updateTable('app.passkey_challenges')
      .set({ used_at: sql<Date>`now()` })
      .where('id', '=', id)
      .where('purpose', '=', purpose)
      .where('used_at', 'is', null)
      .where('expires_at', '>', sql<Date>`now()`);
    query = userId
      ? query.where('user_id', '=', userId)
      : query.where('user_id', 'is', null);
    const row = await query.returning('challenge').executeTakeFirst();
    return row?.challenge ?? null;
  }

  private async profile(userId: string) {
    const profile = await this.database.db
      .selectFrom('app.user_profiles')
      .select(['phone', 'archived_at'])
      .where('id', '=', userId)
      .executeTakeFirst();
    if (!profile) throw conflict('PROFILE_MISSING', 'Profil introuvable.');
    if (profile.phone === '')
      throw conflict(
        'NO_PHONE',
        'Ce compte se connecte encore avec son adresse e-mail : choisissez d’abord un numéro et un code secret.',
      );
    return profile;
  }

  // -------------------------------------------------------------------------
  // Adding a key (signed in)
  // -------------------------------------------------------------------------

  async registrationOptions(user: AuthContext): Promise<PasskeyOptionsDto> {
    const config = this.required();
    const { phone } = await this.profile(user.userId);
    const keys = await this.database.db
      .selectFrom('app.passkeys')
      .select(['credential_id', 'transports'])
      .where('user_id', '=', user.userId)
      .where('revoked_at', 'is', null)
      .execute();
    const { options, challenge } = await this.webAuthn.registrationOptions({
      rpId: config.rpId,
      userId: user.userId,
      userName: `+${phone}`,
      exclude: keys.map((k) => ({
        id: k.credential_id,
        transports: k.transports,
      })),
    });
    const challengeId = await this.newChallenge(
      'register',
      user.userId,
      challenge,
    );
    return { challengeId, options };
  }

  async register(
    user: AuthContext,
    input: PasskeyRegistrationInput,
    requestId: string | null,
  ): Promise<PasskeyDto> {
    const config = this.required();
    const { phone } = await this.profile(user.userId);
    // The code first, counted and locked as any sign-in (ADR-058): the
    // fingerprint never lets anyone try codes.
    const password = await this.phoneAuth.verifyPin(phone, input.pin);
    const challenge = await this.takeChallenge(
      input.challengeId,
      'register',
      user.userId,
    );
    if (!challenge)
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'PASSKEY_CHALLENGE_EXPIRED',
        'C’était trop long : recommencez l’activation.',
      );
    let key;
    try {
      key = await this.webAuthn.verifyRegistration({
        response: input.response,
        challenge,
        origins: config.origins,
        rpId: config.rpId,
      });
    } catch (error) {
      // An answer the library cannot read is a refused one; it is logged
      // with its reason, never with the answer itself.
      console.warn(
        'Empreinte refusée à l’activation',
        error instanceof Error ? error.message : error,
      );
      key = null;
    }
    if (!key)
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'PASSKEY_REFUSED',
        'Le téléphone n’a pas validé l’empreinte. Réessayez.',
      );
    const taken = await this.database.db
      .selectFrom('app.passkeys')
      .select('user_id')
      .where('credential_id', '=', key.credentialId)
      .executeTakeFirst();
    if (taken)
      throw conflict(
        'PASSKEY_EXISTS',
        'L’empreinte est déjà active sur ce téléphone.',
      );
    const row = await this.database.db.transaction().execute(async (trx) => {
      const created = await trx
        .insertInto('app.passkeys')
        .values({
          user_id: user.userId,
          credential_id: key.credentialId,
          public_key: Buffer.from(key.publicKey),
          sign_count: key.counter,
          transports: key.transports,
          device_label: input.deviceLabel,
          phone,
          sealed_password: seal(config.key, password),
        })
        .returning([
          'id',
          'credential_id',
          'device_label',
          'created_at',
          'last_used_at',
        ])
        .executeTakeFirstOrThrow();
      await this.audit.record(trx, {
        organizationId: null,
        actorType: 'user',
        actorId: user.userId,
        action: 'passkey.added',
        targetType: 'user',
        targetId: user.userId,
        metadata: { deviceLabel: input.deviceLabel },
        requestId,
      });
      return created;
    });
    return this.toDto(row);
  }

  // -------------------------------------------------------------------------
  // Signing in (public)
  // -------------------------------------------------------------------------

  async signInOptions(): Promise<PasskeyOptionsDto> {
    const config = this.required();
    const { options, challenge } = await this.webAuthn.authenticationOptions({
      rpId: config.rpId,
    });
    const challengeId = await this.newChallenge('sign_in', null, challenge);
    return { challengeId, options };
  }

  async signIn(input: PasskeySignInInput): Promise<PasskeySessionDto> {
    const config = this.required();
    const challenge = await this.takeChallenge(
      input.challengeId,
      'sign_in',
      null,
    );
    if (!challenge) throw refused();
    const key = await this.database.db
      .selectFrom('app.passkeys as k')
      .innerJoin('app.user_profiles as u', 'u.id', 'k.user_id')
      .select([
        'k.id',
        'k.user_id',
        'k.credential_id',
        'k.public_key',
        'k.sign_count',
        'k.transports',
        'k.phone',
        'k.sealed_password',
        'u.phone as current_phone',
        'u.archived_at',
      ])
      .where('k.credential_id', '=', input.response.id)
      .where('k.revoked_at', 'is', null)
      .executeTakeFirst();
    if (!key) throw refused();

    let checked;
    try {
      checked = await this.webAuthn.verifyAuthentication({
        response: input.response,
        challenge,
        origins: config.origins,
        rpId: config.rpId,
        key: {
          credentialId: key.credential_id,
          publicKey: key.public_key,
          counter: Number(key.sign_count),
          transports: key.transports,
        },
      });
    } catch (error) {
      console.warn(
        'Empreinte refusée à la connexion',
        error instanceof Error ? error.message : error,
      );
      checked = null;
    }
    if (!checked) throw refused();

    if (key.archived_at)
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_ARCHIVED',
        'Ce compte est archivé. Contactez l’équipe Nagaw pour le rouvrir.',
      );
    // The key opens the number it was made for, never another.
    if (key.current_phone !== key.phone) {
      await this.revoke(key.id, 'password_changed');
      throw expiredKey();
    }
    let password: string;
    try {
      password = unseal(config.key, key.sealed_password);
    } catch (error) {
      // The vault key changed: every key must be made again.
      console.error(
        'Mot de passe scellé illisible (clé du coffre changée ?)',
        error instanceof Error ? error.message : error,
      );
      await this.revoke(key.id, 'password_changed');
      throw expiredKey();
    }
    const session = await this.authAdmin.signIn(key.phone, password);
    if (!session) {
      // The code changed since the key was made.
      await this.revoke(key.id, 'password_changed');
      throw expiredKey();
    }
    await this.database.db
      .updateTable('app.passkeys')
      .set({ sign_count: checked.newCounter, last_used_at: sql<Date>`now()` })
      .where('id', '=', key.id)
      .execute();
    return { ...session, phone: key.phone, credentialId: key.credential_id };
  }

  private async revoke(
    id: string,
    reason: 'by_user' | 'pin_reset' | 'password_changed',
  ) {
    await this.database.db
      .updateTable('app.passkeys')
      .set({ revoked_at: sql<Date>`now()`, revoked_reason: reason })
      .where('id', '=', id)
      .where('revoked_at', 'is', null)
      .execute();
  }

  // -------------------------------------------------------------------------
  // The person's keys
  // -------------------------------------------------------------------------

  private toDto(row: {
    id: string;
    credential_id: string;
    device_label: string;
    created_at: Date;
    last_used_at: Date | null;
  }): PasskeyDto {
    return {
      id: row.id,
      credentialId: row.credential_id,
      deviceLabel: row.device_label,
      createdAt: row.created_at.toISOString(),
      lastUsedAt: row.last_used_at?.toISOString() ?? null,
    };
  }

  async list(user: AuthContext): Promise<PasskeyDto[]> {
    const rows = await this.database.db
      .selectFrom('app.passkeys')
      .select([
        'id',
        'credential_id',
        'device_label',
        'created_at',
        'last_used_at',
      ])
      .where('user_id', '=', user.userId)
      .where('revoked_at', 'is', null)
      .orderBy('created_at', 'desc')
      .execute();
    return rows.map((row) => this.toDto(row));
  }

  /** Taken away by the person (a lost phone): never someone else's. */
  async remove(
    user: AuthContext,
    id: string,
    requestId: string | null,
  ): Promise<void> {
    const gone = () =>
      notFound('PASSKEY_NOT_FOUND', 'Cette empreinte n’existe plus.');
    if (!UUID_RE.test(id)) throw gone();
    await this.database.db.transaction().execute(async (trx) => {
      const row = await trx
        .updateTable('app.passkeys')
        .set({ revoked_at: sql<Date>`now()`, revoked_reason: 'by_user' })
        .where('id', '=', id)
        .where('user_id', '=', user.userId)
        .where('revoked_at', 'is', null)
        .returning(['device_label'])
        .executeTakeFirst();
      if (!row) throw gone();
      await this.audit.record(trx, {
        organizationId: null,
        actorType: 'user',
        actorId: user.userId,
        action: 'passkey.removed',
        targetType: 'user',
        targetId: user.userId,
        metadata: { deviceLabel: row.device_label },
        requestId,
      });
    });
  }
}
