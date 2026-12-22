import { Banknote } from 'lucide-react';
import type { ReactNode } from 'react';
import { OperatorLogo } from '@/components/sales/operator-logo';
import { Pattern } from './patterns';
import { NagawMark } from './site-logo';

/** The ways to pay that the checkout takes (ADR-063). */
const WAYS: { label: string; icon: ReactNode }[] = [
  {
    label: 'Espèces',
    icon: <Banknote aria-hidden className="size-10 text-sales-ink" />,
  },
  {
    label: 'Wave',
    icon: <OperatorLogo provider="wave" className="size-11" />,
  },
  {
    label: 'Orange Money',
    icon: <OperatorLogo provider="orange_money" className="size-11" />,
  },
];

export function PaymentCard() {
  return (
    <div className="relative isolate mx-auto flex w-full max-w-md flex-col gap-6 overflow-hidden rounded-[2.5rem] bg-gold p-6 text-night sm:p-9">
      <Pattern
        name="mark"
        scale={0.45}
        className="inset-0 -z-10 size-full opacity-[0.07]"
      />
      <h3 className="text-4xl font-black tracking-tight sm:text-5xl">
        Encaissez en
      </h3>
      <ul className="grid grid-cols-3 gap-3">
        {WAYS.map(({ label, icon }) => (
          <li
            key={label}
            className="flex flex-col items-center gap-2 text-center leading-tight font-bold"
          >
            <span className="site-hexagon flex w-full items-center justify-center bg-white">
              {icon}
            </span>
            {label}
          </li>
        ))}
      </ul>
      <p className="text-lg leading-snug font-semibold">
        Mixx by Yas, carte et crédit aussi. Chaque solde est compté à part.
      </p>
      <p className="flex items-center gap-3 border-t-2 border-night pt-5 text-3xl font-black tracking-tight">
        avec
        <span className="inline-flex items-center gap-2">
          <NagawMark className="h-7 w-auto" />
          Nagaw
        </span>
      </p>
    </div>
  );
}
