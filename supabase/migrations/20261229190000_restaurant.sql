-- Restaurants (ADR-092): the tables of the room, what is sent to the
-- kitchen, the card of the day. A meal is an ordinary order (ADR-072), paid
-- as before. Only additions: the API in production does not know them.

create table app.dining_tables (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations (id) on delete restrict,
  name text not null check (char_length(name) between 1 and 12),
  seats smallint not null default 4 check (seats between 1 and 20),
  shape text not null default 'square' check (shape in ('square', 'round')),
  position integer not null default 0,
  archived_at timestamptz,
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create unique index dining_tables_name_key
  on app.dining_tables (organization_id, lower(name)) where archived_at is null;
create index dining_tables_created_by_idx on app.dining_tables (created_by);
create trigger dining_tables_set_updated_at
  before update on app.dining_tables
  for each row execute function app.set_updated_at();

-- What a product of the card adds: the time it takes, the hot pepper, what
-- comes with it, its recipe. The product keeps its name and its price.
create table app.dishes (
  organization_id uuid not null,
  product_id uuid not null,
  on_menu boolean not null default true,
  -- Null: the time of the shop.
  minutes smallint check (minutes between 1 and 240),
  spicy boolean not null default false,
  -- ['Riz', 'Frites']
  sides jsonb not null default '[]'::jsonb
    check (jsonb_typeof(sides) = 'array' and jsonb_array_length(sides) <= 8),
  -- [{ productId, quantity, unitCost }]: for one plate, in the unit of the
  -- stock, with the purchase price of the day it was written.
  recipe jsonb not null default '[]'::jsonb
    check (jsonb_typeof(recipe) = 'array' and jsonb_array_length(recipe) <= 30),
  -- The plates of one day; read only on that day.
  menu_day date,
  portions integer check (portions between 0 and 10000),
  finished boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, product_id),
  foreign key (organization_id, product_id)
    references app.products (organization_id, id) on delete restrict
);
create trigger dishes_set_updated_at
  before update on app.dishes
  for each row execute function app.set_updated_at();

-- At a table, taken away or delivered. A meal needs no customer: people sit
-- down without giving their name.
alter table app.orders
  add column service text check (service in ('table', 'takeaway', 'delivery'));
alter table app.orders drop constraint orders_storefront_check;
alter table app.orders
  add constraint orders_storefront_check check (
    case source
      when 'counter' then created_by is not null
                          and (customer_id is not null or service is not null)
                          and status <> 'to_confirm'
      else fulfilment = 'pickup' and delivery_fee = 0
           and tracking_token_hash is not null
           and created_by is null
           and service is null
           and (customer_id is not null or status in ('to_confirm', 'cancelled'))
    end
  );

create table app.order_meals (
  organization_id uuid not null,
  order_id uuid not null,
  table_id uuid,
  guests smallint check (guests between 1 and 100),
  -- They asked for the bill.
  bill_asked_at timestamptz,
  -- Paid or cancelled: the table is free again.
  released_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, order_id),
  check (table_id is null or guests is not null),
  foreign key (organization_id, order_id)
    references app.orders (organization_id, id) on delete restrict,
  foreign key (organization_id, table_id)
    references app.dining_tables (organization_id, id) on delete restrict
);
-- One party at a time.
create unique index order_meals_table_key
  on app.order_meals (organization_id, table_id)
  where table_id is not null and released_at is null;
create index order_meals_table_idx on app.order_meals (organization_id, table_id);
create trigger order_meals_set_updated_at
  before update on app.order_meals
  for each row execute function app.set_updated_at();

-- What is sent to the kitchen in one go. The lines of the order are the sum
-- of its tickets.
create table app.kitchen_tickets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  order_id uuid not null,
  -- 1, 2, 3 within the order.
  position smallint not null check (position between 1 and 50),
  -- The lines as sent, with the pepper and what comes with it. A line taken
  -- off stays, marked: { by, at }.
  lines jsonb not null
    check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 50),
  -- The longest of its dishes, on the day it was sent.
  minutes smallint not null check (minutes between 1 and 240),
  sent_at timestamptz not null default now(),
  ready_at timestamptz,
  served_at timestamptz,
  -- Nothing left to cook: every line taken off, or the order cancelled.
  voided_at timestamptz,
  client_operation_id uuid not null,
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, order_id, position),
  unique (organization_id, client_operation_id),
  check (served_at is null or ready_at is not null),
  foreign key (organization_id, order_id)
    references app.orders (organization_id, id) on delete restrict
);
create index kitchen_tickets_open_idx on app.kitchen_tickets (organization_id, sent_at)
  where served_at is null and voided_at is null;
create index kitchen_tickets_sent_idx on app.kitchen_tickets (organization_id, sent_at);
create index kitchen_tickets_created_by_idx on app.kitchen_tickets (created_by);
create trigger kitchen_tickets_set_updated_at
  before update on app.kitchen_tickets
  for each row execute function app.set_updated_at();

create table app.restaurant_settings (
  organization_id uuid primary key references app.organizations (id) on delete restrict,
  -- For a dish without a time of its own.
  dish_minutes smallint not null default 20 check (dish_minutes between 1 and 240),
  -- The timer turns gold when this much is left.
  warn_minutes smallint not null default 5 check (warn_minutes between 0 and 60),
  updated_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index restaurant_settings_updated_by_idx on app.restaurant_settings (updated_by);
create trigger restaurant_settings_set_updated_at
  before update on app.restaurant_settings
  for each row execute function app.set_updated_at();

revoke all on app.dining_tables, app.dishes, app.order_meals,
  app.kitchen_tickets, app.restaurant_settings from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on app.dining_tables, app.dishes, app.order_meals, app.kitchen_tickets, app.restaurant_settings from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on app.dining_tables, app.dishes, app.order_meals, app.kitchen_tickets, app.restaurant_settings from authenticated';
  end if;
end
$$;

grant select, insert, update on app.dining_tables, app.dishes, app.order_meals,
  app.kitchen_tickets, app.restaurant_settings to nagaw_api;

alter table app.dining_tables enable row level security;
alter table app.dishes enable row level security;
alter table app.order_meals enable row level security;
alter table app.kitchen_tickets enable row level security;
alter table app.restaurant_settings enable row level security;
create policy api_access on app.dining_tables
  for all to nagaw_api using (true) with check (true);
create policy api_access on app.dishes
  for all to nagaw_api using (true) with check (true);
create policy api_access on app.order_meals
  for all to nagaw_api using (true) with check (true);
create policy api_access on app.kitchen_tickets
  for all to nagaw_api using (true) with check (true);
create policy api_access on app.restaurant_settings
  for all to nagaw_api using (true) with check (true);
