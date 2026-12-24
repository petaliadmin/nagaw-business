import {
  formatAmount,
  WORKSHOP_STEP_LABELS,
  WORKSHOP_STEPS,
  type PublicOrderDto,
  type WorkshopStep,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { OutfitArt } from '@/components/trade/couture/outfit';
import { TRADE_ACTION, TradeNote } from '@/components/trade/parts';
import { tradeClass } from '@/components/trade/trade-class';
import { TradePattern } from '@/components/trade/trade-pattern';
import { PageFallback } from '@/components/ui/page-fallback';
import { apiPublic } from '@/lib/api/server';
import { formatCalendarDate } from '@/lib/format';
import { fittingWords } from '@/lib/workshop';

export const metadata: Metadata = {
  title: 'Suivi de ma tenue',
  // Personal: whoever has the link, and no search engine.
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

const WORDS: Record<WorkshopStep, string> = {
  measures: 'Vos mesures sont prises.',
  cutting: 'Le tissu est à la coupe.',
  sewing: 'Votre tenue est en couture.',
  ready: 'C’est prêt : vous pouvez venir la chercher.',
};

function Steps({ current }: { current: WorkshopStep }) {
  const at = WORKSHOP_STEPS.indexOf(current);
  return (
    <ol className="flex flex-col">
      {WORKSHOP_STEPS.map((step, index) => (
        <li
          key={step}
          aria-current={index === at ? 'step' : undefined}
          className="flex gap-[16px]"
        >
          <span className="flex flex-col items-center">
            <span
              aria-hidden
              className={`flex size-[44px] shrink-0 items-center justify-center rounded-full border-[5px] ${
                index <= at ? 'border-trade' : 'border-line'
              }`}
            >
              <span
                className={`size-[16px] rounded-full ${
                  index === at
                    ? 'bg-gold'
                    : index < at
                      ? 'bg-trade'
                      : 'bg-transparent'
                }`}
              />
            </span>
            {index < WORKSHOP_STEPS.length - 1 && (
              <span
                aria-hidden
                className={`min-h-[24px] w-0 flex-1 border-l-[5px] border-dashed ${
                  index < at ? 'border-trade' : 'border-line'
                }`}
              />
            )}
          </span>
          <span className="pt-[8px] pb-[18px]">
            <b
              className={`block text-[1.1875rem] ${index > at ? 'text-ink-muted' : ''}`}
            >
              {WORKSHOP_STEP_LABELS[step]}
              <span className="sr-only">
                {index < at ? ' (fait)' : index > at ? ' (à venir)' : ''}
              </span>
            </b>
            {index === at && WORDS[step]}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The customer's own page of an outfit (ADR-088): where it is, and when. */
async function Outfit({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const result = await apiPublic<PublicOrderDto>(
    `/public/orders/${encodeURIComponent(jeton)}`,
  );
  if (!result.ok && result.status === 404) notFound();
  if (!result.ok)
    return (
      <main className="mx-auto max-w-xl p-6 text-center">
        <h1 className="metier-title text-[1.5rem]">
          Suivi momentanément indisponible
        </h1>
        <p className="text-ink-muted">Réessayez dans un instant.</p>
      </main>
    );
  const order = result.data;
  const open = order.state === 'open';
  return (
    <>
      <header className="bg-night text-white">
        <p className="metier-title mx-auto max-w-xl truncate px-[16px] py-[18px] text-[1.5rem]">
          {order.shopName}
        </p>
        <div className="relative h-[14px] overflow-hidden bg-trade">
          <TradePattern
            scale={0.35}
            color="rgb(255 255 255 / 0.4)"
            className="inset-0 size-full"
          />
        </div>
      </header>
      <main className="mx-auto flex max-w-xl flex-col gap-[18px] px-[16px] py-[18px]">
        <div>
          <h1 className="metier-title text-[2rem]">
            {order.firstName
              ? `${order.firstName}, votre tenue`
              : 'Votre tenue'}
          </h1>
          <p className="text-ink-muted">Commande {order.number}</p>
        </div>
        <ul aria-label="Tenues">
          {order.outfits.map((outfit, index) => (
            <li
              key={index}
              className="flex items-center gap-[12px] border-b border-line py-[7px]"
            >
              <OutfitArt color={outfit.color ?? undefined} />
              <b className="text-[1.125rem]">{outfit.label}</b>
            </li>
          ))}
        </ul>
        {order.state === 'delivered' && (
          <TradeNote tone="success" icon="ok">
            Votre tenue vous a été remise. Merci !
          </TradeNote>
        )}
        {order.state === 'cancelled' && (
          <TradeNote tone="danger" icon="cross">
            Cette commande est annulée. Écrivez à l’atelier pour en savoir plus.
          </TradeNote>
        )}
        {order.step && <Steps current={order.step} />}
        {open && order.fitting && order.fitting.on >= order.today && (
          <TradeNote tone="neutral" icon="cal">
            Essayage {fittingWords(order.fitting, order.today)}.
          </TradeNote>
        )}
        {open && (
          <dl className="text-[1.0625rem] leading-[32px]">
            {order.step !== 'ready' && (
              <div className="flex justify-between gap-3">
                <dt>Prévue pour le</dt>
                <dd className="font-bold">{formatCalendarDate(order.dueOn)}</dd>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <dt>Reste à payer</dt>
              <dd className="font-bold tabular-nums">
                {order.remaining > 0
                  ? formatAmount(order.remaining, order.currency)
                  : 'Rien, tout est payé'}
              </dd>
            </div>
          </dl>
        )}
        {order.whatsapp && (
          <a
            href={`https://wa.me/${order.whatsapp}?text=${encodeURIComponent(`Bonjour, au sujet de ma commande ${order.number}.`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className={TRADE_ACTION}
          >
            Écrire à l’atelier
          </a>
        )}
      </main>
    </>
  );
}

export default function OutfitPage({
  params,
}: {
  params: Promise<{ jeton: string }>;
}) {
  return (
    <div data-metier="couture" className={`${tradeClass} min-h-dvh`}>
      <Suspense fallback={<PageFallback />}>
        <Outfit params={params} />
      </Suspense>
    </div>
  );
}
