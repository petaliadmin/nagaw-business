/** « Partage assurance »: the patient sees at once what they pay. */
export function ShareBar({
  insurance,
  patient,
  percent,
}: {
  /** Amounts already written: « 14 400 F ». */
  insurance: string;
  patient: string;
  percent: number;
}) {
  return (
    <dl
      aria-label="Qui paie quoi"
      className="flex min-h-[65px] gap-[4px] overflow-hidden rounded-[18px]"
    >
      {percent > 0 && (
        <div
          // A small share keeps room for its words.
          style={{ flexGrow: Math.max(percent, 35) }}
          className="flex basis-0 flex-col-reverse justify-end bg-trade px-[13px] py-[10px] text-white"
        >
          <dt className="text-[0.9375rem]">Assurance, {percent} %</dt>
          <dd className="text-[1.25rem] leading-[1.2] font-bold tabular-nums">
            {insurance}
          </dd>
        </div>
      )}
      <div
        style={{ flexGrow: Math.max(100 - percent, 35) }}
        className="flex basis-0 flex-col-reverse justify-end bg-trade-card px-[13px] py-[10px]"
      >
        <dt className="text-[0.9375rem]">Patient</dt>
        <dd className="text-[1.25rem] leading-[1.2] font-bold tabular-nums">
          {patient}
        </dd>
      </div>
    </dl>
  );
}
