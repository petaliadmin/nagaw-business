import { createProductSchema, type ProductDto } from '@nagaw/shared';
import { z } from 'zod';
import { apiAsUser, getSession } from '@/lib/api/server';

/** What the caisse sends for a code no product has (ADR-078). */
const bodySchema = z.object({
  organizationId: z.string(),
  name: z.unknown(),
  salePrice: z.unknown(),
  unit: z.unknown(),
  barcode: z.unknown(),
  clientOperationId: z.unknown(),
});

/**
 * Adds a product from the caisse, online only like the sale itself
 * (ADR-057). The API checks that this person manages the catalogue of
 * this shop, the limit of its offer and that no product has the code.
 */
export async function POST(request: Request) {
  const session = await getSession();
  if (session.status !== 'signed-in')
    return Response.json({ error: 'signed-out' }, { status: 401 });
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success)
    return Response.json({ error: 'Demande invalide' }, { status: 400 });
  const parsed = createProductSchema.safeParse({
    name: body.data.name,
    salePrice: body.data.salePrice,
    unit: body.data.unit,
    barcode: body.data.barcode,
    clientOperationId: body.data.clientOperationId,
    categoryId: null,
    purchasePrice: null,
    taxRateId: null,
    // The stock on hand is unknown at the counter: counted later.
    trackStock: false,
    lowStockThreshold: null,
    kind: 'product',
    openPrice: false,
    initialStock: null,
  });
  if (!parsed.success)
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? 'Produit invalide' },
      { status: 400 },
    );
  const result = await apiAsUser<ProductDto>(session.accessToken, {
    method: 'POST',
    path: '/products',
    organizationId: body.data.organizationId,
    body: parsed.data,
  });
  if (!result.ok)
    return Response.json(
      { error: result.message, code: result.code },
      { status: result.status || 502 },
    );
  return Response.json(result.data, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
