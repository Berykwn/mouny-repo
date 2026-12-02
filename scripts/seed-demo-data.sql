-- ============================================================================
-- Seed realistic dummy data for the demo account (demo@gmail.com)
-- ============================================================================
-- Run this once, pasted whole into the Supabase SQL Editor for this project
-- (kgpnpjhmrdvtubobpexl). It runs as the Postgres owner, so it bypasses RLS
-- and can resolve auth.users directly — no credentials needed.
--
-- What it does:
--   1. Resolves demo@gmail.com's user id (aborts if not found).
--   2. Adds "BNI" (bank) and "Cash" (cash) accounts if they don't already
--      exist by name — any existing accounts (e.g. "For House") are left
--      completely untouched.
--   3. Adds the app's standard default categories, skipping any that already
--      exist by (name, type).
--   4. Reuses the existing active pay period if one exists (does not create
--      a second "active" row); adds 4 historical closed periods before it.
--   5. Inserts a realistic spread of income/expense transactions per period
--      (salary, freelance income, groceries, rent, subscriptions, etc.)
--      across the two new accounts only.
--   6. Adds two more debts (one 'debt', one 'receivable') alongside whatever
--      debts already exist.
--   7. Adds 4 wish list items on the active period (2 purchased, 2 in
--      progress).
--   8. Sets a few category budgets.
--   9. Recomputes BNI/Cash balances from their transactions as a final step,
--      so the numbers are correct regardless of any balance-adjusting
--      trigger that may or may not exist on the live `transactions` table.
--
-- Safe to inspect before running: everything is wrapped in one transaction,
-- so if any statement errors the whole thing rolls back cleanly. If it
-- fails, paste the error back and it'll be fixed and re-sent.
-- Not idempotent for periods/transactions/debts/wishlist — intended to run
-- once against a fresh-ish demo account.
-- ============================================================================

begin;

-- History is inserted out of order, so the balance trigger would reject rows mid-way;
-- step 8 sets the balances from the transactions instead.
alter table public.transactions disable trigger user;

-- Generic key/value scratch space to carry ids between statements below.
create temp table _demo_ctx (k text primary key, v uuid) on commit drop;

-- ----------------------------------------------------------------------------
-- 0. Resolve demo user
-- ----------------------------------------------------------------------------
insert into _demo_ctx (k, v)
select 'user', id from auth.users where email = 'demo@gmail.com';

do $$
begin
  if not exists (select 1 from _demo_ctx where k = 'user') then
    raise exception 'demo@gmail.com not found in auth.users -- aborting seed. Log into the app with that account at least once first.';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 1. Accounts (only created if missing by name)
-- ----------------------------------------------------------------------------
insert into accounts (user_id, name, type, balance, initial_balance)
select (select v from _demo_ctx where k = 'user'), 'BNI', 'bank', 3000000, 3000000
where not exists (
  select 1 from accounts
  where user_id = (select v from _demo_ctx where k = 'user') and name = 'BNI'
);

insert into accounts (user_id, name, type, balance, initial_balance)
select (select v from _demo_ctx where k = 'user'), 'Cash', 'cash', 1000000, 1000000
where not exists (
  select 1 from accounts
  where user_id = (select v from _demo_ctx where k = 'user') and name = 'Cash'
);

insert into _demo_ctx (k, v)
select 'bni', id from accounts
where user_id = (select v from _demo_ctx where k = 'user') and name = 'BNI';

insert into _demo_ctx (k, v)
select 'cash', id from accounts
where user_id = (select v from _demo_ctx where k = 'user') and name = 'Cash';

-- ----------------------------------------------------------------------------
-- 2. Default categories (same list the app's own "seed defaults" uses),
--    skipped where a (name, type) pair already exists for this user.
-- ----------------------------------------------------------------------------
insert into categories (user_id, name, type, color, icon)
select (select v from _demo_ctx where k = 'user'), d.name, d.type, d.color, d.icon
from (values
  ('Salary',              'income',  '#22c55e', 'wallet'),
  ('Freelance',           'income',  '#16a34a', 'briefcase'),
  ('Business Income',     'income',  '#4ade80', 'building'),
  ('Investment Return',   'income',  '#4ade80', 'trending-up'),
  ('Bonus',               'income',  '#f59e0b', 'gift'),
  ('Side Hustle',         'income',  '#f97316', 'plus-circle'),
  ('Other Income',        'income',  '#fb923c', 'more-horizontal'),
  ('Rent',                'expense', '#ef4444', 'home'),
  ('Utilities',           'expense', '#f97316', 'zap'),
  ('Internet',            'expense', '#fb923c', 'wifi'),
  ('Insurance',           'expense', '#ef4444', 'shield'),
  ('Loan Payment',        'expense', '#ef4444', 'credit-card'),
  ('Food & Drinks',       'expense', '#f59e0b', 'utensils'),
  ('Groceries',           'expense', '#f59e0b', 'shopping-cart'),
  ('Transportation',      'expense', '#3b82f6', 'car'),
  ('Fuel',                'expense', '#2563eb', 'truck'),
  ('Shopping',            'expense', '#8b5cf6', 'shopping-bag'),
  ('Entertainment',       'expense', '#7c3aed', 'film'),
  ('Travel',              'expense', '#60a5fa', 'plane'),
  ('Subscriptions',       'expense', '#a78bfa', 'repeat'),
  ('Health',              'expense', '#ec4899', 'heart'),
  ('Education',           'expense', '#06b6d4', 'book'),
  ('Gifts & Donations',   'expense', '#ec4899', 'gift'),
  ('Debt Payment',        'expense', '#64748b', 'arrow-down-circle'),
  ('Savings',             'expense', '#22c55e', 'piggy-bank'),
  ('Investments',         'expense', '#4ade80', 'trending-up'),
  ('Miscellaneous',       'expense', '#94a3b8', 'more-horizontal')
) as d(name, type, color, icon)
where not exists (
  select 1 from categories c
  where c.user_id = (select v from _demo_ctx where k = 'user')
    and c.name = d.name and c.type = d.type
);

-- ----------------------------------------------------------------------------
-- 3. Pay periods
--    Reuse the existing active period (its real start_date, whatever it is)
--    and add 4 historical closed periods stepping back 28 days at a time.
--    "Today" is pinned to 2026-09-24 to match what the app itself considers
--    "today" for this account (confirmed from the active period's date
--    picker range) rather than relying on the SQL server's own clock.
-- ----------------------------------------------------------------------------
insert into pay_periods (user_id, start_date, salary_amount, salary_account_id, status)
select (select v from _demo_ctx where k = 'user'), date '2026-08-31', 8500000,
       (select v from _demo_ctx where k = 'bni'), 'active'
where not exists (
  select 1 from pay_periods
  where user_id = (select v from _demo_ctx where k = 'user') and status = 'active'
);

create temp table _periods (
  period_key text primary key,
  period_id uuid not null,
  start_date date not null,
  cap_offset int not null,
  salary_amount numeric not null
) on commit drop;

insert into _periods (period_key, period_id, start_date, cap_offset, salary_amount)
select 'active', id, start_date,
       least(greatest((date '2026-09-24' - start_date)::int, 0), 27),
       salary_amount
from pay_periods
where user_id = (select v from _demo_ctx where k = 'user') and status = 'active';

-- 4 historical closed periods, 28 days apart, ending right before "active" starts
insert into pay_periods (user_id, start_date, end_date, salary_amount, salary_account_id, status)
select (select v from _demo_ctx where k = 'user'),
       gen.start_date, gen.start_date + 27, 8500000,
       (select v from _demo_ctx where k = 'bni'), 'closed'
from (
  select (select start_date from _periods where period_key = 'active') - (28 * n) as start_date
  from generate_series(1, 4) as n
) gen
where not exists (
  select 1 from pay_periods
  where user_id = (select v from _demo_ctx where k = 'user') and start_date = gen.start_date
);

insert into _periods (period_key, period_id, start_date, cap_offset, salary_amount)
select 'closed_' || row_number() over (order by pp.start_date), pp.id, pp.start_date, 27, pp.salary_amount
from pay_periods pp
where pp.user_id = (select v from _demo_ctx where k = 'user')
  and pp.status = 'closed'
  and pp.start_date < (select start_date from _periods where period_key = 'active')
  and pp.start_date >= (select start_date from _periods where period_key = 'active') - 200;

-- ----------------------------------------------------------------------------
-- 4. Transactions
--    A shared template of recurring income/expense lines (relative day-offset
--    within a period) is applied to every period, capped at that period's
--    cap_offset so the still-open active period never gets future-dated rows.
-- ----------------------------------------------------------------------------
create temp table _tmpl (
  day_offset int, category text, ctype text, amount numeric, note text, account_key text
) on commit drop;

insert into _tmpl (day_offset, category, ctype, amount, note, account_key) values
  (1,  null,             'expense', 900000,  'Tarik tunai ATM',            'bni'),
  (1,  null,             'income',  900000,  'Tarik tunai ATM',            'cash'),
  (2,  'Groceries',      'expense', 450000,  'Belanja bulanan Indomaret',  'bni'),
  (3,  'Rent',           'expense', 2500000, 'Bayar kos bulanan',          'bni'),
  (4,  'Internet',       'expense', 350000,  'Tagihan WiFi IndiHome',      'bni'),
  (4,  'Utilities',      'expense', 300000,  'Token listrik',              'bni'),
  (5,  'Fuel',           'expense', 150000,  'Isi bensin Pertamax',        'cash'),
  (6,  'Food & Drinks',  'expense', 55000,   'Makan siang warteg',         'cash'),
  (7,  'Transportation', 'expense', 45000,   'Gojek ke kantor',            'cash'),
  (8,  'Subscriptions',  'expense', 186000,  'Netflix + Spotify',          'bni'),
  (9,  'Food & Drinks',  'expense', 120000,  'Kopi & nongkrong',           'bni'),
  (10, 'Freelance',      'income',  750000,  'Proyek desain logo',         'bni'),
  (11, 'Groceries',      'expense', 280000,  'Belanja sayur pasar',        'cash'),
  (13, 'Shopping',       'expense', 320000,  'Beli baju online',          'bni'),
  (14, 'Health',         'expense', 200000,  'Vitamin & obat',             'bni'),
  (16, 'Food & Drinks',  'expense', 175000,  'Makan malam keluarga',       'bni'),
  (17, 'Transportation', 'expense', 60000,   'Grab pulang kerja',          'cash'),
  (19, 'Entertainment',  'expense', 150000,  'Nonton bioskop',             'bni'),
  (20, 'Fuel',           'expense', 150000,  'Isi bensin',                 'cash'),
  (22, 'Groceries',      'expense', 400000,  'Belanja mingguan',           'bni'),
  (24, 'Food & Drinks',  'expense', 90000,   'Jajan sore',                 'cash'),
  (26, 'Miscellaneous',  'expense', 100000,  'Lain-lain',                  'bni');

insert into transactions (user_id, account_id, category_id, pay_period_id, type, amount, note, date)
select
  (select v from _demo_ctx where k = 'user'),
  case when t.account_key = 'bni' then (select v from _demo_ctx where k = 'bni')
       else (select v from _demo_ctx where k = 'cash') end,
  (select c.id from categories c
     where c.user_id = (select v from _demo_ctx where k = 'user')
       and c.name = t.category and c.type = t.ctype),
  p.period_id,
  t.ctype,
  t.amount,
  t.note,
  p.start_date + t.day_offset
from _periods p
join _tmpl t on t.day_offset <= p.cap_offset;

-- Salary income, once per period, on day 0
insert into transactions (user_id, account_id, category_id, pay_period_id, type, amount, note, date)
select
  (select v from _demo_ctx where k = 'user'),
  (select v from _demo_ctx where k = 'bni'),
  (select id from categories where user_id = (select v from _demo_ctx where k = 'user') and name = 'Salary' and type = 'income'),
  p.period_id, 'income', p.salary_amount, 'Gaji bulanan', p.start_date
from _periods p;

-- Two extra one-off purchases in the active period, later linked from wish_list
create temp table _wish_tx (label text primary key, tx_id uuid) on commit drop;

with ins as (
  insert into transactions (user_id, account_id, category_id, pay_period_id, type, amount, note, date)
  select
    (select v from _demo_ctx where k = 'user'),
    (select v from _demo_ctx where k = 'bni'),
    (select id from categories where user_id = (select v from _demo_ctx where k = 'user') and name = 'Shopping' and type = 'expense'),
    p.period_id, 'expense', 350000, 'Beli case iPhone',
    p.start_date + greatest(p.cap_offset - 9, 1)
  from _periods p where p.period_key = 'active'
  returning id
)
insert into _wish_tx (label, tx_id) select 'case', id from ins;

with ins as (
  insert into transactions (user_id, account_id, category_id, pay_period_id, type, amount, note, date)
  select
    (select v from _demo_ctx where k = 'user'),
    (select v from _demo_ctx where k = 'bni'),
    (select id from categories where user_id = (select v from _demo_ctx where k = 'user') and name = 'Gifts & Donations' and type = 'expense'),
    p.period_id, 'expense', 750000, 'Kado ulang tahun Ibu',
    p.start_date + greatest(p.cap_offset - 6, 1)
  from _periods p where p.period_key = 'active'
  returning id
)
insert into _wish_tx (label, tx_id) select 'kado', id from ins;

-- ----------------------------------------------------------------------------
-- 5. Debts (added alongside whatever debts already exist, e.g. "Duit Moms")
-- ----------------------------------------------------------------------------
insert into debts (user_id, counterparty, type, status, total_amount, remaining_amount, due_date, notes)
values
  ((select v from _demo_ctx where k = 'user'), 'Kredit Motor', 'debt', 'active', 15000000, 6000000, date '2026-11-15', 'Cicilan motor bulanan'),
  ((select v from _demo_ctx where k = 'user'), 'Adi (teman kantor)', 'receivable', 'active', 2500000, 1000000, date '2026-10-20', 'Pinjaman modal jualan online');

-- ----------------------------------------------------------------------------
-- 6. Wish list items on the active period
-- ----------------------------------------------------------------------------
insert into wish_list (user_id, pay_period_id, name, estimated_price, priority, saved_amount, is_purchased, transaction_id)
select (select v from _demo_ctx where k = 'user'), p.period_id,
       'Case iPhone', 350000, 'low', 350000, true, (select tx_id from _wish_tx where label = 'case')
from _periods p where p.period_key = 'active';

insert into wish_list (user_id, pay_period_id, name, estimated_price, priority, saved_amount, is_purchased, transaction_id)
select (select v from _demo_ctx where k = 'user'), p.period_id,
       'Kado Ulang Tahun Ibu', 750000, 'medium', 750000, true, (select tx_id from _wish_tx where label = 'kado')
from _periods p where p.period_key = 'active';

insert into wish_list (user_id, pay_period_id, name, estimated_price, priority, saved_amount, is_purchased)
select (select v from _demo_ctx where k = 'user'), p.period_id,
       'Liburan ke Bali', 5000000, 'high', 2000000, false
from _periods p where p.period_key = 'active';

insert into wish_list (user_id, pay_period_id, name, estimated_price, price_per_unit, quantity, unit, saved_quantity, saved_amount, priority, is_purchased)
select (select v from _demo_ctx where k = 'user'), p.period_id,
       'Beras 50kg', 650000, 13000, 50, 'kg', 30, 390000, 'medium', false
from _periods p where p.period_key = 'active';

-- ----------------------------------------------------------------------------
-- 7. Category budgets
-- ----------------------------------------------------------------------------
insert into category_budgets (user_id, category_id, amount)
select (select v from _demo_ctx where k = 'user'), c.id, b.amount
from (values
  ('Groceries',      1200000),
  ('Food & Drinks',  800000),
  ('Transportation', 400000),
  ('Subscriptions',  250000)
) as b(name, amount)
join categories c
  on c.name = b.name and c.type = 'expense'
  and c.user_id = (select v from _demo_ctx where k = 'user')
on conflict (user_id, category_id) do update set amount = excluded.amount;

-- ----------------------------------------------------------------------------
-- 8. Reconcile balances for the two new accounts only (BNI, Cash) from their
--    own transactions. "For House" and any other pre-existing account are
--    never touched by this script.
-- ----------------------------------------------------------------------------
update accounts a
set balance = a.initial_balance
  + coalesce((select sum(public.transaction_effect(t.type, t.amount)) from transactions t where t.account_id = a.id), 0)
where a.id in (select v from _demo_ctx where k in ('bni', 'cash'));

-- Closing balance for the 4 historical periods = cumulative BNI+Cash balance
-- as of that period's end_date.
update pay_periods pp
set closing_balance = (
  select (select initial_balance from accounts where id = (select v from _demo_ctx where k = 'bni'))
       + (select initial_balance from accounts where id = (select v from _demo_ctx where k = 'cash'))
       + coalesce(sum(public.transaction_effect(t.type, t.amount)), 0)
  from transactions t
  where t.account_id in ((select v from _demo_ctx where k = 'bni'), (select v from _demo_ctx where k = 'cash'))
    and t.date <= pp.end_date
)
where pp.user_id = (select v from _demo_ctx where k = 'user')
  and pp.status = 'closed'
  and pp.id in (select period_id from _periods where period_key like 'closed_%');

alter table public.transactions enable trigger user;

commit;
