import { type PrescriptionStep } from '@nagaw/shared';
import { TradeTag } from '../parts';

const WORDS: Record<
  PrescriptionStep,
  [string, 'success' | 'warning' | 'danger' | 'neutral']
> = {
  received: ['À vérifier', 'warning'],
  verified: ['À servir', 'neutral'],
  served: ['Assurance à payer', 'warning'],
  settled: ['Réglée', 'success'],
  cancelled: ['Annulée', 'danger'],
};

export function StepTag({ step }: { step: PrescriptionStep }) {
  const [words, tone] = WORDS[step];
  return <TradeTag tone={tone}>{words}</TradeTag>;
}
