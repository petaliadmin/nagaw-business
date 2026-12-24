import { DEFAULT_DURATION, minutesOf, type OrderDto } from '@nagaw/shared';
import { apiAsUser } from '@/lib/api/server';
import { orderPerson } from '@/lib/orders';
import { loadWorkspace } from '@/lib/workspace/load';

/** One hour taken in the day, for the form of an appointment (ADR-089). */
export interface TakenSlot {
  orderId: string;
  staffId: string | null;
  start: number;
  minutes: number;
  name: string;
}

/** What is taken on a day; the API still has the last word. */
export async function GET(request: Request) {
  const workspace = await loadWorkspace();
  if (workspace.status !== 'ready') return new Response(null, { status: 404 });
  const day = new URL(request.url).searchParams.get('jour') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day))
    return new Response(null, { status: 400 });
  const orders = await apiAsUser<OrderDto[]>(workspace.accessToken, {
    path: `/orders?state=all&from=${day}&to=${day}`,
    organizationId: workspace.organization.id,
  });
  if (!orders.ok)
    return new Response(null, { status: orders.status === 403 ? 403 : 502 });
  const taken: TakenSlot[] = orders.data.flatMap((order) =>
    order.dueTime && order.salonStep !== null
      ? [
          {
            orderId: order.id,
            staffId: order.staff?.id ?? null,
            start: minutesOf(order.dueTime),
            minutes: order.durationMinutes ?? DEFAULT_DURATION,
            name: orderPerson(order).name,
          },
        ]
      : [],
  );
  return Response.json(taken, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
