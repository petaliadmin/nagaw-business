import { SiteTitle } from './site-title';
import { PaymentCard } from './payment-card';

/** How customers pay: the words of the checkout (ADR-063). */
export function PaymentBand() {
  return (
    <section aria-labelledby="pay-title" className="bg-surface">
      <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 py-16 md:grid-cols-2 md:py-28">
        <div className="flex flex-col gap-6">
          <SiteTitle
            id="pay-title"
            first="Vos clients paient"
            second="comme ils veulent"
          />
          <p className="max-w-lg text-xl text-ink-muted">
            Vous notez le moyen de paiement à chaque vente. Le soir, vous
            comparez avec ce que vous avez vraiment : le tiroir d’un côté, Wave
            et Orange Money de l’autre.
          </p>
        </div>
        <PaymentCard />
      </div>
    </section>
  );
}
