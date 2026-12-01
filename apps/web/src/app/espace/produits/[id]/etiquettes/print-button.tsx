'use client';

import { Printer } from 'lucide-react';
import { buttonClasses } from '@/components/ui/button-styles';

/**
 * The system print dialog: any printer the phone or computer knows, or
 * « Enregistrer en PDF » to print elsewhere (ADR-078).
 */
export function PrintLabelsButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={buttonClasses('primary', 'w-full sm:w-auto')}
    >
      <Printer aria-hidden className="size-5" />
      Imprimer les étiquettes
    </button>
  );
}
