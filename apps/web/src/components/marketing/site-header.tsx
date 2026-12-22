import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button-link';
import { siteClass } from './site-font';
import { SiteLogo } from './site-logo';

const LINKS = [
  ['/#vision', 'Vision'],
  ['/#metiers', 'Métiers'],
  ['/#fonctions', 'Fonctions'],
  ['/#tarifs', 'Tarifs'],
  ['/blog', 'Guides'],
  ['/#questions', 'Questions'],
] as const;

/** Header of the public pages: home page, guides and legal pages. */
export function SiteHeader() {
  return (
    <header className={`${siteClass} sticky top-0 z-30`}>
      <div className="on-night bg-night text-white">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-2">
          <SiteLogo />
          <nav aria-label="Principal" className="hidden md:block">
            <ul className="flex gap-1">
              {LINKS.map(([href, label]) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="inline-flex min-h-12 items-center px-3 font-bold text-white underline-offset-4 hover:underline"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <ButtonLink
            href="/connexion"
            variant="outlineOnDark"
            className="px-4 whitespace-nowrap"
          >
            Se connecter
          </ButtonLink>
        </div>
      </div>
    </header>
  );
}
