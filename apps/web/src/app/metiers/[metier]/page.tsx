import { Check, Clock } from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { JsonLd } from '@/components/json-ld';
import {
  HexagonPhoto,
  PhotoCredit,
} from '@/components/marketing/hexagon-photo';
import { PhonePreview } from '@/components/marketing/phone-preview';
import { siteClass } from '@/components/marketing/site-font';
import { SiteFooter } from '@/components/marketing/site-footer';
import { SiteHeader } from '@/components/marketing/site-header';
import { SiteTitle } from '@/components/marketing/site-title';
import { TradeHexagon } from '@/components/marketing/trade-hexagon';
import { TradeStatus } from '@/components/marketing/trade-status';
import { ButtonLink } from '@/components/ui/button-link';
import { getTrade, previewOf, sceneOf, TRADES } from '@/content/trades';
import { siteUrl } from '@/lib/env';
import { CONTACT_WHATSAPP_LINK } from '@/lib/legal';
import { breadcrumb, graph, organization } from '@/lib/structured-data';

export function generateStaticParams() {
  return TRADES.map(({ slug }) => ({ metier: slug }));
}

export async function generateMetadata({
  params,
}: PageProps<'/metiers/[metier]'>): Promise<Metadata> {
  const trade = getTrade((await params).metier);
  if (!trade) return {};
  const path = `/metiers/${trade.slug}`;
  const title = `${trade.seoTitle} | Nagaw Business`;
  const description = trade.ready
    ? trade.summary
    : `En préparation : ${trade.summary.charAt(0).toLowerCase()}${trade.summary.slice(1)}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { url: path, title, description },
    twitter: { title, description },
  };
}

function ListOf({
  title,
  items,
  done,
}: {
  title: string;
  items: string[];
  done: boolean;
}) {
  const Icon = done ? Check : Clock;
  return (
    <div className="flex flex-col gap-5">
      <h2 className="text-3xl font-black tracking-tight">{title}</h2>
      <ul className="flex flex-col gap-4">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-3 text-lg">
            <Icon
              aria-hidden
              className={`mt-1 size-6 shrink-0 ${done ? 'text-sales-ink' : 'text-warning-ink'}`}
            />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A trade: what it already gets, and a day of it as an example. */
export default async function TradePage({
  params,
}: PageProps<'/metiers/[metier]'>) {
  const trade = getTrade((await params).metier);
  if (!trade) notFound();
  const base = siteUrl();

  return (
    <div className={`${siteClass} flex flex-1 flex-col`}>
      <JsonLd
        data={graph(
          organization(base),
          breadcrumb(base, [
            ['Accueil', '/'],
            [trade.name, `/metiers/${trade.slug}`],
          ]),
        )}
      />
      <SiteHeader />
      <main className="flex flex-1 flex-col">
        <section className="on-night bg-night text-white">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-12 md:grid-cols-2 md:py-20">
            <div className="flex flex-col items-start gap-6">
              <p className="flex items-center gap-3 text-2xl font-black">
                <TradeHexagon trade={trade.key} className="w-14" />
                {trade.name}
                <TradeStatus ready={trade.ready} />
              </p>
              <SiteTitle
                as="h1"
                tone="night"
                first={trade.title[0]}
                second={trade.title[1]}
              />
              <p className="max-w-xl text-xl text-white/85">{trade.summary}</p>
              {trade.ready ? (
                <ButtonLink
                  href="/inscription"
                  variant="gold"
                  className="min-h-14 text-lg"
                >
                  Créer ma boutique gratuitement
                </ButtonLink>
              ) : (
                <ButtonLink
                  href={CONTACT_WHATSAPP_LINK}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="gold"
                  className="min-h-14 text-lg"
                >
                  Nous écrire sur WhatsApp
                  <span className="sr-only"> (nouvelle fenêtre)</span>
                </ButtonLink>
              )}
            </div>
            <Image
              src={sceneOf(trade)}
              alt={trade.sceneAlt}
              width={800}
              height={600}
              unoptimized
              priority
              className="h-auto w-full rounded-[2.5rem]"
            />
          </div>
        </section>

        <section
          aria-labelledby="example-title"
          className="mx-auto flex w-full max-w-6xl flex-col gap-8 py-16 md:px-4 md:py-24"
        >
          <div className="flex max-w-3xl flex-col gap-4 px-4 md:px-0">
            <SiteTitle
              id="example-title"
              first="Une journée"
              second="en exemple"
            />
            <p className="text-xl">
              <strong>{trade.example.shop}.</strong> {trade.example.teaser}
            </p>
            <p className="text-base text-ink-muted">
              Aperçu de l’application. Les noms et les montants sont des
              exemples.
            </p>
          </div>
          {/* On a phone the screens slide sideways, the next one in sight. */}
          <ol
            tabIndex={0}
            aria-label="Les écrans, étape par étape"
            className="flex snap-x scroll-px-4 gap-5 overflow-x-auto px-4 pb-4 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0"
          >
            {trade.example.steps.map((step, index) => (
              <li
                key={step.title}
                className="flex w-[17rem] shrink-0 snap-start flex-col gap-4 lg:w-auto"
              >
                <PhonePreview
                  src={previewOf(trade, index + 1)}
                  alt={step.alt}
                  sizes="272px"
                />
                <div className="flex gap-3">
                  <span
                    aria-hidden
                    className="site-hexagon flex w-10 shrink-0 items-center justify-center self-start bg-gold text-lg font-black text-night"
                  >
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="text-xl leading-tight font-black">
                      {step.title}
                    </h3>
                    <p className="mt-1 text-base text-ink-muted">{step.text}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="bg-surface">
          <div className="mx-auto grid w-full max-w-6xl gap-12 px-4 py-16 md:grid-cols-2 md:py-24 lg:grid-cols-[1fr_1.1fr_1.1fr] lg:items-start">
            <figure className="flex flex-col items-center gap-2 md:col-span-2 lg:col-span-1">
              <HexagonPhoto photo={trade.photo} className="w-full max-w-xs" />
              <figcaption>
                <PhotoCredit photo={trade.photo} />
              </figcaption>
            </figure>
            {trade.ready ? (
              <ListOf title="Dès aujourd’hui" items={trade.today} done />
            ) : (
              <div className="flex flex-col gap-5">
                <h2 className="text-3xl font-black tracking-tight">
                  Pas encore ouvert
                </h2>
                <p className="max-w-md text-lg">
                  Les outils pour {trade.place} sont en préparation. Dites-nous
                  comment vous travaillez : c’est avec vous que nous les
                  construisons.
                </p>
              </div>
            )}
            {trade.next.length > 0 && (
              <ListOf title="En préparation" items={trade.next} done={false} />
            )}
          </div>
        </section>

        <nav
          aria-labelledby="others-title"
          className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-16 md:py-24"
        >
          <h2 id="others-title" className="text-3xl font-black tracking-tight">
            Voir un autre métier
          </h2>
          <ul className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
            {TRADES.filter((other) => other !== trade).map((other) => (
              <li key={other.slug}>
                <Link
                  href={`/metiers/${other.slug}`}
                  className="flex min-h-14 items-center gap-3 text-lg font-bold underline-offset-4 hover:underline"
                >
                  <TradeHexagon trade={other.key} className="w-12" />
                  {other.name}
                </Link>
              </li>
            ))}
          </ul>
          <ButtonLink href="/" variant="secondary" className="self-start">
            Retour à l’accueil
          </ButtonLink>
        </nav>
      </main>
      <SiteFooter />
    </div>
  );
}
