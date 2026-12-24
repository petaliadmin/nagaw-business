import {
  perUnit,
  roleHasPermission,
  type CustomerDto,
  type ProductDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import {
  HexInitials,
  TradeNote,
  TradeRow,
  TradeTag,
} from '@/components/trade/parts';
import { TradeSearch } from '@/components/trade/search-field';
import { shopMoney } from '@/components/trade/shop-money';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { apiAsUser } from '@/lib/api/server';
import { requireReadyWorkspace } from '@/lib/workspace/load';

export const metadata: Metadata = { title: 'Prix de gros — Nagaw Business' };

/** Products shown at once: beyond, one searches. */
const SHOWN = 100;

/** « Prix de gros » (ADR-090): the two prices, and who has the second. */
async function Wholesale({ searchParams }: PageProps<'/espace/prix-de-gros'>) {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  // The tool of one trade: elsewhere there is nothing here.
  if (organization.trade !== 'quincaillerie') redirect('/espace');
  const raw = await searchParams;
  const q = typeof raw.q === 'string' ? raw.q.trim().slice(0, 100) : '';
  const api = <T,>(path: string) =>
    apiAsUser<T>(accessToken, { path, organizationId: organization.id });
  const [products, customers] = await Promise.all([
    api<ProductDto[]>(
      `/products?${new URLSearchParams({ kind: 'product', limit: String(SHOWN), ...(q && { q }) })}`,
    ),
    roleHasPermission(organization.role, 'customers.read')
      ? api<CustomerDto[]>('/customers')
      : null,
  ]);
  if (!products.ok || (customers && !customers.ok))
    return (
      <Alert tone="error">
        Prix indisponibles :{' '}
        {!products.ok
          ? products.message
          : customers && !customers.ok && customers.message}
      </Alert>
    );
  const money = shopMoney(organization);
  const canEdit = roleHasPermission(organization.role, 'catalog.manage');
  const buyers = customers?.ok
    ? customers.data.filter((customer) => customer.wholesale)
    : [];
  // Those that have one first; the others wait for theirs.
  const rows = [...products.data].sort(
    (a, b) =>
      Number(a.wholesalePrice === null) - Number(b.wholesalePrice === null),
  );
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Prix de gros</TradePageTitle>
      <TradeNote tone="neutral" icon="star">
        Le prix de gros se met tout seul sur le devis d’un client de gros. À la
        caisse, changez le prix dans le panier.
      </TradeNote>
      <TradeSearch
        action="/espace/prix-de-gros"
        label="Chercher un produit"
        placeholder="Nom du produit"
        value={q}
      />
      <section aria-labelledby="deux-prix">
        <h2 id="deux-prix" className="text-[1.0625rem] font-bold">
          Vos prix
        </h2>
        {rows.length === 0 ? (
          <p className="py-[8px]">
            {q
              ? `Aucun produit pour « ${q} ».`
              : 'Ajoutez d’abord vos produits.'}
          </p>
        ) : (
          <ul>
            {rows.map((product) => (
              <li key={product.id}>
                <Link
                  href={`/espace/produits/${product.id}${canEdit ? '/modifier' : ''}`}
                  prefetch={false}
                  className="block"
                >
                  <TradeRow
                    title={product.name}
                    detail={`Normal : ${money(product.salePrice)} ${perUnit(product.unit)}`}
                  >
                    {product.wholesalePrice !== null ? (
                      money(product.wholesalePrice)
                    ) : (
                      <TradeTag tone="neutral">
                        {canEdit ? 'À donner' : 'Même prix'}
                      </TradeTag>
                    )}
                  </TradeRow>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {products.data.length === SHOWN && (
          <p className="py-[8px] text-ink-muted">
            Les {SHOWN} premiers. Cherchez les autres par leur nom.
          </p>
        )}
      </section>
      {customers && (
        <section aria-labelledby="clients-de-gros">
          <h2 id="clients-de-gros" className="text-[1.0625rem] font-bold">
            Clients de gros
          </h2>
          {buyers.length === 0 ? (
            <p className="py-[8px]">
              Aucun pour le moment. Sur la fiche d’un client, choisissez « Prix
              de gros ».
            </p>
          ) : (
            <ul>
              {buyers.map((customer) => (
                <li key={customer.id}>
                  <Link
                    href={`/espace/clients/${customer.id}`}
                    prefetch={false}
                    className="block"
                  >
                    <TradeRow
                      lead={<HexInitials name={customer.name} owes={false} />}
                      title={customer.name}
                      detail={customer.phone || 'Pas de téléphone'}
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

export default function WholesalePage(
  props: PageProps<'/espace/prix-de-gros'>,
) {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Wholesale {...props} />
    </Suspense>
  );
}
