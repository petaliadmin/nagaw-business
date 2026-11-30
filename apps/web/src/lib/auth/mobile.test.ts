import { describe, expect, it } from 'vitest';
import { isMobileBrowser } from './mobile';

const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

describe('isMobileBrowser', () => {
  it('recognises a phone by its name', () => {
    expect(isMobileBrowser(null, ANDROID)).toBe(true);
    expect(isMobileBrowser(null, IPHONE)).toBe(true);
  });

  it('trusts the browser’s mobile hint', () => {
    expect(isMobileBrowser('?1', WINDOWS)).toBe(true);
  });

  it('never takes a computer for a phone', () => {
    expect(isMobileBrowser('?0', WINDOWS)).toBe(false);
    expect(isMobileBrowser(null, MAC)).toBe(false);
    expect(isMobileBrowser(null, null)).toBe(false);
  });
});
