import { roleHasPermission, type FamilySummaryDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { TradeNote, TradeRow } from '@/components/trade/parts';
import { WriteButton } from '@/components/trade/school/write-button';
import { shopMoney } from '@/components/trade/shop-money';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { todayIn } from '@/lib/format';
import { whatsappLink } from '@/lib/sales/ticket';
import { FAMILIES_SHOWN, reminderMessage, shortDay } from '@/lib/school';
import { requireSchool } from '@/lib/workspace/school';

export const metadata: Metadata = { title: 'Messages — Nagaw Business' };

/** « Messages » (ADR-093): a reminder ready for each family that is late. */
async function Messages() {
  const shop = await requireSchool();
  if (!shop) return null;
  const { organization, api } = shop;
  const { role } = organization;
  if (!roleHasPermission(role, 'customers.read'))
    return <Alert>Votre rôle ne permet pas de voir les familles.</Alert>;
  const families = await api<FamilySummaryDto[]>('/school/families');
  if (!families.ok)
    return (
      <Alert tone="error">Messages indisponibles : {families.message}</Alert>
    );
  const money = shopMoney(organization);
  const today = todayIn(organization.timezone);
  const canWrite = roleHasPermission(role, 'customers.manage');
  const late = families.data
    .filter((family) => family.state === 'late')
    // Those reminded today go to the end: nobody is written to twice.
    .sort(
      (a, b) => Number(a.remindedOn === today) - Number(b.remindedOn === today),
    );
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Messages</TradePageTitle>
      {late.length === 0 ? (
        <TradeNote tone="success" icon="ok">
          Personne à rappeler : aucune famille n’est en retard.
        </TradeNote>
      ) : (
        <>
          <p>
            Le message est prêt : touchez l’avion, WhatsApp s’ouvre, et c’est
            vous qui envoyez.
          </p>
          <ul aria-label="À rappeler">
            {late.slice(0, FAMILIES_SHOWN).map((family) => (
              <li
                key={family.customerId}
                className="flex items-center gap-[8px]"
              >
                <Link
                  href={`/espace/familles/${family.customerId}`}
                  prefetch={false}
                  className="flex min-w-0 flex-1"
                >
                  <TradeRow
                    title={family.name}
                    detail={
                      family.remindedOn === today
                        ? 'Rappelée aujourd’hui'
                        : family.remindedOn
                          ? `Rappelée le ${shortDay(family.remindedOn)}`
                          : family.parent.name
                    }
                  >
                    {money(family.late)}
                  </TradeRow>
                </Link>
                {canWrite && (
                  <WriteButton
                    name={family.parent.name}
                    href={
                      family.parent.phone
                        ? whatsappLink(
                            reminderMessage(family, organization.name, money),
                            family.parent.phone,
                            organization.phoneCountryCode,
                          )
                        : null
                    }
                    remind={{
                      organizationId: organization.id,
                      customerId: family.customerId,
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
          {late.length > FAMILIES_SHOWN && (
            <p className="text-ink-muted">
              Les {FAMILIES_SHOWN} premières sur {late.length} : les autres
              viennent quand celles-ci sont rappelées.
            </p>
          )}
        </>
      )}
    </div>
  );
}

export default function MessagesPage() {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Messages />
    </Suspense>
  );
}
