import {
  HANDSET_CONDITIONS,
  warrantyLeft,
  type PublicHandsetDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { TRADE_ACTION, TradeNote, TradeTag } from '@/components/trade/parts';
import { HandsetHistory } from '@/components/trade/phones/history';
import { PhoneArt } from '@/components/trade/phones/phone-art';
import {
  PublicDown,
  PublicFrame,
  PublicShopBar,
} from '@/components/trade/phones/public-frame';
import { WarrantyRing } from '@/components/trade/phones/warranty-ring';
import { PageFallback } from '@/components/ui/page-fallback';
import { apiPublic } from '@/lib/api/server';
import { longDate } from '@/lib/telephony';

export const metadata: Metadata = {
  title: 'Passeport de l’appareil',
  // Whoever holds the phone, and no search engine.
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

/** Behind the QR (ADR-091): the phone, never who bought it. */
async function Passport({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const result = await apiPublic<PublicHandsetDto>(
    `/public/handsets/${encodeURIComponent(jeton)}`,
  );
  if (!result.ok && result.status === 404) notFound();
  if (!result.ok) return <PublicDown what="Passeport" />;
  const phone = result.data;
  const guaranteed = Boolean(
    phone.warrantyUntil && phone.warrantyUntil >= phone.today,
  );
  return (
    <>
      <PublicShopBar shopName={phone.shopName} />
      <main className="mx-auto flex max-w-xl flex-col gap-[18px] px-[16px] py-[18px]">
        <h1 className="metier-title text-[1.75rem]">Passeport de l’appareil</h1>
        <div className="flex items-center gap-[16px] rounded-[18px] bg-trade-card p-[16px]">
          <PhoneArt width={56} />
          <div className="flex min-w-0 flex-col items-start gap-[6px]">
            <p className="text-[1.125rem] leading-[1.25] font-bold break-words">
              {phone.name}
            </p>
            <p>
              {HANDSET_CONDITIONS[phone.condition]}, IMEI finit par{' '}
              {phone.imeiEnd}
            </p>
            {phone.sold ? (
              <TradeTag tone={guaranteed ? 'success' : 'neutral'}>
                {guaranteed
                  ? 'Sous garantie'
                  : phone.warrantyUntil
                    ? 'Garantie finie'
                    : 'Vendu sans garantie'}
              </TradeTag>
            ) : (
              <TradeTag tone="warning">Pas vendu par la boutique</TradeTag>
            )}
          </div>
        </div>
        {!phone.sold && (
          <TradeNote tone="warning" icon="warn">
            {phone.shopName} dit que ce téléphone est encore dans sa boutique.
            Si on vous le vend ailleurs, renseignez-vous d’abord.
          </TradeNote>
        )}
        {guaranteed && phone.soldOn && (
          <div className="flex flex-col items-center gap-[10px]">
            <WarrantyRing
              {...warrantyLeft(
                { soldOn: phone.soldOn, warrantyUntil: phone.warrantyUntil },
                phone.today,
              )}
            />
            <p className="text-center text-[1.0625rem]">
              Garanti jusqu’au <b>{longDate(phone.warrantyUntil!)}</b>
            </p>
          </div>
        )}
        <section aria-labelledby="histoire">
          <h2 id="histoire" className="mb-[4px] text-[1.0625rem] font-bold">
            Son histoire
          </h2>
          <HandsetHistory events={phone.history} />
        </section>
        <TradeNote tone="neutral" icon="shield">
          Comparez la fin de l’IMEI : tapez *#06# sur le téléphone.
        </TradeNote>
        {phone.whatsapp && (
          <a
            href={`https://wa.me/${phone.whatsapp}?text=${encodeURIComponent(`Bonjour, au sujet du ${phone.name}, IMEI finit par ${phone.imeiEnd}.`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className={TRADE_ACTION}
          >
            Écrire à la boutique
          </a>
        )}
      </main>
    </>
  );
}

export default function PassportPage({
  params,
}: {
  params: Promise<{ jeton: string }>;
}) {
  return (
    <PublicFrame>
      <Suspense fallback={<PageFallback />}>
        <Passport params={params} />
      </Suspense>
    </PublicFrame>
  );
}
