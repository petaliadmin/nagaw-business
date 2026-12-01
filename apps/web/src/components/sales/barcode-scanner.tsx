'use client';

import { CircleCheck, ScanLine } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { buttonClasses } from '@/components/ui/button-styles';
import { isNewRead, type LastSeen } from '@/lib/sales/barcode';
import { signalScan, unlockBeep } from '@/lib/sales/beep';

/** What the caisse did with a code: told on screen and to screen readers. */
export interface ScanOutcome {
  ok: boolean;
  message: string;
  /** What to do next, offered under the message (« Ajouter ce produit »). */
  action?: { label: string; run: () => void };
}

/** How long the green frame stays after a code is taken. */
const VALIDATED_MS = 1_500;

/** The codes found on products: shop barcodes, then QR codes. */
const FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'itf',
  'qr_code',
] as const;

interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}

/**
 * The phone's own reader when it has one (Chrome on Android), otherwise
 * the same reader in WebAssembly, loaded only now and served by the app
 * itself: no outside site, and kept by the service worker for offline
 * sales (ADR-068).
 */
async function makeDetector(): Promise<Detector> {
  const Native = (
    globalThis as {
      BarcodeDetector?: {
        new (options: { formats: string[] }): Detector;
        getSupportedFormats(): Promise<string[]>;
      };
    }
  ).BarcodeDetector;
  if (Native) {
    const supported = await Native.getSupportedFormats();
    const formats = FORMATS.filter((f) => supported.includes(f));
    if (formats.length > 0) return new Native({ formats });
  }
  const { BarcodeDetector, setZXingModuleOverrides } =
    await import('barcode-detector/ponyfill');
  const wasm = new URL('zxing-wasm/reader/zxing_reader.wasm', import.meta.url)
    .href;
  setZXingModuleOverrides({
    locateFile: (path: string, prefix: string) =>
      path.endsWith('.wasm') ? wasm : prefix + path,
  });
  return new BarcodeDetector({ formats: [...FORMATS] });
}

/**
 * « Scanner » (ADR-068): the back camera reads barcodes and QR codes, and
 * each product read goes straight into the cart. The sheet stays open to
 * scan the next one; the same box held in view counts once.
 */
export function BarcodeScanner({
  open,
  onClose,
  onCode,
  title = 'Scanner un produit',
}: {
  open: boolean;
  onClose: () => void;
  onCode: (code: string) => ScanOutcome;
  title?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  // A code read and taken: the frame turns green with a check, a moment.
  const [validated, setValidated] = useState(false);
  // Each opening starts clean: no message from the last time.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setProblem(null);
      setOutcome(null);
      setValidated(false);
    }
  }
  // The latest handler, without restarting the camera at each cart change.
  const handle = useRef(onCode);
  useEffect(() => {
    handle.current = onCode;
  }, [onCode]);

  useEffect(() => {
    if (!open) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last: LastSeen | null = null;
    let shown: ReturnType<typeof setTimeout> | undefined;

    // Opened by a touch: the sound may start now (phones ask for one).
    unlockBeep();
    window.addEventListener('pointerdown', unlockBeep, { once: true });

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setProblem(
          'Ce navigateur ne donne pas accès à la caméra. Utilisez un lecteur de codes-barres ou tapez le code dans la recherche.',
        );
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch (error) {
        setProblem(
          error instanceof DOMException && error.name === 'NotAllowedError'
            ? 'La caméra est refusée. Autorisez-la dans les réglages du navigateur pour scanner.'
            : 'La caméra ne s’ouvre pas. Utilisez un lecteur de codes-barres ou tapez le code dans la recherche.',
        );
        return;
      }
      if (stopped || !video.current) return;
      video.current.srcObject = stream;
      await video.current.play().catch(() => undefined);
      let detector: Detector;
      try {
        detector = await makeDetector();
      } catch {
        setProblem(
          'La lecture des codes n’a pas pu démarrer. Vérifiez la connexion une première fois, puis réessayez.',
        );
        return;
      }
      const look = async () => {
        if (stopped || !video.current) return;
        if (video.current.readyState >= 2) {
          const found = await detector.detect(video.current).catch(() => []);
          const code = found[0]?.rawValue?.trim();
          const now = Date.now();
          if (code) {
            const fresh = isNewRead(code, last, now);
            // Seen again: still the same box, its clock starts over.
            last = { code, seenAt: now };
            if (fresh) {
              const result = handle.current(code);
              setOutcome(result);
              // Felt and heard, like a shop reader: the eyes stay on the box.
              signalScan(result.ok);
              if (result.ok) {
                setValidated(true);
                clearTimeout(shown);
                window.removeEventListener('pointerdown', unlockBeep);
                shown = setTimeout(() => setValidated(false), VALIDATED_MS);
              }
            }
          }
        }
        timer = setTimeout(look, 200);
      };
      void look();
    }

    void start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(shown);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [open]);

  return (
    <BottomSheet open={open} title={title} onClose={onClose}>
      {problem ? (
        <p
          role="alert"
          className="rounded-2xl bg-warning-soft p-4 font-bold text-warning-ink"
        >
          {problem}
        </p>
      ) : (
        <div className="relative overflow-hidden rounded-3xl bg-ink">
          {/* The picture is for the eye; what was read is said below. */}
          <video
            ref={video}
            muted
            playsInline
            aria-hidden
            className="aspect-[4/3] w-full object-cover"
          />
          <span
            aria-hidden
            data-validated={validated || undefined}
            className={`pointer-events-none absolute inset-x-10 top-1/2 flex h-24 -translate-y-1/2 items-center justify-center rounded-2xl border-4 transition-colors duration-150 ${
              validated ? 'border-sales bg-sales/15' : 'border-canvas/80'
            }`}
          >
            {validated && (
              <CircleCheck
                className="size-14 rounded-full bg-sales text-white"
                strokeWidth={2.5}
              />
            )}
          </span>
        </div>
      )}
      <p
        role="status"
        className={`flex min-h-12 items-center gap-2 rounded-2xl px-4 font-bold ${
          outcome?.ok
            ? 'bg-sales-soft text-sales-ink'
            : outcome
              ? 'bg-warning-soft text-warning-ink'
              : 'bg-canvas text-ink-muted'
        }`}
      >
        {outcome?.ok ? (
          <CircleCheck aria-hidden className="size-5 shrink-0" />
        ) : (
          <ScanLine aria-hidden className="size-5 shrink-0" />
        )}
        {outcome?.message ?? 'Visez le code-barres ou le QR code du produit.'}
      </p>
      {outcome?.action && (
        <button
          type="button"
          onClick={outcome.action.run}
          className={buttonClasses('secondary', 'w-full')}
        >
          {outcome.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={onClose}
        className={buttonClasses('primary', 'w-full')}
      >
        Terminé
      </button>
    </BottomSheet>
  );
}
