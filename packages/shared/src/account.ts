import { z } from 'zod';

/**
 * Countries offered when signing in with a phone number (ADR-058), each
 * with its flag in the field. Senegal comes first and is the default.
 * Numbers are checked with the telephone plans of `libphonenumber-js`
 * (ADR-064), not by length only.
 */
export const ACCOUNT_COUNTRIES = [
  { iso: 'SN', name: 'Sénégal', code: '221' },
  { iso: 'CI', name: 'Côte d’Ivoire', code: '225' },
  { iso: 'ML', name: 'Mali', code: '223' },
  { iso: 'BF', name: 'Burkina Faso', code: '226' },
  { iso: 'GN', name: 'Guinée', code: '224' },
  { iso: 'MR', name: 'Mauritanie', code: '222' },
  { iso: 'GM', name: 'Gambie', code: '220' },
  { iso: 'GW', name: 'Guinée-Bissau', code: '245' },
  { iso: 'NE', name: 'Niger', code: '227' },
  { iso: 'TG', name: 'Togo', code: '228' },
  { iso: 'BJ', name: 'Bénin', code: '229' },
  { iso: 'CM', name: 'Cameroun', code: '237' },
  { iso: 'GA', name: 'Gabon', code: '241' },
  { iso: 'CG', name: 'Congo', code: '242' },
  { iso: 'CD', name: 'RD Congo', code: '243' },
  { iso: 'MA', name: 'Maroc', code: '212' },
  { iso: 'FR', name: 'France', code: '33' },
] as const satisfies readonly { iso: string; name: string; code: string }[];

export type AccountCountry = (typeof ACCOUNT_COUNTRIES)[number];
export const DEFAULT_ACCOUNT_COUNTRY: AccountCountry['iso'] = 'SN';

/** International digits without `+`, as Supabase stores a phone. */
export const ACCOUNT_PHONE_RE = /^[1-9][0-9]{7,14}$/;

/** `221771234567` → `+221 77 123 45 67` when the country is known. */
export function formatAccountPhone(phone: string): string {
  const country = ACCOUNT_COUNTRIES.find((c) => phone.startsWith(c.code));
  if (!country) return `+${phone}`;
  const national = phone.slice(country.code.length);
  const groups =
    national.length === 9
      ? [
          national.slice(0, 2),
          national.slice(2, 5),
          national.slice(5, 7),
          national.slice(7),
        ]
      : (national.match(/.{1,2}/g) ?? [national]);
  return `+${country.code} ${groups.join(' ')}`;
}

/**
 * The number with its middle hidden: `+221 77 ••• •• 67`. Shown on a
 * shared phone (sign-in, ADR-076): enough to recognise one's own number.
 */
export function maskAccountPhone(phone: string): string {
  const parts = formatAccountPhone(phone).split(' ');
  if (parts.length < 4) return parts.join(' ');
  return parts
    .map((part, index) =>
      index <= 1 || index === parts.length - 1 ? part : '•'.repeat(part.length),
    )
    .join(' ');
}

export const accountPhoneSchema = z
  .string({ error: 'Numéro de téléphone invalide' })
  .regex(ACCOUNT_PHONE_RE, 'Numéro de téléphone invalide');

/** The secret code: 4 digits. */
export const pinSchema = z
  .string({ error: 'Le code secret doit contenir 4 chiffres' })
  .regex(/^\d{4}$/, 'Le code secret doit contenir 4 chiffres');

/**
 * Codes refused when one is chosen: the same digit four times, or four
 * digits that follow each other (`1234`, `9876`). Anyone would try them.
 */
export function isGuessablePin(pin: string): boolean {
  const d = [...pin].map(Number);
  const step = d[1]! - d[0]!;
  const regular = d.every((v, i) => i === 0 || v - d[i - 1]! === step);
  return regular && Math.abs(step) <= 1;
}

export const newPinSchema = pinSchema.refine((pin) => !isGuessablePin(pin), {
  message: 'Ce code est trop facile à deviner. Choisissez-en un autre.',
});

export const phoneSignInSchema = z
  .object({ phone: accountPhoneSchema, pin: pinSchema })
  .strict();
export type PhoneSignInInput = z.infer<typeof phoneSignInSchema>;

/** Creating an account, or giving a number to an e-mail account. */
export const phoneCredentialsSchema = z
  .object({ phone: accountPhoneSchema, pin: newPinSchema })
  .strict();
export type PhoneCredentialsInput = z.infer<typeof phoneCredentialsSchema>;

/** A new code given by the platform administrator (ADR-058). */
export const adminSetPinSchema = z.object({ pin: newPinSchema }).strict();
export type AdminSetPinInput = z.infer<typeof adminSetPinSchema>;

/** A Supabase session, opened by the API, that the web app keeps. */
export interface PhoneSessionDto {
  accessToken: string;
  refreshToken: string;
}

// --- The fingerprint (ADR-076) ----------------------------------------------

/**
 * A WebAuthn response, as `@simplewebauthn/browser` gives it: checked by
 * the API's WebAuthn library, only its envelope is checked here.
 */
const webAuthnResponseSchema = z
  .object({
    id: z.string().min(16).max(1400),
    rawId: z.string().min(16).max(1400),
    type: z.literal('public-key'),
    response: z.record(z.string(), z.unknown()),
    clientExtensionResults: z.record(z.string(), z.unknown()).default({}),
    authenticatorAttachment: z.string().max(40).nullable().optional(),
  })
  .passthrough();

/** Adding a key: the secret code is typed again (ADR-076). */
export const passkeyRegistrationSchema = z
  .object({
    challengeId: z.uuid(),
    response: webAuthnResponseSchema,
    pin: pinSchema,
    deviceLabel: z.string().trim().max(80).default(''),
  })
  .strict();
export type PasskeyRegistrationInput = z.infer<
  typeof passkeyRegistrationSchema
>;

export const passkeySignInSchema = z
  .object({ challengeId: z.uuid(), response: webAuthnResponseSchema })
  .strict();
export type PasskeySignInInput = z.infer<typeof passkeySignInSchema>;

/** The options the browser hands to the phone, with the challenge's id. */
export interface PasskeyOptionsDto {
  challengeId: string;
  /** PublicKeyCredential{Creation,Request}OptionsJSON. */
  options: Record<string, unknown>;
}

/** A session opened with the fingerprint, and the number it opened. */
export interface PasskeySessionDto extends PhoneSessionDto {
  phone: string;
  credentialId: string;
}

export interface PasskeyDto {
  id: string;
  credentialId: string;
  deviceLabel: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface PasskeyConfigDto {
  enabled: boolean;
}

/**
 * After this many minutes outside the application, the code (or the
 * fingerprint) is asked again (ADR-077). In base: `session_idle_minutes`.
 */
export interface SessionPolicyDto {
  idleMinutes: number;
}
