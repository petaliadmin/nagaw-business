import {
  displayPriceOf,
  formatAmount,
  sellingOptionsOf,
  UNITS,
  type ProductDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { BarcodeSvg } from '@/components/catalog/barcode-svg';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { PageHeader } from '@/components/ui/page-header';
import { apiAsUser } from '@/lib/api/server';
import { requireReadyWorkspace } from '@/lib/workspace/load';
import { PrintLabelsButton } from './print-button';

export const metadata: Metadata = {
  title: 'Étiquettes du produit — Nagaw Business',
};

/**
 * One A4 sheet of 24 stickers, 3 × 8 of 70 × 37 mm: the sheets sold in
 * stationery shops (ADR-078). Fewer labels leave the rest of the sheet
 * blank, to use it again.
 */
const PER_SHEET = 24;
const MAX_LABELS = PER_SHEET * 4;

/** A code of the product: its own, or a selling unit's (« carton »). */
interface LabelCode {
  code: string;
  what: string;
  price: number;
}

function codesOf(product: ProductDto): LabelCode[] {
  const options = sellingOptionsOf(product);
  const codes: LabelCode[] = [];
  if (product.barcode)
    codes.push({
      code: product.barcode,
      what: UNITS[product.unit].label,
      price: product.salePrice,
    });
  for (const unit of product.units) {
    if (!unit.barcode) continue;
    const option = options.find((o) => o.productUnitId === unit.id);
    codes.push({
      code: unit.barcode,
      what: unit.label,
      price: option ? displayPriceOf(option, product.salePrice) : 0,
    });
  }
  return codes;
}

async function Labels({
  params,
  searchParams,
}: PageProps<'/espace/produits/[id]/etiquettes'>) {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  const { id } = await params;
  const query = await searchParams;
  const one = (value: string | string[] | undefined) =>
    typeof value === 'string' ? value : '';

  const product = await apiAsUser<ProductDto>(accessToken, {
    path: `/products/${encodeURIComponent(id)}`,
    organizationId: organization.id,
  });
  if (!product.ok && product.status === 404) notFound();
  if (!product.ok)
    return <Alert tone="error">Produit indisponible : {product.message}</Alert>;
  const p = product.data;
  const codes = codesOf(p);
  const header = (
    <div className="print:hidden">
      <PageHeader
        title={`Étiquettes de « ${p.name} »`}
        description="Collez-les sur les articles : la caisse les lit avec la caméra ou un lecteur."
      />
    </div>
  );
  if (codes.length === 0)
    return (
      <>
        {header}
        <Alert>
          Ce produit n’a pas de code-barres. Dans « Modifier », touchez « Créer
          un code », puis revenez ici.
        </Alert>
      </>
    );

  const chosen = codes.find((c) => c.code === one(query.code)) ?? codes[0]!;
  const asked = Number.parseInt(one(query.nombre), 10);
  const count =
    Number.isInteger(asked) && asked > 0
      ? Math.min(asked, MAX_LABELS)
      : PER_SHEET;
  const currency = organization.defaultCurrency;
  const sheets = Array.from(
    { length: Math.ceil(count / PER_SHEET) },
    (_, sheet) => Math.min(PER_SHEET, count - sheet * PER_SHEET),
  );

  return (
    <>
      {/* The sheet fills the A4 page: no margin from the printer. */}
      <style>{`@page { size: A4; margin: 0; }`}</style>
      {header}
      <section className="flex flex-col gap-4 rounded-3xl bg-surface p-4 print:hidden">
        {codes.length > 1 && (
          <nav
            aria-label="Quel code imprimer ?"
            className="flex flex-wrap gap-2"
          >
            {codes.map((c) => (
              <Link
                key={c.code}
                href={`?code=${encodeURIComponent(c.code)}&nombre=${count}`}
                aria-current={c.code === chosen.code ? 'true' : undefined}
                className={`flex min-h-12 items-center rounded-full border-2 px-4 font-bold ${
                  c.code === chosen.code
                    ? 'border-stock-strong bg-stock-soft text-stock-ink'
                    : 'border-line-strong bg-canvas'
                }`}
              >
                {c.what}
              </Link>
            ))}
          </nav>
        )}
        <form className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="code" value={chosen.code} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="nombre" className="font-semibold">
              Combien d’étiquettes ?
            </label>
            <input
              id="nombre"
              name="nombre"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_LABELS}
              defaultValue={count}
              className="min-h-12 w-32 rounded-2xl border-2 border-line-strong bg-canvas px-4 text-base"
            />
          </div>
          <button
            type="submit"
            className="min-h-12 rounded-2xl bg-canvas px-4 font-bold"
          >
            Afficher
          </button>
        </form>
        <p className="text-ink-muted">
          Planche A4 de 24 étiquettes (70 × 37 mm). Dans la fenêtre
          d’impression, choisissez « Taille réelle » (100 %).
        </p>
        <PrintLabelsButton />
      </section>

      {sheets.map((onSheet, sheet) => (
        <div
          key={sheet}
          aria-label={`Planche ${sheet + 1}`}
          className="mx-auto grid w-[210mm] max-w-full grid-cols-3 content-start overflow-hidden bg-white text-black shadow-sm print:h-[297mm] print:max-w-none print:break-after-page print:shadow-none"
        >
          {Array.from({ length: onSheet }, (_, i) => (
            <div
              key={i}
              className="flex h-[37mm] flex-col items-center justify-center gap-0.5 overflow-hidden px-[3mm] py-[2mm] text-center outline outline-1 outline-dashed outline-black/20 print:outline-none"
            >
              <span className="line-clamp-1 text-[9pt] leading-tight font-bold">
                {p.name}
                {chosen.code !== p.barcode && ` — ${chosen.what}`}
              </span>
              <span className="text-[11pt] leading-tight font-extrabold tabular-nums">
                {formatAmount(chosen.price, currency)}
              </span>
              <BarcodeSvg code={chosen.code} className="h-[19mm] w-[58mm]" />
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

export default function LabelsPage(
  props: PageProps<'/espace/produits/[id]/etiquettes'>,
) {
  return (
    <Suspense fallback={<PageFallback variant="detail" />}>
      <Labels {...props} />
    </Suspense>
  );
}
