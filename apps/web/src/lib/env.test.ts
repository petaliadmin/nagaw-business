import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { apiTarget } = await import('./env');

beforeEach(() => {
  vi.stubEnv('API_URL', 'https://essai.example');
  vi.stubEnv('API_PROTECTION_BYPASS', 'secret-essai');
});
afterEach(() => vi.unstubAllEnvs());

it('sends everything to the API of the site by default', () => {
  vi.stubEnv('PHONE_AUTH_API_URL', '');
  expect(apiTarget('/auth/phone/sign-in')).toEqual({
    baseUrl: 'https://essai.example',
    protectionBypass: 'secret-essai',
  });
});

it('leaves only the phone sign-in to the other API, without our secret', () => {
  vi.stubEnv('PHONE_AUTH_API_URL', 'https://prod.example');
  for (const path of ['sign-in', 'sign-up', 'link'])
    expect(apiTarget(`/auth/phone/${path}`)).toEqual({
      baseUrl: 'https://prod.example',
      protectionBypass: undefined,
    });
  for (const path of ['/me', '/sales', '/auth/passkeys', '/auth/phonebook'])
    expect(apiTarget(path).baseUrl).toBe('https://essai.example');
});
