import {
  HandCoins,
  MoonStar,
  ShoppingCart,
  type LucideIcon,
} from 'lucide-react';

/**
 * What a shopkeeper does every day, each in three touches (ADR-062). The
 * words are those of the buttons of the application.
 */
const GESTURES: {
  title: string;
  icon: LucideIcon;
  text: string;
  steps: string[];
}[] = [
  {
    title: 'Encaisser',
    icon: ShoppingCart,
    text: 'Le stock et la caisse se mettent à jour tout seuls.',
    steps: [
      'Touchez « Caisse » puis les produits',
      'Choisissez Espèces, Wave ou Orange Money',
      'Envoyez le reçu sur WhatsApp',
    ],
  },
  {
    title: 'Récupérer un crédit',
    icon: HandCoins,
    text: 'Vous savez qui vous doit, et combien.',
    steps: [
      'Ouvrez « Ils vous doivent »',
      'Le message poli est déjà écrit',
      'Touchez Envoyer',
    ],
  },
  {
    title: 'Clôturer la journée',
    icon: MoonStar,
    text: 'Caisse, Wave, Orange Money : chaque solde à part.',
    steps: [
      'Touchez « Clôturer la journée »',
      'Comptez votre argent',
      'Voyez s’il manque quelque chose',
    ],
  },
];

/** Icon in a gold ring, in the outline of the mark: a hexagon. */
function RingIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span
      aria-hidden
      className="site-hexagon flex w-24 items-center justify-center bg-gold"
    >
      <span className="site-hexagon flex w-[4.4rem] items-center justify-center bg-white">
        <Icon className="size-9 text-night" strokeWidth={2.25} />
      </span>
    </span>
  );
}

/** Three cards laid over the end of the first screen. */
export function Gestures() {
  return (
    <section
      id="fonctions"
      aria-labelledby="gestures-title"
      className="scroll-mt-16 bg-surface pb-16 md:pb-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4">
        <h2 id="gestures-title" className="sr-only">
          Trois gestes, et c’est fait
        </h2>
        <ul className="relative z-10 -mt-16 grid grid-cols-1 gap-4 md:-mt-24 md:grid-cols-3 md:gap-6">
          {GESTURES.map(({ title, icon, text, steps }) => (
            <li
              key={title}
              className="flex flex-col gap-4 rounded-[2rem] bg-white p-6 shadow-[0_12px_40px_rgb(18_18_18/0.12)] md:p-8"
            >
              <RingIcon icon={icon} />
              <h3 className="text-3xl font-black tracking-tight">{title}</h3>
              <p className="text-lg text-ink-muted">{text}</p>
              <ol className="flex flex-col gap-2 border-t border-line pt-4">
                {steps.map((step, index) => (
                  <li key={step} className="flex gap-3 font-semibold">
                    <span aria-hidden className="font-black tabular-nums">
                      {index + 1}
                    </span>
                    {step}
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
