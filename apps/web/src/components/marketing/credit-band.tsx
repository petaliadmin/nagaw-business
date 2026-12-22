import { CheckCheck } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button-link';
import { creditReminderText } from '@/lib/sales/ticket';
import { getTrade } from '@/content/trades';
import { HexagonPhoto, PhotoCredit } from './hexagon-photo';
import { Pattern } from './patterns';
import { SiteTitle } from './site-title';

/** The very message of the application, so that the two never differ. */
const EXAMPLE = creditReminderText(
  'Awa',
  'Boutique Ndiaye',
  '12\u00a0000\u00a0F\u00a0CFA',
);

const PHOTO = getTrade('commerce')?.photo;

/** Credit: what sets the application apart from a notebook. */
export function CreditBand() {
  return (
    <section
      aria-labelledby="credit-title"
      className="relative isolate overflow-hidden"
    >
      <Pattern
        name="zigzag"
        fade="left"
        className="right-0 bottom-0 -z-10 h-40 w-2/3 text-night opacity-[0.06] md:w-1/2"
      />
      <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 py-16 md:grid-cols-2 md:py-28">
        <figure className="relative mx-auto flex w-full max-w-md flex-col gap-3">
          {PHOTO && (
            <HexagonPhoto photo={PHOTO} className="mx-auto w-full max-w-sm" />
          )}
          <div className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 flex-col gap-2 px-3">
            <p className="rounded-3xl rounded-br-md bg-[#e3f4e8] p-5 text-lg leading-snug font-medium shadow-[0_12px_40px_rgb(18_18_18/0.18)]">
              {EXAMPLE}
              <CheckCheck
                aria-hidden
                className="mt-1 ml-auto size-5 text-sales-ink"
              />
            </p>
          </div>
          <figcaption className="text-center text-base text-ink-muted">
            Exemple de message, écrit par l’application.{' '}
            {PHOTO && <PhotoCredit photo={PHOTO} />}
          </figcaption>
        </figure>
        <div className="flex flex-col items-start gap-6">
          <SiteTitle
            id="credit-title"
            first="Ils vous doivent&nbsp;?"
            second="Relancez sur WhatsApp"
          />
          <p className="max-w-lg text-xl text-ink-muted">
            Chaque crédit est noté avec le nom du client et ce qu’il reste à
            payer. Le message part de votre WhatsApp, avec vos mots si vous
            voulez les changer.
          </p>
          <ButtonLink
            href="/inscription"
            variant="gold"
            className="min-h-14 text-lg"
          >
            Noter mon premier crédit
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
