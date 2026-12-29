'use client';

import { formatImei, imeiDigits, isValidImei } from '@nagaw/shared';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { CONTROL } from '@/components/form-field';
import { TRADE_ACTION } from '../parts';
import { TradeIcon } from '../trade-icon';

// Loaded when the camera opens: the page stays light.
const BarcodeScanner = dynamic(
  () =>
    import('@/components/sales/barcode-scanner').then(
      (mod) => mod.BarcodeScanner,
    ),
  { ssr: false },
);

/** An IMEI read on the box by the camera, or typed; checked at once. */
export function ImeiField({
  label = 'IMEI',
  name = 'imei',
  value,
  onChange,
  onRead,
  error,
}: {
  label?: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  /** A right number just read by the camera. */
  onRead?: (imei: string) => void;
  error?: string;
}) {
  const field = useRef<HTMLInputElement>(null);
  // Typed while the page was loading: nobody listened yet.
  const catchUp = useEffectEvent(() => {
    const typed = field.current?.value ?? '';
    if (typed !== value) onChange(typed);
  });
  useEffect(() => catchUp(), []);
  const id = useId();
  const [scanning, setScanning] = useState(false);
  const digits = imeiDigits(value);
  const wrong =
    /^\d{15}$/.test(digits) && !isValidImei(digits)
      ? 'Ce numéro n’est pas un IMEI : vérifiez les chiffres.'
      : (error ?? '');
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <p id={`${id}-aide`} className="text-ink-muted">
        15 chiffres, sur la boîte ou en tapant *#06#.
      </p>
      <div className="flex gap-[8px]">
        <input
          ref={field}
          id={id}
          name={name}
          inputMode="numeric"
          autoComplete="off"
          maxLength={40}
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
          aria-invalid={wrong ? true : undefined}
          aria-describedby={`${id}-aide ${id}-erreur`}
          className={`${CONTROL} min-w-0 tabular-nums`}
        />
        <button
          type="button"
          onClick={() => setScanning(true)}
          className="flex min-h-12 shrink-0 items-center gap-[8px] rounded-2xl border-2 border-ink px-[14px] font-bold"
        >
          <TradeIcon name="scan" />
          Scanner
        </button>
      </div>
      <p
        id={`${id}-erreur`}
        role="status"
        className="font-medium text-danger-ink empty:hidden"
      >
        {wrong}
      </p>
      {scanning && (
        <BarcodeScanner
          open
          title="Scanner l’IMEI"
          onClose={() => setScanning(false)}
          onCode={(code) => {
            const read = imeiDigits(code);
            if (!isValidImei(read))
              return {
                ok: false,
                message:
                  'Ce n’est pas un IMEI. Visez le code sous le mot « IMEI ».',
              };
            onChange(formatImei(read));
            onRead?.(read);
            return { ok: true, message: `IMEI ${formatImei(read)}` };
          }}
        />
      )}
    </div>
  );
}

/** « Quel téléphone ? »: its number leads to the right page. */
export function ImeiSearch({
  action,
  initial = '',
  submit,
}: {
  /** The page that answers `?imei=`. */
  action: string;
  initial?: string;
  submit: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [problem, setProblem] = useState('');
  const open = (typed: string) => {
    const imei = imeiDigits(typed);
    if (!isValidImei(imei)) {
      setProblem('Tapez les 15 chiffres de l’IMEI.');
      return;
    }
    router.push(`${action}?imei=${imei}`);
  };
  return (
    <form
      // Sent before the page is ready, the browser opens the same address.
      action={action}
      method="get"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        // What is on screen: typed while the page loaded, it is not in the
        // state yet.
        open(String(new FormData(event.currentTarget).get('imei') ?? ''));
      }}
      className="flex flex-col gap-[14px]"
    >
      <ImeiField
        value={value}
        onChange={(next) => {
          setValue(next);
          setProblem('');
        }}
        onRead={open}
        error={problem}
      />
      <button type="submit" className={TRADE_ACTION}>
        <TradeIcon name="search" stroke={2.6} />
        {submit}
      </button>
    </form>
  );
}
