import { formatAmount, type PlanDto } from '@nagaw/shared';
import { Check } from 'lucide-react';
import { connection } from 'next/server';
import { JsonLd } from '@/components/json-ld';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button-link';
import { apiPublic } from '@/lib/api/server';
import { siteUrl } from '@/lib/env';
import { PLAN_LIMITS, planCount } from '@/lib/plans';
import { appId } from '@/lib/structured-data';

/** Who each offer suits, by its key; an unknown offer simply has none. */
const PLAN_PITCH: Record<string, string> = {
  free: 'Pour essayer avec vos premiers produits.',
  essential: 'Pour une petite boutique et son équipe.',
  pro: 'Pour une boutique qui grandit, sans limite de produits.',
};

/**
 * The offer grid, read from the API at request time: prices and limits are
 * set in the database (ADR-029, ADR-033, ADR-034), never written in the page.
 */
export async function Pricing() {
  await connection();
  const plans = await apiPublic<PlanDto[]>('/plans');
  if (!plans.ok)
    console.error('Tarifs indisponibles', plans.status, plans.code);
  if (!plans.ok || plans.data.length === 0)
    return (
      <Alert>
        Les tarifs ne peuvent pas être affichés pour le moment. Chaque boutique
        commence avec l’offre gratuite.
      </Alert>
    );
  const base = siteUrl();
  return (
    <>
      {/* The live grid as offers of the app (merged by its @id). */}
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          '@id': appId(base),
          offers: plans.data.map((plan) => ({
            '@type': 'Offer',
            name: plan.name,
            price: plan.monthlyPrice,
            priceCurrency: plan.currency,
            url: `${base}/#tarifs`,
          })),
        }}
      />
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {plans.data.map((plan) => {
          const free = plan.monthlyPrice === 0;
          return (
            <li
              key={plan.key}
              className={`flex flex-col gap-4 rounded-3xl border bg-canvas p-6 ${
                free ? 'border-2 border-gold' : 'border-line'
              }`}
            >
              <div className="flex flex-col gap-1">
                <h3 className="text-2xl font-black">{plan.name}</h3>
                {PLAN_PITCH[plan.key] && (
                  <p className="text-sm text-ink-muted">
                    {PLAN_PITCH[plan.key]}
                  </p>
                )}
              </div>
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-4xl font-black tabular-nums">
                  {formatAmount(plan.monthlyPrice, plan.currency)}
                </span>
                <span className="text-lg text-ink-muted">par mois</span>
              </p>
              <ul className="flex flex-1 flex-col gap-2">
                {PLAN_LIMITS.map((limit) => (
                  <li key={limit.key} className="flex items-start gap-2">
                    <Check
                      aria-hidden
                      className="mt-0.5 size-5 shrink-0 text-sales-ink"
                    />
                    <span>
                      {planCount(plan.limits[limit.key], limit.unit)}
                      {limit.detail &&
                        plan.limits[limit.key] !== null &&
                        ` ${limit.detail}`}
                    </span>
                  </li>
                ))}
              </ul>
              <ButtonLink
                href="/inscription"
                className="px-4 text-center"
                variant={free ? 'gold' : 'primary'}
              >
                {free ? 'Créer ma boutique gratuitement' : 'Créer ma boutique'}
              </ButtonLink>
            </li>
          );
        })}
      </ul>
    </>
  );
}
