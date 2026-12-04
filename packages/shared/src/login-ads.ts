import { z } from 'zod';

/**
 * Announcements of the sign-in page, on a computer (ADR-081): the
 * platform's own messages, written in the administration. They take the
 * place of the Nagaw presentation in the violet panel.
 */

export const LOGIN_AD_TITLE_MAX = 80;
export const LOGIN_AD_BODY_MAX = 200;
export const LOGIN_AD_LINK_LABEL_MAX = 30;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide (AAAA-MM-JJ)')
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), {
    message: 'Date invalide',
  });

/** Only https: never javascript:, data: or an address without TLS. */
const httpsUrl = z
  .string()
  .trim()
  .max(500, '500 caractères au plus')
  .refine(
    (value) => {
      if (!/^https:\/\/\S+$/.test(value)) return false;
      try {
        return new URL(value).protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'Adresse web commençant par https://' },
  );

const fields = {
  title: z
    .string()
    .trim()
    .min(1, 'Écrivez un titre')
    .max(LOGIN_AD_TITLE_MAX, `${LOGIN_AD_TITLE_MAX} caractères au plus`),
  body: z
    .string()
    .trim()
    .max(LOGIN_AD_BODY_MAX, `${LOGIN_AD_BODY_MAX} caractères au plus`)
    .default(''),
  linkUrl: httpsUrl.nullable().default(null),
  linkLabel: z
    .string()
    .trim()
    .max(
      LOGIN_AD_LINK_LABEL_MAX,
      `${LOGIN_AD_LINK_LABEL_MAX} caractères au plus`,
    )
    .default(''),
  startsOn: isoDate.nullable().default(null),
  endsOn: isoDate.nullable().default(null),
  active: z.boolean().default(true),
  position: z
    .number()
    .int('Nombre entier')
    .min(0, 'De 0 à 999')
    .max(999, 'De 0 à 999')
    .default(0),
};

type Window = {
  startsOn: string | null;
  endsOn: string | null;
  linkUrl: string | null;
  linkLabel: string;
};

function checkWindow(value: Window, ctx: z.RefinementCtx) {
  if (value.startsOn && value.endsOn && value.endsOn < value.startsOn)
    ctx.addIssue({
      code: 'custom',
      path: ['endsOn'],
      message: 'La fin doit venir après le début',
    });
  if (value.linkLabel && !value.linkUrl)
    ctx.addIssue({
      code: 'custom',
      path: ['linkUrl'],
      message: 'Donnez l’adresse du bouton',
    });
}

export const loginAdSchema = z.object(fields).strict().superRefine(checkWindow);
export type LoginAdInput = z.infer<typeof loginAdSchema>;

/** For the administration: everything, archived ones on request. */
export interface AdminLoginAdDto {
  id: string;
  title: string;
  body: string;
  linkUrl: string | null;
  linkLabel: string;
  startsOn: string | null;
  endsOn: string | null;
  active: boolean;
  position: number;
  /** Changes with the image (cache key); null without image. */
  imageVersion: string | null;
  /** Shown on the sign-in page today. */
  shownNow: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What a visitor of the sign-in page receives: nothing else. */
export interface PublicLoginAdDto {
  id: string;
  title: string;
  body: string;
  linkUrl: string | null;
  linkLabel: string;
  imageVersion: string | null;
}

export interface PublicLoginAdsDto {
  ads: PublicLoginAdDto[];
  /** How long each one stays before the next (platform setting). */
  rotationSeconds: number;
}

export const adminLoginAdQuerySchema = z
  .object({ archived: z.enum(['include']).optional() })
  .strict();
export type AdminLoginAdQuery = z.infer<typeof adminLoginAdQuerySchema>;
