import {
  roleHasPermission,
  type ProductLotsDto,
  type SupplierDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requirePharmacy } from '@/lib/workspace/pharmacy';
import { notFound } from 'next/navigation';
import { TradeNote, TradeRow } from '@/components/trade/parts';
import {
  Cabinet,
  LotList,
  ReceiveForm,
} from '@/components/trade/pharmacy/lot-forms';
import { FoldCard } from '@/components/ui/fold-card';
import { boxes, returnMessage } from '@/lib/pharmacy';
import { whatsappLink } from '@/lib/sales/ticket';

export const metadata: Metadata = { title: 'Lots et casier — Nagaw Business' };

/** One medicine (ADR-094): its lots, and where they are. */
async function ProductLots({
  params,
}: PageProps<'/espace/produits/[id]/lots'>) {
  const shop = await requirePharmacy();
  if (!shop) return null;
  const { organization, api } = shop;
  const { role } = organization;
  if (!roleHasPermission(role, 'catalog.read'))
    return <Alert>Votre rôle ne permet pas de voir les lots.</Alert>;
  const { id } = await params;
  const canReceive = roleHasPermission(role, 'stock.receive');
  const [lots, suppliers] = await Promise.all([
    api<ProductLotsDto>(`/pharmacy/products/${encodeURIComponent(id)}/lots`),
    canReceive ? api<SupplierDto[]>('/suppliers') : null,
  ]);
  if (!lots.ok && lots.status === 404) notFound();
  if (!lots.ok)
    return <Alert tone="error">Lots indisponibles : {lots.message}</Alert>;
  const { data } = lots;
  const { unit } = data.product;
  return (
    <div className="flex w-full max-w-5xl flex-col gap-[14px]">
      <TradePageTitle>{data.product.name}</TradePageTitle>
      {!data.product.trackStock ? (
        <TradeNote tone="warning" icon="warn">
          Le stock de ce médicament n’est pas suivi : activez-le sur sa fiche
          pour ranger ses lots.
        </TradeNote>
      ) : (
        <div className="grid gap-[20px] lg:grid-cols-2">
          <div className="flex flex-col gap-[14px]">
            {data.lots.length === 0 ? (
              <TradeNote tone="neutral" icon="box">
                {data.loose > 0
                  ? `${boxes(data.loose, unit)} en stock, sans lot. Regardez une boîte et rangez-la ci-contre.`
                  : 'Aucune boîte en stock.'}
              </TradeNote>
            ) : (
              <section aria-labelledby="lots">
                <h2 id="lots" className="text-[1.0625rem] font-bold">
                  {boxes(data.product.stockQuantity, unit)} en stock
                </h2>
                <LotList
                  organizationId={organization.id}
                  label="Lots de ce médicament"
                  lots={data.lots}
                  returnHrefs={Object.fromEntries(
                    data.lots.map((lot) => [
                      lot.id,
                      lot.supplier?.phone
                        ? whatsappLink(
                            returnMessage(lot, organization.name),
                            lot.supplier.phone,
                            organization.phoneCountryCode,
                          )
                        : null,
                    ]),
                  )}
                  today={data.today}
                  currency={organization.defaultCurrency}
                  canReceive={canReceive}
                  canMove={roleHasPermission(role, 'stock.move')}
                />
                {data.loose > 0 && (
                  <TradeRow
                    title="Sans lot"
                    detail="Regardez les boîtes et rangez-les"
                  >
                    {boxes(data.loose, unit)}
                  </TradeRow>
                )}
              </section>
            )}
            {suppliers && !suppliers.ok && (
              <Alert tone="error">
                Fournisseurs indisponibles : {suppliers.message}
              </Alert>
            )}
            {canReceive && (
              <FoldCard
                title="Ranger un lot"
                defaultOpen={data.lots.length === 0}
              >
                <ReceiveForm
                  // Put away: the form starts again.
                  key={`${data.product.stockQuantity} ${data.loose}`}
                  organizationId={organization.id}
                  data={data}
                  suppliers={
                    suppliers?.ok
                      ? suppliers.data
                          .filter((supplier) => supplier.status === 'active')
                          .map(({ id: supplierId, name }) => ({
                            id: supplierId,
                            name,
                          }))
                      : []
                  }
                />
              </FoldCard>
            )}
          </div>
          {data.lots.length > 0 && (
            <section aria-labelledby="casier">
              <h2 id="casier" className="mb-[8px] text-[1.0625rem] font-bold">
                Casier
              </h2>
              <Cabinet
                organizationId={organization.id}
                data={data}
                canMove={canReceive}
              />
            </section>
          )}
        </div>
      )}
      <Link
        href={`/espace/produits/${data.product.id}`}
        prefetch={false}
        className="flex min-h-[44px] items-center self-start font-bold text-trade-link"
      >
        Voir la fiche du médicament
      </Link>
    </div>
  );
}

export default function ProductLotsPage(
  props: PageProps<'/espace/produits/[id]/lots'>,
) {
  return (
    <Suspense fallback={<PageFallback variant="detail" />}>
      <ProductLots {...props} />
    </Suspense>
  );
}
