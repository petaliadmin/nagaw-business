import { fetchPublicBinary } from '@/lib/api/server';

/**
 * The image of an announcement of the sign-in page (ADR-081), public while
 * the announcement is shown. The URL carries the image version.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const image = await fetchPublicBinary(
    `/public/login-ads/${encodeURIComponent(id)}/image`,
  );
  if (!image.ok)
    return new Response(null, { status: image.status === 404 ? 404 : 502 });
  return new Response(image.data, {
    headers: {
      'Content-Type': image.contentType,
      'Cache-Control': 'public, max-age=86400, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
