import { randomUUID } from 'node:crypto';
import type { TestContext, TestUser } from './support/app.js';
import { createTestContext } from './support/app.js';

interface Route {
  method: string;
  path: string;
}

/**
 * Routes that act on no shop, each with its own guard. Every other route is
 * a shop's: it must refuse a stranger to the shop. A new route lands here
 * only on purpose.
 */
const NOT_SHOP_SCOPED: Record<string, 'public' | 'user' | 'admin'> = {
  'GET /api/v1/health': 'public',
  'GET /api/v1/health/ready': 'public',
  'GET /api/v1/me': 'user',
  'POST /api/v1/organizations': 'user',
  'POST /api/v1/invitations/preview': 'user',
  'POST /api/v1/invitations/accept': 'user',
  'GET /api/v1/stats/shops': 'user',
  // The offer grid, shown on the home page (ADR-034).
  'GET /api/v1/plans': 'public',
  // A browser receives push messages for its person, whatever the shop.
  'GET /api/v1/push/config': 'user',
  'POST /api/v1/push/subscriptions': 'user',
  'POST /api/v1/push/subscriptions/remove': 'user',
  // Vercel Cron, behind its own secret (notifications.integration-spec).
  'GET /api/v1/cron/daily': 'public',
  // Phone number and secret code (ADR-058): they open the session.
  'POST /api/v1/auth/phone/sign-in': 'public',
  'POST /api/v1/auth/phone/sign-up': 'public',
  'POST /api/v1/auth/phone/link': 'user',
  // How long a session survives away (ADR-077): a setting, no account
  // (phone-auth.integration-spec).
  'GET /api/v1/auth/session-policy': 'public',
  // The fingerprint (ADR-076): the session is opened by the key
  // (passkeys.integration-spec).
  'GET /api/v1/auth/passkeys/config': 'public',
  'POST /api/v1/auth/passkeys/sign-in/options': 'public',
  'POST /api/v1/auth/passkeys/sign-in': 'public',
  'GET /api/v1/auth/passkeys': 'user',
  'POST /api/v1/auth/passkeys/registration/options': 'user',
  'POST /api/v1/auth/passkeys/registration': 'user',
  'POST /api/v1/auth/passkeys/:id/remove': 'user',
  // Ma vitrine (ADR-075): found by its address, without a session
  // (storefront.integration-spec).
  'GET /api/v1/public/storefronts/:slug': 'public',
  'GET /api/v1/public/storefronts/:slug/logo': 'public',
  'GET /api/v1/public/storefronts/:slug/articles/:handle/photo': 'public',
  'POST /api/v1/public/storefronts/:slug/visits': 'public',
  'POST /api/v1/public/storefronts/:slug/orders': 'public',
  'GET /api/v1/public/storefronts/:slug/tracking/:token': 'public',
  // The customer's own page of an order (ADR-088): found by its token
  // (workshop.integration-spec).
  'GET /api/v1/public/orders/:token': 'public',
  // A repair followed by its customer, the passport of a phone (ADR-091):
  // found by their token (telephony.integration-spec).
  'GET /api/v1/public/repairs/:token': 'public',
  'POST /api/v1/public/repairs/:token/accept': 'public',
  'GET /api/v1/public/handsets/:token': 'public',
  // The announcements of the sign-in page (ADR-081): read before any
  // session (login-ads.integration-spec).
  'GET /api/v1/public/login-ads': 'public',
  'GET /api/v1/public/login-ads/:id/image': 'public',
};

/** API documentation: public, and not served in production (Phase 1). */
const isDocs = (route: Route) => route.path.startsWith('/api/v1/docs');
/** The answer to unknown paths (404), for every method. */
const isFallback = (route: Route) => route.path.includes('*');

/** Every route of the running application, from the Express router. */
function routesOf(ctx: TestContext): Route[] {
  const express = ctx.app.getHttpAdapter().getInstance() as {
    router: {
      stack: { route?: { path: string; methods: Record<string, boolean> } }[];
    };
  };
  return express.router.stack.flatMap((layer) =>
    layer.route
      ? Object.keys(layer.route.methods)
          .filter((m) => m !== '_all')
          .map((m) => ({ method: m.toUpperCase(), path: layer.route!.path }))
      : [],
  );
}

describe('Inventory of the API routes', () => {
  let ctx: TestContext;
  let alice: TestUser; // owner of Acme
  let bob: TestUser; // owner of Globex, a stranger to Acme
  let acmeId: string;
  let routes: Route[];

  beforeAll(async () => {
    ctx = await createTestContext();
    [alice, bob] = await Promise.all([ctx.createUser(), ctx.createUser()]);
    const createOrg = async (user: TestUser, name: string) =>
      (
        await ctx
          .http()
          .post('/api/v1/organizations')
          .set({ Authorization: `Bearer ${user.token}` })
          .send({ name })
          .expect(201)
      ).body.id as string;
    acmeId = await createOrg(alice, 'Acme Dakar');
    await createOrg(bob, 'Globex');
    routes = routesOf(ctx);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const call = (route: Route, headers: Record<string, string>) => {
    // Any id: the guards answer before the route reads it.
    const path = route.path.replace(/:[A-Za-z]+/g, randomUUID());
    const request = ctx.http()[route.method.toLowerCase() as 'get'](path);
    return request.set(headers).send({});
  };

  it('finds the routes of every module', () => {
    expect(routes.length).toBeGreaterThan(100);
    const keys = routes.map((r) => `${r.method} ${r.path}`);
    for (const known of [
      'POST /api/v1/sales',
      'POST /api/v1/sync',
      'GET /api/v1/invoices/:id/pdf',
      'GET /api/v1/accounting/journal.csv',
      'GET /api/v1/admin/overview',
    ])
      expect(keys).toContain(known);
  });

  it('closes every route but the health checks to a request without session', async () => {
    for (const route of routes) {
      const key = `${route.method} ${route.path}`;
      if (
        NOT_SHOP_SCOPED[key] === 'public' ||
        isDocs(route) ||
        isFallback(route)
      )
        continue;
      const res = await call(route, {});
      expect({ key, status: res.status }).toEqual({ key, status: 401 });
    }
  }, 60_000);

  it('refuses every route of a shop to someone who is not its member', async () => {
    for (const route of routes) {
      const key = `${route.method} ${route.path}`;
      if (
        NOT_SHOP_SCOPED[key] ||
        isDocs(route) ||
        isFallback(route) ||
        route.path.startsWith('/api/v1/admin/')
      )
        continue;
      const res = await call(route, {
        Authorization: `Bearer ${bob.token}`,
        'X-Organization-Id': acmeId,
      });
      expect({ key, status: res.status, code: res.body?.error?.code }).toEqual({
        key,
        status: 404,
        code: 'ORGANIZATION_NOT_FOUND',
      });
    }
  }, 120_000);

  it('keeps the administration to platform administrators', async () => {
    const admin = routes.filter((r) => r.path.startsWith('/api/v1/admin/'));
    expect(admin.length).toBeGreaterThan(5);
    for (const route of admin) {
      // A shop owner, even with the header of their own shop.
      const res = await call(route, {
        Authorization: `Bearer ${alice.token}`,
        'X-Organization-Id': acmeId,
      });
      expect({
        key: `${route.method} ${route.path}`,
        status: res.status,
      }).toEqual({
        key: `${route.method} ${route.path}`,
        status: 403,
      });
    }
  });

  it('lists every route without shop on purpose', () => {
    const keys = new Set(routes.map((r) => `${r.method} ${r.path}`));
    for (const key of Object.keys(NOT_SHOP_SCOPED)) expect(keys).toContain(key);
  });
});
