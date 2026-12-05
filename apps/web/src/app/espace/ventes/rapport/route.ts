import { isoMonthSchema } from '@nagaw/shared';
import { fetchBinaryAsUser } from '@/lib/api/server';
import { loadWorkspace } from '@/lib/workspace/load';

/**
 * The sales report of a month (`?mois=AAAA-MM`, ADR-082) on the web origin,
 * fetched with the user's token and shop: the API checks the role.
 */
export async function GET(request: Request) {
  const month = new URL(request.url).searchParams.get('mois');
  if (!isoMonthSchema.safeParse(month).success)
    return new Response(null, { status: 400 });
  const workspace = await loadWorkspace();
  if (workspace.status !== 'ready') return new Response(null, { status: 404 });
  const pdf = await fetchBinaryAsUser(
    workspace.accessToken,
    `/stats/report/pdf?month=${month}`,
    workspace.organization.id,
  );
  if (!pdf.ok)
    return new Response(null, {
      status: pdf.status === 403 || pdf.status === 404 ? pdf.status : 502,
    });
  return new Response(pdf.data, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="rapport-ventes-${month}.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
