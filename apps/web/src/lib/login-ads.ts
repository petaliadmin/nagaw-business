import 'server-only';
import type { PublicLoginAdsDto } from '@nagaw/shared';
import { cacheLife } from 'next/cache';
import { apiPublic } from './api/server';

const NONE: PublicLoginAdsDto = { ads: [], rotationSeconds: 8 };

/**
 * The announcements of the sign-in page (ADR-081), kept a minute: every
 * visitor of the page asks the API once a minute at most. Without the API,
 * none: the Nagaw presentation shows, the sign-in never waits on them.
 */
export async function getLoginAds(): Promise<PublicLoginAdsDto> {
  'use cache';
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  const result = await apiPublic<PublicLoginAdsDto>('/public/login-ads');
  if (!result.ok) {
    console.warn('Annonces de connexion indisponibles', result.message);
    return NONE;
  }
  return result.data;
}

export const loginAdImageUrl = (id: string, version: string) =>
  `/annonces/${encodeURIComponent(id)}?v=${encodeURIComponent(version)}`;

export const adminLoginAdImageUrl = (id: string, version: string) =>
  `/admin/annonces/${encodeURIComponent(id)}/image?v=${encodeURIComponent(version)}`;
