'use client';

import { canonicalBarcode } from '@nagaw/shared';
import { ScanBarcode } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { BarcodeScanner } from '@/components/sales/barcode-scanner';
import { buttonClasses } from '@/components/ui/button-styles';

/**
 * Beside « Ajouter un produit »: the camera reads the box, and the form
 * opens with its code already filled (ADR-078). A code the shop already
 * has is said by the form page, with the way to that product.
 */
export function ScanNewProductButton({
  className = buttonClasses('secondary', 'size-12 px-0'),
}: {
  className?: string;
}) {
  const router = useRouter();
  const [scanning, setScanning] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setScanning(true)}
        // A barcode names a product, never a service.
        aria-label="Ajouter un produit en scannant son code-barres"
        title="Scanner un code-barres"
        className={className}
      >
        <ScanBarcode aria-hidden className="size-6" />
      </button>
      {/* Mounted only while open: the camera and its reader load then. */}
      {scanning && (
        <BarcodeScanner
          open
          title="Scanner le code du produit"
          onClose={() => setScanning(false)}
          onCode={(raw) => {
            const code = canonicalBarcode(raw);
            router.push(
              `/espace/produits/nouveau?${new URLSearchParams({ code })}`,
            );
            return { ok: true, message: `Code ${code} lu.` };
          }}
        />
      )}
    </>
  );
}
