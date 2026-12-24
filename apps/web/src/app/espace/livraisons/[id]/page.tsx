import {
  roleHasPermission,
  type DeliveryDetailDto,
  type OrderDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { OrderPhotos } from '@/components/trade/couture/order-photos';
import { LoadBar } from '@/components/trade/hardware/delivery-bits';
import {
  CompleteForm,
  LoadForm,
  PlainAction,
  SheetAction,
} from '@/components/trade/hardware/delivery-forms';
import { SignatureView } from '@/components/trade/hardware/signature';
import {
  HexInitials,
  TICKET_TILE,
  TradeNote,
  TradeRow,
} from '@/components/trade/parts';
import { Alert } from '@/components/ui/alert';
import { FoldCard } from '@/components/ui/fold-card';
import { PageFallback } from '@/components/ui/page-fallback';
import { apiAsUser } from '@/lib/api/server';
import { formatDateTime, todayIn } from '@/lib/format';
import { quantityText } from '@/lib/hardware';
import { whatsappLink } from '@/lib/sales/ticket';
import { fittingWords } from '@/lib/workshop';
import { requireReadyWorkspace } from '@/lib/workspace/load';

export const metadata: Metadata = { title: 'Livraison — Nagaw Business' };

/** « Livraison 1 sur 2 » (ADR-090): the truck, then who received it. */
async function Delivery({ params }: PageProps<'/espace/livraisons/[id]'>) {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  if (organization.trade !== 'quincaillerie') redirect('/espace');
  const { id } = await params;
  const api = <T,>(path: string) =>
    apiAsUser<T>(accessToken, { path, organizationId: organization.id });
  const result = await api<DeliveryDetailDto>(
    `/deliveries/${encodeURIComponent(id)}`,
  );
  if (!result.ok && result.status === 404) notFound();
  if (!result.ok)
    return (
      <Alert tone="error">Livraison indisponible : {result.message}</Alert>
    );
  const delivery = result.data;
  const { order: target } = delivery;
  const order = await api<OrderDto>(`/orders/${target.id}`);
  const today = todayIn(organization.timezone);
  const { role } = organization;
  const open =
    order.ok && !['delivered', 'cancelled'].includes(order.data.status);
  const canManage = roleHasPermission(role, 'orders.manage') && open;
  const planned = delivery.status === 'planned';
  const name = target.customer?.name || target.number;
  const phone = target.deliveryPhone || target.customer?.phone || '';
  const here = new Map(delivery.lines.map((line) => [line.key, line.quantity]));
  const place = [target.deliveryAddress, target.deliveryLandmark]
    .filter(Boolean)
    .join(', ');
  // Those before this one, and this one: the truck fills the order.
  const rows = delivery.progress.map((row) => {
    const loaded = here.get(row.key) ?? 0;
    const after = planned
      ? Math.round((row.delivered + loaded) * 1000) / 1000
      : row.delivered;
    return { ...row, loaded, after };
  });
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <h1 className="metier-title text-[1.5rem] md:text-[2.25rem]">
        Livraison {delivery.number}
        {delivery.count > 1 && ` sur ${delivery.count}`}
      </h1>
      {delivery.status === 'cancelled' && (
        <TradeNote tone="danger" icon="cross">
          Livraison annulée : rien n’est sorti du stock.
        </TradeNote>
      )}
      {delivery.deliveredAt && delivery.status === 'delivered' && (
        <TradeNote tone="success" icon="ok">
          Livré le {formatDateTime(delivery.deliveredAt, organization.timezone)}
          {delivery.receiverName && `, reçu par ${delivery.receiverName}`}.
        </TradeNote>
      )}
      <Link href={`/espace/commandes/${target.id}`} className="block">
        <TradeRow
          lead={<HexInitials name={name} owes={false} />}
          title={`Chantier de ${name}`}
          detail={
            [place, target.subject].filter(Boolean).join('. ') ||
            'Retrait au magasin'
          }
        >
          <span className="underline">{target.number}</span>
        </TradeRow>
      </Link>
      {planned && (
        <p className="font-semibold">
          Prévue {fittingWords({ on: delivery.plannedOn, time: null }, today)}
          {delivery.note && `. ${delivery.note}`}
        </p>
      )}
      {phone && (
        <div className="grid grid-cols-2 gap-[8px]">
          <a href={`tel:${phone.replace(/\s/g, '')}`} className={TICKET_TILE}>
            <b className="metier-title text-[1.25rem]">Appeler</b>{' '}
            <span className="text-[0.875rem] font-semibold">{phone}</span>
          </a>
          <a
            href={whatsappLink(
              `Bonjour ${name}, ici ${organization.name}. Votre livraison (${delivery.lines
                .map((line) => `${quantityText(line.quantity)} ${line.label}`)
                .join(', ')}) est ${
                planned
                  ? `prévue ${fittingWords({ on: delivery.plannedOn, time: null }, today)}`
                  : 'faite'
              }.`,
              phone,
              organization.phoneCountryCode,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className={TICKET_TILE}
          >
            <b className="metier-title text-[1.25rem]">Prévenir</b>{' '}
            <span className="text-[0.875rem] font-semibold">WhatsApp</span>
          </a>
        </div>
      )}
      <section aria-labelledby="camion">
        <h2 id="camion" className="text-[1.0625rem] font-bold">
          {planned ? 'Chargé dans le camion' : 'Ce qui est livré'}
        </h2>
        {rows.map((row) => {
          const left = Math.round((row.ordered - row.after) * 1000) / 1000;
          return (
            <LoadBar
              key={row.key}
              label={row.label}
              unit={row.unit}
              loaded={row.after}
              ordered={row.ordered}
            >
              {left <= 0
                ? 'Complet'
                : row.loaded === 0 && planned
                  ? `Pas dans ce camion, reste ${quantityText(left)}`
                  : `Reste ${quantityText(left)}`}
            </LoadBar>
          );
        })}
      </section>
      {delivery.signature && (
        <section
          aria-labelledby="signature"
          className="flex flex-col gap-[8px]"
        >
          <h2 id="signature" className="text-[1.0625rem] font-bold">
            Signature
          </h2>
          <SignatureView
            strokes={delivery.signature}
            name={delivery.receiverName}
          />
        </section>
      )}
      {planned && (
        <TradeNote tone="neutral" icon="box">
          Le stock baisse seulement de ce qui est livré.
        </TradeNote>
      )}
      {order.ok && (
        <FoldCard
          title={`Photos du chantier (${order.data.photos?.length ?? 0})`}
        >
          <OrderPhotos
            organizationId={organization.id}
            order={order.data}
            canEdit={canManage}
            hint="Le matériel posé, l’entrée du chantier : une preuve si l’on en parle plus tard."
          />
        </FoldCard>
      )}
      {canManage && planned && (
        <>
          <FoldCard title="Changer le chargement ou le jour">
            <LoadForm
              key={JSON.stringify([delivery.lines, delivery.plannedOn])}
              organizationId={organization.id}
              orderId={target.id}
              delivery={delivery}
              today={today}
              firstDay={delivery.plannedOn}
              rows={rows
                .map((row) => ({
                  ...row,
                  most: Math.round((row.left + row.loaded) * 1000) / 1000,
                }))
                .filter((row) => row.most > 0)}
            />
          </FoldCard>
          <FoldCard title="Annuler cette livraison">
            <PlainAction
              kind="cancel"
              organizationId={organization.id}
              targetId={delivery.id}
              label="Annuler la livraison"
            />
          </FoldCard>
          <SheetAction label="Marquer « Livré »" icon="ok">
            <CompleteForm
              organizationId={organization.id}
              deliveryId={delivery.id}
              receiver={target.customer?.name ?? ''}
            />
          </SheetAction>
        </>
      )}
      {canManage &&
        delivery.status === 'delivered' &&
        roleHasPermission(role, 'orders.cancel') && (
          <FoldCard title="La marchandise est revenue">
            <p className="mb-3">
              Tout ce que cette livraison a sorti revient dans le stock.
            </p>
            <PlainAction
              kind="cancel"
              organizationId={organization.id}
              targetId={delivery.id}
              label="Reprendre la livraison"
            />
          </FoldCard>
        )}
    </div>
  );
}

export default function DeliveryPage(
  props: PageProps<'/espace/livraisons/[id]'>,
) {
  return (
    <Suspense fallback={<PageFallback variant="detail" />}>
      <Delivery {...props} />
    </Suspense>
  );
}
