import { fetchBinaryAsUser } from '@/lib/api/server';
import { loadWorkspace } from '@/lib/workspace/load';

/**
 * A photo of an order on the web origin, so that <img> can show it: fetched
 * from the API with the user's token and active shop, never publicly.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; photo: string }> },
) {
  const workspace = await loadWorkspace();
  if (workspace.status !== 'ready') return new Response(null, { status: 404 });
  const { id, photo } = await params;
  const image = await fetchBinaryAsUser(
    workspace.accessToken,
    `/orders/${encodeURIComponent(id)}/photos/${encodeURIComponent(photo)}`,
    workspace.organization.id,
  );
  if (!image.ok)
    return new Response(null, { status: image.status === 404 ? 404 : 502 });
  return new Response(image.data, {
    headers: {
      'Content-Type': image.contentType,
      'Cache-Control': 'private, max-age=604800, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
