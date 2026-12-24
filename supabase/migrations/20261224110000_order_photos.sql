-- Photos of an order (ADR-088): the model a customer brings, the fabric,
-- the outfit finished. A few, resized on the phone. A photo removed leaves
-- its line and loses its image: the API deletes no row anywhere.

create table app.order_photos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  order_id uuid not null,
  content_type text not null check (content_type in ('image/webp', 'image/jpeg', 'image/png')),
  data bytea check (octet_length(data) between 1 and 524288),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  check ((removed_at is null) = (data is not null)),
  foreign key (organization_id, order_id)
    references app.orders (organization_id, id) on delete restrict
);

-- The same photo sent twice is one photo.
create unique index order_photos_kept_key
  on app.order_photos (organization_id, order_id, sha256) where removed_at is null;
create index order_photos_order_idx on app.order_photos (organization_id, order_id, created_at);
create index order_photos_created_by_idx on app.order_photos (created_by);

revoke all on app.order_photos from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on app.order_photos from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on app.order_photos from authenticated';
  end if;
end
$$;

grant select, insert, update on app.order_photos to nagaw_api;

alter table app.order_photos enable row level security;
create policy api_access on app.order_photos
  for all to nagaw_api using (true) with check (true);
