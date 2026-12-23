import {
  Banknote,
  Boxes,
  FileText,
  ShoppingCart,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { Pattern } from './patterns';
import { SiteTitle } from './site-title';
import { TradeHexagon, type TradeKey } from './trade-hexagon';

/** Delivered, for every shop. */
const COMMON: [LucideIcon, string][] = [
  [ShoppingCart, 'Caisse'],
  [Boxes, 'Stock'],
  [Users, 'Clients'],
  [Banknote, 'Argent'],
  [FileText, 'Factures'],
  [UsersRound, 'Équipe'],
];

/** One tool per trade, drawn and in preparation (content/trades.ts). */
const SPECIFIC: [TradeKey, string][] = [
  ['tailoring', 'Mesures'],
  ['beauty', 'Agenda'],
  ['hardware', 'Chantiers'],
  ['phones', 'Garanties'],
  ['restaurant', 'Tables'],
  ['school', 'Classes'],
];

/** The vision: one application, a common base and the tools of a trade. */
export function Vision() {
  return (
    <section
      id="vision"
      aria-labelledby="vision-title"
      className="relative isolate scroll-mt-16 overflow-hidden"
    >
      <Pattern
        name="dots"
        fade="right"
        className="top-0 left-0 -z-10 h-56 w-1/2 text-night opacity-[0.08] md:h-80"
      />
      <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 py-16 md:grid-cols-[1fr_1.05fr] md:py-28">
        <div className="flex flex-col gap-6">
          <SiteTitle
            id="vision-title"
            first="Une seule application,"
            second="tous les métiers"
          />
          <p className="max-w-lg text-xl text-ink-muted">
            Un couturier ne travaille pas comme un pharmacien. Mais tous les
            deux vendent, comptent leur argent et suivent leurs clients.
          </p>
          <p className="max-w-lg text-xl text-ink-muted">
            Nagaw garde cette base pour tout le monde, et ajoute les outils de
            votre métier. Rien de plus à installer, rien d’inutile à l’écran.
          </p>
        </div>
        <div className="flex flex-col">
          <div className="on-night rounded-[2rem] bg-night p-6 pb-14 text-white md:p-9 md:pb-16">
            <h3 className="text-2xl font-black">Pour tous, aujourd’hui</h3>
            <ul className="mt-6 grid grid-cols-3 gap-x-3 gap-y-6">
              {COMMON.map(([Icon, label]) => (
                <li
                  key={label}
                  className="flex flex-col items-center gap-2 font-bold"
                >
                  <span className="site-hexagon flex w-16 items-center justify-center bg-gold text-night md:w-20">
                    <Icon aria-hidden className="size-7 md:size-8" />
                  </span>
                  {label}
                </li>
              ))}
            </ul>
          </div>
          {/* Laid over the base, as the tools of a trade are. */}
          <div className="-mt-8 ml-4 rounded-[2rem] bg-gold p-6 text-night md:ml-12 md:p-9">
            <h3 className="text-2xl font-black">
              Pour votre métier, en préparation
            </h3>
            <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">
              {SPECIFIC.map(([trade, label]) => (
                <li key={label} className="flex items-center gap-2 font-bold">
                  <TradeHexagon trade={trade} className="w-11" />
                  {label}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
