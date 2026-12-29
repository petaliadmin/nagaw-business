import {
  formatAmount,
  REPAIR_STEP_LABELS,
  REPAIR_STEPS,
  type PublicRepairDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { TradeNote, TradeRow } from '@/components/trade/parts';
import { PhoneArt } from '@/components/trade/phones/phone-art';
import {
  PublicDown,
  PublicFrame,
  PublicShopBar,
} from '@/components/trade/phones/public-frame';
import { StepArrows } from '@/components/trade/step-arrows';
import { PageFallback } from '@/components/ui/page-fallback';
import { apiPublic } from '@/lib/api/server';
import { formatDateTime } from '@/lib/format';
import { fittingWords } from '@/lib/workshop';
import { AcceptPrice } from './accept-price';

export const metadata: Metadata = {
  title: 'Suivi de ma réparation',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

/** The customer's page of a repair (ADR-091): where it is, and the price. */
async function Repair({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const result = await apiPublic<PublicRepairDto>(
    `/public/repairs/${encodeURIComponent(jeton)}`,
  );
  if (!result.ok && result.status === 404) notFound();
  if (!result.ok) return <PublicDown what="Suivi" />;
  const repair = result.data;
  const open = repair.state === 'open';
  const money = (value: number) => formatAmount(value, repair.currency);
  return (
    <>
      <PublicShopBar shopName={repair.shopName} />
      <main className="mx-auto flex max-w-xl flex-col gap-[18px] px-[16px] py-[18px]">
        <div className="flex items-center gap-[16px]">
          <PhoneArt width={56} />
          <div className="min-w-0">
            <h1 className="metier-title text-[1.75rem] break-words">
              {repair.firstName
                ? `${repair.firstName}, votre téléphone`
                : 'Votre téléphone'}
            </h1>
            <p className="break-words text-ink-muted">
              {repair.device}, réparation {repair.number}
            </p>
          </div>
        </div>
        {repair.state === 'delivered' && (
          <TradeNote tone="success" icon="ok">
            Votre téléphone vous a été rendu. Merci !
          </TradeNote>
        )}
        {repair.state === 'cancelled' && (
          <TradeNote tone="danger" icon="cross">
            Cette réparation est annulée. Écrivez à la boutique pour en savoir
            plus.
          </TradeNote>
        )}
        {repair.step && (
          <StepArrows
            organizationId=""
            orderId=""
            label="Étapes de la réparation"
            steps={REPAIR_STEPS.map((value) => ({
              value,
              label: REPAIR_STEP_LABELS[value],
            }))}
            current={repair.step}
            action={null}
          />
        )}
        {open &&
          (repair.step === 'ready' ? (
            <TradeNote tone="success" icon="ok">
              C’est réparé : vous pouvez venir le chercher.
            </TradeNote>
          ) : repair.dueOn < repair.today ? (
            <p className="text-[1.0625rem]">
              La réparation prend un peu plus de temps que prévu. La boutique
              vous donne le nouveau jour.
            </p>
          ) : (
            <p className="text-[1.0625rem]">
              Prévu{' '}
              <b>
                {fittingWords(
                  { on: repair.dueOn, time: repair.dueTime },
                  repair.today,
                )}
              </b>
              .
            </p>
          ))}
        <section aria-labelledby="prix">
          <h2 id="prix" className="text-[1.0625rem] font-bold">
            Le prix
          </h2>
          {!repair.priced ? (
            <p className="py-[8px]">
              La boutique cherche la panne. Le prix arrive ici, et rien ne se
              fait sans votre accord.
            </p>
          ) : repair.underWarranty ? (
            <p className="py-[8px]">
              <b>Rien à payer</b> : la réparation est sous garantie.
            </p>
          ) : (
            <>
              <ul>
                {repair.lines.map((line, index) => (
                  <li key={index}>
                    <TradeRow title={line.label}>{money(line.amount)}</TradeRow>
                  </li>
                ))}
              </ul>
              <dl className="pt-[10px] text-[1.0625rem] leading-[32px]">
                <div className="flex justify-between gap-3 text-[1.25rem] font-bold">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{money(repair.total)}</dd>
                </div>
                {open && repair.remaining !== repair.total && (
                  <div className="flex justify-between gap-3">
                    <dt>Reste à payer</dt>
                    <dd className="tabular-nums">{money(repair.remaining)}</dd>
                  </div>
                )}
              </dl>
            </>
          )}
        </section>
        {repair.acceptedAt && (
          <TradeNote tone="success" icon="ok">
            Vous avez accepté ce prix,{' '}
            {formatDateTime(repair.acceptedAt, repair.timezone)}.
          </TradeNote>
        )}
        {open && repair.priced && !repair.acceptedAt && repair.total > 0 && (
          <AcceptPrice
            token={jeton}
            total={repair.total}
            label={`J’accepte ${money(repair.total)}`}
          />
        )}
        <TradeNote tone="neutral" icon="shield">
          N’envoyez jamais le code de votre téléphone par message.
        </TradeNote>
        {repair.whatsapp && (
          <a
            href={`https://wa.me/${repair.whatsapp}?text=${encodeURIComponent(`Bonjour, au sujet de ma réparation ${repair.number}.`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[52px] items-center justify-center rounded-[26px] border-2 border-ink px-4 text-[1.0625rem] font-bold"
          >
            Écrire à la boutique
          </a>
        )}
      </main>
    </>
  );
}

export default function RepairTrackingPage({
  params,
}: {
  params: Promise<{ jeton: string }>;
}) {
  return (
    <PublicFrame>
      <Suspense fallback={<PageFallback />}>
        <Repair params={params} />
      </Suspense>
    </PublicFrame>
  );
}
