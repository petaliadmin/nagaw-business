// ---------------------------------------------------------------------------
// Barcodes (ADR-078)
// ---------------------------------------------------------------------------

/**
 * Prefix of the codes the shop makes for its own products. GS1 keeps the
 * EAN-13 codes starting with 2 for use inside a shop: no maker's product
 * ever carries one, so a code made here never names a real product.
 */
export const INTERNAL_BARCODE_PREFIX = '20';

const DIGITS = /^\d+$/;

/**
 * Check digit of a GTIN (EAN-8, UPC-A, EAN-13, GTIN-14) from its other
 * digits: weights 3 and 1 alternate from the right.
 */
export function gtinCheckDigit(body: string): number {
  if (!DIGITS.test(body)) throw new Error('Un code GTIN n’a que des chiffres');
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) {
    const digit = Number(body[body.length - 1 - i]);
    sum += i % 2 === 0 ? digit * 3 : digit;
  }
  return (10 - (sum % 10)) % 10;
}

/** An EAN-8, UPC-A, EAN-13 or GTIN-14 whose last digit checks out. */
export function isValidGtin(code: string): boolean {
  if (!DIGITS.test(code) || ![8, 12, 13, 14].includes(code.length))
    return false;
  return gtinCheckDigit(code.slice(0, -1)) === Number(code.at(-1));
}

/**
 * The form a code is compared in. A reader may give the same box as UPC-A
 * (12 digits) or as EAN-13 (the same digits after a 0): both become the
 * EAN-13. Any other code is only trimmed.
 */
export function canonicalBarcode(raw: string): string {
  const code = raw.trim();
  if (code.length === 12 && isValidGtin(code)) return `0${code}`;
  return code;
}

/** Whether two codes name the same box (see canonicalBarcode). */
export function sameBarcode(a: string, b: string): boolean {
  const left = canonicalBarcode(a);
  return left !== '' && left === canonicalBarcode(b);
}

/** A code made by the shop for a product without its own (see the prefix). */
export function isInternalBarcode(code: string): boolean {
  return (
    code.length === 13 &&
    code.startsWith(INTERNAL_BARCODE_PREFIX) &&
    isValidGtin(code)
  );
}

/** Random bytes; the browser's and Node's `crypto` by default. */
export type RandomBytes = (count: number) => Uint8Array;

const cryptoBytes: RandomBytes = (count) =>
  globalThis.crypto.getRandomValues(new Uint8Array(count));

/**
 * A new EAN-13 for a product sold without a code: the prefix, ten random
 * digits and the check digit. It says nothing of the product, so a new
 * name or price never makes a printed label wrong. Ten random digits give
 * ten billion codes: two products of one shop practically never draw the
 * same, and the database refuses it if they do (`BARCODE_TAKEN`).
 */
export function generateInternalBarcode(
  randomBytes: RandomBytes = cryptoBytes,
): string {
  const body = INTERNAL_BARCODE_PREFIX.split('');
  while (body.length < 12) {
    for (const byte of randomBytes(12)) {
      // 250 = 25 × 10: below it, every digit is equally likely.
      if (byte < 250 && body.length < 12) body.push(String(byte % 10));
    }
  }
  const digits = body.join('');
  return `${digits}${gtinCheckDigit(digits)}`;
}
