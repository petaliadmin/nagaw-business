import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button-styles';
import { TradeNote } from '../parts';

/** Nothing to order yet: the card comes first. */
export function EmptyCard({ canEdit }: { canEdit: boolean }) {
  return (
    <>
      <TradeNote tone="neutral" icon="book">
        {canEdit
          ? 'Votre carte est vide : mettez vos plats et vos boissons, avec leur prix.'
          : 'La carte est vide : le propriétaire ou un gérant doit y mettre les plats.'}
      </TradeNote>
      {canEdit && (
        <Link
          href="/espace/carte"
          className={buttonClasses('secondary', 'self-start')}
        >
          Faire la carte
        </Link>
      )}
    </>
  );
}
