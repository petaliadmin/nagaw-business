import { type DeliveryBoardDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { DeliveryBoard } from '@/components/trade/hardware/delivery-bits';
import { TradePageTitle } from '@/components/trade/page-title';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { apiAsUser } from '@/lib/api/server';
import { todayIn } from '@/lib/format';
import { requireReadyWorkspace } from '@/lib/workspace/load';

export const metadata: Metadata = { title: 'Livraisons — Nagaw Business' };

async function Deliveries() {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  // The tool of one trade: elsewhere there is nothing here.
  if (organization.trade !== 'quincaillerie') redirect('/espace');
  const board = await apiAsUser<DeliveryBoardDto>(accessToken, {
    path: '/deliveries',
    organizationId: organization.id,
  });
  if (!board.ok)
    return (
      <Alert tone="error">Livraisons indisponibles : {board.message}</Alert>
    );
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[18px]">
      <TradePageTitle>Livraisons</TradePageTitle>
      <DeliveryBoard
        board={board.data}
        today={todayIn(organization.timezone)}
      />
    </div>
  );
}

export default function DeliveriesPage() {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Deliveries />
    </Suspense>
  );
}
