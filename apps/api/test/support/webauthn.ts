import { randomBytes } from 'node:crypto';
import type { WebAuthn } from '../../src/passkeys/webauthn.js';

export const TEST_RP_ID = 'nagaw.test';
export const TEST_ORIGIN = 'https://nagaw.test';

/**
 * A phone for the tests (ADR-076): it « signs » by writing the challenge
 * with its key's id, the way a real key signs with its private part. The
 * checks the app relies on are kept: the challenge, the origin, the
 * person verified by the phone, and a sign count that only goes up.
 */
export const fakeWebAuthn: WebAuthn = {
  registrationOptions(input) {
    const challenge = randomBytes(24).toString('base64url');
    return Promise.resolve({
      challenge,
      options: {
        challenge,
        rp: { id: input.rpId, name: 'Nagaw Business' },
        user: { name: input.userName },
        excludeCredentials: input.exclude,
      },
    });
  },
  authenticationOptions(input) {
    const challenge = randomBytes(24).toString('base64url');
    return Promise.resolve({
      challenge,
      options: { challenge, rpId: input.rpId },
    });
  },
  verifyRegistration({ response, challenge, origins, rpId }) {
    const r = response.response as Record<string, unknown>;
    if (
      r.challenge !== challenge ||
      !origins.includes(String(r.origin)) ||
      r.rpId !== rpId ||
      r.userVerified !== true
    )
      return Promise.resolve(null);
    const id = String(response.id);
    return Promise.resolve({
      credentialId: id,
      publicKey: Buffer.from(`public-key:${id}`),
      counter: 0,
      transports: ['internal'],
    });
  },
  verifyAuthentication({ response, challenge, origins, key }) {
    const r = response.response as Record<string, unknown>;
    const counter = Number(r.counter);
    if (
      r.challenge !== challenge ||
      !origins.includes(String(r.origin)) ||
      r.userVerified !== true ||
      r.signature !== `signed:${key.credentialId}:${challenge}` ||
      Buffer.from(key.publicKey).toString() !==
        `public-key:${key.credentialId}` ||
      !(counter > key.counter)
    )
      return Promise.resolve(null);
    return Promise.resolve({ newCounter: counter });
  },
};

/** What the browser sends back when the phone made a key. */
export function madeKey(
  challenge: string,
  id = randomBytes(20).toString('base64url'),
) {
  return {
    id,
    rawId: id,
    type: 'public-key' as const,
    response: {
      challenge,
      origin: TEST_ORIGIN,
      rpId: TEST_RP_ID,
      userVerified: true,
    },
    clientExtensionResults: {},
  };
}

/** What the browser sends back when the phone signed with a key. */
export function signedWith(id: string, challenge: string, counter: number) {
  return {
    id,
    rawId: id,
    type: 'public-key' as const,
    response: {
      challenge,
      origin: TEST_ORIGIN,
      userVerified: true,
      counter,
      signature: `signed:${id}:${challenge}`,
    },
    clientExtensionResults: {},
  };
}
