import { ArrowRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { previewOf, sceneOf, TRADES, type Trade } from '@/content/trades';
import { Pattern } from './patterns';
import { PhonePreview } from './phone-preview';
import { SiteTitle } from './site-title';
import { TradeStatus } from './trade-status';

/** Which screen says the most about each trade, on its card. */
const CARD_SCREEN: Record<string, number> = {
  commerce: 2,
  couture: 3,
  beaute: 2,
  quincaillerie: 2,
  telephonie: 4,
  restaurant: 2,
  ecole: 2,
  pharmacie: 4,
};

function TradeCard({ trade }: { trade: Trade }) {
  return (
    <article className="relative flex h-full flex-col overflow-hidden rounded-[2rem] bg-white text-ink outline-offset-4 focus-within:outline-3 focus-within:outline-gold">
      <div className="relative overflow-hidden">
        <Image
          src={sceneOf(trade)}
          alt={trade.sceneAlt}
          width={800}
          height={600}
          unoptimized
          className="aspect-4/3 w-full object-cover"
        />
        <PhonePreview
          src={previewOf(trade, CARD_SCREEN[trade.slug] ?? 1)}
          alt=""
          sizes="150px"
          className="absolute top-[42%] right-4 w-[28%]"
        />
      </div>
      <div className="flex flex-1 flex-col items-start gap-3 p-6">
        <TradeStatus ready={trade.ready} />
        <h3 className="text-3xl font-black tracking-tight">
          <Link
            href={`/metiers/${trade.slug}`}
            className="after:absolute after:inset-0 focus-visible:outline-none"
          >
            {trade.name}
          </Link>
        </h3>
        <p className="flex-1 text-lg text-ink-muted">{trade.example.teaser}</p>
        <p
          aria-hidden
          className="flex items-center gap-2 font-bold underline underline-offset-4"
        >
          Voir l’exemple <ArrowRight className="size-5" />
        </p>
      </div>
    </article>
  );
}

/** An example of the application for each trade. */
export function Trades() {
  return (
    <section
      id="metiers"
      aria-labelledby="trades-title"
      className="on-night relative isolate scroll-mt-16 overflow-hidden bg-night text-white"
    >
      <Pattern
        name="zigzag"
        fade="left"
        className="top-0 right-0 -z-10 h-20 w-2/3 text-gold opacity-20 md:h-64 md:w-1/2"
      />
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-4 py-16 md:py-28">
        <div className="flex max-w-3xl flex-col gap-5">
          <SiteTitle
            id="trades-title"
            tone="night"
            first="Et chez vous,"
            second="ça donne quoi&nbsp;?"
          />
          <p className="max-w-xl text-xl text-white/85">
            Huit métiers, huit exemples. Choisissez le vôtre et suivez une
            journée, écran par écran.
          </p>
          <p className="max-w-xl text-base text-white/85">
            Les écrans montrent la nouvelle application, en préparation. Les
            noms et les montants sont des exemples.
          </p>
        </div>
        {/* On a phone the cards slide sideways, the next one in sight. */}
        <ul className="-mx-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pt-1 pb-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:px-0 lg:grid-cols-4">
          {TRADES.map((trade) => (
            <li
              key={trade.slug}
              className="w-[19rem] shrink-0 snap-start sm:w-auto"
            >
              <TradeCard trade={trade} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
