import {
  imeiDigits,
  isValidImei,
  roleHasPermission,
  type ImeiLookupDto,
  type ProductDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { TradeNote } from '@/components/trade/parts';
import { AddHandsetForm } from '@/components/trade/phones/handset-forms';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requirePhoneShop } from '@/lib/workspace/phone-shop';

export const metadata: Metadata = {
  title: 'Ajouter un téléphone — Nagaw Business',
};

async function AddHandset({
  searchParams,
}: PageProps<'/espace/telephones/ajouter'>) {
  const shop = await requirePhoneShop();
  if (!shop) return null;
  const { organization, api } = shop;
  if (!roleHasPermission(organization.role, 'stock.receive'))
    return <Alert>Votre rôle ne permet pas d’ajouter un téléphone.</Alert>;
  const raw = await searchParams;
  const typed = imeiDigits(typeof raw.imei === 'string' ? raw.imei : '');
  const imei = isValidImei(typed) ? typed : '';
  const [products, found] = await Promise.all([
    api<ProductDto[]>('/products?kind=product&limit=100'),
    imei ? api<ImeiLookupDto>(`/handsets/imei/${imei}`) : null,
  ]);
  if (!products.ok || (found && !found.ok))
    return (
      <Alert tone="error">
        Formulaire indisponible :{' '}
        {!products.ok ? products.message : found && !found.ok && found.message}
      </Alert>
    );
  const known = found?.ok ? found.data.handset : null;
  if (known && !known.sale)
    return (
      <Link href={`/espace/telephones/${known.id}`}>
        <TradeNote tone="success" icon="ok">
          Ce téléphone est déjà dans votre boutique : {known.product.name}. Voir
          son passeport.
        </TradeNote>
      </Link>
    );
  const goods = products.data.filter((product) => product.trackStock);
  return (
    <>
      <TradePageTitle>
        {known ? 'Reprendre un téléphone' : 'Ajouter un téléphone'}
      </TradePageTitle>
      {known && (
        <TradeNote tone="neutral" icon="move">
          Vous l’avez vendu. En le reprenant, sa garantie s’arrête et son
          passeport continue. Ce que le client doit encore ne change pas.
        </TradeNote>
      )}
      {goods.length === 0 ? (
        <Alert>
          Ajoutez d’abord le modèle parmi vos produits, avec son prix :{' '}
          <Link
            href="/espace/produits/nouveau"
            className="font-bold underline underline-offset-4"
          >
            nouveau produit
          </Link>
          .
        </Alert>
      ) : (
        <AddHandsetForm
          key={imei}
          organizationId={organization.id}
          imei={imei}
          takeBack={known !== null}
          products={goods.map(({ id, name, stockQuantity }) => ({
            id,
            name,
            stock: stockQuantity,
          }))}
        />
      )}
    </>
  );
}

export default function AddHandsetPage(
  props: PageProps<'/espace/telephones/ajouter'>,
) {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <AddHandset {...props} />
    </Suspense>
  );
}
