import { ArrowRight, Check, ChevronDown } from 'lucide-react';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ArticleCard } from '@/components/blog/article-card';
import { JsonLd } from '@/components/json-ld';
import { CreditBand } from '@/components/marketing/credit-band';
import { Gestures } from '@/components/marketing/gestures';
import { Hero } from '@/components/marketing/hero';
import { HowItWorks } from '@/components/marketing/how-it-works';
import { Pattern } from '@/components/marketing/patterns';
import { PaymentBand } from '@/components/marketing/payment-band';
import { Pricing } from '@/components/marketing/pricing';
import { siteClass } from '@/components/marketing/site-font';
import { SiteFooter } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { SiteTitle } from '@/components/marketing/site-title';
import { Trades } from '@/components/marketing/trades';
import { Vision } from '@/components/marketing/vision';
import { WhatsAppButton } from '@/components/marketing/whatsapp-button';
import { ButtonLink } from '@/components/ui/button-link';
import { getArticle } from '@/lib/blog/articles';
import { siteUrl } from '@/lib/env';
import { SITE_SUMMARY } from '@/lib/seo';
import {
  faqPage,
  graph,
  organization,
  softwareApplication,
  website,
} from '@/lib/structured-data';

// The main search phrase first: the brand alone ranks for nothing, and
// "nagaw" is shared with unrelated sites (Search Console, December 2026).
const TITLE =
  'Nagaw Business : logiciel de caisse et gestion de boutique au Sénégal';
const DESCRIPTION =
  'Sachez qui vous doit, relancez sur WhatsApp et voyez ce que vous gagnez vraiment, depuis votre téléphone : caisse, stock, Wave et Orange Money, factures. Gratuit pour commencer.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: [
    'logiciel de gestion de boutique',
    'application de caisse',
    'logiciel de caisse gratuit',
    'crédit clients',
    'gestion de stock',
    'logiciel couture',
    'logiciel salon de beauté',
    'Wave',
    'Orange Money',
    'SYSCOHADA',
    'Sénégal',
  ],
  alternates: { canonical: '/' },
  openGraph: { url: '/', title: TITLE, description: DESCRIPTION },
  twitter: { title: TITLE, description: DESCRIPTION },
};

// Copy rule: every promise of this page is a delivered feature
// (IMPLEMENTATION_STATUS.md). What is not is named « En préparation ». No
// testimonial, no user count and no price is written here: there is none
// yet, and prices are in base. Selling without internet is suspended
// (ADR-057): the page does not promise it.

/** What every offer includes: only the limits change (ADR-029). */
const INCLUDED = [
  'Caisse, tickets et reçus sur WhatsApp',
  'Stock, clients et crédit',
  'Factures et devis en PDF',
  'Caisses, dépenses et clôture',
  'Statistiques et comptabilité SYSCOHADA',
  'Historique des actions',
];

const FAQ: { question: string; answer: string }[] = [
  { question: 'Qu’est-ce que Nagaw Business\u00a0?', answer: SITE_SUMMARY },
  {
    question: 'Les écrans des métiers sont-ils déjà dans l’application\u00a0?',
    answer:
      'Oui. Créez votre boutique, puis choisissez votre métier dans Paramètres, « Mon application ». Les noms et les montants montrés ici sont des exemples.',
  },
  {
    question: 'Faut-il internet pour vendre\u00a0?',
    answer:
      'Oui, pour le moment. Une connexion mobile suffit : une vente envoie très peu de données. Si le réseau coupe, attendez son retour pour enregistrer la vente.',
  },
  {
    question: 'Mon métier n’est pas dans la liste. Que faire\u00a0?',
    answer:
      'La caisse, le stock, les clients, les factures et l’argent servent à toutes les boutiques : vous pouvez commencer tout de suite. Écrivez-nous sur WhatsApp pour nous dire comment vous travaillez.',
  },
  {
    question: 'Faut-il installer une application\u00a0?',
    answer:
      'Non. Nagaw Business s’ouvre dans le navigateur du téléphone ou de l’ordinateur. Vous pouvez l’ajouter à l’écran d’accueil : il s’ouvre alors comme une application.',
  },
  {
    question: 'Combien ça coûte, et comment payer\u00a0?',
    answer:
      'L’offre gratuite permet de commencer sans payer et sans carte bancaire. Une offre payante se demande depuis l’application, qui vous indique le montant, le numéro Wave et la référence à donner. L’offre change dès que le paiement est reçu.',
  },
  {
    question: 'Mes vendeurs peuvent-ils l’utiliser\u00a0?',
    answer:
      'Oui. Créez pour chacun un lien d’invitation et envoyez-le, par WhatsApp par exemple. Un vendeur encaisse et voit ses ventes. L’argent, les chiffres et les factures restent réservés au propriétaire et aux gérants, et tout est noté dans l’historique.',
  },
  {
    question: 'Puis-je imprimer un ticket\u00a0?',
    answer:
      'Oui, au format des petites imprimantes de caisse (58 mm), par l’imprimante branchée au téléphone ou à l’ordinateur. Vous pouvez aussi envoyer le ticket sur WhatsApp.',
  },
  {
    question: 'Et ma comptabilité\u00a0?',
    answer:
      'Les recettes et les dépenses sont classées selon le SYSCOHADA. Votre comptable exporte le journal et l’état de fin d’année en tableur.',
  },
  {
    question: 'J’ai plusieurs boutiques.',
    answer:
      'Créez-les toutes avec le même compte. Chacune a ses produits, son équipe et son offre, et vous comparez leurs chiffres.',
  },
];

/** Guides shown on the home page, for readers and for internal links. */
const GUIDES = [
  'logiciel-gestion-boutique',
  'credit-clients-boutique',
  'cloture-de-caisse',
].flatMap((slug) => getArticle(slug) ?? []);

export default function Home() {
  const base = siteUrl();
  return (
    <div className={`${siteClass} flex flex-1 flex-col`}>
      <JsonLd
        data={graph(
          organization(base),
          website(base),
          softwareApplication(base),
          faqPage(FAQ),
        )}
      />
      <SiteHeader />

      <main className="flex flex-1 flex-col">
        <Hero />
        <Gestures />
        <Vision />
        <Trades />
        <HowItWorks />
        <PaymentBand />
        <CreditBand />

        <section
          id="tarifs"
          aria-labelledby="pricing-title"
          className="scroll-mt-16 bg-surface"
        >
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-16 md:py-24">
            <div className="flex max-w-3xl flex-col gap-4">
              <SiteTitle
                id="pricing-title"
                first="Commencez"
                second="gratuitement"
              />
              <p className="text-xl text-ink-muted">
                Par boutique et par mois. Toutes les offres donnent accès à
                toute l’application : seules les limites changent.
              </p>
            </div>
            <Suspense
              fallback={
                <p role="status" className="text-ink-muted">
                  Chargement des tarifs…
                </p>
              }
            >
              <Pricing />
            </Suspense>
            <div className="flex flex-col gap-3">
              <h3 className="text-xl font-black">
                Inclus dans toutes les offres
              </h3>
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {INCLUDED.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Check
                      aria-hidden
                      className="mt-0.5 size-5 shrink-0 text-sales-ink"
                    />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <p className="max-w-3xl text-base text-ink-muted">
              Chaque boutique commence avec l’offre gratuite, sans carte
              bancaire. Vous changez d’offre depuis Paramètres, Abonnement : le
              paiement en ligne n’est pas encore ouvert, l’équipe Nagaw vous
              contacte pour le règlement.
            </p>
          </div>
        </section>

        <section
          id="questions"
          aria-labelledby="faq-title"
          className="mx-auto grid w-full max-w-6xl scroll-mt-16 gap-8 px-4 py-16 md:grid-cols-[1fr_1.6fr] md:py-24"
        >
          <div>
            <SiteTitle id="faq-title" first="Vos" second="questions" />
          </div>
          <ul className="flex flex-col border-t-2 border-ink">
            {FAQ.map(({ question, answer }) => (
              <li key={question} className="border-b border-line">
                <details className="group">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 py-4 text-lg font-bold [&::-webkit-details-marker]:hidden">
                    <span className="flex-1">{question}</span>
                    <ChevronDown
                      aria-hidden
                      className="size-6 shrink-0 text-ink-muted transition-transform group-open:rotate-180 motion-reduce:transition-none"
                    />
                  </summary>
                  <p className="pb-5 text-base text-ink-muted">{answer}</p>
                </details>
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="guides-title"
          className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pb-16 md:pb-24"
        >
          <h2
            id="guides-title"
            className="text-3xl font-black tracking-tight md:text-4xl"
          >
            Des conseils pour mieux gérer votre boutique
          </h2>
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {GUIDES.map((article) => (
              <li key={article.slug}>
                <ArticleCard article={article} />
              </li>
            ))}
          </ul>
          <ButtonLink href="/blog" variant="secondary" className="self-start">
            Voir tous les guides
            <ArrowRight aria-hidden className="size-5" />
          </ButtonLink>
        </section>

        <section className="relative isolate overflow-hidden bg-gold text-night">
          <Pattern
            name="mark"
            fade="left"
            className="inset-y-0 right-0 -z-10 h-full w-1/2 opacity-10"
          />
          <div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-6 px-4 py-16 md:py-24">
            <h2 className="site-title max-w-3xl">
              Votre boutique mérite mieux qu’un cahier
            </h2>
            <p className="max-w-xl text-xl">
              Créez-la en deux minutes et faites votre première vente
              aujourd’hui.
            </p>
            <ButtonLink href="/inscription" className="min-h-14 text-lg">
              Créer ma boutique gratuitement
            </ButtonLink>
          </div>
        </section>
      </main>

      <SiteFooter belowFloatingButton />
      <WhatsAppButton />
    </div>
  );
}
