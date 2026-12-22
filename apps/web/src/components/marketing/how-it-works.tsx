import Image from 'next/image';
import { Pattern } from './patterns';
import { SiteTitle } from './site-title';

const STEPS = [
  {
    title: 'Créez votre compte',
    text: 'Votre numéro et un code secret de 4 chiffres. Deux minutes.',
  },
  {
    title: 'Ajoutez vos produits',
    text: 'Le nom, le prix et ce que vous avez en stock.',
  },
  {
    title: 'Vendez',
    text: 'Le stock, la caisse et vos chiffres suivent à chaque vente.',
  },
];

/** The three steps to a first sale, stacked over a real screen of the app. */
export function HowItWorks() {
  return (
    <section
      aria-labelledby="steps-title"
      className="relative isolate overflow-hidden"
    >
      <Pattern
        name="dots"
        fade="right"
        className="top-0 left-0 -z-10 h-56 w-1/2 text-night opacity-[0.08] md:h-80"
      />
      <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 py-16 md:grid-cols-[1fr_1.1fr] md:py-28">
        <div className="flex flex-col gap-6">
          <SiteTitle
            id="steps-title"
            first="Comment marche"
            second="Nagaw&nbsp;?"
          />
          <p className="max-w-lg text-xl text-ink-muted">
            De grands boutons, des mots simples. Pas de formation, pas de
            matériel : votre première vente se fait aujourd’hui.
          </p>
        </div>
        <div className="relative grid md:min-h-[42rem] md:items-end">
          <div className="mx-auto h-88 w-60 overflow-hidden rounded-t-[2.25rem] border-[6px] border-b-0 border-night bg-white md:absolute md:top-0 md:right-6 md:mx-0 md:h-full md:w-72">
            {/* A real screen, of a demonstration shop (scripts/capture-screens.mjs). */}
            <Image
              src="/screens/2026-11-18/mobile/accueil.png"
              alt="Accueil de l’application d’une boutique de démonstration : ventes du mois, argent gagné, dépenses, et « Ils vous doivent »."
              width={824}
              height={1678}
              sizes="(min-width: 768px) 288px, 240px"
              className="h-auto w-full"
            />
          </div>
          <ol className="relative -mt-20 flex flex-col gap-3 md:mt-0 md:pb-10">
            {STEPS.map(({ title, text }, index) => (
              <li
                key={title}
                className={`flex items-center gap-4 rounded-[1.75rem] bg-gold p-4 pr-6 text-night md:max-w-md ${
                  ['', 'md:ml-8', 'md:ml-16'][index]
                }`}
              >
                <span
                  aria-hidden
                  className="site-hexagon flex w-12 shrink-0 items-center justify-center bg-night text-xl font-black text-white"
                >
                  {index + 1}
                </span>
                <div>
                  <h3 className="text-xl font-black">{title}</h3>
                  <p className="text-base leading-snug font-medium">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
