import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';

export const WEBAUTHN = Symbol('WEBAUTHN');

export interface RegisteredKey {
  credentialId: string;
  publicKey: Uint8Array;
  counter: number;
  transports: string[];
}

/**
 * The WebAuthn ceremonies (ADR-076), behind an interface: the tests use a
 * fake phone; the app, `@simplewebauthn/server`, which checks the
 * signatures, the origin, the challenge and that the person was verified
 * by the phone (fingerprint, face or the phone's lock).
 */
export interface WebAuthn {
  registrationOptions(input: {
    rpId: string;
    userId: string;
    userName: string;
    exclude: { id: string; transports: string[] }[];
  }): Promise<{ options: Record<string, unknown>; challenge: string }>;
  authenticationOptions(input: {
    rpId: string;
  }): Promise<{ options: Record<string, unknown>; challenge: string }>;
  verifyRegistration(input: {
    response: Record<string, unknown>;
    challenge: string;
    origins: string[];
    rpId: string;
  }): Promise<RegisteredKey | null>;
  verifyAuthentication(input: {
    response: Record<string, unknown>;
    challenge: string;
    origins: string[];
    rpId: string;
    key: RegisteredKey;
  }): Promise<{ newCounter: number } | null>;
}

const transports = (list: string[]) => list as AuthenticatorTransportFuture[];

export class SimpleWebAuthn implements WebAuthn {
  async registrationOptions(input: {
    rpId: string;
    userId: string;
    userName: string;
    exclude: { id: string; transports: string[] }[];
  }) {
    const options = await generateRegistrationOptions({
      rpName: 'Nagaw Business',
      rpID: input.rpId,
      userID: new TextEncoder().encode(input.userId),
      userName: input.userName,
      userDisplayName: input.userName,
      attestationType: 'none',
      excludeCredentials: input.exclude.map((k) => ({
        id: k.id,
        transports: transports(k.transports),
      })),
      authenticatorSelection: {
        // The phone's own sensor, and a key it can find alone (no number
        // to type before the fingerprint).
        authenticatorAttachment: 'platform',
        residentKey: 'required',
        userVerification: 'required',
      },
    });
    return {
      options: options as unknown as Record<string, unknown>,
      challenge: options.challenge,
    };
  }

  async authenticationOptions(input: { rpId: string }) {
    const options = await generateAuthenticationOptions({
      rpID: input.rpId,
      userVerification: 'required',
    });
    return {
      options: options as unknown as Record<string, unknown>,
      challenge: options.challenge,
    };
  }

  async verifyRegistration(input: {
    response: Record<string, unknown>;
    challenge: string;
    origins: string[];
    rpId: string;
  }): Promise<RegisteredKey | null> {
    const result = await verifyRegistrationResponse({
      response: input.response as unknown as RegistrationResponseJSON,
      expectedChallenge: input.challenge,
      expectedOrigin: input.origins,
      expectedRPID: input.rpId,
      requireUserVerification: true,
    });
    if (!result.verified) return null;
    const { credential } = result.registrationInfo;
    return {
      credentialId: credential.id,
      publicKey: credential.publicKey,
      counter: credential.counter,
      transports: credential.transports ?? [],
    };
  }

  async verifyAuthentication(input: {
    response: Record<string, unknown>;
    challenge: string;
    origins: string[];
    rpId: string;
    key: RegisteredKey;
  }) {
    const result = await verifyAuthenticationResponse({
      response: input.response as unknown as AuthenticationResponseJSON,
      expectedChallenge: input.challenge,
      expectedOrigin: input.origins,
      expectedRPID: input.rpId,
      requireUserVerification: true,
      credential: {
        id: input.key.credentialId,
        publicKey: new Uint8Array(input.key.publicKey),
        counter: input.key.counter,
        transports: transports(input.key.transports),
      },
    });
    return result.verified
      ? { newCounter: result.authenticationInfo.newCounter }
      : null;
  }
}
