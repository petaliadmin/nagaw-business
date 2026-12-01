import { describe, expect, it } from 'vitest';
import {
  canonicalBarcode,
  generateInternalBarcode,
  gtinCheckDigit,
  isInternalBarcode,
  isValidGtin,
  sameBarcode,
} from './barcodes.js';

describe('barcodes', () => {
  it('computes the check digit of real codes', () => {
    // Examples of the GS1 and Wikipedia pages: EAN-13, EAN-13, UPC-A.
    expect(gtinCheckDigit('400638133393')).toBe(1);
    expect(gtinCheckDigit('544900000099')).toBe(6);
    expect(gtinCheckDigit('03600029145')).toBe(2);
    expect(gtinCheckDigit('9638507')).toBe(4); // EAN-8
  });

  it('checks EAN-8, UPC-A, EAN-13 and refuses the rest', () => {
    expect(isValidGtin('4006381333931')).toBe(true);
    expect(isValidGtin('036000291452')).toBe(true);
    expect(isValidGtin('96385074')).toBe(true);
    expect(isValidGtin('4006381333932')).toBe(false);
    expect(isValidGtin('ABC-123')).toBe(false);
    expect(isValidGtin('12345')).toBe(false);
  });

  it('reads a UPC-A and its EAN-13 as the same box', () => {
    expect(canonicalBarcode(' 036000291452 ')).toBe('0036000291452');
    expect(sameBarcode('036000291452', '0036000291452')).toBe(true);
    expect(sameBarcode('0036000291452', '0036000291452')).toBe(true);
  });

  it('leaves other codes as typed, only trimmed', () => {
    // 12 digits whose check digit is wrong: not a UPC-A, kept as is.
    expect(canonicalBarcode('123456789013')).toBe('123456789013');
    expect(canonicalBarcode(' RIZ-25KG ')).toBe('RIZ-25KG');
    expect(sameBarcode('RIZ-25KG', 'riz-25kg')).toBe(false);
    expect(sameBarcode('', '')).toBe(false);
  });

  it('makes valid shop codes that no maker uses', () => {
    for (let i = 0; i < 200; i += 1) {
      const code = generateInternalBarcode();
      expect(code).toMatch(/^20\d{11}$/);
      expect(isValidGtin(code)).toBe(true);
      expect(isInternalBarcode(code)).toBe(true);
    }
    expect(isInternalBarcode('4006381333931')).toBe(false);
  });

  it('draws every digit evenly, skipping the bytes that would bias it', () => {
    let calls = 0;
    // First call: only bytes ≥ 250, all skipped; then 0, 1, … 9.
    const bytes = (count: number) => {
      calls += 1;
      return calls === 1
        ? new Uint8Array(count).fill(255)
        : Uint8Array.from({ length: count }, (_, i) => i);
    };
    const code = generateInternalBarcode(bytes);
    expect(code.slice(0, 12)).toBe('200123456789');
    expect(code).toBe(`200123456789${gtinCheckDigit('200123456789')}`);
  });
});
