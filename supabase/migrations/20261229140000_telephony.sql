-- Phone shops (ADR-091): each phone has its own number (IMEI) and a
-- passport; a repair is an ordinary order (ADR-072) with a device. Only
-- additions: the API in production does not know these tables.

-- One physical phone of the shop. Its product carries the price and the
-- stock, as before.
create table app.handsets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations (id) on delete restrict,
  product_id uuid not null,
  -- 15 digits, the last one checked by the API (Luhn).
  imei text not null check (imei ~ '^[0-9]{15}$'),
  condition text not null check (condition in ('new', 'refurbished', 'used')),
  -- Where it comes from: private, never on the passport.
  origin text not null default '' check (char_length(origin) <= 120),
  -- Typed by mistake: kept, but no longer among the phones.
  removed_at timestamptz,
  passport_token_hash text not null unique check (passport_token_hash ~ '^[0-9a-f]{64}$'),
  client_operation_id uuid not null,
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, client_operation_id),
  foreign key (organization_id, product_id)
    references app.products (organization_id, id) on delete restrict
);
create unique index handsets_imei_key
  on app.handsets (organization_id, imei) where removed_at is null;
create index handsets_product_idx on app.handsets (organization_id, product_id);
create index handsets_created_by_idx on app.handsets (created_by);
create trigger handsets_set_updated_at
  before update on app.handsets
  for each row execute function app.set_updated_at();

-- The sale of a phone: its guarantee, and what is paid later. The money is
-- the sale's, the debt is the customer's (ADR-023).
create table app.handset_sales (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  handset_id uuid not null,
  sale_id uuid not null,
  sold_on date not null,
  warranty_months smallint not null check (warranty_months between 0 and 60),
  warranty_until date,
  -- [{ dueOn, amount }], without what was paid the first day.
  installments jsonb not null default '[]'::jsonb
    check (jsonb_typeof(installments) = 'array' and jsonb_array_length(installments) <= 11),
  -- Taken back by the shop: this guarantee is over.
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, sale_id),
  check ((warranty_months = 0) = (warranty_until is null)),
  foreign key (organization_id, handset_id)
    references app.handsets (organization_id, id) on delete restrict,
  foreign key (organization_id, sale_id)
    references app.sales (organization_id, id) on delete restrict
);
create index handset_sales_handset_idx on app.handset_sales (organization_id, handset_id);

-- What was checked or changed on a phone, never rewritten.
create table app.handset_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  handset_id uuid not null,
  kind text not null check (kind in ('check', 'work')),
  -- check: the points that work; work: « Batterie remplacée ».
  points jsonb check (jsonb_typeof(points) = 'array'),
  label text not null default '' check (char_length(label) <= 80),
  client_operation_id uuid not null,
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (organization_id, client_operation_id),
  check ((kind = 'check') = (points is not null)),
  check (kind = 'check' or label <> ''),
  foreign key (organization_id, handset_id)
    references app.handsets (organization_id, id) on delete restrict
);
create index handset_events_handset_idx
  on app.handset_events (organization_id, handset_id, created_at);
create index handset_events_created_by_idx on app.handset_events (created_by);
create trigger handset_events_no_update_delete
  before update or delete on app.handset_events
  for each row execute function app.reject_append_only_mutation();
create trigger handset_events_no_truncate
  before truncate on app.handset_events
  for each statement execute function app.reject_append_only_mutation();

-- The device of a repair. The order keeps the lines, the money, the day.
create table app.order_repairs (
  organization_id uuid not null,
  order_id uuid not null,
  device text not null check (char_length(device) between 1 and 80),
  imei text check (imei ~ '^[0-9]{15}$'),
  problem text not null default '' check (char_length(problem) <= 300),
  -- ['charger', 'case']: what was left with it.
  accessories jsonb not null default '[]'::jsonb check (jsonb_typeof(accessories) = 'array'),
  -- Did the customer save their data? Null: not asked.
  backup boolean,
  technician text not null default '' check (char_length(technician) <= 60),
  -- Where an order « En préparation » is on the bench; read only then.
  step text check (step in ('diagnosis', 'repair')),
  -- Repaired for free, under the guarantee.
  under_warranty boolean not null default false,
  -- The price the customer said yes to; another total asks again.
  accepted_total bigint check (accepted_total between 0 and 1000000000000),
  accepted_at timestamptz,
  accepted_by text check (accepted_by in ('link', 'shop')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, order_id),
  check ((accepted_total is null) = (accepted_at is null) and (accepted_at is null) = (accepted_by is null)),
  foreign key (organization_id, order_id)
    references app.orders (organization_id, id) on delete restrict
);
create index order_repairs_imei_idx
  on app.order_repairs (organization_id, imei) where imei is not null;
create trigger order_repairs_set_updated_at
  before update on app.order_repairs
  for each row execute function app.set_updated_at();

-- The prices of the shop: none is invented for it.
create table app.telephony_settings (
  organization_id uuid primary key references app.organizations (id) on delete restrict,
  -- { screen: 25000, battery: 15000 }
  fault_prices jsonb not null default '{}'::jsonb check (jsonb_typeof(fault_prices) = 'object'),
  labour bigint check (labour between 0 and 1000000000000),
  warranty_months smallint not null default 6 check (warranty_months between 0 and 60),
  max_installments smallint not null default 3 check (max_installments between 1 and 12),
  updated_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index telephony_settings_updated_by_idx on app.telephony_settings (updated_by);
create trigger telephony_settings_set_updated_at
  before update on app.telephony_settings
  for each row execute function app.set_updated_at();

revoke all on app.handsets, app.handset_sales, app.handset_events,
  app.order_repairs, app.telephony_settings from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on app.handsets, app.handset_sales, app.handset_events, app.order_repairs, app.telephony_settings from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on app.handsets, app.handset_sales, app.handset_events, app.order_repairs, app.telephony_settings from authenticated';
  end if;
end
$$;

grant select, insert, update on app.handsets, app.handset_sales,
  app.order_repairs, app.telephony_settings to nagaw_api;
grant select, insert on app.handset_events to nagaw_api;

alter table app.handsets enable row level security;
alter table app.handset_sales enable row level security;
alter table app.handset_events enable row level security;
alter table app.order_repairs enable row level security;
alter table app.telephony_settings enable row level security;
create policy api_access on app.handsets
  for all to nagaw_api using (true) with check (true);
create policy api_access on app.handset_sales
  for all to nagaw_api using (true) with check (true);
create policy api_read on app.handset_events for select to nagaw_api using (true);
create policy api_append on app.handset_events for insert to nagaw_api with check (true);
create policy api_access on app.order_repairs
  for all to nagaw_api using (true) with check (true);
create policy api_access on app.telephony_settings
  for all to nagaw_api using (true) with check (true);
