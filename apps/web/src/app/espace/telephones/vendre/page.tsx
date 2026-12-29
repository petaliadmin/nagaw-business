import {
  formatImei,
  imeiDigits,
  isValidImei,
  roleHasPermission,
  type ImeiLookupDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { TradeNote } from '@/components/trade/parts';
import { ImeiSearch } from '@/components/trade/phones/imei-field';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requirePhoneShop } from '@/lib/workspace/phone-shop';

export const metadata: Metadata = {
  title: 'Vendre un téléphone — Nagaw Business',
};

/** Its number first: the right phone leaves the shop (ADR-091). */
async function FindHandset({
  searchParams,
}: PageProps<'/espace/telephones/vendre'>) {
  const shop = await requirePhoneShop();
  if (!shop) return null;
  const { organization, api } = shop;
  if (!roleHasPermission(organization.role, 'sales.create'))
    return <Alert>Votre rôle ne permet pas de vendre.</Alert>;
  const raw = await searchParams;
  const typed = imeiDigits(typeof raw.imei === 'string' ? raw.imei : '');
  const imei = isValidImei(typed) ? typed : '';
  const found = imei
    ? await api<ImeiLookupDto>(`/handsets/imei/${imei}`)
    : null;
  if (found && !found.ok)
    return <Alert tone="error">Recherche indisponible : {found.message}</Alert>;
  const known = found?.ok ? found.data.handset : null;
  if (known && !known.sale) redirect(`/espace/telephones/${known.id}/vendre`);
  return (
    <div className="flex w-full max-w-xl flex-col gap-[14px]">
      <TradePageTitle>Vendre un téléphone</TradePageTitle>
      {known && (
        <TradeNote tone="danger" icon="warn">
          Attention : vous avez déjà vendu ce téléphone ({known.product.name}).{' '}
          <Link
            href={`/espace/telephones/${known.id}`}
            className="underline underline-offset-4"
          >
            Voir son passeport
          </Link>
          {roleHasPermission(organization.role, 'stock.receive') && (
            <>
              {' '}
              ou{' '}
              <Link
                href={`/espace/telephones/ajouter?imei=${imei}`}
                className="underline underline-offset-4"
              >
                le reprendre
              </Link>
            </>
          )}
          .
        </TradeNote>
      )}
      {imei && !known && (
        <TradeNote tone="warning" icon="warn">
          L’IMEI {formatImei(imei)} n’est pas dans vos téléphones.{' '}
          {roleHasPermission(organization.role, 'stock.receive') && (
            <Link
              href={`/espace/telephones/ajouter?imei=${imei}`}
              className="underline underline-offset-4"
            >
              L’ajouter
            </Link>
          )}
        </TradeNote>
      )}
      <ImeiSearch
        key={imei}
        action="/espace/telephones/vendre"
        submit="Trouver ce téléphone"
      />
      <Link
        href="/espace/telephones"
        className="min-h-[44px] self-start pt-[10px] font-bold underline underline-offset-4"
      >
        Choisir dans la liste
      </Link>
    </div>
  );
}

export default function FindHandsetPage(
  props: PageProps<'/espace/telephones/vendre'>,
) {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <FindHandset {...props} />
    </Suspense>
  );
}
