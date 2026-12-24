-- Beauty salons (ADR-089): who does the hair, how long it takes, the share
-- of each, when a customer should come back. An appointment stays an order
-- with an hour (ADR-072): same money, same ticket. Only additions.

-- People who serve: they need no account, only a name and a share.
create table app.staff (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations (id) on delete restrict,
  name text not null check (char_length(name) between 1 and 60),
  -- Share of the services done, in basis points: 3000 is 30 %.
  commission_basis_points integer not null default 0
    check (commission_basis_points between 0 and 10000),
  status text not null default 'active' check (status in ('active', 'archived')),
  client_operation_id uuid not null,
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, client_operation_id)
);

create unique index staff_name_key
  on app.staff (organization_id, lower(name)) where status = 'active';
create index staff_created_by_idx on app.staff (created_by);
create trigger staff_set_updated_at
  before update on app.staff
  for each row execute function app.set_updated_at();

-- A salon without a line keeps these defaults.
create table app.salon_settings (
  organization_id uuid primary key references app.organizations (id) on delete restrict,
  opens_at time not null default '09:00',
  closes_at time not null default '19:00',
  -- Weeks before a customer is told to come back, until we know her habit.
  return_after_weeks integer not null default 5 check (return_after_weeks between 1 and 52),
  -- The visit that is rewarded; null: no loyalty card.
  loyalty_visits integer check (loyalty_visits between 2 and 50),
  loyalty_reward text not null default '' check (char_length(loyalty_reward) <= 60),
  updated_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (closes_at > opens_at)
);

create index salon_settings_updated_by_idx on app.salon_settings (updated_by);
create trigger salon_settings_set_updated_at
  before update on app.salon_settings
  for each row execute function app.set_updated_at();

-- How long a service takes, proposed when an appointment is taken.
alter table app.products
  add column duration_minutes integer check (duration_minutes between 5 and 720);

alter table app.orders
  add column duration_minutes integer check (duration_minutes between 5 and 720),
  add column staff_id uuid,
  add column arrived_at timestamptz,
  -- Frozen when it is paid: a share changed later changes no past day.
  add column commission_basis_points integer
    check (commission_basis_points between 0 and 10000),
  add column commission_amount bigint check (commission_amount >= 0),
  add constraint orders_staff_fkey
    foreign key (organization_id, staff_id)
    references app.staff (organization_id, id) on delete restrict;

create index orders_day_idx on app.orders (organization_id, due_on);
create index orders_staff_idx
  on app.orders (organization_id, staff_id, due_on) where staff_id is not null;

revoke all on app.staff, app.salon_settings from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on app.staff, app.salon_settings from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on app.staff, app.salon_settings from authenticated';
  end if;
end
$$;

grant select, insert, update on app.staff, app.salon_settings to nagaw_api;

alter table app.staff enable row level security;
alter table app.salon_settings enable row level security;
create policy api_access on app.staff
  for all to nagaw_api using (true) with check (true);
create policy api_access on app.salon_settings
  for all to nagaw_api using (true) with check (true);
