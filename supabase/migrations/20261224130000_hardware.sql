-- Hardware shops (ADR-090): a worksite is a quote, then an order delivered
-- in several times. The stock goes down with what is delivered. Only
-- additions; the unit checks are widened.

-- What a hardware shop measures.
alter table app.products drop constraint products_unit_check;
alter table app.products add constraint products_unit_check
  check (unit in ('piece', 'carton', 'paquet', 'sachet', 'bouteille', 'sac',
    'kg', 'g', 'litre', 'ml', 'metre', 'm2', 'm3', 'tonne',
    'prestation', 'forfait', 'heure', 'jour'));
alter table app.unit_templates drop constraint unit_templates_stock_unit_check;
alter table app.unit_templates add constraint unit_templates_stock_unit_check
  check (stock_unit in ('piece', 'carton', 'paquet', 'sachet', 'bouteille', 'sac',
    'kg', 'g', 'litre', 'ml', 'metre', 'm2', 'm3', 'tonne',
    'prestation', 'forfait', 'heure', 'jour'));

-- Two prices: the wholesale one for the customers who have it.
alter table app.products
  add column wholesale_price bigint check (wholesale_price between 0 and 1000000000000);
alter table app.customers
  add column wholesale boolean not null default false;

-- « Mur de clôture, 40 m² »: what the quote is for.
alter table app.quotes
  add column subject text not null default '' check (char_length(subject) <= 120);

-- A quote accepted becomes one order, once.
alter table app.orders
  add column quote_id uuid,
  add constraint orders_quote_fkey
    foreign key (organization_id, quote_id)
    references app.quotes (organization_id, id) on delete restrict;
create unique index orders_quote_key
  on app.orders (organization_id, quote_id) where quote_id is not null;

create table app.order_deliveries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  order_id uuid not null,
  -- 1, 2, 3 within the order.
  number integer not null check (number >= 1),
  status text not null default 'planned'
    check (status in ('planned', 'delivered', 'cancelled')),
  planned_on date not null,
  -- [{ key, quantity }]: key is a product, or the words of a free line.
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 100),
  note text not null default '' check (char_length(note) <= 300),
  receiver_name text not null default '' check (char_length(receiver_name) <= 80),
  -- Strokes drawn on the phone, as whole numbers; null: nobody signed.
  signature jsonb check (octet_length(signature::text) <= 40000),
  delivered_at timestamptz,
  delivered_by uuid references app.user_profiles (id) on delete restrict,
  client_operation_id uuid not null,
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, order_id, number),
  unique (organization_id, client_operation_id),
  check (status <> 'delivered' or (delivered_at is not null and delivered_by is not null)),
  foreign key (organization_id, order_id)
    references app.orders (organization_id, id) on delete restrict
);
create index order_deliveries_day_idx
  on app.order_deliveries (organization_id, status, planned_on);
create index order_deliveries_created_by_idx on app.order_deliveries (created_by);
create index order_deliveries_delivered_by_idx on app.order_deliveries (delivered_by);
create trigger order_deliveries_set_updated_at
  before update on app.order_deliveries
  for each row execute function app.set_updated_at();

-- Which delivery moved the stock: the sale takes only the rest.
alter table app.stock_movements
  add column delivery_id uuid,
  add constraint stock_movements_delivery_fkey
    foreign key (organization_id, delivery_id)
    references app.order_deliveries (organization_id, id) on delete restrict;
create index stock_movements_delivery_idx
  on app.stock_movements (organization_id, delivery_id) where delivery_id is not null;

-- How much of each material: every shop sets its own (worksiteSettingsSchema).
create table app.worksite_settings (
  organization_id uuid primary key references app.organizations (id) on delete restrict,
  recipes jsonb not null check (jsonb_typeof(recipes) = 'object'),
  updated_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index worksite_settings_updated_by_idx on app.worksite_settings (updated_by);
create trigger worksite_settings_set_updated_at
  before update on app.worksite_settings
  for each row execute function app.set_updated_at();

revoke all on app.order_deliveries, app.worksite_settings from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on app.order_deliveries, app.worksite_settings from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on app.order_deliveries, app.worksite_settings from authenticated';
  end if;
end
$$;

grant select, insert, update on app.order_deliveries, app.worksite_settings to nagaw_api;

alter table app.order_deliveries enable row level security;
alter table app.worksite_settings enable row level security;
create policy api_access on app.order_deliveries
  for all to nagaw_api using (true) with check (true);
create policy api_access on app.worksite_settings
  for all to nagaw_api using (true) with check (true);
