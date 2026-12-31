import type { BrowserContext } from '@playwright/test';

const BACKEND = 'http://localhost:3110';

export type FakeUser = 'awa' | 'moussa' | 'binta' | 'broken';

/** Signs the browser context in as a fake user with a real signed JWT. */
export async function signInAs(
  context: BrowserContext,
  user: FakeUser,
  baseURL: string,
) {
  const response = await fetch(`${BACKEND}/__test/session?user=${user}`);
  const cookie = (await response.json()) as { name: string; value: string };
  await context.addCookies([{ ...cookie, url: baseURL }]);
}

export async function resetBackend() {
  await fetch(`${BACKEND}/__test/reset`);
}

/** Gives the shop, its products and customers very long names. */
export async function useLongNames() {
  await fetch(`${BACKEND}/__test/long-names`);
}

/** Adds sales of today of nearly ten billion to Awa's shop. */
export async function addLargeSale(count = 1) {
  await fetch(`${BACKEND}/__test/large-sale?count=${count}`);
}

/** Turns Awa's shop into the workshop of the mock-ups (ADR-087). */
export async function openCouture() {
  await fetch(`${BACKEND}/__test/couture`);
}

/** Turns Awa's shop into the salon of the mock-ups (ADR-089). */
export async function openBeaute(context: BrowserContext, baseURL: string) {
  await fetch(`${BACKEND}/__test/beaute`);
  // The first shop is the first by name: this one is no longer.
  await context.addCookies([
    {
      name: 'nagaw_org',
      value: '11111111-1111-4111-8111-111111111111',
      url: baseURL,
    },
  ]);
}

/** Turns Awa's shop into the hardware shop of the mock-ups (ADR-090). */
export async function openHardware() {
  await fetch(`${BACKEND}/__test/quincaillerie`);
}

/** Turns Awa's shop into the phone shop of the mock-ups (ADR-091). */
export async function openPhones() {
  await fetch(`${BACKEND}/__test/telephonie`);
}

/** Turns Awa's shop into the restaurant of the mock-ups (ADR-092). */
export async function openRestaurant() {
  await fetch(`${BACKEND}/__test/restaurant`);
}

/** Turns Awa's shop into the pharmacy of the mock-ups (ADR-094). */
export async function openPharmacy() {
  await fetch(`${BACKEND}/__test/pharmacie`);
}

/** Turns Awa's shop into the school of the mock-ups (ADR-093). */
export async function openSchool() {
  await fetch(`${BACKEND}/__test/ecole`);
}

/** Turns Awa's shop into the general shop of the mock-ups (ADR-085). */
export async function openCommerce() {
  await fetch(`${BACKEND}/__test/commerce`);
}
