import {
  PRESCRIPTION_STEP_LABELS,
  PRESCRIPTION_STEPS,
  roleHasPermission,
  type InsurerDto,
  type PrescriptionDto,
  type ProductDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requirePharmacy } from '@/lib/workspace/pharmacy';
import { notFound } from 'next/navigation';
import { verifyPrescription } from '../actions';
import { TradeNote, TradeRow, TradeTag } from '@/components/trade/parts';
import {
  CancelForm,
  InsuranceForm,
  PrescriptionForm,
  PrescriptionPhotos,
  ServeForm,
} from '@/components/trade/pharmacy/prescription-forms';
import { ShareBar } from '@/components/trade/pharmacy/share-bar';
import { GoldTouch } from '@/components/trade/restaurant/meal-forms';
import { shopMoney } from '@/components/trade/shop-money';
import { StepArrows } from '@/components/trade/step-arrows';
import { TradeIcon } from '@/components/trade/trade-icon';
import { FoldCard } from '@/components/ui/fold-card';
import {
  formatCalendarDate,
  formatContact,
  formatDate,
  todayIn,
} from '@/lib/format';
import { boxes } from '@/lib/pharmacy';

export const metadata: Metadata = { title: 'Ordonnance — Nagaw Business' };

/** One prescription (ADR-094): the pharmacist, then the money. */
async function Prescription({ params }: PageProps<'/espace/ordonnances/[id]'>) {
  const shop = await requirePharmacy();
  if (!shop) return null;
  const { organization, api } = shop;
  const { role } = organization;
  if (!roleHasPermission(role, 'sales.create'))
    return <Alert>Votre rôle ne permet pas de voir les ordonnances.</Alert>;
  const { id } = await params;
  const found = await api<PrescriptionDto>(
    `/pharmacy/prescriptions/${encodeURIComponent(id)}`,
  );
  if (!found.ok && found.status === 404) notFound();
  if (!found.ok)
    return (
      <Alert tone="error">Ordonnance indisponible : {found.message}</Alert>
    );
  const { data } = found;
  const open = data.step === 'received' || data.step === 'verified';
  const [products, insurers] = open
    ? await Promise.all([
        api<ProductDto[]>('/products'),
        api<InsurerDto[]>('/pharmacy/insurers'),
      ])
    : [null, null];
  const money = shopMoney(organization);
  const written = [
    data.prescriber,
    data.prescribedOn && formatCalendarDate(data.prescribedOn),
  ]
    .filter(Boolean)
    .join(', ');
  const count = data.lines.length;
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>{`Ordonnance de ${data.patient.name}`}</TradePageTitle>
      {data.step === 'cancelled' ? (
        <TradeNote tone="danger" icon="cross">
          Cette ordonnance est annulée.
        </TradeNote>
      ) : (
        <StepArrows
          organizationId={organization.id}
          orderId={data.id}
          label="Étapes de l’ordonnance"
          steps={PRESCRIPTION_STEPS.map((value) => ({
            value,
            label: PRESCRIPTION_STEP_LABELS[value],
          }))}
          current={data.step}
          action={null}
        />
      )}
      {data.step === 'received' && (
        <TradeNote tone="warning" icon="warn">
          Le pharmacien doit vérifier avant de servir.
        </TradeNote>
      )}
      {data.verified && data.step !== 'cancelled' && (
        <TradeNote tone="success" icon="shield">
          Vérifiée par {formatContact(data.verified.by)}, le{' '}
          {formatDate(data.verified.at, organization.timezone)}.
        </TradeNote>
      )}
      {data.photos.length > 0
        ? data.photos.map((photo, index) => (
            <a
              key={photo.id}
              href={`/espace/ordonnances/${data.id}/photos/${photo.id}`}
              target="_blank"
              rel="noopener"
            >
              <TradeRow
                lead={
                  <span className="flex h-[54px] w-[44px] shrink-0 items-center justify-center rounded-[12px] bg-trade-tile text-trade-link">
                    <TradeIcon name="doc" />
                  </span>
                }
                title={
                  data.photos.length > 1
                    ? `Photo ${index + 1} de l’ordonnance`
                    : 'Photo de l’ordonnance'
                }
                detail={written || undefined}
              >
                <span className="text-trade-link">Ouvrir</span>
              </TradeRow>
            </a>
          ))
        : written && <p className="text-[1.0625rem]">{written}</p>}
      <section aria-labelledby="medicaments">
        <h2 id="medicaments" className="text-[1.0625rem] font-bold">
          {count} {count > 1 ? 'médicaments' : 'médicament'}
        </h2>
        <ul>
          {data.lines.map((line) => (
            <li key={line.productId}>
              <TradeRow
                title={line.label}
                detail={
                  <>
                    {line.quantity !== 1 &&
                      `${boxes(line.quantity, line.unit)} à ${money(line.unitPrice)}. `}
                    {open &&
                      (line.stockQuantity === null ||
                      (!line.missing && !line.low)
                        ? 'En stock'
                        : line.stockQuantity <= 0
                          ? 'Il n’y en a plus'
                          : `Reste ${boxes(line.stockQuantity, line.unit)}`)}
                  </>
                }
              >
                <span className="flex flex-col items-end gap-[3px]">
                  {money(line.lineTotal)}
                  {open && line.missing ? (
                    <TradeTag tone="danger">Pas assez</TradeTag>
                  ) : (
                    open &&
                    line.low && <TradeTag tone="warning">Stock bas</TradeTag>
                  )}
                </span>
              </TradeRow>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="partage" className="flex flex-col gap-[8px]">
        <div className="flex items-baseline justify-between gap-[12px]">
          <h2 id="partage" className="text-[1.0625rem] font-bold">
            Qui paie quoi
          </h2>
          <span className="text-ink-muted">Total {money(data.total)}</span>
        </div>
        <ShareBar
          insurance={money(data.insurance)}
          patient={money(data.patientShare)}
          percent={data.coveragePercent}
        />
        {data.insurer && (
          <p className="text-ink-muted">
            {data.insurer.name}
            {data.policyNumber && `, assuré ${data.policyNumber}`}
          </p>
        )}
      </section>
      {data.saleId && (
        <Link href={`/espace/ventes/${data.saleId}`} prefetch={false}>
          <TradeRow
            title="Reçu"
            detail={
              data.step === 'served'
                ? 'Le patient a payé, l’assurance pas encore'
                : 'Tout est payé'
            }
          >
            <span className="text-trade-link">Voir</span>
          </TradeRow>
        </Link>
      )}
      {products && !products.ok && (
        <Alert tone="error">Stock indisponible : {products.message}</Alert>
      )}
      {insurers && !insurers.ok && (
        <Alert tone="error">
          Assurances indisponibles : {insurers.message}
        </Alert>
      )}
      {insurers?.ok && (
        <FoldCard title="Partage avec l’assurance">
          <InsuranceForm
            key={`${data.insurer?.id} ${data.coveragePercent}`}
            organizationId={organization.id}
            prescription={data}
            insurers={insurers.data}
          />
        </FoldCard>
      )}
      {open && (
        <FoldCard title="Photos">
          <PrescriptionPhotos
            organizationId={organization.id}
            prescription={data}
            canEdit
          />
        </FoldCard>
      )}
      {products?.ok && (
        <FoldCard title="Corriger l’ordonnance">
          <div className="flex flex-col gap-[14px]">
            {data.verified && <p>Le pharmacien devra la vérifier à nouveau.</p>}
            <PrescriptionForm
              key={data.version}
              organizationId={organization.id}
              currency={organization.defaultCurrency}
              medicines={products.data.map(
                ({ id: productId, name, salePrice }) => ({
                  id: productId,
                  name,
                  price: salePrice,
                }),
              )}
              patients={[]}
              today={todayIn(organization.timezone)}
              prescription={data}
            />
            <CancelForm
              organizationId={organization.id}
              prescriptionId={data.id}
            />
          </div>
        </FoldCard>
      )}
      {data.step === 'received' && data.canVerify && (
        <GoldTouch
          action={verifyPrescription}
          organizationId={organization.id}
          fields={{
            prescriptionId: data.id,
            version: String(data.version),
          }}
          icon="shield"
          label="Valider comme pharmacien"
        />
      )}
      {data.step === 'verified' && (
        <ServeForm
          // Another share or another price: another payment.
          key={`${data.total} ${data.patientShare}`}
          organizationId={organization.id}
          prescription={data}
          currency={organization.defaultCurrency}
        />
      )}
    </div>
  );
}

export default function PrescriptionPage(
  props: PageProps<'/espace/ordonnances/[id]'>,
) {
  return (
    <Suspense fallback={<PageFallback variant="detail" />}>
      <Prescription {...props} />
    </Suspense>
  );
}
