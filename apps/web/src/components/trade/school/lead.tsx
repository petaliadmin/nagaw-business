import { pupilInitials } from '@/lib/school';

/** The initials of a child before a name. */
export function PupilLead({
  pupil,
}: {
  pupil: { firstName: string; lastName: string };
}) {
  return (
    <span
      aria-hidden
      className="flex size-[42px] shrink-0 items-center justify-center rounded-[18px] bg-trade-card text-[1rem] font-bold"
    >
      {pupilInitials(pupil)}
    </span>
  );
}
