-- Tailoring (ADR-087): the measurements of a customer, the step of the
-- workshop, the fitting. An order of a workshop stays an ordinary order
-- (ADR-072): same money, same handover. Only additions, without a rule on
-- existing columns: the API in production keeps writing these tables.

-- A new line each time someone is measured, never changed: an order keeps
-- the measurements it was sewn with.
create table app.customer_measurements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations (id) on delete restrict,
  customer_id uuid not null,
  -- { shoulders: 44, chest: 102.5 }: centimetres, checked by the API.
  measures jsonb not null check (jsonb_typeof(measures) = 'object' and measures <> '{}'::jsonb),
  note text not null default '' check (char_length(note) <= 200),
  client_operation_id uuid not null,
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (organization_id, customer_id, id),
  unique (organization_id, client_operation_id),
  foreign key (organization_id, customer_id)
    references app.customers (organization_id, id) on delete restrict
);

create index customer_measurements_latest_idx
  on app.customer_measurements (organization_id, customer_id, created_at desc);
create index customer_measurements_created_by_idx on app.customer_measurements (created_by);

create trigger customer_measurements_no_update_delete
  before update or delete on app.customer_measurements
  for each row execute function app.reject_append_only_mutation();
create trigger customer_measurements_no_truncate
  before truncate on app.customer_measurements
  for each statement execute function app.reject_append_only_mutation();

alter table app.orders
  -- Where an order « En préparation » is in the workshop; read only then.
  add column workshop_step text check (workshop_step in ('cutting', 'sewing')),
  add column fitting_on date,
  add column fitting_time time,
  add column measurement_id uuid,
  add constraint orders_fitting_time_check check (fitting_time is null or fitting_on is not null),
  -- The measurements are those of the customer of the order.
  add constraint orders_measurement_fkey
    foreign key (organization_id, customer_id, measurement_id)
    references app.customer_measurements (organization_id, customer_id, id) on delete restrict;

create index orders_measurement_idx
  on app.orders (organization_id, customer_id, measurement_id) where measurement_id is not null;

-- Who moved the order, and when: « Tissu coupé, lundi 15 h ».
create table app.order_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  order_id uuid not null,
  step text not null check (step in ('measures', 'cutting', 'sewing', 'ready')),
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key (organization_id, order_id)
    references app.orders (organization_id, id) on delete restrict
);

create index order_events_order_idx on app.order_events (organization_id, order_id, created_at);
create index order_events_created_by_idx on app.order_events (created_by);

create trigger order_events_no_update_delete
  before update or delete on app.order_events
  for each row execute function app.reject_append_only_mutation();
create trigger order_events_no_truncate
  before truncate on app.order_events
  for each statement execute function app.reject_append_only_mutation();

revoke all on app.customer_measurements, app.order_events from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on app.customer_measurements, app.order_events from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on app.customer_measurements, app.order_events from authenticated';
  end if;
end
$$;

grant select, insert on app.customer_measurements, app.order_events to nagaw_api;

alter table app.customer_measurements enable row level security;
alter table app.order_events enable row level security;

create policy api_read on app.customer_measurements for select to nagaw_api using (true);
create policy api_append on app.customer_measurements for insert to nagaw_api with check (true);
create policy api_read on app.order_events for select to nagaw_api using (true);
create policy api_append on app.order_events for insert to nagaw_api with check (true);
