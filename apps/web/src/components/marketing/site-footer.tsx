import Link from 'next/link';
import { Logo } from '@/components/ui/logo';

const LINKS = [
  ['/#tarifs', 'Tarifs'],
  ['/blog', 'Guides'],
  ['/#questions', 'Questions'],
  ['/inscription', 'Créer un compte'],
  ['/connexion', 'Se connecter'],
  ['/conditions', 'Conditions d’utilisation'],
  ['/confidentialite', 'Confidentialité'],
] as const;

// The pillar guides, linked from every public page: in December 2026 Search
// Console listed them as "discovered, not indexed", for lack of internal links
// pointing at them. Each slug is checked by site-footer.test.ts.
export const ESSENTIAL_GUIDES = [
  ['logiciel-gestion-boutique', 'Choisir un logiciel de gestion de boutique'],
  ['application-caisse-telephone', 'Une application de caisse sur téléphone'],
  ['gestion-de-stock-boutique', 'Gérer le stock de sa boutique'],
  ['vendre-sans-internet', 'Vendre sans internet'],
  ['credit-clients-boutique', 'Suivre le crédit des clients'],
  ['vendre-sur-whatsapp', 'Vendre sur WhatsApp'],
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
    <footer className="border-t border-line bg-canvas">
      <div
        className={`mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-8 md:flex-row md:items-center md:justify-between ${belowFloatingButton ? 'pb-24' : ''}`}
      >
        <div className="flex flex-col gap-1">
          <Logo href="/" />
          <p className="text-sm text-ink-muted">
            La gestion de boutique, simple et en français.
          </p>
        </div>
        <nav aria-label="Guides essentiels">
          <p className="text-sm font-bold">Guides essentiels</p>
          <ul className="flex flex-col">
            {ESSENTIAL_GUIDES.map(([slug, label]) => (
              <li key={slug}>
                <Link
                  href={`/blog/${slug}`}
                  className="inline-flex min-h-12 items-center font-semibold text-brand-ink underline underline-offset-4"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Pied de page">
          <ul className="flex flex-wrap gap-x-4">
            {LINKS.map(([href, label]) => (
              <li key={href}>
                <Link
                  href={href}
                  className="inline-flex min-h-12 items-center font-semibold text-brand-ink underline underline-offset-4"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
