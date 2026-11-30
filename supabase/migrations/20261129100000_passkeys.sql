-- Sign-in with the fingerprint (ADR-076): a WebAuthn key kept by the
-- phone, unlocked by its sensor (fingerprint, Face ID). The fingerprint
-- never leaves the phone: Nagaw keeps only the key's public part.
--
-- A session is still opened by the API with the account's password
-- (ADR-058); when a key is added, after the secret code was typed again,
-- that password is kept sealed (AES-256-GCM, a key only the API has) and
-- used only once the key's signature is checked.

create table app.passkeys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.user_profiles (id) on delete restrict,
  -- base64url, as the browser gives it.
  credential_id text not null unique check (char_length(credential_id) between 16 and 1400),
  public_key bytea not null,
  sign_count bigint not null default 0 check (sign_count >= 0),
  transports text[] not null default '{}',
  -- « Téléphone Android », « iPhone »: what the person sees in her list.
  device_label text not null default '' check (char_length(device_label) <= 80),
  -- The number the key opens; a key never opens another account.
  phone text not null check (phone ~ '^[1-9][0-9]{7,14}$'),
  sealed_password text not null check (sealed_password ~ '^v1\.'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  revoked_reason text
    check (revoked_reason in ('by_user', 'pin_reset', 'password_changed')),
  check ((revoked_at is null) = (revoked_reason is null))
);
create index passkeys_user_idx on app.passkeys (user_id) where revoked_at is null;

-- One challenge per ceremony, used once, for five minutes.
create table app.passkey_challenges (
  id uuid primary key default gen_random_uuid(),
  purpose text not null check (purpose in ('register', 'sign_in')),
  -- The account adding a key; none for a sign-in (the key says who).
  user_id uuid references app.user_profiles (id) on delete restrict,
  challenge text not null check (char_length(challenge) between 16 and 200),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  check ((purpose = 'register') = (user_id is not null))
);
create index passkey_challenges_user_idx on app.passkey_challenges (user_id);

-- How long a challenge lives, in base (ADR-076).
alter table app.platform_settings
  add column passkey_challenge_seconds integer not null default 300
    check (passkey_challenge_seconds between 30 and 1800);

revoke all on app.passkeys, app.passkey_challenges from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on app.passkeys, app.passkey_challenges from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on app.passkeys, app.passkey_challenges from authenticated';
  end if;
end
$$;

grant select, insert, update on app.passkeys to nagaw_api;
grant select, insert, update on app.passkey_challenges to nagaw_api;

alter table app.passkeys enable row level security;
alter table app.passkey_challenges enable row level security;

create policy api_access on app.passkeys
  for all to nagaw_api using (true) with check (true);
create policy api_access on app.passkey_challenges
  for all to nagaw_api using (true) with check (true);
