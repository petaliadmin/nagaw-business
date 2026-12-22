import { ArrowRight, Check } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button-link';
import { getTrade, previewOf } from '@/content/trades';
import { Pattern } from './patterns';
import { PhonePreview } from './phone-preview';
import { SiteTitle } from './site-title';

const REASSURANCE = [
  'Gratuit pour commencer',
  'Sans carte bancaire',
  'En français et en F CFA',
];

/** The home screen of three trades: same base, other tools. */
const SHOWN = ['couture', 'commerce', 'ecole'].flatMap(
  (slug) => getTrade(slug) ?? [],
);

const FAN = [
  'left-[4%] top-[17%] -rotate-6',
  'left-1/2 top-[9%] z-10 -translate-x-1/2',
  'right-[4%] top-[17%] rotate-6',
];

function TradePhones() {
  return (
    <figure className="mx-auto flex w-full max-w-lg flex-col gap-3">
      <div className="relative isolate aspect-square overflow-hidden rounded-[2.5rem] bg-gold">
        <Pattern
          name="mark"
          scale={0.45}
          className="inset-0 -z-10 size-full text-night opacity-[0.07]"
        />
        {SHOWN.map((trade, index) => (
          <PhonePreview
            key={trade.slug}
            src={previewOf(trade, 1)}
            alt={trade.example.steps[0]?.alt ?? ''}
            sizes="(min-width: 768px) 230px, 45vw"
            eager
            className={`absolute w-[44%] shadow-[0_12px_40px_rgb(18_18_18/0.3)] ${FAN[index]}`}
          />
        ))}
      </div>
      <figcaption className="text-center text-base text-white/85">
        Couture, commerce, école : aperçu de la nouvelle application.
      </figcaption>
    </figure>
  );
}

/** First screen: the promise, the action, and the application by trade. */
export function Hero() {
  return (
    <section className="on-night relative isolate overflow-hidden bg-night text-white">
      <Pattern
        name="mark"
        fade="left"
        className="inset-y-0 right-0 -z-10 h-full w-full text-white opacity-[0.045] md:w-3/5"
      />
      <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pt-12 pb-28 md:grid-cols-[1.15fr_1fr] md:pt-20 md:pb-40">
        <div className="flex flex-col gap-6">
          <SiteTitle
            as="h1"
            tone="night"
            first="Votre métier"
            second="a son application."
          />
          <p className="max-w-xl text-xl text-white/85">
            Boutique, atelier, salon, bientôt école ou restaurant : la caisse,
            le stock, les clients et l’argent dans votre téléphone, avec les
            outils de votre métier.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-6">
            <ButtonLink
              href="/inscription"
              variant="gold"
              className="min-h-14 text-lg whitespace-nowrap"
            >
              Créer ma boutique gratuitement
              <ArrowRight aria-hidden className="size-5" />
            </ButtonLink>
            {/* A plain link: one main action, and nothing under the floating
                WhatsApp button on a phone. */}
            <a
              href="#tarifs"
              className="inline-flex min-h-12 items-center self-start font-bold underline underline-offset-4 sm:self-auto"
            >
              Voir les tarifs
            </a>
          </div>
          <ul className="flex flex-col gap-x-6 gap-y-2 sm:flex-row sm:flex-wrap">
            {REASSURANCE.map((item) => (
              <li key={item} className="flex items-center gap-2 font-semibold">
                <Check aria-hidden className="size-5 shrink-0 text-gold" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <TradePhones />
      </div>
    </section>
  );
}
