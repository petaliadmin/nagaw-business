'use client';

import { Pause, Play, Store } from 'lucide-react';
import { useState } from 'react';

/** What the bottom line says in turn; the first one stays when still. */
const LINES = [
  'Simple comme envoyer un message.',
  'Vendez même sans connexion.',
  'Votre stock et votre caisse, toujours à jour.',
];

/**
 * The splash on the left of the account pages, on a computer. It moves
 * gently, can be paused (WCAG 2.2.2) and stays still when the device asks
 * for less motion: then only the first line shows.
 */
export function AuthSplash() {
  const [paused, setPaused] = useState(false);
  return (
    <section
      aria-label="Nagaw Business"
      data-paused={paused || undefined}
      className="splash relative hidden w-[44%] max-w-[35rem] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[2rem] bg-brand-strong p-12 text-white md:flex"
    >
      <span
        aria-hidden
        className="splash-ring absolute size-[32rem] rounded-full border-[1.5px] border-white/15"
      />
      <span
        aria-hidden
        className="splash-ring splash-ring-inner absolute size-[23rem] rounded-full border-[1.5px] border-white/20"
      />
      <div className="relative flex flex-col items-center gap-7 text-center">
        <span aria-hidden className="splash-in">
          <span className="splash-float flex size-36 items-center justify-center rounded-[2.75rem] bg-white text-brand-strong">
            <Store className="size-20" strokeWidth={2} />
          </span>
        </span>
        <div className="flex flex-col gap-2.5">
          <p className="splash-in splash-in-2 text-4xl leading-none font-black tracking-tight lg:text-5xl">
            Nagaw Business
          </p>
          <p className="splash-in splash-in-3 text-xl font-bold text-white/90">
            Votre boutique dans votre téléphone.
          </p>
        </div>
      </div>
      <div className="absolute inset-x-16 bottom-9 grid overflow-hidden text-center font-bold text-white">
        {LINES.map((line, index) => (
          <p
            key={line}
            className={`splash-line col-start-1 row-start-1 ${index === 0 ? '' : 'splash-line-later'}`}
            style={{ animationDelay: `${index * 4}s` }}
          >
            {line}
          </p>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setPaused((value) => !value)}
        aria-pressed={paused}
        aria-label={paused ? 'Relancer l’animation' : 'Arrêter l’animation'}
        className="splash-control absolute right-4 bottom-4 flex size-11 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        {paused ? (
          <Play aria-hidden className="size-5" strokeWidth={2.4} />
        ) : (
          <Pause aria-hidden className="size-5" strokeWidth={2.4} />
        )}
      </button>
    </section>
  );
}
