import { redirect } from 'next/navigation';
import { apiAsUser } from '@/lib/api/server';
import { requireReadyWorkspace } from './load';

/** A page of a phone shop (ADR-091): elsewhere there is nothing here. */
export async function requirePhoneShop() {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  if (organization.trade !== 'telephonie') redirect('/espace');
  return {
    organization,
    api: <T>(path: string) =>
      apiAsUser<T>(accessToken, { path, organizationId: organization.id }),
  };
}
