import { loyaltyCard } from '@nagaw/shared';

const STAR =
  'M20 2c2 12 6 16 18 18-12 2-16 6-18 18-2-12-6-16-18-18 12-2 16-6 18-18z';

/** « Carte de fidélité »: one star per visit, the last one is rewarded. */
export function LoyaltyCard({
  shopName,
  customerName,
  visits,
  every,
  reward,
}: {
  shopName: string;
  customerName: string;
  visits: number;
  every: number;
  reward: string;
}) {
  const { stars, rewarded, left } = loyaltyCard(visits, every);
  return (
    <div className="flex h-full flex-col gap-[10px]">
      <div className="on-night flex-1 rounded-[22px] bg-trade p-[18px] text-white">
        <b className="metier-title block text-[1.5625rem] break-words">
          {shopName}
        </b>
        <span>Carte de {customerName}</span>
        <div
          role="img"
          aria-label={`${stars} étoile${stars > 1 ? 's' : ''} sur ${every}`}
          className="mt-[16px] grid grid-cols-5 justify-items-center gap-y-[8px]"
        >
          {Array.from({ length: every }, (_, index) => (
            <svg key={index} width="46" height="46" viewBox="0 0 40 40">
              <path
                d={STAR}
                fill={index < stars ? 'var(--gold)' : 'rgb(255 255 255 / 0.28)'}
              />
            </svg>
          ))}
        </div>
      </div>
      <p
        className={`rounded-[18px] px-[16px] py-[13px] text-[1.0625rem] leading-[1.3] font-bold ${
          rewarded ? 'bg-sales-soft text-sales-ink' : 'bg-surface'
        }`}
      >
        {rewarded
          ? `Carte pleine${reward ? ` : ${reward}` : ''}`
          : `Encore ${left} visite${left > 1 ? 's' : ''}${reward ? `, puis ${reward.charAt(0).toLowerCase()}${reward.slice(1)}` : ''}`}
      </p>
    </div>
  );
}
