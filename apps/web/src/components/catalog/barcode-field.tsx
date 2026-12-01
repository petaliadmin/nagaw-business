'use client';

import { canonicalBarcode, generateInternalBarcode } from '@nagaw/shared';
import { ScanLine, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { FormField } from '@/components/form-field';
import { BarcodeScanner } from '@/components/sales/barcode-scanner';
import { buttonClasses } from '@/components/ui/button-styles';

/**
 * « Code-barres » of a product or of a selling unit (ADR-078): typed,
 * read with the camera (« Scanner »), or made by the shop for a product
 * sold without one (« Créer un code »), to print on its labels.
 */
export function BarcodeField({
  name = 'barcode',
  id,
  label = 'Code-barres',
  defaultValue = '',
  error,
}: {
  name?: string;
  id?: string;
  label?: string;
  defaultValue?: string;
  error?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  const [scanning, setScanning] = useState(false);
  const [made, setMade] = useState(false);
  const fieldId = id ?? name;

  return (
    <div className="flex flex-col gap-2">
      <FormField
        label={label}
        name={name}
        id={fieldId}
        inputMode="numeric"
        autoComplete="off"
        value={value}
        onChange={(event) => {
          setValue(event.currentTarget.value);
          setMade(false);
        }}
        hint={
          made
            ? 'Code créé par la boutique : imprimez ses étiquettes depuis la fiche du produit.'
            : 'Scannez le code de la boîte. Pas de code ? Créez-en un.'
        }
        error={error}
      />
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setScanning(true)}
          className={buttonClasses('secondary', 'w-full')}
        >
          <ScanLine aria-hidden className="size-5" />
          Scanner
        </button>
        <button
          type="button"
          onClick={() => {
            setValue(generateInternalBarcode());
            setMade(true);
          }}
          className={buttonClasses('secondary', 'w-full')}
        >
          <Sparkles aria-hidden className="size-5" />
          Créer un code
        </button>
      </div>
      {/* Mounted only while open: the camera and its reader load then. */}
      {scanning && (
        <BarcodeScanner
          open
          title="Scanner le code du produit"
          onClose={() => setScanning(false)}
          onCode={(code) => {
            setValue(canonicalBarcode(code));
            setMade(false);
            setScanning(false);
            return { ok: true, message: `Code ${code} lu.` };
          }}
        />
      )}
    </div>
  );
}
