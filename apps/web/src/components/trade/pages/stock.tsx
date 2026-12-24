import {
  sellsGoods,
  type CategoryDto,
  type ProductDto,
  type ShopOffer,
  type ShopTrade,
} from '@nagaw/shared';
import Link from 'next/link';
import { ScanNewProductButton } from '@/components/catalog/scan-new-product';
import { Alert } from '@/components/ui/alert';
import { Pagination } from '@/components/ui/pagination';
import type { ApiResult } from '@/lib/api/call-api';
import { formatQuantity } from '@/lib/catalog/labels';
import { CATALOG_NOUNS } from '@/lib/catalog/offer';
import { tradeMoney } from '../money';
import { TradePageTitle } from '../page-title';
import {
  ChipLink,
  ChipRow,
  PAGE_ACTION,
  PageAction,
  TradeRow,
  TradeTag,
} from '../parts';
import { ProductArt } from '../product-art';
import { TradeSearch } from '../search-field';
import { TradeIcon } from '../trade-icon';

/** What a trade calls its goods and its services. */
const WORDS: Partial<
  Record<
    ShopTrade,
    {
      products: string;
      services: string;
      product: string;
      service: string;
      serviceTag: string;
    }
  >
> = {
  couture: {
    products: 'Tissus',
    services: 'Modèles',
    product: 'tissu',
    service: 'modèle',
    serviceTag: 'Modèle',
  },
  beaute: {
    products: 'Produits',
    services: 'Prestations',
    product: 'produit',
    service: 'service',
    serviceTag: 'Prestation',
  },
};

function Left({
  product,
  model,
}: {
  product: ProductDto;
  /** What a service is called in this trade. */
  model: string;
}) {
  if (product.kind === 'service')
    return <TradeTag tone="neutral">{model}</TradeTag>;
  if (!product.trackStock) return null;
  if (product.stockLevel === 'out')
    return <TradeTag tone="danger">Épuisé</TradeTag>;
  const left = formatQuantity(product.stockQuantity, product.unit);
  return product.stockLevel === 'low' ? (
    <TradeTag tone="warning">Reste {left}</TradeTag>
  ) : (
    left
  );
}

/** « Stock » of a trade (ADR-085): what there is, seen before it is read. */
export function StockPage({
  trade,
  offer,
  currency,
  canManage,
  products,
  rows,
  hasNext,
  page,
  categories,
  filters,
  hrefWith,
}: {
  trade: ShopTrade;
  offer: ShopOffer;
  currency: string;
  canManage: boolean;
  products: ApiResult<ProductDto[]>;
  rows: ProductDto[];
  hasNext: boolean;
  page: number;
  categories: CategoryDto[];
  filters: URLSearchParams;
  /** The address of the page with one filter changed. */
  hrefWith: (key: string, value: string) => string;
}) {
  const chosen = (key: string) => filters.get(key) ?? '';
  const goods = sellsGoods(offer);
  // « un produit ou un service » does not hold on a phone.
  const words = WORDS[trade];
  const services = !goods || chosen('type') === 'service';
  const shortNoun = words
    ? words[services ? 'service' : 'product']
    : offer === 'both'
      ? 'produit'
      : CATALOG_NOUNS[offer];
  /** A second touch on a chosen filter removes it. */
  const chip = (key: string, value: string, label: string) => (
    <ChipLink
      key={`${key}-${value}`}
      href={hrefWith(key, chosen(key) === value ? '' : value)}
      chosen={chosen(key) === value}
    >
      {label}
    </ChipLink>
  );
  const filtered = [...filters.keys()].length > 0;
  return (
    <div className="flex flex-col gap-[14px]">
      <TradePageTitle>
        {words
          ? words[services ? 'services' : 'products']
          : goods
            ? 'Stock'
            : 'Services'}
      </TradePageTitle>
      <TradeSearch
        action="/espace/produits"
        label="Chercher un produit par nom ou code-barres"
        placeholder={`Chercher un ${shortNoun}`}
        value={chosen('q')}
        hidden={{
          categorie: chosen('categorie'),
          stock: chosen('stock'),
          type: chosen('type'),
        }}
      >
        {canManage && goods && (
          <ScanNewProductButton className="flex h-[48px] w-[52px] shrink-0 items-center justify-center rounded-[18px] bg-ink text-canvas" />
        )}
      </TradeSearch>
      <ChipRow label="Filtrer les produits">
        <ChipLink href="/espace/produits" chosen={!filtered}>
          Tout
        </ChipLink>
        {goods && chip('stock', 'low', 'À racheter')}
        {goods && chip('stock', 'out', 'Épuisés')}
        {offer === 'both' &&
          chip('type', 'service', words?.services ?? 'Services')}
        {categories.map((category) =>
          chip('categorie', category.id, category.name),
        )}
      </ChipRow>

      {!products.ok ? (
        <Alert tone="error">Produits indisponibles : {products.message}</Alert>
      ) : rows.length === 0 ? (
        <p className="py-[14px] text-[1.0625rem]">
          {filtered
            ? 'Rien ne correspond. Touchez « Tout » pour tout revoir.'
            : canManage
              ? 'Ajoutez ce que vous vendez : son nom, son prix, et ce qu’il vous en reste.'
              : 'Le propriétaire ou un gérant peut ajouter ce que la boutique vend.'}
        </p>
      ) : (
        <ul
          aria-label="Produits"
          className="grid grid-cols-1 gap-x-[32px] md:grid-cols-2"
        >
          {rows.map((product) => (
            <li key={product.id}>
              {/* Not prefetched: the weight of a first visit (Phase 17). */}
              <Link
                href={`/espace/produits/${product.id}`}
                prefetch={false}
                className="flex"
              >
                <TradeRow
                  lead={
                    <span className="flex size-[56px] shrink-0 items-center justify-center rounded-[14px] bg-trade-card">
                      <ProductArt product={product} className="size-[44px]" />
                    </span>
                  }
                  title={product.name}
                  detail={
                    product.openPrice
                      ? 'Prix à taper'
                      : tradeMoney(product.salePrice, currency)
                  }
                >
                  <Left
                    product={product}
                    model={words ? words.serviceTag : 'Service'}
                  />
                </TradeRow>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pagination
        path="/espace/produits"
        params={filters}
        page={page}
        hasNext={hasNext}
      />
      <ChipRow label="Ranger le catalogue">
        <ChipLink href="/espace/produits/categories" chosen={false}>
          Catégories
        </ChipLink>
        {goods && (
          <ChipLink href="/espace/produits/unites" chosen={false}>
            Unités
          </ChipLink>
        )}
        <ChipLink href="/espace/produits/archives" chosen={false}>
          Archivés
        </ChipLink>
      </ChipRow>
      {canManage && (
        <PageAction>
          <Link href="/espace/produits/nouveau" className={PAGE_ACTION}>
            <TradeIcon name="plus" stroke={2.6} />
            Ajouter un {shortNoun}
          </Link>
        </PageAction>
      )}
    </div>
  );
}
