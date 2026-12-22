/** Whether a trade can be used today: in words, never by colour alone. */
export function TradeStatus({ ready }: { ready: boolean }) {
  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-base font-bold ${
        ready
          ? 'bg-sales-soft text-sales-ink'
          : 'bg-warning-soft text-warning-ink'
      }`}
    >
      {ready ? 'Disponible' : 'En préparation'}
    </span>
  );
}
