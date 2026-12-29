import {
  formatImei,
  imeiDigits,
  isValidImei,
  type HandsetDto,
  type ImeiLookupDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { TradeNote, TradeRow, TradeTag } from '@/components/trade/parts';
import { ImeiSearch } from '@/components/trade/phones/imei-field';
import { PhoneArt } from '@/components/trade/phones/phone-art';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { longDate } from '@/lib/telephony';
import { requirePhoneShop } from '@/lib/workspace/phone-shop';

export const metadata: Metadata = { title: 'Passeports — Nagaw Business' };

/** Rows under the search: beyond, one types the number. */
const SHOWN = 30;

/** « Passeports »: someone comes back with a phone (ADR-091). */
async function Passports({ searchParams }: PageProps<'/espace/passeports'>) {
  const shop = await requirePhoneShop();
  if (!shop) return null;
  const { api } = shop;
  const raw = await searchParams;
  const typed = imeiDigits(typeof raw.imei === 'string' ? raw.imei : '');
  const imei = isValidImei(typed) ? typed : '';
  const [found, handsets] = await Promise.all([
    imei ? api<ImeiLookupDto>(`/handsets/imei/${imei}`) : null,
    api<HandsetDto[]>('/handsets?state=sold'),
  ]);
  if (found?.ok && found.data.handset)
    redirect(`/espace/telephones/${found.data.handset.id}`);
  if (!handsets.ok || (found && !found.ok))
    return (
      <Alert tone="error">
        Passeports indisponibles :{' '}
        {!handsets.ok ? handsets.message : found && !found.ok && found.message}
      </Alert>
    );
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Passeports</TradePageTitle>
      {imei && (
        <TradeNote tone="warning" icon="warn">
          L’IMEI {formatImei(imei)} n’est pas chez vous : ce téléphone n’a pas
          été vendu par votre boutique.
        </TradeNote>
      )}
      <ImeiSearch
        key={imei}
        action="/espace/passeports"
        submit="Ouvrir le passeport"
      />
      <section aria-labelledby="vendus">
        <h2 id="vendus" className="text-[1.0625rem] font-bold">
          Derniers vendus
        </h2>
        {handsets.data.length === 0 ? (
          <p className="py-[8px]">
            Vendez un premier téléphone par son IMEI : son passeport arrive ici.
          </p>
        ) : (
          <ul>
            {handsets.data.slice(0, SHOWN).map((handset) => (
              <li key={handset.id}>
                <Link
                  href={`/espace/telephones/${handset.id}`}
                  prefetch={false}
                  className="block"
                >
                  <TradeRow
                    lead={<PhoneArt width={34} />}
                    title={handset.product.name}
                    detail={
                      <>
                        {[
                          handset.sale!.customer?.name,
                          `IMEI finit par ${handset.imei.slice(-4)}`,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                        <br />
                        Vendu le {longDate(handset.sale!.soldOn)}
                      </>
                    }
                  >
                    <TradeTag tone="neutral">Voir</TradeTag>
                  </TradeRow>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function PassportsPage(props: PageProps<'/espace/passeports'>) {
  return (
    <Suspense fallback={<PageFallback />}>
      <Passports {...props} />
    </Suspense>
  );
}
