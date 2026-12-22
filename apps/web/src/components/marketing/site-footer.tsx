import Link from 'next/link';
import { TRADES } from '@/content/trades';
import { ESSENTIAL_GUIDES } from './essential-guides';
import { siteClass } from './site-font';
import { SiteLogo } from './site-logo';

const LINKS = [
  ['/#tarifs', 'Tarifs'],
  ['/blog', 'Guides'],
  ['/#questions', 'Questions'],
  ['/inscription', 'Créer un compte'],
  ['/connexion', 'Se connecter'],
  ['/conditions', 'Conditions d’utilisation'],
  ['/confidentialite', 'Confidentialité'],
] as const;

/**
 * Footer of the public pages: home page and guides. `belowFloatingButton`:
 * room at the bottom, so the floating WhatsApp button hides no link.
 */
export function SiteFooter({
  belowFloatingButton = false,
}: {
  belowFloatingButton?: boolean;
}) {
  return (
    <footer className={siteClass}>
      <div className="on-night bg-night text-white">
        <div
          className={`mx-auto grid w-full max-w-6xl gap-8 px-4 py-12 sm:grid-cols-2 lg:grid-cols-[1.2fr_0.8fr_1.4fr_1fr] ${belowFloatingButton ? 'pb-28' : ''}`}
        >
          <div className="flex flex-col gap-1">
            <SiteLogo />
            <p className="text-sm text-white/80">
              La gestion de boutique, simple et en français.
            </p>
          </div>
          {/* Not on a phone: the footer stays shorter than the screen. */}
          <nav aria-label="Métiers" className="hidden md:block">
            <p className="text-base font-bold text-gold">Métiers</p>
            <ul className="flex flex-col">
              {TRADES.map(({ slug, name }) => (
                <li key={slug}>
                  <Link
                    href={`/metiers/${slug}`}
                    className="inline-flex min-h-12 items-center py-1 leading-snug font-semibold text-white underline-offset-4 hover:underline"
                  >
                    {name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Guides essentiels">
            <p className="text-base font-bold text-gold">Guides essentiels</p>
            <ul className="flex flex-col">
              {ESSENTIAL_GUIDES.map(([slug, label]) => (
                <li key={slug}>
                  <Link
                    href={`/blog/${slug}`}
                    className="inline-flex min-h-12 items-center py-1 leading-snug font-semibold text-white underline-offset-4 hover:underline"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Pied de page">
            <ul className="flex flex-wrap gap-x-5 md:flex-col">
              {LINKS.map(([href, label]) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="inline-flex min-h-12 items-center py-1 leading-snug font-semibold text-white underline-offset-4 hover:underline"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </footer>
  );
}
