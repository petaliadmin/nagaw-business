-- Announcements on the sign-in page, on a computer (ADR-081). The
-- platform's own messages (offers, partners, news), written in the
-- administration: no third-party script on the page where the code is
-- typed. They take the place of the Nagaw presentation in the violet panel;
-- with none to show, the presentation stays.
--
-- Nothing is deleted (the API role may not): an announcement is archived,
-- an image is only unlinked, like the logos (ADR-044).

create table app.login_ads (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  body text not null default '' check (char_length(body) <= 200),
  -- Opened in a new tab; https only, so no javascript: or data: address.
  link_url text check (
    link_url ~ '^https://[^[:space:]]+$' and char_length(link_url) <= 500
  ),
  link_label text not null default '' check (char_length(link_label) <= 30),
  -- Shown from the first day to the last, both included, in UTC (the time
  -- of Dakar); empty means no limit on that side.
  starts_on date,
  ends_on date,
  active boolean not null default true,
  -- Smallest first; equal ones by date of creation.
  position integer not null default 0 check (position between 0 and 999),
  image_sha256 text check (image_sha256 ~ '^[0-9a-f]{64}$'),
  archived_at timestamptz,
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  updated_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on),
  check (link_label = '' or link_url is not null)
);

create index login_ads_shown_idx on app.login_ads (position, created_at)
  where archived_at is null and active;
create index login_ads_created_by_idx on app.login_ads (created_by);
create index login_ads_updated_by_idx on app.login_ads (updated_by);

create trigger login_ads_set_updated_at
  before update on app.login_ads
  for each row execute function app.set_updated_at();

-- One image per announcement, resized on the device like a product photo.
create table app.login_ad_images (
  ad_id uuid primary key references app.login_ads (id) on delete restrict,
  content_type text not null
    check (content_type in ('image/webp', 'image/jpeg', 'image/png')),
  data bytea not null check (octet_length(data) between 1 and 524288),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  updated_by uuid not null references app.user_profiles (id) on delete restrict,
  updated_at timestamptz not null default now()
);

create index login_ad_images_updated_by_idx on app.login_ad_images (updated_by);

-- How long each announcement stays before the next one, and how many the
-- page shows at most.
alter table app.platform_settings
  add column login_ad_rotation_seconds integer not null default 8
    check (login_ad_rotation_seconds between 4 and 60),
  add column login_ad_max_shown integer not null default 5
    check (login_ad_max_shown between 1 and 10);

revoke all on app.login_ads, app.login_ad_images from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on app.login_ads, app.login_ad_images from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on app.login_ads, app.login_ad_images from authenticated';
  end if;
end
$$;

grant select, insert, update on app.login_ads, app.login_ad_images to nagaw_api;

alter table app.login_ads enable row level security;
alter table app.login_ad_images enable row level security;

create policy api_access on app.login_ads
  for all to nagaw_api using (true) with check (true);
create policy api_access on app.login_ad_images
  for all to nagaw_api using (true) with check (true);
