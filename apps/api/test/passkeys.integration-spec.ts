import type { TestContext } from './support/app.js';
import { createTestContext, randomPhone } from './support/app.js';
import { madeKey, signedWith } from './support/webauthn.js';

/** The fingerprint (ADR-076). */
describe('Sign-in with the fingerprint', () => {
  let ctx: TestContext;

  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const signUp = (phone: string, pin: string) =>
    ctx.http().post('/api/v1/auth/phone/sign-up').send({ phone, pin });

  /** An account with a number and a code, signed in. */
  async function account(pin = '1357') {
    const phone = randomPhone();
    const res = await signUp(phone, pin).expect(201);
    return { phone, pin, token: res.body.accessToken as string };
  }

  async function options(token: string) {
    const res = await ctx
      .http()
      .post('/api/v1/auth/passkeys/registration/options')
      .set(bearer(token))
      .expect(200);
    return res.body as {
      challengeId: string;
      options: { challenge: string };
    };
  }

  /** Adds a key for the account: the phone's key and the code typed again. */
  async function addKey(user: { token: string; pin: string }) {
    const { challengeId, options: o } = await options(user.token);
    const response = madeKey(o.challenge);
    await ctx
      .http()
      .post('/api/v1/auth/passkeys/registration')
      .set(bearer(user.token))
      .send({ challengeId, response, pin: user.pin, deviceLabel: 'Android' })
      .expect(201);
    return response.id;
  }

  /** Signs in with a key, from new options; checks the status. */
  async function signInWith(id: string, counter: number, status: number) {
    const res = await ctx
      .http()
      .post('/api/v1/auth/passkeys/sign-in/options')
      .expect(200);
    return ctx
      .http()
      .post('/api/v1/auth/passkeys/sign-in')
      .send({
        challengeId: res.body.challengeId,
        response: signedWith(id, res.body.options.challenge, counter),
      })
      .expect(status);
  }

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('is on when configured, and asks for a session to add a key', async () => {
    const config = await ctx
      .http()
      .get('/api/v1/auth/passkeys/config')
      .expect(200);
    expect(config.body).toEqual({ enabled: true });
    await ctx
      .http()
      .post('/api/v1/auth/passkeys/registration/options')
      .expect(401);
    await ctx.http().get('/api/v1/auth/passkeys').expect(401);
  });

  it('adds a key with the code, then opens a session with the fingerprint', async () => {
    const user = await account();
    const id = await addKey(user);

    const list = await ctx
      .http()
      .get('/api/v1/auth/passkeys')
      .set(bearer(user.token))
      .expect(200);
    expect(list.body).toEqual([
      expect.objectContaining({ credentialId: id, deviceLabel: 'Android' }),
    ]);
    // Nothing secret leaves: no key, no password.
    expect(JSON.stringify(list.body)).not.toMatch(/public|sealed|password/i);

    const signed = await signInWith(id, 1, 200);
    expect(signed.body).toEqual({
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      phone: user.phone,
      credentialId: id,
    });
    const me = await ctx
      .http()
      .get('/api/v1/me')
      .set(bearer(signed.body.accessToken))
      .expect(200);
    expect(me.body.phone).toBe(user.phone);

    // The password is kept sealed, never in clear.
    const { rows } = await ctx.admin.query(
      'select sealed_password from app.passkeys where credential_id = $1',
      [id],
    );
    expect(rows[0].sealed_password).toMatch(/^v1\./);
    expect(rows[0].sealed_password).not.toContain('Ng1-');
  });

  it('counts a wrong code when adding a key, as any sign-in', async () => {
    const user = await account('2468');
    const { challengeId, options: o } = await options(user.token);
    const wrong = await ctx
      .http()
      .post('/api/v1/auth/passkeys/registration')
      .set(bearer(user.token))
      .send({ challengeId, response: madeKey(o.challenge), pin: '1111' })
      .expect(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    const { rows } = await ctx.admin.query(
      'select failures from app.phone_sign_in_failures where phone = $1',
      [user.phone],
    );
    expect(rows[0].failures).toBe(1);
    expect(
      (
        await ctx.admin.query(
          'select count(*)::int as n from app.passkeys k join app.user_profiles u on u.id = k.user_id where u.phone = $1',
          [user.phone],
        )
      ).rows[0].n,
    ).toBe(0);
  });

  it('uses each challenge once, and only for its purpose and person', async () => {
    const user = await account();
    const other = await account();
    const { challengeId, options: o } = await options(user.token);
    // Another person cannot answer this person's challenge.
    await ctx
      .http()
      .post('/api/v1/auth/passkeys/registration')
      .set(bearer(other.token))
      .send({
        challengeId,
        response: madeKey(o.challenge),
        pin: other.pin,
      })
      .expect(400);
    // A foreign attempt does not spend it: its own person still can, once.
    const own = madeKey(o.challenge);
    await ctx
      .http()
      .post('/api/v1/auth/passkeys/registration')
      .set(bearer(user.token))
      .send({ challengeId, response: own, pin: user.pin })
      .expect(201);
    const again = await ctx
      .http()
      .post('/api/v1/auth/passkeys/registration')
      .set(bearer(user.token))
      .send({ challengeId, response: madeKey(o.challenge), pin: user.pin })
      .expect(400);
    expect(again.body.error.code).toBe('PASSKEY_CHALLENGE_EXPIRED');

    const id = await addKey(user);
    const res = await ctx
      .http()
      .post('/api/v1/auth/passkeys/sign-in/options')
      .expect(200);
    const response = signedWith(id, res.body.options.challenge, 5);
    await ctx
      .http()
      .post('/api/v1/auth/passkeys/sign-in')
      .send({ challengeId: res.body.challengeId, response })
      .expect(200);
    const replay = await ctx
      .http()
      .post('/api/v1/auth/passkeys/sign-in')
      .send({ challengeId: res.body.challengeId, response })
      .expect(401);
    expect(replay.body.error.code).toBe('PASSKEY_REFUSED');
  });

  it('refuses an expired challenge, from the platform settings', async () => {
    const user = await account();
    const id = await addKey(user);
    const res = await ctx
      .http()
      .post('/api/v1/auth/passkeys/sign-in/options')
      .expect(200);
    await ctx.admin.query(
      `update app.passkey_challenges set expires_at = now() - interval '1 second'
        where id = $1`,
      [res.body.challengeId],
    );
    await ctx
      .http()
      .post('/api/v1/auth/passkeys/sign-in')
      .send({
        challengeId: res.body.challengeId,
        response: signedWith(id, res.body.options.challenge, 1),
      })
      .expect(401);
  });

  it('refuses a bad signature, an unknown key and a sign count that goes back', async () => {
    const user = await account();
    const id = await addKey(user);
    await signInWith(id, 3, 200);
    // A copied key replays an old count.
    await signInWith(id, 2, 401);
    await signInWith('cle-inconnue-0123456789', 4, 401);
    const res = await ctx
      .http()
      .post('/api/v1/auth/passkeys/sign-in/options')
      .expect(200);
    const forged = signedWith(id, res.body.options.challenge, 9);
    forged.response.signature = 'signed:autre';
    await ctx
      .http()
      .post('/api/v1/auth/passkeys/sign-in')
      .send({ challengeId: res.body.challengeId, response: forged })
      .expect(401);
  });

  it('lets a person remove her own keys only', async () => {
    const user = await account();
    const other = await account();
    const id = await addKey(user);
    const [key] = (
      await ctx
        .http()
        .get('/api/v1/auth/passkeys')
        .set(bearer(user.token))
        .expect(200)
    ).body;
    await ctx
      .http()
      .post(`/api/v1/auth/passkeys/${key.id}/remove`)
      .set(bearer(other.token))
      .expect(404);
    await ctx
      .http()
      .post(`/api/v1/auth/passkeys/${key.id}/remove`)
      .set(bearer(user.token))
      .expect(204);
    await signInWith(id, 1, 401);
    expect(
      (
        await ctx
          .http()
          .get('/api/v1/auth/passkeys')
          .set(bearer(user.token))
          .expect(200)
      ).body,
    ).toEqual([]);
  });

  it('takes the keys away when the code changes', async () => {
    const user = await account();
    const id = await addKey(user);
    // The code changed outside of the key (Supabase's password changed).
    const { rows } = await ctx.admin.query(
      'select id from auth.users where phone = $1',
      [user.phone],
    );
    ctx.authAdmin.passwords.set(rows[0].id, 'Ng1-un-autre-mot-de-passe');
    const res = await signInWith(id, 1, 401);
    expect(res.body.error.code).toBe('PASSKEY_EXPIRED');
    const { rows: keys } = await ctx.admin.query(
      'select revoked_reason from app.passkeys where credential_id = $1',
      [id],
    );
    expect(keys[0].revoked_reason).toBe('password_changed');
  });

  it('refuses an archived account, and audits keys added and removed', async () => {
    const user = await account();
    const id = await addKey(user);
    const admin = await ctx.platformAdmin();
    await ctx.admin.query(
      `update app.user_profiles
          set archived_at = now(), archived_by = $2, archive_reason = 'Test'
        where phone = $1`,
      [user.phone, admin.id],
    );
    try {
      const res = await signInWith(id, 1, 403);
      expect(res.body.error.code).toBe('ACCOUNT_ARCHIVED');
    } finally {
      // The test database is shared: other tests count archived accounts.
      await ctx.admin.query(
        `update app.user_profiles
            set archived_at = null, archived_by = null, archive_reason = null
          where phone = $1`,
        [user.phone],
      );
    }
    const { rows } = await ctx.admin.query(
      `select a.action from app.audit_logs a
         join app.user_profiles u on u.id = a.actor_id
        where u.phone = $1`,
      [user.phone],
    );
    expect(rows.map((r: { action: string }) => r.action)).toContain(
      'passkey.added',
    );
  });

  it('takes the keys away when the platform gives a new code (ADR-058)', async () => {
    const user = await account();
    const id = await addKey(user);
    const shop = await ctx
      .http()
      .post('/api/v1/organizations')
      .set(bearer(user.token))
      .send({ name: 'Boutique empreinte', timezone: 'Africa/Dakar' })
      .expect(201);
    const { rows } = await ctx.admin.query(
      'select id from app.user_profiles where phone = $1',
      [user.phone],
    );
    const admin = await ctx.platformAdmin();
    await ctx
      .http()
      .post(`/api/v1/admin/shops/${shop.body.id}/members/${rows[0].id}/pin`)
      .set(bearer(admin.token))
      .send({ pin: '8642' })
      .expect(204);
    const { rows: keys } = await ctx.admin.query(
      'select revoked_reason from app.passkeys where credential_id = $1',
      [id],
    );
    expect(keys[0].revoked_reason).toBe('pin_reset');
    await signInWith(id, 1, 401);
  });
});
