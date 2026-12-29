import { redirect } from 'next/navigation';
import { apiAsUser } from '@/lib/api/server';
import { requireReadyWorkspace } from './load';

/** A page of a restaurant (ADR-092): elsewhere there is nothing here. */
export async function requireRestaurant() {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  if (organization.trade !== 'restaurant') redirect('/espace');
  return {
    organization,
    api: <T>(path: string) =>
      apiAsUser<T>(accessToken, { path, organizationId: organization.id }),
  };
}
