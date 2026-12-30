-- Schools (ADR-093): the classes, the pupils of a family, the monthly fees
-- and the roll call. The money stays with the sales (ADR-024): a payment is
-- a sale, and these tables say which month of which child it paid. Only new
-- tables: the API in production does not know them.

create table app.school_settings (
  organization_id uuid primary key references app.organizations (id) on delete restrict,
  -- October, nine months: the school year.
  start_month smallint not null default 10 check (start_month between 1 and 12),
  months smallint not null default 9 check (months between 1 and 12),
  -- A month is late after this day.
  due_day smallint not null default 5 check (due_day between 1 and 28),
  updated_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index school_settings_updated_by_idx on app.school_settings (updated_by);

create table app.school_classes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app.organizations (id) on delete restrict,
  name text not null check (char_length(name) between 1 and 20),
  section text not null
    check (section in ('nursery', 'primary', 'middle', 'high', 'other')),
  monthly_fee bigint not null check (monthly_fee between 0 and 100000000),
  registration_fee bigint not null default 0
    check (registration_fee between 0 and 100000000),
  position integer not null default 0,
  archived_at timestamptz,
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create unique index school_classes_name_key
  on app.school_classes (organization_id, lower(name)) where archived_at is null;
create index school_classes_created_by_idx on app.school_classes (created_by);

-- A child: a name, and the family that pays. Nothing more is kept.
create table app.students (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  customer_id uuid not null,
  first_name text not null check (char_length(first_name) between 1 and 60),
  last_name text not null check (char_length(last_name) between 1 and 60),
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, customer_id)
    references app.customers (organization_id, id) on delete restrict
);
create index students_customer_idx on app.students (organization_id, customer_id);
create index students_created_by_idx on app.students (created_by);

-- A child in a class, for one school year (2026 for 2026-2027).
create table app.enrollments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  student_id uuid not null,
  class_id uuid not null,
  school_year smallint not null check (school_year between 2000 and 2100),
  status text not null default 'active' check (status in ('pending', 'active', 'cancelled')),
  -- Agreed with the family: a brother pays less.
  monthly_fee bigint not null check (monthly_fee between 0 and 100000000),
  registration_fee bigint not null check (registration_fee between 0 and 100000000),
  -- First and last month to pay, as the first day of the month.
  first_month date not null check (extract(day from first_month) = 1),
  last_month date check (extract(day from last_month) = 1),
  client_operation_id uuid not null,
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, client_operation_id),
  foreign key (organization_id, student_id)
    references app.students (organization_id, id) on delete restrict,
  foreign key (organization_id, class_id)
    references app.school_classes (organization_id, id) on delete restrict
);
create unique index enrollments_year_key
  on app.enrollments (organization_id, student_id, school_year)
  where status <> 'cancelled';
create index enrollments_class_idx on app.enrollments (organization_id, class_id);
create index enrollments_list_idx on app.enrollments (organization_id, school_year);
create index enrollments_created_by_idx on app.enrollments (created_by);

-- What a sale paid. A cancelled sale pays nothing any more: the reader
-- looks at the sale, so that nothing has to be undone here.
create table app.school_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  sale_id uuid not null,
  enrollment_id uuid not null,
  -- Null: the registration.
  month date check (extract(day from month) = 1),
  amount bigint not null check (amount > 0),
  -- What the fee was worth that day: once it is reached, it stays paid.
  price bigint not null check (price >= amount),
  created_at timestamptz not null default now(),
  foreign key (organization_id, sale_id)
    references app.sales (organization_id, id) on delete restrict,
  foreign key (organization_id, enrollment_id)
    references app.enrollments (organization_id, id) on delete restrict
);
create index school_payments_enrollment_idx
  on app.school_payments (organization_id, enrollment_id);
create index school_payments_sale_idx on app.school_payments (organization_id, sale_id);
create trigger school_payments_append_only
  before update or delete on app.school_payments
  for each row execute function app.reject_append_only_mutation();

-- « Le reste le 5 janvier »: the last one of a family counts.
create table app.school_promises (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  customer_id uuid not null,
  sale_id uuid not null,
  amount bigint not null check (amount > 0),
  due_on date not null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, customer_id)
    references app.customers (organization_id, id) on delete restrict,
  foreign key (organization_id, sale_id)
    references app.sales (organization_id, id) on delete restrict
);
create index school_promises_customer_idx
  on app.school_promises (organization_id, customer_id, created_at desc);
create index school_promises_sale_idx on app.school_promises (organization_id, sale_id);
create trigger school_promises_append_only
  before update or delete on app.school_promises
  for each row execute function app.reject_append_only_mutation();

-- One roll call a day and a class: only the absent are written.
create table app.school_roll_calls (
  organization_id uuid not null,
  class_id uuid not null,
  day date not null,
  -- [student id]
  absent jsonb not null default '[]'::jsonb
    check (jsonb_typeof(absent) = 'array' and jsonb_array_length(absent) <= 300),
  pupils smallint not null check (pupils between 0 and 1000),
  taken_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, class_id, day),
  foreign key (organization_id, class_id)
    references app.school_classes (organization_id, id) on delete restrict
);
create index school_roll_calls_taken_by_idx on app.school_roll_calls (taken_by);

-- Who was reminded, so that nobody is twice the same day.
create table app.school_reminders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  customer_id uuid not null,
  created_by uuid not null references app.user_profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key (organization_id, customer_id)
    references app.customers (organization_id, id) on delete restrict
);
create index school_reminders_customer_idx
  on app.school_reminders (organization_id, customer_id, created_at desc);
create index school_reminders_created_by_idx on app.school_reminders (created_by);
create trigger school_reminders_append_only
  before update or delete on app.school_reminders
  for each row execute function app.reject_append_only_mutation();

do $$
declare
  t text;
begin
  foreach t in array array['school_settings', 'school_classes', 'students',
    'enrollments', 'school_roll_calls', 'school_payments', 'school_promises',
    'school_reminders']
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
  -- The payments, the promises and the reminders are never changed.
  foreach t in array array['school_settings', 'school_classes', 'students',
    'enrollments', 'school_roll_calls']
  loop
    execute format('grant update on app.%I to nagaw_api', t);
    execute format(
      'create trigger %I before update on app.%I for each row execute function app.set_updated_at()',
      t || '_set_updated_at', t);
  end loop;
end
$$;
