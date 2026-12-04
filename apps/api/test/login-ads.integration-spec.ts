import type { TestContext, TestUser } from './support/app.js';
import { createTestContext } from './support/app.js';

// Smallest valid PNG (1 × 1, transparent).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const isoDay = (offsetDays: number) =>
  new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

describe('Announcements of the sign-in page', () => {
  let ctx: TestContext;
  let alice: TestUser; // owner of a shop, not of the platform
  let zed: TestUser; // platform administrator
  let acmeId: string;

  const as = (user: TestUser) => ({ Authorization: `Bearer ${user.token}` });
  const create = (body: object) =>
    ctx
      .http()
      .post('/api/v1/admin/login-ads')
      .set(as(zed))
      .send({ title: 'Wave à 1 %', ...body });
  const shown = async () =>
    (await ctx.http().get('/api/v1/public/login-ads').expect(200)).body;

  beforeAll(async () => {
    ctx = await createTestContext();
    [alice, zed] = await Promise.all([ctx.createUser(), ctx.platformAdmin()]);
    acmeId = (
      await ctx
        .http()
        .post('/api/v1/organizations')
        .set(as(alice))
        .send({ name: 'Acme Dakar' })
        .expect(201)
    ).body.id;
    // Each test file shares the database: start from no announcement.
    await ctx.admin.query(
      `update app.login_ads set archived_at = now() where archived_at is null`,
    );
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('keeps writing to the platform, even for a shop owner with their shop', async () => {
    const res = await ctx
      .http()
      .post('/api/v1/admin/login-ads')
      .set({ ...as(alice), 'X-Organization-Id': acmeId })
      .send({ title: 'Pub de boutique' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PLATFORM_ADMIN_REQUIRED');
  });

  it('shows to anyone, without session, only the announcements of today', async () => {
    const live = (
      await create({
        title: 'Encaissez par Wave',
        body: 'Sans frais le premier mois.',
        linkUrl: 'https://example.com/wave',
        linkLabel: 'En savoir plus',
        position: 2,
      }).expect(201)
    ).body;
    const first = (
      await create({ title: 'En premier', position: 1 }).expect(201)
    ).body;
    await create({ title: 'Éteinte', active: false }).expect(201);
    await create({ title: 'Demain', startsOn: isoDay(1) }).expect(201);
    await create({
      title: 'Finie',
      startsOn: isoDay(-10),
      endsOn: isoDay(-1),
    }).expect(201);
    const lastDay = (
      await create({ title: 'Dernier jour', endsOn: isoDay(0), position: 3 })
    ).body;
    const archived = (await create({ title: 'Archivée' }).expect(201)).body;
    await ctx
      .http()
      .post(`/api/v1/admin/login-ads/${archived.id}/archive`)
      .set(as(zed))
      .expect(200);

    const body = await shown();
    expect(body.ads.map((a: { title: string }) => a.title)).toEqual([
      'En premier',
      'Encaissez par Wave',
      'Dernier jour',
    ]);
    expect(body.rotationSeconds).toBe(8);
    // Only what a visitor may see.
    expect(Object.keys(body.ads[1]).sort()).toEqual([
      'body',
      'id',
      'imageVersion',
      'linkLabel',
      'linkUrl',
      'title',
    ]);
    expect(body.ads[1]).toMatchObject({
      id: live.id,
      linkUrl: 'https://example.com/wave',
      imageVersion: null,
    });

    const list = (
      await ctx.http().get('/api/v1/admin/login-ads').set(as(zed)).expect(200)
    ).body as { id: string; title: string; shownNow: boolean }[];
    expect(list.find((a) => a.id === first.id)?.shownNow).toBe(true);
    expect(list.find((a) => a.title === 'Demain')?.shownNow).toBe(false);
    expect(list.find((a) => a.id === lastDay.id)?.shownNow).toBe(true);
    expect(list.some((a) => a.id === archived.id)).toBe(false);
    const all = (
      await ctx
        .http()
        .get('/api/v1/admin/login-ads?archived=include')
        .set(as(zed))
        .expect(200)
    ).body as { id: string; archivedAt: string | null }[];
    expect(all.find((a) => a.id === archived.id)?.archivedAt).not.toBeNull();
  });

  it('follows the number shown and the pace set by the platform', async () => {
    await ctx.admin.query(
      `update app.platform_settings
         set login_ad_max_shown = 2, login_ad_rotation_seconds = 12`,
    );
    try {
      const body = await shown();
      expect(body.ads).toHaveLength(2);
      expect(body.rotationSeconds).toBe(12);
    } finally {
      await ctx.admin.query(
        `update app.platform_settings
           set login_ad_max_shown = 5, login_ad_rotation_seconds = 8`,
      );
    }
  });

  it('refuses links that are not https, and a button without link', async () => {
    for (const linkUrl of [
      'javascript:alert(1)',
      'http://example.com',
      'data:text/html,x',
      'https://exa mple.com',
    ]) {
      const res = await create({ linkUrl }).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    await create({ linkLabel: 'Voir' }).expect(400);
    await create({ startsOn: isoDay(2), endsOn: isoDay(1) }).expect(400);
    await create({ title: '' }).expect(400);
    await create({ title: 'x'.repeat(81) }).expect(400);
  });

  it('serves the image of a shown announcement only, and keeps a trace', async () => {
    const ad = (await create({ title: 'Avec image' }).expect(201)).body;
    await ctx
      .http()
      .put(`/api/v1/admin/login-ads/${ad.id}/image`)
      .set({ ...as(zed), 'Content-Type': 'image/jpeg' })
      .send(PNG)
      .expect(400);
    const withImage = (
      await ctx
        .http()
        .put(`/api/v1/admin/login-ads/${ad.id}/image`)
        .set({ ...as(zed), 'Content-Type': 'image/png' })
        .send(PNG)
        .expect(200)
    ).body;
    expect(withImage.imageVersion).toMatch(/^[0-9a-f]{16}$/);

    const image = await ctx
      .http()
      .get(`/api/v1/public/login-ads/${ad.id}/image`)
      .expect(200);
    expect(image.headers['content-type']).toBe('image/png');
    expect(Buffer.from(image.body).equals(PNG)).toBe(true);

    // Switched off: the image is no longer public, the platform still sees it.
    await ctx
      .http()
      .patch(`/api/v1/admin/login-ads/${ad.id}`)
      .set(as(zed))
      .send({ title: 'Avec image', active: false })
      .expect(200);
    await ctx.http().get(`/api/v1/public/login-ads/${ad.id}/image`).expect(404);
    await ctx
      .http()
      .get(`/api/v1/admin/login-ads/${ad.id}/image`)
      .set(as(zed))
      .expect(200);

    const removed = (
      await ctx
        .http()
        .delete(`/api/v1/admin/login-ads/${ad.id}/image`)
        .set(as(zed))
        .expect(200)
    ).body;
    expect(removed.imageVersion).toBeNull();

    const { rows } = await ctx.admin.query<{ action: string }>(
      `select action from app.audit_logs
        where target_type = 'login_ad' and target_id = $1 order by id`,
      [ad.id],
    );
    expect(rows.map((r) => r.action)).toEqual([
      'login_ad.created',
      'login_ad.image_changed',
      'login_ad.updated',
      'login_ad.image_removed',
    ]);
  });

  it('no longer changes an archived announcement', async () => {
    const ad = (await create({ title: 'À archiver' }).expect(201)).body;
    await ctx
      .http()
      .post(`/api/v1/admin/login-ads/${ad.id}/archive`)
      .set(as(zed))
      .expect(200);
    await ctx
      .http()
      .patch(`/api/v1/admin/login-ads/${ad.id}`)
      .set(as(zed))
      .send({ title: 'Revenue' })
      .expect(404);
    await ctx
      .http()
      .post(`/api/v1/admin/login-ads/${ad.id}/archive`)
      .set(as(zed))
      .expect(404);
    await ctx
      .http()
      .get('/api/v1/public/login-ads/not-a-uuid/image')
      .expect(404);
  });
});
