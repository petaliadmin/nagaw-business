'use client';

import { ExternalLink, Pause, Play, Store } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';

/** What the bottom line says in turn; the first one stays when still. */
const LINES = [
  'Simple comme envoyer un message.',
  'Vendez même sans connexion.',
  'Votre stock et votre caisse, toujours à jour.',
];

/** An announcement as the page shows it (ADR-081). */
export interface SplashAd {
  id: string;
  title: string;
  body: string;
  linkUrl: string | null;
  linkLabel: string;
  /** Same-origin address of its image, or null. */
  imageUrl: string | null;
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Less motion asked: announcements change only when touched. */
function useReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => true,
  );
}

function PauseButton({
  paused,
  onToggle,
  what,
}: {
  paused: boolean;
  onToggle: () => void;
  what: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={paused}
      aria-label={paused ? `Relancer ${what}` : `Arrêter ${what}`}
      className="splash-control absolute right-4 bottom-4 flex size-11 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
    >
      {paused ? (
        <Play aria-hidden className="size-5" strokeWidth={2.4} />
      ) : (
        <Pause aria-hidden className="size-5" strokeWidth={2.4} />
      )}
    </button>
  );
}

function Rings() {
  return (
    <>
      <span
        aria-hidden
        className="splash-ring absolute size-[32rem] rounded-full border-[1.5px] border-white/15"
      />
      <span
        aria-hidden
        className="splash-ring splash-ring-inner absolute size-[23rem] rounded-full border-[1.5px] border-white/20"
      />
    </>
  );
}

const PANEL =
  'splash relative hidden w-[44%] max-w-[35rem] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[2rem] bg-brand-strong p-12 text-white md:flex';

/** The Nagaw presentation, when no announcement is shown. */
function Presentation() {
  const [paused, setPaused] = useState(false);
  return (
    <section
      aria-label="Nagaw Business"
      data-paused={paused || undefined}
      className={PANEL}
    >
      <Rings />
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
      <PauseButton
        paused={paused}
        onToggle={() => setPaused((value) => !value)}
        what="l’animation"
      />
    </section>
  );
}

/**
 * The platform's announcements in place of the presentation (ADR-081):
 * one at a time, the next after the platform's delay. They stop while the
 * pointer or the focus is on them, by the pause button (WCAG 2.2.2), and
 * never change by themselves when less motion is asked.
 */
function Announcements({
  ads,
  rotationSeconds,
}: {
  ads: SplashAd[];
  rotationSeconds: number;
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const reducedMotion = useReducedMotion();
  const several = ads.length > 1;
  const rotating = several && !paused && !held && !reducedMotion;

  useEffect(() => {
    if (!rotating) return;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % ads.length),
      rotationSeconds * 1000,
    );
    return () => window.clearInterval(timer);
  }, [rotating, ads.length, rotationSeconds]);

  const ad = ads[index % ads.length]!;
  return (
    <section
      aria-roledescription="carrousel"
      aria-label="Annonces Nagaw"
      data-paused={paused || undefined}
      className={PANEL}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setHeld(false);
      }}
    >
      <Rings />
      <p className="absolute top-6 left-6 rounded-full bg-white/15 px-3 py-1 text-sm font-bold">
        Annonce
      </p>
      <div aria-live={rotating ? 'off' : 'polite'} className="relative w-full">
        <div
          key={ad.id}
          role="group"
          aria-roledescription="annonce"
          aria-label={several ? `${index + 1} sur ${ads.length}` : undefined}
          className="splash-in flex flex-col items-center gap-6 text-center"
        >
          {ad.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={ad.imageUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="max-h-60 w-full max-w-sm rounded-[1.75rem] bg-white object-cover"
            />
          )}
          <div className="flex flex-col gap-3">
            <p className="text-3xl leading-tight font-black tracking-tight break-words lg:text-4xl">
              {ad.title}
            </p>
            {ad.body && (
              <p className="text-lg font-bold break-words text-white/90">
                {ad.body}
              </p>
            )}
          </div>
          {ad.linkUrl && (
            <a
              href={ad.linkUrl}
              target="_blank"
              rel="noopener noreferrer sponsored"
              className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-6 text-base font-extrabold text-brand-strong transition-colors hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {ad.linkLabel || 'En savoir plus'}
              <ExternalLink aria-hidden className="size-5" strokeWidth={2.4} />
              <span className="sr-only">(nouvel onglet)</span>
            </a>
          )}
        </div>
      </div>
      {several && (
        <ul
          aria-label="Choisir une annonce"
          className="absolute inset-x-16 bottom-4 flex justify-center"
        >
          {ads.map((item, position) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setIndex(position)}
                aria-current={position === index ? 'true' : undefined}
                aria-label={`Annonce ${position + 1} : ${item.title}`}
                className="group flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-white"
              >
                <span
                  aria-hidden
                  className={`block h-2.5 rounded-full transition-all ${
                    position === index
                      ? 'w-7 bg-white'
                      : 'w-2.5 bg-white/50 group-hover:bg-white/80'
                  }`}
                />
              </button>
            </li>
          ))}
        </ul>
      )}
      <PauseButton
        paused={paused}
        onToggle={() => setPaused((value) => !value)}
        what={several ? 'le défilement des annonces' : 'l’animation'}
      />
    </section>
  );
}

/**
 * The splash on the left of the account pages, on a computer. It moves
 * gently, can be paused (WCAG 2.2.2) and stays still when the device asks
 * for less motion. With announcements of the platform (ADR-081), they take
 * the place of the presentation.
 */
export function AuthSplash({
  ads = [],
  rotationSeconds = 8,
}: {
  ads?: SplashAd[];
  rotationSeconds?: number;
}) {
  return ads.length > 0 ? (
    <Announcements ads={ads} rotationSeconds={rotationSeconds} />
  ) : (
    <Presentation />
  );
}
