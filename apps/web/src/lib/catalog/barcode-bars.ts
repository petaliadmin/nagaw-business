import { isValidGtin } from '@nagaw/shared';

/**
 * Bars of a label (ADR-078): one character per module, `1` black and `0`
 * white, drawn by `BarcodeSvg`. A valid EAN-13 is drawn as EAN-13, which
 * every reader and every shop knows; any other code of the shop (letters,
 * dashes) as Code 128, which writes them all.
 */
export interface Bars {
  format: 'ean_13' | 'code_128';
  modules: string;
  /** Text printed under the bars. */
  text: string;
}

// EAN-13: the right-hand digits (R); the left-hand ones are their negative
// (L) or their mirror (G), chosen by the first digit.
const EAN_RIGHT = [
  '1110010',
  '1100110',
  '1101100',
  '1000010',
  '1011100',
  '1001110',
  '1010000',
  '1000100',
  '1001000',
  '1110100',
];
const EAN_PARITY = [
  'LLLLLL',
  'LLGLGG',
  'LLGGLG',
  'LLGGGL',
  'LGLLGG',
  'LGGLLG',
  'LGGGLG',
  'LGLGLG',
  'LGLGGL',
  'LGGLGL',
];
const negative = (bits: string) =>
  bits.replace(/[01]/g, (bit) => (bit === '1' ? '0' : '1'));
const mirror = (bits: string) => bits.split('').reverse().join('');

function ean13(code: string): string {
  const digits = code.split('').map(Number);
  const parity = EAN_PARITY[digits[0]!]!;
  let left = '';
  for (let i = 1; i <= 6; i += 1) {
    const right = EAN_RIGHT[digits[i]!]!;
    left += parity[i - 1] === 'L' ? negative(right) : mirror(right);
  }
  const rightHalf = digits
    .slice(7)
    .map((d) => EAN_RIGHT[d]!)
    .join('');
  return `101${left}01010${rightHalf}101`;
}

// Code 128: the 106 symbols, by value (ISO/IEC 15417).
// prettier-ignore
const CODE_128 = [
  '11011001100', '11001101100', '11001100110', '10010011000', '10010001100', '10001001100',
  '10011001000', '10011000100', '10001100100', '11001001000', '11001000100', '11000100100',
  '10110011100', '10011011100', '10011001110', '10111001100', '10011101100', '10011100110',
  '11001110010', '11001011100', '11001001110', '11011100100', '11001110100', '11101101110',
  '11101001100', '11100101100', '11100100110', '11101100100', '11100110100', '11100110010',
  '11011011000', '11011000110', '11000110110', '10100011000', '10001011000', '10001000110',
  '10110001000', '10001101000', '10001100010', '11010001000', '11000101000', '11000100010',
  '10110111000', '10110001110', '10001101110', '10111011000', '10111000110', '10001110110',
  '11101110110', '11010001110', '11000101110', '11011101000', '11011100010', '11011101110',
  '11101011000', '11101000110', '11100010110', '11101101000', '11101100010', '11100011010',
  '11101111010', '11001000010', '11110001010', '10100110000', '10100001100', '10010110000',
  '10010000110', '10000101100', '10000100110', '10110010000', '10110000100', '10011010000',
  '10011000010', '10000110100', '10000110010', '11000010010', '11001010000', '11110111010',
  '11000010100', '10001111010', '10100111100', '10010111100', '10010011110', '10111100100',
  '10011110100', '10011110010', '11110100100', '11110010100', '11110010010', '11011011110',
  '11011110110', '11110110110', '10101111000', '10100011110', '10001011110', '10111101000',
  '10111100010', '11110101000', '11110100010', '10111011110', '10111101110', '11101011110',
  '11110101110', '11010000100', '11010010000', '11010011100',
];
const CODE_128_START_B = 104;
const CODE_128_STOP = '1100011101011';

/** Code 128, set B: every printable ASCII character. */
function code128(code: string): string {
  const values = [...code].map((char) => {
    const value = char.charCodeAt(0) - 32;
    if (value < 0 || value > 94)
      throw new Error(
        `Caractère impossible à imprimer en code-barres : ${char}`,
      );
    return value;
  });
  const checksum =
    values.reduce(
      (sum, value, index) => sum + value * (index + 1),
      CODE_128_START_B,
    ) % 103;
  return [CODE_128_START_B, ...values, checksum]
    .map((value) => CODE_128[value]!)
    .join('')
    .concat(CODE_128_STOP);
}

/** The bars of a product's code, or of one of its units. */
export function barsOf(code: string): Bars {
  const text = code.trim();
  if (text.length === 13 && isValidGtin(text))
    return { format: 'ean_13', modules: ean13(text), text };
  return { format: 'code_128', modules: code128(text), text };
}
