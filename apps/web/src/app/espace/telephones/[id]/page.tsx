import {
  formatAmount,
  formatImei,
  HANDSET_CONDITIONS,
  imeiEnd,
  roleHasPermission,
  warrantyLeft,
  type HandsetDetailDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import {
  PAGE_ACTION,
  PageAction,
  TICKET_TILE,
  TradeNote,
  TradeRow,
  TradeTag,
} from '@/components/trade/parts';
import { CheckForm } from '@/components/trade/phones/check-form';
import {
  RemoveHandsetForm,
  WorkForm,
} from '@/components/trade/phones/handset-forms';
import { HandsetHistory } from '@/components/trade/phones/history';
import { PassportQr } from '@/components/trade/phones/passport-qr';
import { WarrantyRing } from '@/components/trade/phones/warranty-ring';
import { shopMoney } from '@/components/trade/shop-money';
import { TradeIcon } from '@/components/trade/trade-icon';
import { Alert } from '@/components/ui/alert';
import { FoldCard } from '@/components/ui/fold-card';
import { PageFallback } from '@/components/ui/page-fallback';
import { siteUrl } from '@/lib/env';
import { todayIn } from '@/lib/format';
import { whatsappLink } from '@/lib/sales/ticket';
import { installmentMessage, longDate, passportMessage } from '@/lib/telephony';
import { requirePhoneShop } from '@/lib/workspace/phone-shop';

export const metadata: Metadata = {
  title: 'Passeport de l’appareil — Nagaw Business',
};

/** One phone (ADR-091): its passport, its guarantee, its story. */
async function Handset({ params }: PageProps<'/espace/telephones/[id]'>) {
  const shop = await requirePhoneShop();
  if (!shop) return null;
  const { organization, api } = shop;
  const { role } = organization;
  const { id } = await params;
  const result = await api<HandsetDetailDto>(
    `/handsets/${encodeURIComponent(id)}`,
  );
  if (!result.ok && result.status === 404) notFound();
  if (!result.ok)
    return (
      <Alert tone="error">Téléphone indisponible : {result.message}</Alert>
    );
  const handset = result.data;
  const { sale, product } = handset;
  const today = todayIn(organization.timezone);
  const money = shopMoney(organization);
  const url = `${siteUrl()}/passeport/${handset.passportToken}`;
  const guaranteed = Boolean(
    sale?.warrantyUntil && sale.warrantyUntil >= today,
  );
  const left = sale ? warrantyLeft(sale, today) : null;
  const canWork = !sale && roleHasPermission(role, 'stock.receive');
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <h1
        data-page-title
        className="metier-title text-[1.5rem] md:text-[2.25rem]"
      >
        Passeport de l’appareil
      </h1>
      <div className="flex items-center gap-[16px] rounded-[18px] bg-trade-card p-[16px]">
        <PassportQr url={url} />
        <div className="flex min-w-0 flex-col items-start gap-[6px]">
          <p className="text-[1.125rem] leading-[1.25] font-bold break-words">
            {product.name}
          </p>
          <p>
            {HANDSET_CONDITIONS[handset.condition]}, IMEI finit par{' '}
            {imeiEnd(handset.imei)}
          </p>
          {sale ? (
            guaranteed ? (
              <TradeTag tone="success">Sous garantie</TradeTag>
            ) : (
              <TradeTag tone="neutral">
                {sale.warrantyUntil ? 'Garantie finie' : 'Vendu sans garantie'}
              </TradeTag>
            )
          ) : (
            <TradeTag tone="neutral">En boutique</TradeTag>
          )}
        </div>
      </div>
      {sale?.warrantyUntil ? (
        <div>
          <p className="font-bold">
            {guaranteed ? 'Garanti jusqu’au' : 'Garanti jusqu’au, c’est fini'}
          </p>
          <p className="metier-title text-[2.5rem] min-[390px]:text-[3.25rem]">
            {longDate(sale.warrantyUntil)}
          </p>
        </div>
      ) : (
        !sale && (
          <div>
            <p className="font-bold">Prix</p>
            <p className="metier-title text-[3.25rem]">
              {money(product.salePrice)}
            </p>
          </div>
        )
      )}
      {sale && (
        <div className="grid grid-cols-3 gap-[8px]">
          <Link
            href={`/espace/ventes/${sale.saleId}`}
            prefetch={false}
            className={TICKET_TILE}
          >
            <b className="metier-title text-[1.25rem]">N° {sale.saleNumber}</b>{' '}
            <span className="text-[0.875rem] font-semibold">ticket</span>
          </Link>
          {sale.customer && (
            <Link
              href={`/espace/clients/${sale.customer.id}`}
              prefetch={false}
              className={TICKET_TILE}
            >
              <b className="metier-title truncate text-[1.25rem]">
                {sale.customer.name.split(' ')[0]}
              </b>{' '}
              <span className="text-[0.875rem] font-semibold">client</span>
            </Link>
          )}
          {roleHasPermission(role, 'orders.manage') && (
            <Link
              href={`/espace/commandes/nouvelle?${new URLSearchParams({
                imei: handset.imei,
                ...(sale.customer && { client: sale.customer.id }),
              })}`}
              prefetch={false}
              className={TICKET_TILE}
            >
              <b className="metier-title text-[1.25rem]">Réparer</b>{' '}
              <span className="text-[0.875rem] font-semibold">
                {guaranteed ? 'sous garantie' : 'ce téléphone'}
              </span>
            </Link>
          )}
        </div>
      )}
      <section aria-labelledby="histoire">
        <h2 id="histoire" className="mb-[4px] text-[1.0625rem] font-bold">
          Son histoire
        </h2>
        <HandsetHistory events={handset.history} />
      </section>
      <TradeNote tone="neutral" icon="shield">
        Le QR ne montre jamais le nom ni le numéro du client.
      </TradeNote>
      {sale && sale.installments.length > 0 && (
        <section aria-labelledby="versements">
          <h2 id="versements" className="text-[1.0625rem] font-bold">
            Versements prévus
          </h2>
          <ul>
            {sale.installments.map((installment) => (
              <li key={installment.dueOn}>
                <TradeRow title={longDate(installment.dueOn)}>
                  {money(installment.amount)}
                </TradeRow>
              </li>
            ))}
          </ul>
          {sale.customer && (
            <p className="flex flex-wrap gap-x-[18px] pt-[6px]">
              <Link
                href={`/espace/clients/${sale.customer.id}`}
                className="flex min-h-[44px] items-center font-bold underline underline-offset-4"
              >
                Recevoir un versement
              </Link>
              {sale.installments
                .filter((installment) => installment.dueOn <= today)
                .slice(-1)
                .map((installment) => (
                  <a
                    key={installment.dueOn}
                    href={whatsappLink(
                      installmentMessage(
                        sale.customer!.name,
                        organization.name,
                        formatAmount(
                          installment.amount,
                          organization.defaultCurrency,
                        ),
                        installment.dueOn,
                      ),
                      sale.customer!.phone,
                      organization.phoneCountryCode,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[44px] items-center font-bold underline underline-offset-4"
                  >
                    Rappeler sur WhatsApp
                  </a>
                ))}
            </p>
          )}
        </section>
      )}
      {left && sale?.warrantyUntil && (
        <FoldCard title="Garantie">
          <div className="flex justify-center py-[8px]">
            <WarrantyRing {...left} />
          </div>
        </FoldCard>
      )}
      {canWork && (
        <>
          <FoldCard
            title={
              handset.checked === null
                ? 'Contrôle en 12 points'
                : `Contrôle en 12 points (${handset.checked} sur 12)`
            }
          >
            <CheckForm
              organizationId={organization.id}
              handsetId={handset.id}
            />
          </FoldCard>
          <FoldCard title="Noter un travail">
            <WorkForm organizationId={organization.id} handsetId={handset.id} />
          </FoldCard>
        </>
      )}
      <FoldCard title="Numéro complet">
        <p className="text-[1.125rem] font-bold tabular-nums">
          {formatImei(handset.imei)}
        </p>
        {handset.origin && <p>Provenance : {handset.origin}</p>}
      </FoldCard>
      {!sale && roleHasPermission(role, 'catalog.manage') && (
        <FoldCard title="Retirer ce téléphone">
          <RemoveHandsetForm
            organizationId={organization.id}
            handsetId={handset.id}
          />
        </FoldCard>
      )}
      {sale ? (
        <PageAction>
          <a
            href={whatsappLink(
              passportMessage(handset, organization.name, url),
              sale.customer?.phone,
              organization.phoneCountryCode,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className={PAGE_ACTION}
          >
            <TradeIcon name="send" stroke={2.6} />
            Donner le passeport
          </a>
        </PageAction>
      ) : (
        roleHasPermission(role, 'sales.create') && (
          <PageAction>
            <Link
              href={`/espace/telephones/${handset.id}/vendre`}
              className={PAGE_ACTION}
            >
              <TradeIcon name="till" stroke={2.6} />
              Vendre ce téléphone
            </Link>
          </PageAction>
        )
      )}
    </div>
  );
}

export default function HandsetPage(
  props: PageProps<'/espace/telephones/[id]'>,
) {
  return (
    <Suspense fallback={<PageFallback />}>
      <Handset {...props} />
    </Suspense>
  );
}
