import { describe, expect, it } from 'vitest';
import { barsOf } from './barcode-bars';

// Expected bars computed with python-barcode 0.15 (an independent encoder).
describe('barsOf (ADR-078)', () => {
  it('draws a valid EAN-13 as EAN-13: 95 modules', () => {
    const bars = barsOf('4006381333931');
    expect(bars.format).toBe('ean_13');
    expect(bars.modules).toHaveLength(95);
    expect(bars.modules).toBe(
      '10100011010100111010111101111010001001011001101010100001010000101000010111010010000101100110101',
    );
  });

  it('draws a shop code (prefix 20) as EAN-13', () => {
    expect(barsOf('2001234567893').modules).toBe(
      '10100011010001101011001100110110111101001110101010100111010100001000100100100011101001000010101',
    );
  });

  it('draws codes with letters, and wrong EAN-13, as Code 128', () => {
    expect(barsOf('SAVON-01')).toEqual({
      format: 'code_128',
      text: 'SAVON-01',
      modules:
        '110100100001101110100010100011000111010110001000111011010111000110100110111001001110110010011100110111101010001100011101011',
    });
    expect(barsOf(' riz-25kg ').modules).toBe(
      '110100100001001001111010000110100110111101101001101110011001110010110111001001100001001010011010000100110010001100011101011',
    );
    expect(barsOf('4006381333932').format).toBe('code_128');
  });

  it('refuses what a label cannot carry', () => {
    expect(() => barsOf('é')).toThrow();
  });
});
