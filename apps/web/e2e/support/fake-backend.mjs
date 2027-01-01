// Test double for the two external boundaries of the web app: Supabase Auth
// (JWKS + logout) and the Nagaw API. Tokens are real ES256 JWTs signed with a
// key generated at startup, so the web app verifies them exactly as in
// production. Started by Playwright; never used outside end-to-end tests.
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  SignJWT,
  exportJWK,
  generateKeyPair,
  jwtVerify,
  createLocalJWKSet,
} from 'jose';
import {
  handleCatalog,
  seedServices,
  seedHardware,
  seedPhoneGoods,
  seedPharmacyGoods,
  seedRestaurantGoods,
  resetCatalog,
  seedCommerce,
  seedFabrics,
} from './fake-catalog.mjs';
import {
  addQuote,
  handleDocuments,
  resetDocuments,
} from './fake-documents.mjs';
import {
  handleNotifications,
  handlePush,
  resetNotifications,
} from './fake-notifications.mjs';
import { catalogState, paged } from './fake-catalog.mjs';
import {
  addLargeSale,
  handleSales,
  resetSales,
  seedDebtor,
  seedWorkshop,
  seedSalon,
  seedWorksites,
  publicOrder,
  salesState,
} from './fake-sales.mjs';
import { seedMedicines } from './fake-pharmacy.mjs';
import { seedMeals } from './fake-restaurant.mjs';
import { seedPupils } from './fake-school.mjs';
import { publicTelephony, seedPhones } from './fake-telephony.mjs';
import {
  handleTreasury,
  resetTreasury,
  shopsSummary,
} from './fake-treasury.mjs';

const PORT = Number(process.env.FAKE_BACKEND_PORT ?? 3110);
const ORIGIN = `http://localhost:${PORT}`;
const ISSUER = `${ORIGIN}/auth/v1`;
const kid = randomUUID();
/** A 1 × 1 PNG, the image of the fake announcements (ADR-081). */
const PNG_PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const { privateKey, publicKey } = await generateKeyPair('ES256');
const jwks = {
  keys: [{ ...(await exportJWK(publicKey)), kid, alg: 'ES256', use: 'sig' }],
};
const verifyKey = createLocalJWKSet(jwks);

const ACME = '11111111-1111-4111-8111-111111111111';
const GLOBEX = '22222222-2222-4222-8222-222222222222';
const USERS = {
  awa: { id: 'aaaaaaaa-0000-4000-8000-000000000001', email: 'awa@acme.test' },
  moussa: {
    id: 'aaaaaaaa-0000-4000-8000-000000000002',
    email: 'moussa@acme.test',
  },
  // A phone account (ADR-058); the others still sign in with an e-mail.
  binta: {
    id: 'aaaaaaaa-0000-4000-8000-000000000003',
    email: '',
    phone: '221770000003',
  },
  broken: {
    id: 'aaaaaaaa-0000-4000-8000-000000000004',
    email: 'broken@x.test',
  },
};

const PLANS = [
  {
    key: 'free',
    name: 'Gratuit',
    monthlyPrice: 0,
    yearlyPrice: 0,
    currency: 'XOF',
    limits: { products: 10, members: 2, devices: 1 },
  },
  {
    key: 'essential',
    name: 'Essentiel',
    monthlyPrice: 5000,
    yearlyPrice: 60000,
    currency: 'XOF',
    limits: { products: 50, members: 5, devices: 3 },
  },
  {
    key: 'pro',
    name: 'Pro',
    monthlyPrice: 15000,
    yearlyPrice: 180000,
    currency: 'XOF',
    limits: { products: null, members: 20, devices: 10 },
  },
];

const DOCUMENT_SETTINGS = {
  legalName: '',
  address: '',
  phone: '',
  email: '',
  taxId: '',
  tradeRegister: '',
  invoiceFooter: '',
  invoiceDueDays: 30,
  quoteValidityDays: 30,
};

function makeState() {
  const created = '2026-10-01T09:00:00.000Z';
  const organizations = {
    [ACME]: {
      id: ACME,
      name: 'Acme Dakar',
      slug: 'acme-dakar-1a2b3c',
      status: 'active',
      timezone: 'Africa/Dakar',
      defaultCurrency: 'XOF',
      invitationTtlHours: 168,
      documentColor: '#6d28d9',
      offer: 'both',
      trade: null,
      activity: '',
      hiddenSections: [],
      countsStockByDefault: true,
      ordersEnabled: false,
      phoneCountryCode: '221',
      ...DOCUMENT_SETTINGS,
      createdAt: created,
      updatedAt: created,
    },
    [GLOBEX]: {
      id: GLOBEX,
      name: 'Globex Sénégal',
      slug: 'globex-4d5e6f',
      status: 'active',
      timezone: 'UTC',
      defaultCurrency: 'EUR',
      invitationTtlHours: 168,
      documentColor: '#6d28d9',
      offer: 'both',
      trade: null,
      activity: '',
      hiddenSections: [],
      countsStockByDefault: true,
      ordersEnabled: false,
      phoneCountryCode: '221',
      ...DOCUMENT_SETTINGS,
      createdAt: created,
      updatedAt: created,
    },
  };
  const memberships = [
    {
      organizationId: ACME,
      userId: USERS.awa.id,
      role: 'owner',
      status: 'active',
      maxDiscountBasisPoints: null,
      joinedAt: created,
    },
    {
      organizationId: ACME,
      userId: USERS.moussa.id,
      role: 'member',
      status: 'active',
      maxDiscountBasisPoints: null,
      joinedAt: '2026-10-05T09:00:00.000Z',
    },
    {
      organizationId: GLOBEX,
      userId: USERS.awa.id,
      role: 'member',
      status: 'active',
      maxDiscountBasisPoints: null,
      joinedAt: created,
    },
    {
      organizationId: GLOBEX,
      userId: USERS.moussa.id,
      role: 'owner',
      status: 'active',
      maxDiscountBasisPoints: null,
      joinedAt: created,
    },
  ];
  // 27 entries for Acme so that the audit page needs two pages of 25.
  const audit = [];
  let id = 1;
  audit.push({
    id: String(id++),
    organizationId: ACME,
    actorType: 'user',
    actorId: USERS.awa.id,
    action: 'organization.created',
    targetType: 'organization',
    targetId: ACME,
    metadata: {},
    requestId: 'req-0001',
    createdAt: created,
  });
  for (let i = 0; i < 26; i++) {
    audit.push({
      id: String(id++),
      organizationId: ACME,
      actorType: 'user',
      actorId: USERS.awa.id,
      action: 'organization.updated',
      targetType: 'organization',
      targetId: ACME,
      metadata: {},
      requestId: `req-${String(i + 2).padStart(4, '0')}`,
      createdAt: new Date(
        Date.parse(created) + (i + 1) * 3600_000,
      ).toISOString(),
    });
  }
  audit.push({
    id: String(id++),
    organizationId: GLOBEX,
    actorType: 'user',
    actorId: USERS.moussa.id,
    action: 'organization.created',
    targetType: 'organization',
    targetId: GLOBEX,
    metadata: {},
    requestId: 'req-globex',
    createdAt: created,
  });
  return {
    organizations,
    memberships,
    audit,
    nextAuditId: id,
    // { id, organizationId, email, role, status, token, expiresAt, ... }
    invitations: [],
    // Feedback of the shops (ADR-032).
    feedback: [],
    // Announcements of the sign-in page (ADR-081), with one shown today.
    loginAds: [
      {
        id: 'a1b2c3d4-0000-4000-8000-000000000081',
        title: 'Encaissez par Wave sans frais',
        body: 'Le premier mois offert aux nouvelles boutiques.',
        linkUrl: 'https://example.com/wave',
        linkLabel: 'Voir l’offre',
        startsOn: null,
        endsOn: null,
        active: true,
        position: 1,
        imageVersion: '0123456789abcdef',
        shownNow: true,
        archivedAt: null,
        createdAt: created,
        updatedAt: created,
      },
      {
        id: 'a1b2c3d4-0000-4000-8000-000000000082',
        title: 'Imprimez vos étiquettes',
        body: 'Codes-barres prêts à coller, depuis la fiche produit.',
        linkUrl: null,
        linkLabel: '',
        startsOn: null,
        endsOn: null,
        active: true,
        position: 2,
        imageVersion: null,
        shownNow: true,
        archivedAt: null,
        createdAt: created,
        updatedAt: created,
      },
    ],
    subscriptions: {
      // Acme's term ends in ten days, with an invoice to pay (ADR-073).
      [ACME]: {
        planKey: 'pro',
        pending: null,
        period: 'month',
        currentPeriodEnd: new Date(Date.now() + 10 * 86_400_000).toISOString(),
        autoRenew: true,
        lifetime: false,
        invoices: [
          {
            id: 'abababab-0000-4000-8000-000000000001',
            reference: 'AB-ABABAB',
            plan: { key: 'pro', name: 'Pro' },
            period: 'month',
            amount: 15000,
            currency: 'XOF',
            periodStart: new Date(Date.now() - 20 * 86_400_000).toISOString(),
            periodEnd: new Date(Date.now() + 10 * 86_400_000).toISOString(),
            status: 'pending',
            dueAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
            paidAt: null,
            note: '',
            createdAt: new Date(Date.now() - 10 * 86_400_000).toISOString(),
          },
        ],
      },
      [GLOBEX]: {
        planKey: 'free',
        pending: null,
        period: 'month',
        currentPeriodEnd: null,
        autoRenew: true,
        lifetime: false,
        invoices: [],
      },
    },
  };
}
let state = makeState();

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(body === undefined ? '' : JSON.stringify(body));
}
const apiError = (res, status, code, message) =>
  send(res, status, { error: { code, message } });

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

/** Secret code of the phone accounts of the fake (ADR-058). */
const PINS = { [USERS.binta.phone]: '2580' };

async function accessTokenOf(user) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    role: 'authenticated',
    email: user.email,
    phone: user.phone ?? '',
    aal: 'aal1',
    session_id: randomUUID(),
    is_anonymous: false,
  })
    .setProtectedHeader({ alg: 'ES256', kid, typ: 'JWT' })
    .setSubject(user.id)
    .setIssuer(ISSUER)
    .setAudience('authenticated')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(privateKey);
}

/** Supabase's view of a user (GET /auth/v1/user). */
const authUser = (user) => ({
  id: user.id,
  aud: 'authenticated',
  role: 'authenticated',
  email: user.email,
  phone: user.phone ?? '',
  app_metadata: {},
  user_metadata: {},
  created_at: '2026-10-01T09:00:00.000Z',
});

async function sessionCookie(userKey) {
  const user = USERS[userKey];
  const now = Math.floor(Date.now() / 1000);
  const accessToken = await new SignJWT({
    role: 'authenticated',
    email: user.email,
    phone: user.phone ?? '',
    aal: 'aal1',
    session_id: randomUUID(),
    is_anonymous: false,
  })
    .setProtectedHeader({ alg: 'ES256', kid, typ: 'JWT' })
    .setSubject(user.id)
    .setIssuer(ISSUER)
    .setAudience('authenticated')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(privateKey);
  const session = {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: 'fake-refresh-token',
    user: {
      id: user.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: user.email,
      phone: user.phone ?? '',
      app_metadata: {},
      user_metadata: {},
      created_at: '2026-10-01T09:00:00.000Z',
    },
  };
  return {
    name: 'sb-localhost-auth-token',
    value: `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`,
  };
}

async function authenticate(req) {
  const match = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
  if (!match) return null;
  try {
    const { payload } = await jwtVerify(match[1], verifyKey, {
      issuer: ISSUER,
      audience: 'authenticated',
    });
    return Object.values(USERS).find((u) => u.id === payload.sub) ?? null;
  } catch {
    return null;
  }
}

const forbidden = (res) =>
  apiError(
    res,
    403,
    'PERMISSION_DENIED',
    'Votre rôle ne permet pas cette action.',
  );

function recordAudit(organizationId, actorId, action, targetId, metadata) {
  state.audit.push({
    id: String(state.nextAuditId++),
    organizationId,
    actorType: 'user',
    actorId,
    action,
    targetType: action.split('.')[0],
    targetId,
    metadata,
    requestId: `req-${state.nextAuditId}`,
    createdAt: new Date().toISOString(),
  });
}

const userById = (id) => Object.values(USERS).find((u) => u.id === id);
/** What the API shows of a person: `+number`, else the e-mail. */
const contactOf = (user) => (user.phone ? `+${user.phone}` : user.email);

function invitationDto(invitation) {
  const expired =
    invitation.status === 'pending' &&
    Date.parse(invitation.expiresAt) <= Date.now();
  return {
    id: invitation.id,
    phone: invitation.phone,
    email: null,
    role: invitation.role,
    status: expired ? 'expired' : invitation.status,
    expiresAt: invitation.expiresAt,
    createdAt: invitation.createdAt,
    invitedBy: {
      userId: invitation.invitedBy,
      email: contactOf(userById(invitation.invitedBy)),
    },
  };
}

// Same rule as memberChangeRefusal in @nagaw/shared.
function memberChangeRefusal(actor, target, change) {
  if (actor.userId === target.userId) return 'SELF_CHANGE_FORBIDDEN';
  if (actor.role === 'owner') return null;
  if (target.role === 'owner') return 'OWNER_PROTECTED';
  if (change.role === 'owner') return 'OWNER_PROMOTION_FORBIDDEN';
  return null;
}

const orgsOf = (userId) =>
  state.memberships
    .filter((m) => m.userId === userId && m.status === 'active')
    // An archived shop is closed to its members (ADR-074).
    .filter((m) => state.organizations[m.organizationId].status !== 'archived')
    .map((m) => ({
      ...state.organizations[m.organizationId],
      role: m.role,
      maxDiscountBasisPoints: m.maxDiscountBasisPoints ?? null,
      platformAccess: false,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

const server = createServer(async (req, res) => {
  const url = new URL(req.url, ORIGIN);
  const path = url.pathname;

  // --- Test control endpoints -------------------------------------------
  if (path === '/health') return send(res, 200, { ok: true });
  if (path === '/__test/session')
    return send(res, 200, await sessionCookie(url.searchParams.get('user')));
  if (path === '/__test/reset') {
    state = makeState();
    PINS[USERS.binta.phone] = '2580';
    resetCatalog();
    resetSales();
    resetDocuments();
    resetTreasury();
    resetNotifications();
    return send(res, 200, { ok: true });
  }
  if (path === '/__test/long-names') {
    const long =
      'Établissements-Commerciaux-Internationaux-Du-Sénégal-Oriental';
    state.organizations[ACME].name = `${long} ${long}`;
    for (const product of catalogState().products) product.name += ` ${long}`;
    for (const customer of salesState().customers) customer.name += ` ${long}`;
    return send(res, 200, { ok: true });
  }
  if (path === '/__test/commerce') {
    Object.assign(state.organizations[ACME], {
      name: 'Chez Aïssatou',
      trade: 'commerce',
      activity: 'Alimentation générale',
    });
    seedCommerce();
    seedDebtor();
    return send(res, 200, { ok: true });
  }
  if (path === '/__test/couture') {
    Object.assign(state.organizations[ACME], {
      name: 'Atelier Fatou',
      trade: 'couture',
      activity: 'Couture et broderie',
      offer: 'both',
      ordersEnabled: true,
    });
    seedFabrics();
    seedWorkshop();
    return send(res, 200, { ok: true });
  }
  if (path === '/__test/beaute') {
    Object.assign(state.organizations[ACME], {
      name: 'Salon Bineta',
      trade: 'beaute',
      activity: 'Coiffure et beauté',
      offer: 'both',
      ordersEnabled: true,
    });
    seedServices();
    seedSalon();
    return send(res, 200, { ok: true });
  }
  if (path === '/__test/quincaillerie') {
    Object.assign(state.organizations[ACME], {
      name: 'Chez Modou',
      trade: 'quincaillerie',
      activity: 'Matériaux et outillage',
      offer: 'products',
      ordersEnabled: true,
    });
    seedHardware();
    seedWorksites((fields) => addQuote(ACME, fields));
    return send(res, 200, { ok: true });
  }
  if (path === '/__test/telephonie') {
    Object.assign(state.organizations[ACME], {
      name: 'Chez Touba Mobile',
      trade: 'telephonie',
      activity: 'Vente et réparation',
      offer: 'products',
      ordersEnabled: true,
    });
    seedPhoneGoods();
    seedPhones(salesState(), USERS.awa.id);
    return send(res, 200, { ok: true });
  }
  if (path === '/__test/restaurant') {
    Object.assign(state.organizations[ACME], {
      name: 'Chez Teranga',
      trade: 'restaurant',
      activity: 'Restaurant',
      offer: 'products',
      ordersEnabled: true,
    });
    seedRestaurantGoods();
    seedMeals(salesState(), USERS.awa.id);
    return send(res, 200, { ok: true });
  }
  if (path === '/__test/ecole') {
    Object.assign(state.organizations[ACME], {
      name: 'École Les Manguiers',
      trade: 'ecole',
      activity: 'Maternelle et primaire',
      offer: 'services',
    });
    seedPupils(salesState());
    return send(res, 200, { ok: true });
  }
  if (path === '/__test/pharmacie') {
    Object.assign(state.organizations[ACME], {
      name: 'Pharmacie du Marché',
      trade: 'pharmacie',
      activity: 'Officine',
      offer: 'products',
    });
    // The first shop of Awa by name is the one that opens.
    state.organizations[GLOBEX].name = 'Zénith';
    seedPharmacyGoods();
    seedMedicines(salesState(), PNG_PIXEL);
    return send(res, 200, { ok: true });
  }
  if (path === '/__test/large-sale') {
    addLargeSale(
      ACME,
      USERS.awa.id,
      Number(url.searchParams.get('count') ?? 1),
    );
    return send(res, 200, { ok: true });
  }

  // --- Supabase Auth --------------------------------------------------------
  // A public storefront (ADR-075): nobody signs in to see it.
  if (path === '/api/v1/public/storefronts/chez-aissatou')
    return send(res, 200, {
      slug: 'chez-aissatou',
      movedTo: null,
      name: 'Chez Aïssatou',
      tagline: '',
      landmark: '',
      hours: '',
      whatsapp: null,
      indexable: false,
      currency: 'XOF',
      timezone: 'Africa/Dakar',
      today: new Date().toISOString().slice(0, 10),
      logoVersion: null,
      articles: ['Savon de Marseille', 'Riz parfumé'].map((name, index) => ({
        handle: `aaaaaaaaaaa${index + 1}`,
        name,
        kind: 'product',
        category: null,
        unit: 'piece',
        price: 500,
        description: '',
        availability: 'available',
        photoVersion: null,
      })),
    });
  if (path === '/auth/v1/.well-known/jwks.json') return send(res, 200, jwks);
  if (path === '/auth/v1/logout') return send(res, 204);
  if (path === '/auth/v1/user' && req.method === 'GET') {
    const known = await authenticate(req);
    if (!known) return send(res, 401, { error_code: 'bad_jwt' });
    return send(res, 200, authUser(known));
  }
  // The API opens the session of a phone account (ADR-058).
  if (path === '/api/v1/auth/phone/sign-in' && req.method === 'POST') {
    const { phone, pin } = await readJson(req);
    const known = Object.values(USERS).find((u) => u.phone === phone);
    if (!known || PINS[phone] !== pin)
      return apiError(
        res,
        401,
        'INVALID_CREDENTIALS',
        'Numéro ou code secret incorrect. Encore 4 essais avant un blocage de 15 minutes.',
      );
    return send(res, 200, {
      accessToken: await accessTokenOf(known),
      refreshToken: 'fake-refresh-token',
    });
  }

  // --- Nagaw API ------------------------------------------------------------
  if (!path.startsWith('/api/v1/'))
    return apiError(res, 404, 'NOT_FOUND', 'Introuvable.');
  // The offer grid, the same for everyone and public (ADR-029, ADR-034).
  if (path === '/api/v1/plans' && req.method === 'GET')
    return send(res, 200, PLANS);
  // Announcements of the sign-in page (ADR-081): public.
  const followed = /^\/api\/v1\/public\/orders\/([^/]+)$/.exec(path);
  if (followed) {
    const order = publicOrder(followed[1]);
    return order
      ? send(res, 200, order)
      : apiError(res, 404, 'ORDER_NOT_FOUND', 'Commande introuvable.');
  }
  // A repair followed by its customer, a passport (ADR-091).
  const phones = publicTelephony(path, salesState(), state.organizations[ACME]);
  if (phones) {
    if (phones.status === 404)
      return apiError(res, 404, 'NOT_FOUND', 'Introuvable. Vérifiez le lien.');
    const problem = phones.accept?.(await readJson(req));
    if (problem) return apiError(res, 409, 'PRICE_CHANGED', problem);
    return send(
      res,
      200,
      typeof phones.body === 'function' ? phones.body() : phones.body,
    );
  }
  if (path === '/api/v1/public/login-ads' && req.method === 'GET')
    return send(res, 200, {
      ads: state.loginAds
        .filter((ad) => ad.shownNow && !ad.archivedAt)
        .map(({ id, title, body, linkUrl, linkLabel, imageVersion }) => ({
          id,
          title,
          body,
          linkUrl,
          linkLabel,
          imageVersion,
        })),
      rotationSeconds: 8,
    });
  if (
    /^\/api\/v1\/(public|admin)\/login-ads\/[^/]+\/image$/.test(path) &&
    req.method === 'GET'
  ) {
    res.writeHead(200, { 'content-type': 'image/png' });
    return res.end(PNG_PIXEL);
  }
  const user = await authenticate(req);
  if (!user)
    return apiError(res, 401, 'UNAUTHENTICATED', 'Authentification requise.');
  if (state.archivedUsers?.[user.id])
    return apiError(
      res,
      403,
      'ACCOUNT_ARCHIVED',
      'Ce compte est archivé. Contactez l’équipe Nagaw pour le rouvrir.',
    );
  if (user === USERS.broken)
    return apiError(
      res,
      500,
      'INTERNAL_ERROR',
      'Une erreur interne est survenue.',
    );

  // Across the person's shops: no active shop, each membership checked.
  if (path === '/api/v1/stats/shops' && req.method === 'GET')
    return send(
      res,
      200,
      shopsSummary(
        user.id,
        state.organizations,
        state.memberships,
        Object.fromEntries(url.searchParams),
      ),
    );
  // Platform administration (ADR-030): Binta administers the platform.
  if (path.startsWith('/api/v1/admin/')) {
    if (user.id !== USERS.binta.id)
      return apiError(
        res,
        403,
        'PLATFORM_ADMIN_REQUIRED',
        'Réservé à l’administration de la plateforme.',
      );
    const plan = (key) => PLANS.find((p) => p.key === key);
    const owners = (orgId) =>
      state.memberships
        .filter(
          (m) =>
            m.organizationId === orgId &&
            m.role === 'owner' &&
            m.status === 'active',
        )
        .map((m) => contactOf(userById(m.userId)));
    const listItem = (org) => ({
      id: org.id,
      name: org.name,
      status: org.status,
      plan: {
        key: state.subscriptions[org.id].planKey,
        name: plan(state.subscriptions[org.id].planKey).name,
      },
      ownerEmails: owners(org.id),
      members: state.memberships.filter(
        (m) => m.organizationId === org.id && m.status === 'active',
      ).length,
      createdAt: org.createdAt,
      lastSaleAt: null,
      currentPeriodEnd: state.subscriptions[org.id]?.currentPeriodEnd ?? null,
      lifetime: state.subscriptions[org.id]?.lifetime ?? false,
      pendingInvoices: (state.subscriptions[org.id]?.invoices ?? []).filter(
        (i) => i.status === 'pending',
      ).length,
      overdueInvoice: false,
    });
    const requestDto = (org) => {
      const r = state.subscriptions[org.id].pending;
      return {
        id: r.id,
        shop: { id: org.id, name: org.name },
        from: {
          key: state.subscriptions[org.id].planKey,
          name: plan(state.subscriptions[org.id].planKey).name,
        },
        to: { key: r.planKey, name: plan(r.planKey).name },
        period: r.period ?? 'month',
        requestedBy: owners(org.id)[0] ?? '',
        status: r.status ?? 'pending',
        note: r.note ?? '',
        createdAt: r.createdAt,
        resolvedAt: r.resolvedAt ?? null,
      };
    };
    const shopDto = (org) => ({
      ...listItem(org),
      timezone: org.timezone,
      currency: org.defaultCurrency,
      usage: { products: 2, members: listItem(org).members, devices: 0 },
      limits: plan(state.subscriptions[org.id].planKey).limits,
      suspension:
        org.status === 'suspended'
          ? { at: org.suspendedAt, reason: org.suspensionReason }
          : null,
      archive:
        org.status === 'archived'
          ? { at: org.archivedAt, reason: org.archiveReason }
          : null,
      devices: [],
      team: state.memberships
        .filter((m) => m.organizationId === org.id)
        .map((m) => {
          const person = userById(m.userId);
          return {
            userId: m.userId,
            contact: contactOf(person),
            hasPhone: Boolean(person.phone),
            role: m.role,
            active: m.status === 'active',
          };
        }),
      requests: state.subscriptions[org.id].pending ? [requestDto(org)] : [],
      subscription: {
        period: state.subscriptions[org.id].period,
        currentPeriodEnd: state.subscriptions[org.id].currentPeriodEnd,
        autoRenew: state.subscriptions[org.id].autoRenew,
        lifetime: state.subscriptions[org.id].lifetime,
        invoices: state.subscriptions[org.id].invoices,
      },
      access: state.accesses?.[org.id] ?? null,
    });
    const allInvoices = () =>
      orgs.flatMap((o) =>
        state.subscriptions[o.id].invoices.map((i) => ({
          ...i,
          shop: { id: o.id, name: o.name, status: o.status },
          overdue:
            i.status === 'pending' && i.dueAt <= new Date().toISOString(),
        })),
      );
    const orgs = Object.values(state.organizations);
    const pending = orgs.filter(
      (o) =>
        state.subscriptions[o.id].pending &&
        !state.subscriptions[o.id].pending.status,
    );
    if (path === '/api/v1/admin/overview')
      return send(res, 200, {
        shops: {
          active: orgs.filter((o) => o.status === 'active').length,
          suspended: orgs.filter((o) => o.status === 'suspended').length,
          createdLast30Days: 0,
          byPlan: PLANS.map((p) => ({
            key: p.key,
            name: p.name,
            count: orgs.filter(
              (o) => state.subscriptions[o.id].planKey === p.key,
            ).length,
          })),
        },
        users: { total: Object.keys(USERS).length, createdLast30Days: 0 },
        pendingRequests: pending.length,
        invoices: {
          pending: allInvoices().filter((i) => i.status === 'pending').length,
          overdue: allInvoices().filter((i) => i.overdue).length,
          pendingAmount: allInvoices()
            .filter((i) => i.status === 'pending')
            .reduce((t, i) => t + i.amount, 0),
        },
        sync: { batches: 0, accepted: 0, rejected: 0, rejectionBasisPoints: 0 },
        alerts: pending.length
          ? [
              {
                kind: 'plan_request',
                message: `${pending.length} demande(s) de changement d’offre en attente.`,
                shop: null,
              },
            ]
          : [],
      });
    const lastMonths = (n) => {
      const today = new Date();
      return Array.from({ length: n }, (_, i) =>
        new Date(
          Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - (n - 1 - i)),
        )
          .toISOString()
          .slice(0, 7),
      );
    };
    if (path === '/api/v1/admin/finances') {
      const active = orgs.filter((o) => o.status === 'active');
      const byPlan = PLANS.map((p) => {
        const shops = active.filter(
          (o) => state.subscriptions[o.id].planKey === p.key,
        ).length;
        return {
          key: p.key,
          name: p.name,
          monthlyPrice: p.monthlyPrice,
          shops,
          expectedMonthlyRevenue: shops * p.monthlyPrice,
        };
      });
      const expected = byPlan.reduce((t, p) => t + p.expectedMonthlyRevenue, 0);
      const paying = byPlan
        .filter((p) => p.monthlyPrice > 0)
        .reduce((t, p) => t + p.shops, 0);
      return send(res, 200, {
        currency: 'XOF',
        expectedMonthlyRevenue: expected,
        payingShops: paying,
        activeShops: active.length,
        byPlan,
        pending: { requests: pending.length, expectedMonthlyChange: 0 },
        months: lastMonths(12).map((month) => ({
          month,
          expectedMonthlyRevenue: expected,
          payingShops: paying,
          upgrades: 0,
          downgrades: 0,
        })),
      });
    }
    if (path === '/api/v1/admin/activity') {
      const today = new Date();
      return send(res, 200, {
        currency: 'XOF',
        otherCurrencyShops: 0,
        days: Array.from({ length: 30 }, (_, i) => ({
          day: new Date(today.getTime() - (29 - i) * 86_400_000)
            .toISOString()
            .slice(0, 10),
          sales: 0,
          amount: 0,
        })),
        shopsSelling: { last7Days: 0, last30Days: 0 },
        months: lastMonths(12).map((month) => ({
          month,
          newShops: 0,
          newUsers: 0,
        })),
        topShops: [],
      });
    }
    if (path === '/api/v1/admin/shops') {
      const status = url.searchParams.get('status');
      return send(
        res,
        200,
        paged(
          orgs.filter((o) =>
            status ? o.status === status : o.status !== 'archived',
          ),
          url,
        ).map(listItem),
      );
    }
    // Accounts (ADR-074).
    state.archivedUsers ??= {};
    const userDto = (person) => ({
      id: person.id,
      contact: contactOf(person),
      displayName: null,
      createdAt: '2026-10-01T09:00:00.000Z',
      archived: state.archivedUsers[person.id] ?? null,
      platformAdmin: person.id === USERS.binta.id,
      shops: state.memberships
        .filter((m) => m.userId === person.id)
        .map((m) => ({
          id: m.organizationId,
          name: state.organizations[m.organizationId].name,
          role: m.role,
          active: m.status === 'active',
        })),
    });
    if (path === '/api/v1/admin/users') {
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      const archived = url.searchParams.get('archived');
      const people = Object.values(USERS)
        .filter((p) => p !== USERS.broken)
        .filter((p) => !q || contactOf(p).toLowerCase().includes(q))
        .filter(
          (p) =>
            archived === null ||
            (archived === 'true') === Boolean(state.archivedUsers[p.id]),
        );
      return send(res, 200, paged(people, url).map(userDto));
    }
    const userMatch =
      /^\/api\/v1\/admin\/users\/([^/]+)\/(archive|restore)$/.exec(path);
    if (userMatch) {
      const person = userById(userMatch[1]);
      if (!person)
        return apiError(res, 404, 'USER_NOT_FOUND', 'Compte introuvable.');
      if (userMatch[2] === 'archive') {
        const { reason } = await readJson(req);
        if (!reason?.trim())
          return apiError(
            res,
            400,
            'VALIDATION_FAILED',
            'Indiquez pourquoi vous archivez',
          );
        state.archivedUsers[person.id] = {
          at: new Date().toISOString(),
          reason,
        };
      } else delete state.archivedUsers[person.id];
      return send(res, 200, userDto(person));
    }
    if (path === '/api/v1/admin/plan-requests')
      return send(
        res,
        200,
        (url.searchParams.get('status') === 'all'
          ? orgs.filter((o) => state.subscriptions[o.id].pending)
          : pending
        ).map(requestDto),
      );
    if (path === '/api/v1/admin/sync') {
      const days = Number(url.searchParams.get('days') ?? 7);
      const today = new Date();
      return send(res, 200, {
        days: Array.from({ length: days }, (_, i) => ({
          day: new Date(today.getTime() - (days - 1 - i) * 86_400_000)
            .toISOString()
            .slice(0, 10),
          batches: 0,
          accepted: 0,
          duplicates: 0,
          rejected: 0,
        })),
        reasons: [],
        silentDevices: [],
      });
    }
    const pinMatch =
      /^\/api\/v1\/admin\/shops\/([^/]+)\/members\/([^/]+)\/pin$/.exec(path);
    if (pinMatch && req.method === 'POST') {
      const person = userById(pinMatch[2]);
      const member = state.memberships.some(
        (m) => m.organizationId === pinMatch[1] && m.userId === pinMatch[2],
      );
      if (!person || !member)
        return apiError(res, 404, 'MEMBER_NOT_FOUND', 'Membre introuvable.');
      const { pin } = await readJson(req);
      PINS[person.phone] = pin;
      return send(res, 204);
    }
    state.accesses ??= {};
    // Entering a shop with a reason (ADR-040), and its data (ADR-074).
    const accessMatch =
      /^\/api\/v1\/admin\/shops\/([^/]+)\/access(\/close)?$/.exec(path);
    if (accessMatch && req.method === 'POST') {
      const org = state.organizations[accessMatch[1]];
      if (!org)
        return apiError(res, 404, 'SHOP_NOT_FOUND', 'Boutique introuvable.');
      if (accessMatch[2]) delete state.accesses[org.id];
      else {
        const { reason } = await readJson(req);
        state.accesses[org.id] = { openedAt: new Date().toISOString(), reason };
      }
      return send(res, 200, shopDto(org));
    }
    const dataMatch =
      /^\/api\/v1\/admin\/shops\/([^/]+)\/data\/([a-z]+)(?:\/([^/]+)\/(archive|restore|cancel))?$/.exec(
        path,
      );
    if (dataMatch) {
      const [, orgId_, kind, itemId, action] = dataMatch;
      if (!state.organizations[orgId_])
        return apiError(res, 404, 'SHOP_NOT_FOUND', 'Boutique introuvable.');
      if (!state.accesses[orgId_])
        return apiError(
          res,
          403,
          'SHOP_ACCESS_REQUIRED',
          'Entrez d’abord dans la boutique, avec un motif.',
        );
      const closed = url.searchParams.get('closed') === 'true';
      const sales = salesState();
      const sources = {
        products: catalogState().products.filter(
          (p) => p.organizationId === orgId_ && !p.systemRole,
        ),
        customers: sales.customers.filter((c) => c.organizationId === orgId_),
        sales: sales.sales.filter((x) => x.organizationId === orgId_),
      };
      const rows = sources[kind] ?? [];
      if (!itemId) {
        const isClosed = (row) =>
          kind === 'sales'
            ? row.status === 'cancelled'
            : row.status === 'archived';
        return send(
          res,
          200,
          rows
            .filter((row) => isClosed(row) === closed)
            .map((row) => ({
              id: row.id,
              label:
                kind === 'sales' ? `Ticket n° ${row.saleNumber}` : row.name,
              detail: kind === 'sales' ? `${row.total} F CFA` : '',
              closed,
              action:
                kind === 'sales'
                  ? closed
                    ? null
                    : 'cancel'
                  : closed
                    ? 'restore'
                    : 'archive',
              createdAt:
                row.createdAt ?? row.occurredAt ?? new Date().toISOString(),
            })),
        );
      }
      const row = rows.find((r) => r.id === itemId);
      if (!row) return apiError(res, 404, 'NOT_FOUND', 'Élément introuvable.');
      const { reason = '' } = await readJson(req);
      if (action !== 'restore' && !reason.trim())
        return apiError(res, 400, 'VALIDATION_FAILED', 'Indiquez pourquoi.');
      if (kind === 'sales')
        Object.assign(row, {
          status: 'cancelled',
          cancellation: {
            at: new Date().toISOString(),
            reason,
            byEmail: 'Nagaw',
          },
        });
      else row.status = action === 'archive' ? 'archived' : 'active';
      return send(res, 204);
    }
    if (path === '/api/v1/admin/invoices')
      return send(
        res,
        200,
        allInvoices().filter(
          (i) =>
            url.searchParams.get('status') === 'all' || i.status === 'pending',
        ),
      );
    const invoiceMatch =
      /^\/api\/v1\/admin\/invoices\/([^/]+)\/(paid|cancel)$/.exec(path);
    if (invoiceMatch) {
      const org = orgs.find((o) =>
        state.subscriptions[o.id].invoices.some(
          (i) => i.id === invoiceMatch[1],
        ),
      );
      if (!org)
        return apiError(res, 404, 'INVOICE_NOT_FOUND', 'Facture introuvable.');
      const invoice = state.subscriptions[org.id].invoices.find(
        (i) => i.id === invoiceMatch[1],
      );
      if (invoice.status !== 'pending')
        return apiError(res, 409, 'INVOICE_NOT_PENDING', 'Déjà traitée.');
      const { note = '' } = await readJson(req);
      Object.assign(
        invoice,
        invoiceMatch[2] === 'paid'
          ? { status: 'paid', paidAt: new Date().toISOString(), note }
          : { status: 'cancelled', note },
      );
      return send(res, 200, shopDto(org));
    }
    const shopMatch =
      /^\/api\/v1\/admin\/shops\/([^/]+)(\/plan|\/suspend|\/reactivate|\/renew|\/subscription|\/archive|\/restore)?$/.exec(
        path,
      );
    if (shopMatch) {
      const org = state.organizations[shopMatch[1]];
      if (!org)
        return apiError(res, 404, 'SHOP_NOT_FOUND', 'Boutique introuvable.');
      if (!shopMatch[2]) return send(res, 200, shopDto(org));
      const body = await readJson(req);
      const sub = state.subscriptions[org.id];
      if (shopMatch[2] === '/renew') {
        if (sub.lifetime || plan(sub.planKey).monthlyPrice === 0)
          return apiError(res, 409, 'SUBSCRIPTION_FREE', 'Rien à prolonger.');
        const from = new Date(
          Math.max(Date.now(), Date.parse(sub.currentPeriodEnd ?? '0')),
        );
        const end = new Date(from);
        end.setUTCMonth(end.getUTCMonth() + (body.period === 'year' ? 12 : 1));
        sub.invoices.unshift({
          id: randomUUID(),
          reference: 'AB-NEW',
          plan: { key: sub.planKey, name: plan(sub.planKey).name },
          period: body.period,
          amount:
            body.period === 'year'
              ? plan(sub.planKey).yearlyPrice
              : plan(sub.planKey).monthlyPrice,
          currency: 'XOF',
          periodStart: from.toISOString(),
          periodEnd: end.toISOString(),
          status: 'paid',
          dueAt: new Date().toISOString(),
          paidAt: new Date().toISOString(),
          note: body.note ?? '',
          createdAt: new Date().toISOString(),
        });
        Object.assign(sub, {
          period: body.period,
          currentPeriodEnd: end.toISOString(),
        });
        return send(res, 200, shopDto(org));
      }
      if (shopMatch[2] === '/subscription') {
        if (body.lifetime !== undefined) {
          sub.lifetime = body.lifetime;
          if (body.lifetime) {
            Object.assign(sub, { currentPeriodEnd: null, autoRenew: false });
            for (const i of sub.invoices)
              if (i.status === 'pending') i.status = 'cancelled';
          }
        }
        if (body.autoRenew !== undefined) sub.autoRenew = body.autoRenew;
        return send(res, 200, shopDto(org));
      }
      if (shopMatch[2] === '/plan') {
        if (!plan(body.planKey))
          return apiError(res, 400, 'VALIDATION_FAILED', 'Offre inconnue.');
        if (body.planKey === state.subscriptions[org.id].planKey)
          return apiError(
            res,
            409,
            'ALREADY_ON_PLAN',
            'La boutique est déjà sur cette offre.',
          );
        state.subscriptions[org.id].planKey = body.planKey;
        return send(res, 200, shopDto(org));
      }
      if (shopMatch[2] === '/archive') {
        if (!body.reason?.trim())
          return apiError(
            res,
            400,
            'VALIDATION_FAILED',
            'Indiquez pourquoi vous archivez',
          );
        Object.assign(org, {
          status: 'archived',
          archivedAt: new Date().toISOString(),
          archiveReason: body.reason,
          suspendedAt: null,
          suspensionReason: null,
        });
        return send(res, 200, shopDto(org));
      }
      if (shopMatch[2] === '/restore') {
        Object.assign(org, {
          status: 'active',
          archivedAt: null,
          archiveReason: null,
        });
        return send(res, 200, shopDto(org));
      }
      if (shopMatch[2] === '/suspend') {
        if (!body.reason?.trim())
          return apiError(
            res,
            400,
            'VALIDATION_FAILED',
            'Indiquez pourquoi la boutique est suspendue',
          );
        Object.assign(org, {
          status: 'suspended',
          suspendedAt: new Date().toISOString(),
          suspensionReason: body.reason,
        });
        return send(res, 200, shopDto(org));
      }
      Object.assign(org, {
        status: 'active',
        suspendedAt: null,
        suspensionReason: null,
      });
      return send(res, 200, shopDto(org));
    }
    const requestMatch =
      /^\/api\/v1\/admin\/plan-requests\/([^/]+)\/(approve|reject)$/.exec(path);
    if (requestMatch) {
      const org = orgs.find(
        (o) => state.subscriptions[o.id].pending?.id === requestMatch[1],
      );
      if (!org)
        return apiError(
          res,
          404,
          'PLAN_REQUEST_NOT_FOUND',
          'Demande introuvable.',
        );
      const subscription = state.subscriptions[org.id];
      if (subscription.pending.status)
        return apiError(
          res,
          409,
          'PLAN_REQUEST_NOT_PENDING',
          'Cette demande a déjà été traitée ou annulée.',
        );
      const { note = '' } = await readJson(req);
      const dto = requestDto(org);
      if (requestMatch[2] === 'approve')
        subscription.planKey = subscription.pending.planKey;
      Object.assign(subscription.pending, {
        status: requestMatch[2] === 'approve' ? 'done' : 'rejected',
        note,
        resolvedAt: new Date().toISOString(),
      });
      return send(res, 200, {
        ...dto,
        status: subscription.pending.status,
        note,
      });
    }
    if (path === '/api/v1/admin/login-ads' && req.method === 'GET')
      return send(
        res,
        200,
        state.loginAds.filter(
          (ad) => !ad.archivedAt || url.searchParams.get('archived'),
        ),
      );
    if (path === '/api/v1/admin/login-ads' && req.method === 'POST') {
      const body = await readJson(req);
      if (!body.title?.trim())
        return apiError(res, 400, 'VALIDATION_FAILED', 'Données invalides.');
      const now = new Date().toISOString();
      const ad = {
        id: randomUUID(),
        title: body.title.trim(),
        body: body.body ?? '',
        linkUrl: body.linkUrl ?? null,
        linkLabel: body.linkLabel ?? '',
        startsOn: body.startsOn ?? null,
        endsOn: body.endsOn ?? null,
        active: body.active ?? true,
        position: body.position ?? 0,
        imageVersion: null,
        shownNow: body.active ?? true,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      state.loginAds.push(ad);
      return send(res, 201, ad);
    }
    const loginAdArchive =
      /^\/api\/v1\/admin\/login-ads\/([^/]+)\/archive$/.exec(path);
    if (loginAdArchive && req.method === 'POST') {
      const ad = state.loginAds.find((a) => a.id === loginAdArchive[1]);
      if (!ad || ad.archivedAt)
        return apiError(res, 404, 'LOGIN_AD_NOT_FOUND', 'Annonce introuvable.');
      ad.archivedAt = new Date().toISOString();
      ad.shownNow = false;
      return send(res, 200, ad);
    }
    if (path === '/api/v1/admin/feedback' && req.method === 'GET') {
      const status = url.searchParams.get('status');
      return send(
        res,
        200,
        state.feedback
          .filter((f) => !status || f.status === status)
          .reverse()
          .map(({ organizationId, authorId, ...f }) => ({
            ...f,
            shop: {
              id: organizationId,
              name: state.organizations[organizationId].name,
            },
            author: userById(authorId).email,
          })),
      );
    }
    const feedbackMatch = /^\/api\/v1\/admin\/feedback\/([^/]+)$/.exec(path);
    if (feedbackMatch && req.method === 'POST') {
      const feedback = state.feedback.find((f) => f.id === feedbackMatch[1]);
      if (!feedback)
        return apiError(res, 404, 'FEEDBACK_NOT_FOUND', 'Message introuvable.');
      const body = await readJson(req);
      feedback.status = body.status;
      if (body.answer && !feedback.answer) {
        feedback.answer = body.answer;
        feedback.answeredAt = new Date().toISOString();
      }
      const { organizationId, authorId, ...f } = feedback;
      return send(res, 200, {
        ...f,
        shop: {
          id: organizationId,
          name: state.organizations[organizationId].name,
        },
        author: userById(authorId).email,
      });
    }
    return apiError(res, 404, 'NOT_FOUND', 'Introuvable.');
  }
  if (handlePush({ req, res, path, send })) return;
  if (path === '/api/v1/me' && req.method === 'GET') {
    return send(res, 200, {
      id: user.id,
      email: user.email,
      phone: user.phone ?? null,
      displayName: null,
      locale: 'fr',
      platformAdmin: user.id === USERS.binta.id,
      timezone: 'UTC',
      organizations: orgsOf(user.id),
    });
  }

  if (path === '/api/v1/organizations' && req.method === 'POST') {
    const body = await readJson(req);
    const id = randomUUID();
    const now = new Date().toISOString();
    state.organizations[id] = {
      id,
      name: body.name,
      slug: `org-${id.slice(0, 6)}`,
      status: 'active',
      timezone: body.timezone ?? 'UTC',
      defaultCurrency: body.defaultCurrency ?? 'XOF',
      phone: body.phone ?? '',
      logoVersion: null,
      documentColor: '#6d28d9',
      offer: body.offer ?? 'products',
      trade: null,
      activity: '',
      hiddenSections: body.hiddenSections ?? [],
      countsStockByDefault: body.countsStockByDefault ?? true,
      ordersEnabled: false,
      createdAt: now,
      updatedAt: now,
    };
    state.memberships.push({
      organizationId: id,
      userId: user.id,
      role: 'owner',
      status: 'active',
      maxDiscountBasisPoints: null,
      joinedAt: now,
    });
    return send(res, 201, {
      ...state.organizations[id],
      role: 'owner',
      maxDiscountBasisPoints: null,
      platformAccess: false,
    });
  }

  if (
    (path === '/api/v1/invitations/preview' ||
      path === '/api/v1/invitations/accept') &&
    req.method === 'POST'
  ) {
    const { token } = await readJson(req);
    const invitation = state.invitations.find((i) => i.token === token);
    if (!invitation)
      return apiError(
        res,
        404,
        'INVITATION_NOT_FOUND',
        'Invitation introuvable.',
      );
    const dto = invitationDto(invitation);
    if (path.endsWith('/preview')) {
      return send(res, 200, {
        organizationName: state.organizations[invitation.organizationId].name,
        phone: invitation.phone,
        email: null,
        role: invitation.role,
        status: dto.status,
        expiresAt: invitation.expiresAt,
        contactMatches: invitation.phone === user.phone,
      });
    }
    if (dto.status !== 'pending')
      return apiError(res, 410, 'INVITATION_EXPIRED', 'Invitation expirée.');
    if (invitation.phone !== user.phone)
      return apiError(
        res,
        403,
        'INVITATION_CONTACT_MISMATCH',
        'Cette invitation est destinée à un autre numéro de téléphone.',
      );
    invitation.status = 'accepted';
    state.memberships.push({
      organizationId: invitation.organizationId,
      userId: user.id,
      role: invitation.role,
      status: 'active',
      maxDiscountBasisPoints: null,
      joinedAt: new Date().toISOString(),
    });
    recordAudit(
      invitation.organizationId,
      user.id,
      'invitation.accepted',
      invitation.id,
      { phone: invitation.phone, role: invitation.role },
    );
    return send(res, 201, {
      ...state.organizations[invitation.organizationId],
      role: invitation.role,
    });
  }

  // Tenant-scoped routes: same rules as the real TenantGuard.
  const orgId = req.headers['x-organization-id'];
  const membership = state.memberships.find(
    (m) =>
      m.organizationId === orgId &&
      m.userId === user.id &&
      m.status === 'active',
  );
  if (!membership)
    return apiError(
      res,
      404,
      'ORGANIZATION_NOT_FOUND',
      'Organisation introuvable.',
    );
  const canManage = membership.role === 'owner' || membership.role === 'admin';

  // « Ma vitrine », read only: a storefront not turned on yet.
  if (path === '/api/v1/storefront' && req.method === 'GET')
    return send(res, 200, {
      enabled: false,
      slug: null,
      suggestedSlug: 'chez-aissatou',
      tagline: '',
      landmark: '',
      hours: '',
      whatsapp: '',
      indexable: false,
      visibleArticles: 0,
      articles: 0,
      week: { visits: 0, ordersSent: 0, ordersAccepted: 0 },
      toConfirm: 0,
    });
  if (path === '/api/v1/organizations/current' && req.method === 'GET')
    return send(res, 200, state.organizations[orgId]);
  if (path === '/api/v1/organizations/current' && req.method === 'PATCH') {
    if (!canManage)
      return apiError(
        res,
        403,
        'PERMISSION_DENIED',
        'Votre rôle ne permet pas cette action.',
      );
    const body = await readJson(req);
    const org = state.organizations[orgId];
    Object.assign(org, body, { updatedAt: new Date().toISOString() });
    state.audit.push({
      id: String(state.nextAuditId++),
      organizationId: orgId,
      actorType: 'user',
      actorId: user.id,
      action: 'organization.updated',
      targetType: 'organization',
      targetId: orgId,
      metadata: {},
      requestId: 'req-patch',
      createdAt: new Date().toISOString(),
    });
    return send(res, 200, org);
  }
  const markPath =
    /^\/api\/v1\/organizations\/current\/marks\/(signature|stamp)$/.exec(path);
  if (markPath) {
    if (!canManage) return forbidden(res);
    const org = state.organizations[orgId];
    const field = `${markPath[1]}Version`;
    state.marks = state.marks ?? {};
    const key = `${orgId}:${markPath[1]}`;
    if (req.method === 'GET') {
      if (!state.marks[key])
        return apiError(res, 404, 'MARK_NOT_FOUND', 'Pas d’image.');
      res.writeHead(200, { 'Content-Type': state.marks[key].type });
      return res.end(state.marks[key].data);
    }
    if (req.method === 'PUT') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      state.marks[key] = {
        type: req.headers['content-type'],
        data: Buffer.concat(chunks),
      };
      org[field] = String(Date.now());
    } else {
      delete state.marks[key];
      org[field] = null;
    }
    return send(res, 200, org);
  }
  if (path === '/api/v1/organizations/current/logo') {
    const org = state.organizations[orgId];
    if (req.method === 'GET') {
      if (!state.logos?.[orgId])
        return apiError(res, 404, 'LOGO_NOT_FOUND', 'Pas de logo.');
      res.writeHead(200, { 'Content-Type': state.logos[orgId].type });
      return res.end(state.logos[orgId].data);
    }
    if (!canManage) return forbidden(res);
    if (req.method === 'PUT') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      state.logos = {
        ...state.logos,
        [orgId]: {
          type: req.headers['content-type'],
          data: Buffer.concat(chunks),
        },
      };
      org.logoVersion = String(Date.now());
    } else {
      delete state.logos?.[orgId];
      org.logoVersion = null;
    }
    return send(res, 200, org);
  }
  if (path === '/api/v1/organizations/current/members') {
    return send(
      res,
      200,
      state.memberships
        .filter((m) => m.organizationId === orgId)
        .map((m) => {
          const member = Object.values(USERS).find((u) => u.id === m.userId);
          return {
            userId: m.userId,
            email: contactOf(member),
            displayName: null,
            role: m.role,
            status: m.status,
            maxDiscountBasisPoints: m.maxDiscountBasisPoints ?? null,
            joinedAt: m.joinedAt,
          };
        }),
    );
  }
  if (path === '/api/v1/organizations/current/invitations') {
    if (!canManage) return forbidden(res);
    if (req.method === 'GET')
      return send(
        res,
        200,
        state.invitations
          .filter((i) => i.organizationId === orgId && i.status === 'pending')
          .map(invitationDto),
      );
    const body = await readJson(req);
    const phone = String(body.phone ?? '');
    if (!/^[1-9][0-9]{7,14}$/.test(phone))
      return apiError(res, 400, 'VALIDATION_FAILED', 'Numéro invalide.');
    const alreadyMember = state.memberships.some(
      (m) => m.organizationId === orgId && userById(m.userId)?.phone === phone,
    );
    if (alreadyMember)
      return apiError(
        res,
        409,
        'ALREADY_MEMBER',
        'Cette personne est déjà membre de l’organisation.',
      );
    if (
      state.invitations.some(
        (i) =>
          i.organizationId === orgId &&
          i.phone === phone &&
          i.status === 'pending',
      )
    )
      return apiError(
        res,
        409,
        'INVITATION_PENDING',
        'Une invitation est déjà en attente pour ce numéro.',
      );
    const now = Date.now();
    const invitation = {
      id: randomUUID(),
      organizationId: orgId,
      phone,
      role: body.role,
      status: 'pending',
      token: randomBytes(32).toString('base64url'),
      invitedBy: user.id,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(
        now + state.organizations[orgId].invitationTtlHours * 3600_000,
      ).toISOString(),
    };
    state.invitations.push(invitation);
    recordAudit(orgId, user.id, 'invitation.created', invitation.id, {
      phone,
      role: body.role,
    });
    return send(res, 201, {
      invitation: invitationDto(invitation),
      token: invitation.token,
    });
  }
  const revoke =
    /^\/api\/v1\/organizations\/current\/invitations\/([^/]+)\/revoke$/.exec(
      path,
    );
  if (revoke && req.method === 'POST') {
    if (!canManage) return forbidden(res);
    const invitation = state.invitations.find(
      (i) => i.id === revoke[1] && i.organizationId === orgId,
    );
    if (!invitation)
      return apiError(
        res,
        404,
        'INVITATION_NOT_FOUND',
        'Invitation introuvable.',
      );
    invitation.status = 'revoked';
    recordAudit(orgId, user.id, 'invitation.revoked', invitation.id, {
      phone: invitation.phone,
    });
    return send(res, 200, invitationDto(invitation));
  }
  const member = /^\/api\/v1\/organizations\/current\/members\/([^/]+)$/.exec(
    path,
  );
  if (member && req.method === 'PATCH') {
    if (!canManage) return forbidden(res);
    const target = state.memberships.find(
      (m) => m.organizationId === orgId && m.userId === member[1],
    );
    if (!target)
      return apiError(res, 404, 'MEMBER_NOT_FOUND', 'Membre introuvable.');
    const body = await readJson(req);
    const refusal = memberChangeRefusal(
      { userId: user.id, role: membership.role },
      target,
      body,
    );
    if (refusal)
      return apiError(res, 403, refusal, 'Modification non autorisée.');
    if (body.role && body.role !== target.role) {
      recordAudit(orgId, user.id, 'member.role_changed', target.userId, {
        from: target.role,
        to: body.role,
      });
      target.role = body.role;
    }
    if (body.status && body.status !== target.status) {
      recordAudit(
        orgId,
        user.id,
        body.status === 'disabled' ? 'member.disabled' : 'member.reactivated',
        target.userId,
        {},
      );
      target.status = body.status;
    }
    const profile = userById(target.userId);
    return send(res, 200, {
      userId: target.userId,
      email: contactOf(profile),
      displayName: null,
      role: target.role,
      status: target.status,
      joinedAt: target.joinedAt,
    });
  }
  if (
    await handleNotifications({
      req,
      res,
      path,
      user,
      orgId,
      role: membership.role,
      send,
      apiError,
      readJson,
      forbidden,
    })
  )
    return;
  if (
    await handleSales({
      req,
      res,
      path,
      url,
      user,
      orgId,
      role: membership.role,
      timeZone: state.organizations[orgId].timezone,
      organization: state.organizations[orgId],
      send,
      apiError,
      readJson,
      forbidden,
      userById,
    })
  )
    return;
  if (
    await handleDocuments({
      req,
      res,
      url,
      path,
      orgId,
      role: membership.role,
      organization: state.organizations[orgId],
      send,
      apiError,
      readJson,
      forbidden,
    })
  )
    return;
  if (path === '/api/v1/feedback') {
    const dto = (f) => ({
      id: f.id,
      kind: f.kind,
      message: f.message,
      page: f.page,
      status: f.status,
      answer: f.answer,
      answeredAt: f.answeredAt,
      createdAt: f.createdAt,
    });
    if (req.method === 'GET')
      return send(
        res,
        200,
        state.feedback
          .filter((f) => f.organizationId === orgId && f.authorId === user.id)
          .reverse()
          .map(dto),
      );
    const body = await readJson(req);
    if (
      !['problem', 'idea', 'question'].includes(body.kind) ||
      !body.message?.trim()
    )
      return send(res, 400, {
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Données invalides.',
          details: [{ path: 'message', message: 'Écrivez votre message' }],
        },
      });
    const feedback = {
      id: randomUUID(),
      organizationId: orgId,
      authorId: user.id,
      kind: body.kind,
      message: body.message.trim(),
      page: (body.page ?? '').split('?')[0],
      status: 'new',
      answer: '',
      answeredAt: null,
      createdAt: new Date().toISOString(),
    };
    state.feedback.push(feedback);
    return send(res, 201, dto(feedback));
  }
  if (path.startsWith('/api/v1/subscription')) {
    const subscription = state.subscriptions[orgId];
    const role = membership.role;
    if (!['owner', 'admin'].includes(role)) return forbidden(res);
    const plan = (key) => PLANS.find((p) => p.key === key);
    const dto = () => ({
      plan: plan(subscription.planKey),
      startedAt: '2026-10-01T09:00:00.000Z',
      usage: {
        products: 2,
        members: state.memberships.filter(
          (m) => m.organizationId === orgId && m.status === 'active',
        ).length,
        devices: 0,
      },
      limits: plan(subscription.planKey).limits,
      payment: { wave: '76 905 58 52', orangeMoney: null },
      pendingRequest:
        subscription.pending && !subscription.pending.status
          ? {
              id: subscription.pending.id,
              plan: plan(subscription.pending.planKey),
              period: subscription.pending.period ?? 'month',
              createdAt: subscription.pending.createdAt,
            }
          : null,
      period: subscription.period,
      currentPeriodEnd: subscription.currentPeriodEnd,
      autoRenew: subscription.autoRenew,
      lifetime: subscription.lifetime,
      invoices: subscription.invoices,
    });
    if (path === '/api/v1/subscription' && req.method === 'GET')
      return send(res, 200, dto());
    if (role !== 'owner') return forbidden(res);
    if (path === '/api/v1/subscription' && req.method === 'PATCH') {
      const { autoRenew } = await readJson(req);
      subscription.autoRenew = autoRenew;
      return send(res, 200, dto());
    }
    if (path === '/api/v1/subscription/requests' && req.method === 'POST') {
      const { planKey, period = 'month' } = await readJson(req);
      if (!plan(planKey))
        return apiError(res, 400, 'VALIDATION_FAILED', 'Offre inconnue.');
      if (planKey === subscription.planKey && period === subscription.period)
        return apiError(
          res,
          409,
          'ALREADY_ON_PLAN',
          `La boutique est déjà sur l’offre ${plan(planKey).name}.`,
        );
      if (subscription.pending && !subscription.pending.status)
        return apiError(
          res,
          409,
          'PLAN_CHANGE_PENDING',
          'Une demande de changement d’offre est déjà en cours : annulez-la pour en faire une autre.',
        );
      subscription.pending = {
        id: randomUUID(),
        planKey,
        period,
        createdAt: new Date().toISOString(),
      };
      return send(res, 201, dto());
    }
    if (
      path === '/api/v1/subscription/requests/cancel' &&
      req.method === 'POST'
    ) {
      if (!subscription.pending || subscription.pending.status)
        return apiError(
          res,
          409,
          'NO_PENDING_REQUEST',
          'Aucune demande de changement d’offre en cours.',
        );
      subscription.pending = null;
      return send(res, 200, dto());
    }
  }
  if (
    await handleTreasury({
      req,
      res,
      path,
      url,
      user,
      orgId,
      role: membership.role,
      organization: state.organizations[orgId],
      send,
      apiError,
      readJson,
      forbidden,
    })
  )
    return;
  if (
    await handleCatalog({
      req,
      res,
      path,
      url,
      user,
      orgId,
      role: membership.role,
      canManage,
      send,
      apiError,
      readJson,
      forbidden,
      userById,
    })
  )
    return;
  if (path === '/api/v1/audit-logs') {
    if (!canManage)
      return apiError(
        res,
        403,
        'PERMISSION_DENIED',
        'Votre rôle ne permet pas cette action.',
      );
    const limit = Number(url.searchParams.get('limit') ?? 25);
    const cursor = url.searchParams.get('cursor');
    const rows = state.audit
      .filter(
        (e) =>
          e.organizationId === orgId &&
          (!cursor || Number(e.id) < Number(cursor)),
      )
      .sort((a, b) => Number(b.id) - Number(a.id));
    const page = rows.slice(0, limit);
    return send(res, 200, {
      data: page,
      nextCursor: rows.length > limit ? page.at(-1).id : null,
    });
  }
  return apiError(res, 404, 'NOT_FOUND', 'Introuvable.');
});

server.listen(PORT, () => console.log(`fake backend on ${ORIGIN}`));
