import { requirePlatformAdmin } from '@/lib/admin/load';
import { fetchBinaryAsUser } from '@/lib/api/server';

/**
 * The image of any announcement, shown or not, for the administration
 * (ADR-081): fetched with the administrator's token, never publicly.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await requirePlatformAdmin();
  if (!admin) return new Response(null, { status: 404 });
  const { id } = await params;
  const image = await fetchBinaryAsUser(
    admin.accessToken,
    `/admin/login-ads/${encodeURIComponent(id)}/image`,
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
