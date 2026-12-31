import { fetchBinaryAsUser } from '@/lib/api/server';
import { loadWorkspace } from '@/lib/workspace/load';

/** A photo of a prescription, with the user's token; nothing is cached. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; photo: string }> },
) {
  const workspace = await loadWorkspace();
  if (workspace.status !== 'ready') return new Response(null, { status: 404 });
  const { id, photo } = await params;
  const image = await fetchBinaryAsUser(
    workspace.accessToken,
    `/pharmacy/prescriptions/${encodeURIComponent(id)}/photos/${encodeURIComponent(photo)}`,
    workspace.organization.id,
  );
  if (!image.ok)
    return new Response(null, {
      status: image.status === 404 || image.status === 403 ? 404 : 502,
    });
  return new Response(image.data, {
    headers: {
      'Content-Type': image.contentType,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
