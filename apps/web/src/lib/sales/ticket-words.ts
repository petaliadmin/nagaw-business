import {
  describeSaleLine,
  perUnit,
  UNITS,
  type SaleDto,
  type SaleLineDto,
} from '@nagaw/shared';
import { PROVIDER_LABELS } from './labels';

/** « Payé en espèces, 1 400 F rendus. », in one sentence. */
export function paidSentence(
  sale: Pick<SaleDto, 'payments' | 'changeGiven' | 'customer'>,
  money: (value: number) => string,
): string {
  const [first] = sale.payments;
  if (!first || sale.payments.length > 1) return 'Payé avec plusieurs moyens.';
  if (first.method === 'credit')
    return sale.customer
      ? `À crédit : ${sale.customer.name} doit ${money(first.amount)}.`
      : `À crédit : ${money(first.amount)} à recevoir.`;
  if (first.method === 'card') return 'Payé par carte.';
  if (first.method === 'mobile_money')
    return first.provider && first.provider !== 'other'
      ? `Payé avec ${PROVIDER_LABELS[first.provider]}.`
      : 'Payé par Mobile money.';
  return sale.changeGiven
    ? `Payé en espèces, ${money(sale.changeGiven)} rendus.`
    : 'Payé en espèces.';
}

/**
 * « 2 × Riz 5 kg », « 3 000 F le sac » for pieces; what is weighed, cut or
 * sold in another unit keeps the words of the paper ticket.
 */
export function lineWords(
  line: SaleLineDto,
  money: (value: number) => string,
): { title: string; detail: string | null } {
  if (
    line.unitLabel ||
    line.priceBasis === 'stock' ||
    UNITS[line.unit].decimals ||
    line.lineTotal !== line.listTotal
  )
    return { title: line.label, detail: describeSaleLine(line, money) };
  return {
    title: `${line.quantity} × ${line.label}`,
    detail:
      line.quantity > 1
        ? `${money(line.unitPrice)} ${perUnit(line.unit)}`
        : null,
  };
}
