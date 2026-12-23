import type { TestContext, TestUser } from './support/app.js';
import { createTestContext } from './support/app.js';

describe('Organizations, memberships and tenant isolation', () => {
  let ctx: TestContext;
  let alice: TestUser; // owner of Acme
  let bob: TestUser; // owner of Globex, stranger to Acme
  let carol: TestUser; // plain member of Acme
  let acmeId: string;
  let globexId: string;

  const as = (user: TestUser, orgId?: string) => {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${user.token}`,
    };
    if (orgId) headers['X-Organization-Id'] = orgId;
    return headers;
  };

  beforeAll(async () => {
    ctx = await createTestContext();
    [alice, bob, carol] = await Promise.all([
      ctx.createUser(),
      ctx.createUser(),
      ctx.createUser(),
    ]);

    const acme = await ctx
      .http()
      .post('/api/v1/organizations')
      .set(as(alice))
      .send({ name: 'Acme Dakar', timezone: 'Africa/Dakar' })
      .expect(201);
    acmeId = acme.body.id;

    const globex = await ctx
      .http()
      .post('/api/v1/organizations')
      .set(as(bob))
      .send({ name: 'Globex' })
      .expect(201);
    globexId = globex.body.id;

    await ctx.admin.query(
      `insert into app.organization_memberships (organization_id, user_id, role)
       values ($1, $2, 'member')`,
      [acmeId, carol.id],
    );
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('authentication', () => {
    it('rejects requests without a token', async () => {
      const res = await ctx.http().get('/api/v1/me').expect(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
      await ctx
        .http()
        .post('/api/v1/organizations')
        .send({ name: 'X Corp' })
        .expect(401);
    });

    it('rejects a malformed authorization header', async () => {
      await ctx
        .http()
        .get('/api/v1/me')
        .set('Authorization', 'Basic abc')
        .expect(401);
    });

    it('keeps health endpoints public', async () => {
      await ctx.http().get('/api/v1/health').expect(200);
      const res = await ctx.http().get('/api/v1/health/ready').expect(200);
      expect(res.body).toEqual({
        status: 'ready',
        database: 'ok',
        auth: 'ok',
      });
    });
  });

  describe('organization creation', () => {
    it('makes the creator owner and lists it in /me', async () => {
      const res = await ctx.http().get('/api/v1/me').set(as(alice)).expect(200);
      expect(res.body.email).toBe(alice.email);
      expect(res.body.organizations).toEqual([
        expect.objectContaining({
          id: acmeId,
          name: 'Acme Dakar',
          role: 'owner',
          timezone: 'Africa/Dakar',
          defaultCurrency: 'XOF',
        }),
      ]);
    });

    it('records organization.created in the audit log', async () => {
      const { rows } = await ctx.admin.query(
        `select actor_id, action, target_id from app.audit_logs
         where organization_id = $1 and action = 'organization.created'`,
        [acmeId],
      );
      expect(rows).toEqual([
        {
          actor_id: alice.id,
          action: 'organization.created',
          target_id: acmeId,
        },
      ]);
    });

    it('validates input server-side', async () => {
      const short = await ctx
        .http()
        .post('/api/v1/organizations')
        .set(as(alice))
        .send({ name: 'A' })
        .expect(400);
      expect(short.body.error.code).toBe('VALIDATION_FAILED');
      expect(short.body.error.details[0].path).toBe('name');

      // Mass assignment: clients cannot set server-owned fields.
      await ctx
        .http()
        .post('/api/v1/organizations')
        .set(as(alice))
        .send({ name: 'Acme 2', status: 'suspended', created_by: bob.id })
        .expect(400);
    });
  });

  describe('tenant resolution', () => {
    it('requires a valid X-Organization-Id header', async () => {
      const missing = await ctx
        .http()
        .get('/api/v1/organizations/current')
        .set(as(alice))
        .expect(400);
      expect(missing.body.error.code).toBe('ORGANIZATION_HEADER_INVALID');
      await ctx
        .http()
        .get('/api/v1/organizations/current')
        .set({ ...as(alice), 'X-Organization-Id': 'not-a-uuid' })
        .expect(400);
    });

    it('serves the organization to its owner', async () => {
      const res = await ctx
        .http()
        .get('/api/v1/organizations/current')
        .set(as(alice, acmeId))
        .expect(200);
      expect(res.body.name).toBe('Acme Dakar');
    });
  });

  describe('isolation between organizations', () => {
    const tenantRoutes = [
      ['get', '/api/v1/organizations/current'],
      ['get', '/api/v1/organizations/current/members'],
      ['get', '/api/v1/audit-logs'],
    ] as const;

    it.each(tenantRoutes)(
      'answers 404 to a non-member on %s %s',
      async (method, path) => {
        const res = await ctx
          .http()
          [method](path)
          .set(as(bob, acmeId))
          .expect(404);
        expect(res.body.error.code).toBe('ORGANIZATION_NOT_FOUND');
      },
    );

    it('answers the same 404 for an organization that does not exist', async () => {
      const res = await ctx
        .http()
        .get('/api/v1/organizations/current')
        .set(as(bob, '00000000-0000-4000-8000-000000000000'))
        .expect(404);
      expect(res.body.error.code).toBe('ORGANIZATION_NOT_FOUND');
    });

    it('prevents a non-member from modifying another organization', async () => {
      await ctx
        .http()
        .patch('/api/v1/organizations/current')
        .set(as(bob, acmeId))
        .send({ name: 'Hijacked' })
        .expect(404);
      const { rows } = await ctx.admin.query(
        'select name from app.organizations where id = $1',
        [acmeId],
      );
      expect(rows[0].name).toBe('Acme Dakar');
    });

    it('never lists another organization in /me', async () => {
      const res = await ctx.http().get('/api/v1/me').set(as(bob)).expect(200);
      expect(res.body.organizations.map((o: { id: string }) => o.id)).toEqual([
        globexId,
      ]);
    });

    it('does not leak audit entries across organizations', async () => {
      const res = await ctx
        .http()
        .get('/api/v1/audit-logs')
        .set(as(bob, globexId))
        .expect(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      for (const entry of res.body.data) {
        expect(entry.targetId).not.toBe(acmeId);
      }
    });
  });

  describe('role-based permissions', () => {
    it('lets a member read but not update the organization', async () => {
      await ctx
        .http()
        .get('/api/v1/organizations/current')
        .set(as(carol, acmeId))
        .expect(200);
      const members = await ctx
        .http()
        .get('/api/v1/organizations/current/members')
        .set(as(carol, acmeId))
        .expect(200);
      expect(members.body.map((m: { role: string }) => m.role).sort()).toEqual([
        'member',
        'owner',
      ]);

      const denied = await ctx
        .http()
        .patch('/api/v1/organizations/current')
        .set(as(carol, acmeId))
        .send({ name: 'Renamed by member' })
        .expect(403);
      expect(denied.body.error.code).toBe('PERMISSION_DENIED');
      await ctx
        .http()
        .get('/api/v1/audit-logs')
        .set(as(carol, acmeId))
        .expect(403);
    });

    it('cuts access as soon as a membership is disabled', async () => {
      const dave = await ctx.createUser();
      await ctx.admin.query(
        `insert into app.organization_memberships (organization_id, user_id, role, status)
         values ($1, $2, 'admin', 'disabled')`,
        [acmeId, dave.id],
      );
      await ctx
        .http()
        .get('/api/v1/organizations/current')
        .set(as(dave, acmeId))
        .expect(404);
    });

    it('denies access to a suspended organization', async () => {
      const erin = await ctx.createUser();
      const created = await ctx
        .http()
        .post('/api/v1/organizations')
        .set(as(erin))
        .send({ name: 'Suspended Co' })
        .expect(201);
      await ctx.admin.query(
        `update app.organizations
            set status = 'suspended', suspended_at = now(), suspension_reason = 'Test'
          where id = $1`,
        [created.body.id],
      );
      await ctx
        .http()
        .get('/api/v1/organizations/current')
        .set(as(erin, created.body.id))
        .expect(404);
    });
  });

  describe('organization update and audit trail', () => {
    it('updates as owner and records the exact changes', async () => {
      const res = await ctx
        .http()
        .patch('/api/v1/organizations/current')
        .set(as(alice, acmeId))
        .send({ name: 'Acme Sénégal', defaultCurrency: 'EUR' })
        .expect(200);
      expect(res.body).toMatchObject({
        name: 'Acme Sénégal',
        defaultCurrency: 'EUR',
      });

      const audit = await ctx
        .http()
        .get('/api/v1/audit-logs?limit=1')
        .set(as(alice, acmeId))
        .expect(200);
      expect(audit.body.data).toHaveLength(1);
      expect(audit.body.data[0]).toMatchObject({
        action: 'organization.updated',
        actorType: 'user',
        actorId: alice.id,
        metadata: {
          changes: {
            name: { from: 'Acme Dakar', to: 'Acme Sénégal' },
            defaultCurrency: { from: 'XOF', to: 'EUR' },
          },
        },
      });
      expect(audit.body.data[0].requestId).toBeTruthy();
      expect(audit.body.nextCursor).toBe(audit.body.data[0].id);

      const next = await ctx
        .http()
        .get(`/api/v1/audit-logs?limit=1&cursor=${audit.body.nextCursor}`)
        .set(as(alice, acmeId))
        .expect(200);
      expect(next.body.data[0].action).toBe('organization.created');
      expect(next.body.nextCursor).toBeNull();
    });

    it('rejects an empty or invalid patch', async () => {
      await ctx
        .http()
        .patch('/api/v1/organizations/current')
        .set(as(alice, acmeId))
        .send({})
        .expect(400);
      await ctx
        .http()
        .patch('/api/v1/organizations/current')
        .set(as(alice, acmeId))
        .send({ timezone: 'Nowhere/City' })
        .expect(400);
    });
  });

  describe('creating a shop', () => {
    it('keeps the owner’s full name and the phone of the shop', async () => {
      const dora = await ctx.createUser();
      const shop = await ctx
        .http()
        .post('/api/v1/organizations')
        .set(as(dora))
        .send({
          name: 'Dora',
          ownerName: 'Dora Faye',
          phone: '+221 77 000 00 00',
        })
        .expect(201);
      expect(shop.body.phone).toBe('+221 77 000 00 00');
      expect(shop.body.phoneCountryCode).toBe('221');
      const me = await ctx.http().get('/api/v1/me').set(as(dora)).expect(200);
      expect(me.body.displayName ?? me.body.user?.displayName).toBe(
        'Dora Faye',
      );
    });

    it('sells products by default', async () => {
      const finn = await ctx.createUser();
      const shop = await ctx
        .http()
        .post('/api/v1/organizations')
        .set(as(finn))
        .send({ name: 'Épicerie' })
        .expect(201);
      expect(shop.body.offer).toBe('products');
    });

    it('keeps what the shop sells, to change later by its owner only', async () => {
      const eve = await ctx.createUser();
      const shop = await ctx
        .http()
        .post('/api/v1/organizations')
        .set(as(eve))
        .send({ name: 'Salon', offer: 'services' })
        .expect(201);
      expect(shop.body.offer).toBe('services');
      const id = shop.body.id as string;
      const changed = await ctx
        .http()
        .patch('/api/v1/organizations/current')
        .set(as(eve, id))
        .send({ offer: 'both' })
        .expect(200);
      expect(changed.body.offer).toBe('both');
      await ctx
        .http()
        .patch('/api/v1/organizations/current')
        .set(as(eve, id))
        .send({ offer: 'autre' })
        .expect(400);
      await ctx
        .http()
        .patch('/api/v1/organizations/current')
        .set(as(bob, id))
        .send({ offer: 'products' })
        .expect(404);
    });

    it('takes a trade already open, chosen by its owner only (ADR-085)', async () => {
      const gora = await ctx.createUser();
      const shop = await ctx
        .http()
        .post('/api/v1/organizations')
        .set(as(gora))
        .send({ name: 'Chez Gora' })
        .expect(201);
      // Nothing changes for a shop until its owner chooses.
      expect(shop.body.trade).toBeNull();
      expect(shop.body.activity).toBe('');
      const id = shop.body.id as string;
      const patch = (user: typeof gora, body: object) =>
        ctx
          .http()
          .patch('/api/v1/organizations/current')
          .set(as(user, id))
          .send(body);
      const changed = await patch(gora, {
        trade: 'commerce',
        activity: '  Alimentation générale ',
      }).expect(200);
      expect(changed.body).toMatchObject({
        trade: 'commerce',
        activity: 'Alimentation générale',
      });
      // Drawn, not delivered yet: refused rather than an empty application.
      await patch(gora, { trade: 'pharmacie' }).expect(400);
      await patch(gora, { activity: 'x'.repeat(41) }).expect(400);
      // Another shop's owner does not even see it.
      await patch(bob, { trade: null }).expect(404);
      const back = await patch(gora, { trade: null }).expect(200);
      expect(back.body.trade).toBeNull();
      expect(back.body.activity).toBe('Alimentation générale');
    });

    it('refuses a phone that is not one', async () => {
      await ctx
        .http()
        .post('/api/v1/organizations')
        .set(as(alice))
        .send({ name: 'Faux', phone: 'pas de numéro' })
        .expect(400);
    });
  });

  describe('what a shop shows (ADR-067)', () => {
    it('shows everything and counts stock for a shop that says nothing', async () => {
      const shop = await ctx
        .http()
        .get('/api/v1/organizations/current')
        .set(as(alice, acmeId))
        .expect(200);
      expect(shop.body.hiddenSections).toEqual([]);
      expect(shop.body.countsStockByDefault).toBe(true);
    });

    it('keeps the answers given when the shop is created', async () => {
      const fatou = await ctx.createUser();
      const shop = await ctx
        .http()
        .post('/api/v1/organizations')
        .set(as(fatou))
        .send({
          name: 'Fatou légumes',
          hiddenSections: ['team', 'documents', 'customers', 'team'],
          countsStockByDefault: false,
        })
        .expect(201);
      expect(shop.body.hiddenSections).toEqual([
        'customers',
        'documents',
        'team',
      ]);
      expect(shop.body.countsStockByDefault).toBe(false);
      const me = await ctx.http().get('/api/v1/me').set(as(fatou)).expect(200);
      expect(me.body.organizations[0].hiddenSections).toEqual([
        'customers',
        'documents',
        'team',
      ]);
    });

    it('is changed by who may update the shop, audited', async () => {
      const changed = await ctx
        .http()
        .patch('/api/v1/organizations/current')
        .set(as(alice, acmeId))
        .send({ hiddenSections: ['reports'], countsStockByDefault: false })
        .expect(200);
      expect(changed.body.hiddenSections).toEqual(['reports']);
      expect(changed.body.countsStockByDefault).toBe(false);

      const logs = await ctx
        .http()
        .get('/api/v1/audit-logs?limit=1')
        .set(as(alice, acmeId))
        .expect(200);
      expect(logs.body.data[0].metadata.changes).toEqual({
        hiddenSections: { from: [], to: ['reports'] },
        countsStockByDefault: { from: true, to: false },
      });

      // « Tout afficher »: back to the whole application.
      const all = await ctx
        .http()
        .patch('/api/v1/organizations/current')
        .set(as(alice, acmeId))
        .send({ hiddenSections: [], countsStockByDefault: true })
        .expect(200);
      expect(all.body.hiddenSections).toEqual([]);
    });

    it('refuses a part that does not exist', async () => {
      await ctx
        .http()
        .patch('/api/v1/organizations/current')
        .set(as(alice, acmeId))
        .send({ hiddenSections: ['caisse'] })
        .expect(400);
    });

    it('never changes another shop, nor lets a plain member change it', async () => {
      // A stranger to Acme, with Acme's id: not found, Acme unchanged.
      await ctx
        .http()
        .patch('/api/v1/organizations/current')
        .set(as(bob, acmeId))
        .send({ hiddenSections: ['credit'] })
        .expect(404);
      await ctx
        .http()
        .patch('/api/v1/organizations/current')
        .set(as(carol, acmeId))
        .send({ hiddenSections: ['credit'] })
        .expect(403);
      // Bob's own change stays in Globex.
      await ctx
        .http()
        .patch('/api/v1/organizations/current')
        .set(as(bob, globexId))
        .send({ hiddenSections: ['credit'] })
        .expect(200);
      const acme = await ctx
        .http()
        .get('/api/v1/organizations/current')
        .set(as(alice, acmeId))
        .expect(200);
      expect(acme.body.hiddenSections).toEqual([]);
    });
  });

  describe('signature and stamp of a shop', () => {
    const PNG = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
      'base64',
    );
    const url = (kind: string) => `/api/v1/organizations/current/marks/${kind}`;
    const put = (user: TestUser, orgId: string, kind: string) =>
      ctx
        .http()
        .put(url(kind))
        .set(as(user, orgId))
        .set('Content-Type', 'image/png')
        .send(PNG);
    const read = (user: TestUser, orgId: string, kind: string) =>
      ctx.http().get(url(kind)).set(as(user, orgId));

    it('stores each one apart, and removes it', async () => {
      await read(alice, acmeId, 'stamp').expect(404);
      const saved = await put(alice, acmeId, 'stamp').expect(200);
      expect(saved.body.stampVersion).toMatch(/^[0-9a-f]{16}$/);
      expect(saved.body.signatureVersion).toBeNull();
      await read(alice, acmeId, 'stamp').expect(200);
      await read(alice, acmeId, 'signature').expect(404);
      const removed = await ctx
        .http()
        .delete(url('stamp'))
        .set(as(alice, acmeId))
        .expect(200);
      expect(removed.body.stampVersion).toBeNull();
      await read(alice, acmeId, 'stamp').expect(404);
    });

    it('keeps the originals from sellers and from other shops', async () => {
      await put(alice, acmeId, 'signature').expect(200);
      await read(carol, acmeId, 'signature').expect(403);
      await put(carol, acmeId, 'signature').expect(403);
      await read(bob, acmeId, 'signature').expect(404);
      await read(bob, globexId, 'signature').expect(404);
    });

    it('refuses an unknown kind', async () => {
      await read(alice, acmeId, 'tampon').expect(400);
    });
  });

  describe('logo of a shop', () => {
    /** 1×1 red PNG. */
    const PNG = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
      'base64',
    );
    const put = (user: TestUser, orgId: string, data: Buffer, type: string) =>
      ctx
        .http()
        .put('/api/v1/organizations/current/logo')
        .set(as(user, orgId))
        .set('Content-Type', type)
        .send(data);
    const logo = (user: TestUser, orgId: string) =>
      ctx.http().get('/api/v1/organizations/current/logo').set(as(user, orgId));

    it('stores a logo, serves it to the shop, and removes it', async () => {
      await logo(alice, acmeId).expect(404);
      const saved = await put(alice, acmeId, PNG, 'image/png').expect(200);
      expect(saved.body.logoVersion).toMatch(/^[0-9a-f]{16}$/);
      const served = await logo(carol, acmeId).expect(200);
      expect(served.headers['content-type']).toContain('image/png');
      expect(Buffer.compare(served.body as Buffer, PNG)).toBe(0);

      const removed = await ctx
        .http()
        .delete('/api/v1/organizations/current/logo')
        .set(as(alice, acmeId))
        .expect(200);
      expect(removed.body.logoVersion).toBeNull();
      await logo(alice, acmeId).expect(404);
    });

    it('refuses what is not a readable PNG or JPEG', async () => {
      await put(alice, acmeId, PNG, 'image/jpeg').expect(400);
      await put(
        alice,
        acmeId,
        Buffer.concat([PNG.subarray(0, 12), Buffer.alloc(20)]),
        'image/png',
      ).expect(400);
      await put(
        alice,
        acmeId,
        Buffer.alloc(1024 * 1024, 1),
        'image/png',
      ).expect(413);
    });

    it('is the owner’s to change, and stays inside its shop', async () => {
      await put(alice, acmeId, PNG, 'image/png').expect(200);
      await put(carol, acmeId, PNG, 'image/png').expect(403);
      // A stranger to the shop does not even learn that it exists.
      await put(bob, acmeId, PNG, 'image/png').expect(404);
      await logo(bob, acmeId).expect(404);
      await logo(bob, globexId).expect(404);
      await ctx
        .http()
        .delete('/api/v1/organizations/current/logo')
        .set(as(bob, acmeId))
        .expect(404);
      await logo(carol, acmeId).expect(200);
    });
  });
});
