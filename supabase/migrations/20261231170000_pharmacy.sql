-- Pharmacies (ADR-094): the lots, the prescriptions, the insurances. The
-- stock and the money stay where they are: a lot never changes the stock,
-- and the share of an insurance is the credit of a customer (ADR-023).
-- Only new tables: the API in production does not know them.

create table app.pharmacy_settings (
  organization_id uuid primary key references app.organizations (id) on delete restrict,
  shelf_rows smallint not null default 5 check (shelf_rows between 1 and 10),
  shelf_columns smallint not null default 4 check (shelf_columns between 1 and 6),
  alert_days smallint not null default 90 check (alert_days between 7 and 365),
  -- Who may check a prescription; empty: the owner.
  pharmacists uuid[] not null default '{}' check (cardinality(pharmacists) <= 20),
  updated_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pharmacy_settings_updated_by_idx on app.pharmacy_settings (updated_by);

create table app.product_lots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  product_id uuid not null,
  code text not null check (char_length(code) between 1 and 30),
  expires_on date not null,
  -- « B2 », or « R » for the store room.
  place text check (place ~ '^([A-J][1-9]|R)$'),
  -- « Mettre devant »: said at each sale.
  front boolean not null default false,
  supplier_id uuid,
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, product_id, code),
  foreign key (organization_id, product_id)
    references app.products (organization_id, id) on delete restrict,
  foreign key (organization_id, supplier_id)
    references app.suppliers (organization_id, id) on delete restrict
);
create index product_lots_supplier_idx on app.product_lots (organization_id, supplier_id);
create index product_lots_created_by_idx on app.product_lots (created_by);

-- What each lot held at a moment somebody looked. What is left since then
-- follows the movements of the stock: a sale never writes here.
create table app.lot_counts (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  product_id uuid not null,
  kind text not null check (kind in ('received', 'counted', 'withdrawn')),
  -- The recorded stock at that moment.
  stock numeric(14, 3) not null,
  loose numeric(14, 3) not null check (loose >= 0),
  -- { lot id: quantity }
  levels jsonb not null check (jsonb_typeof(levels) = 'object'),
  client_operation_id uuid,
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  -- After the lock of the product, not the start of the transaction.
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id, client_operation_id),
  foreign key (organization_id, product_id)
    references app.products (organization_id, id) on delete restrict
);
create index lot_counts_product_idx on app.lot_counts (organization_id, product_id, id desc);
create index lot_counts_created_by_idx on app.lot_counts (created_by);
create trigger lot_counts_append_only
  before update or delete on app.lot_counts
  for each row execute function app.reject_append_only_mutation();

create table app.insurers (
  organization_id uuid not null,
  customer_id uuid not null,
  coverage_percent smallint not null check (coverage_percent between 0 and 100),
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, customer_id),
  foreign key (organization_id, customer_id)
    references app.customers (organization_id, id) on delete restrict
);
create index insurers_created_by_idx on app.insurers (created_by);

create table app.prescriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  -- The patient.
  customer_id uuid not null,
  prescriber text not null default '' check (char_length(prescriber) <= 80),
  prescribed_on date,
  -- [{ productId, quantity }]: the price is the catalogue's, until it is served.
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 30),
  insurer_id uuid,
  coverage_percent smallint not null default 0 check (coverage_percent between 0 and 100),
  policy_number text not null default '' check (char_length(policy_number) <= 40),
  -- Goes up with each change of what the pharmacist reads.
  version integer not null default 1 check (version >= 1),
  verified_by uuid references app.user_profiles (id) on delete restrict,
  verified_at timestamptz,
  -- The last sale; cancelled, the prescription can be served again.
  sale_id uuid,
  cancelled_at timestamptz,
  client_operation_id uuid not null,
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, client_operation_id),
  check ((verified_by is null) = (verified_at is null)),
  check (insurer_id is not null or coverage_percent = 0),
  -- Nothing is served before the pharmacist.
  check (sale_id is null or verified_at is not null),
  foreign key (organization_id, customer_id)
    references app.customers (organization_id, id) on delete restrict,
  foreign key (organization_id, insurer_id)
    references app.insurers (organization_id, customer_id) on delete restrict,
  foreign key (organization_id, sale_id)
    references app.sales (organization_id, id) on delete restrict
);
create index prescriptions_list_idx on app.prescriptions (organization_id, created_at desc);
create index prescriptions_customer_idx on app.prescriptions (organization_id, customer_id);
create index prescriptions_insurer_idx on app.prescriptions (organization_id, insurer_id);
create index prescriptions_sale_idx on app.prescriptions (organization_id, sale_id);
create index prescriptions_created_by_idx on app.prescriptions (created_by);
create index prescriptions_verified_by_idx on app.prescriptions (verified_by);

-- As the photos of an order (ADR-088): removed, a photo loses its image.
create table app.prescription_photos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  prescription_id uuid not null,
  content_type text not null check (content_type in ('image/webp', 'image/jpeg', 'image/png')),
  data bytea check (octet_length(data) between 1 and 524288),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  check ((removed_at is null) = (data is not null)),
  foreign key (organization_id, prescription_id)
    references app.prescriptions (organization_id, id) on delete restrict
);
create unique index prescription_photos_kept_key
  on app.prescription_photos (organization_id, prescription_id, sha256) where removed_at is null;
create index prescription_photos_created_by_idx on app.prescription_photos (created_by);

-- What an insurance owes for one sale, and whether it paid.
create table app.insurance_claims (
  organization_id uuid not null,
  sale_id uuid not null,
  prescription_id uuid not null,
  insurer_id uuid not null,
  amount bigint not null check (amount > 0),
  settled_at timestamptz,
  settled_by uuid references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, sale_id),
  check ((settled_at is null) = (settled_by is null)),
  foreign key (organization_id, sale_id)
    references app.sales (organization_id, id) on delete restrict,
  foreign key (organization_id, prescription_id)
    references app.prescriptions (organization_id, id) on delete restrict,
  foreign key (organization_id, insurer_id)
    references app.insurers (organization_id, customer_id) on delete restrict
);
create index insurance_claims_insurer_idx on app.insurance_claims (organization_id, insurer_id, created_at);
create index insurance_claims_prescription_idx on app.insurance_claims (organization_id, prescription_id);
create index insurance_claims_settled_by_idx on app.insurance_claims (settled_by);

do $$
declare
  t text;
begin
  foreach t in array array['pharmacy_settings', 'product_lots', 'lot_counts',
    'insurers', 'prescriptions', 'prescription_photos', 'insurance_claims']
  loop
    execute format('revoke all on app.%I from public', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on app.%I from anon', t);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on app.%I from authenticated', t);
    end if;
    execute format('grant select, insert on app.%I to nagaw_api', t);
    execute format('alter table app.%I enable row level security', t);
    execute format(
      'create policy api_access on app.%I for all to nagaw_api using (true) with check (true)', t);
  end loop;
  grant update on app.prescription_photos to nagaw_api;
  foreach t in array array['pharmacy_settings', 'product_lots', 'insurers',
    'prescriptions', 'insurance_claims']
  loop
    execute format('grant update on app.%I to nagaw_api', t);
    execute format(
      'create trigger %I before update on app.%I for each row execute function app.set_updated_at()',
      t || '_set_updated_at', t);
  end loop;
end
$$;
