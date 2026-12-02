-- ============================================================================
-- RESET + seed realistic demo data for demo@gmail.com
--   user id b8bd4401-f5f7-4a19-a10d-e7281d176c35
-- ============================================================================
-- Paste whole into the Supabase SQL Editor and run. It runs as the Postgres
-- owner (bypasses RLS). Everything is one transaction: any error rolls it all
-- back, including the delete.
--
-- 1. DELETES every row this user owns: debt_payments, category_budgets,
--    transactions, wish_list, debts, pay_periods, categories, accounts.
-- 2. Seeds a Jakarta-based designer's finances, "today" = 2026-10-01:
--    - 4 accounts: BCA (salary), Bank Jago (savings), GoPay, Cash
--    - 7 pay periods, salary on the 25th: 6 closed (25 Mar – 24 Sep) and the
--      active one from 25 Sep, with a raise from the 25 Jul period
--    - fixed bills (kos, IndiHome, PLN, subscriptions, insurance, money to Ibu),
--      daily life (coffee, commute, lunch, dinner, groceries, weekends, fuel,
--      shopping, health, kondangan…) with random but plausible amounts,
--      one-offs (arus balik, Jogja trip, laptop repair, bonus, freelance)
--    - transfers between accounts (tarik tunai, top up GoPay, nabung ke Jago),
--      each a transfer_out + transfer_in pair
--    - debts & receivables in every state (on track, due soon, overdue,
--      settled) with payment history in debt_payments; money lent, borrowed
--      and collected as transfer rows linked to their debt
--    - wish list: in progress, ready to buy, a per-gram gold goal with
--      installments, and two purchased wishes
--    - category budgets
-- 3. Recomputes every account balance and each closed period's closing
--    balance from the seeded transactions (balance = opening + transactions).
--
-- Triggers on transactions and debt_payments are disabled while seeding (and
-- re-enabled at the end) so they neither double-count a balance or a debt's
-- remaining amount nor reject a row mid-history; step 3 sets the balances
-- explicitly instead.
-- ============================================================================

begin;

do $$
begin
  if not exists (select 1 from auth.users where id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35') then
    raise exception 'User b8bd4401-f5f7-4a19-a10d-e7281d176c35 not found in auth.users — aborting.';
  end if;
end $$;

alter table public.transactions disable trigger user;
alter table public.debt_payments disable trigger user;

-- ----------------------------------------------------------------------------
-- 1. Wipe this user's data (wish_list <-> transactions reference each other,
--    so the links are cleared first)
-- ----------------------------------------------------------------------------
update public.wish_list    set transaction_id = null    where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35';
update public.transactions set wish_list_item_id = null where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35';
delete from public.debt_payments    where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35';
delete from public.category_budgets where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35';
delete from public.transactions     where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35';
delete from public.wish_list        where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35';
delete from public.debts            where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35';
delete from public.pay_periods      where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35';
delete from public.categories       where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35';
delete from public.accounts         where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35';

-- ----------------------------------------------------------------------------
-- 2. Scratch tables and helpers (session-only)
-- ----------------------------------------------------------------------------
select setseed(0.2026);

create or replace function pg_temp.cat(n text, t text default 'expense') returns uuid
language sql stable as $f$
  select id from public.categories
  where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35' and name = n and type = t
  order by created_at limit 1
$f$;

create or replace function pg_temp.pick(arr text[]) returns text
language sql volatile as $f$
  select arr[1 + floor(random() * array_length(arr, 1))::int]
$f$;

-- A random amount from lo to hi in whole steps.
create or replace function pg_temp.amt(lo numeric, hi numeric, step numeric default 1000) returns numeric
language sql volatile as $f$
  select lo + floor(random() * (floor((hi - lo) / step) + 1)) * step
$f$;

create or replace function pg_temp.pid_for(d date) returns uuid
language sql stable as $f$
  select id from public.pay_periods
  where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35' and start_date <= d
  order by start_date desc limit 1
$f$;

-- Insert one transaction; hh is the local hour it was entered (orders a day's rows).
create or replace function pg_temp.tx(
  acc uuid, cat uuid, period uuid, kind text, amount numeric, note text, d date, hh numeric,
  wish uuid default null, debt uuid default null, xfer uuid default null, wqty numeric default null
) returns uuid
language sql volatile as $f$
  insert into public.transactions
    (user_id, account_id, category_id, pay_period_id, type, amount, note, date, created_at,
     wish_list_item_id, debt_id, transfer_id, wish_quantity)
  values (
    'b8bd4401-f5f7-4a19-a10d-e7281d176c35', acc, cat, period, kind, amount, note, d,
    (d::timestamp + make_interval(mins => (hh * 60)::int + floor(random() * 25)::int)) at time zone 'Asia/Jakarta',
    wish, debt, xfer, wqty
  )
  returning id
$f$;

-- A transfer the way the app records it: a transfer_out and a transfer_in sharing one id.
create or replace function pg_temp.xfer(from_acc uuid, to_acc uuid, amount numeric, d date, hh numeric default 9) returns void
language plpgsql as $f$
declare
  xid uuid := gen_random_uuid();
  from_name text := (select name from public.accounts where id = from_acc);
  to_name   text := (select name from public.accounts where id = to_acc);
begin
  perform pg_temp.tx(from_acc, null, pg_temp.pid_for(d), 'transfer_out', amount, 'Transfer to ' || to_name, d, hh, null, null, xid);
  perform pg_temp.tx(to_acc, null, pg_temp.pid_for(d), 'transfer_in', amount, 'Transfer from ' || from_name, d, hh, null, null, xid);
end $f$;

-- A debt payment the way the app records it: an expense linked to the debt + a debt_payments row.
create or replace function pg_temp.debt_pay(debt uuid, acc uuid, amount numeric, d date, who text) returns void
language plpgsql as $f$
declare tid uuid;
begin
  tid := pg_temp.tx(acc, pg_temp.cat('Debt Payment'), pg_temp.pid_for(d), 'expense', amount, 'Debt payment — ' || who, d, 19, null, debt);
  insert into public.debt_payments (user_id, debt_id, amount, date, account_id, transaction_id, created_at)
  values ('b8bd4401-f5f7-4a19-a10d-e7281d176c35', debt, amount, d, acc, tid, (d + time '19:05') at time zone 'Asia/Jakarta');
end $f$;

-- ----------------------------------------------------------------------------
-- 3. Seed
-- ----------------------------------------------------------------------------
do $$
declare
  uid   constant uuid := 'b8bd4401-f5f7-4a19-a10d-e7281d176c35';
  today constant date := date '2026-10-01';
  first_start constant date := date '2026-03-25';
  bulan text[] := array['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];

  a_bca uuid; a_jago uuid; a_gopay uuid; a_cash uuid;
  pids uuid[] := '{}';
  pid uuid; pstart date; pend date; plast date; salary numeric;
  i int; d date; dow int; r double precision; acc uuid; tid uuid;

  d_adira uuid; d_rina uuid; d_paylater uuid; d_dimas uuid; d_sari uuid; d_budi uuid; d_anton uuid;
  w_airpods uuid; w_kado uuid; w_emas uuid;
  emas_saved numeric := 0;
  f record;
begin
  -- Accounts (balances are set in step 4)
  insert into public.accounts (user_id, name, type, balance, initial_balance, created_at) values
    (uid, 'BCA',        'bank', 0, 6500000, '2025-11-02 10:00+07'),
    (uid, 'Bank Jago',  'bank', 0, 8500000, '2025-11-02 10:05+07'),
    (uid, 'GoPay',      'bank', 0,  180000, '2025-11-02 10:08+07'),
    (uid, 'Cash',       'cash', 0,  350000, '2025-11-02 10:10+07');
  -- Jago is where savings go: moves into it count as saved.
  update public.accounts set is_savings = true where user_id = uid and name = 'Bank Jago';
  select id into a_bca   from public.accounts where user_id = uid and name = 'BCA';
  select id into a_jago  from public.accounts where user_id = uid and name = 'Bank Jago';
  select id into a_gopay from public.accounts where user_id = uid and name = 'GoPay';
  select id into a_cash  from public.accounts where user_id = uid and name = 'Cash';

  -- Categories: the app's defaults, plus the one the debts feature creates
  insert into public.categories (user_id, name, type, color, icon, is_savings, created_at)
  select uid, c.name, c.type, c.color, c.icon, c.is_savings, timestamptz '2025-11-02 10:15+07' + (c.ord * interval '1 second')
  from (values
    (1,  'Salary',            'income',  '#22c55e', 'wallet',            false),
    (2,  'Freelance',         'income',  '#16a34a', 'briefcase',         false),
    (3,  'Business Income',   'income',  '#4ade80', 'building',          false),
    (4,  'Investment Return', 'income',  '#4ade80', 'trending-up',       false),
    (5,  'Bonus',             'income',  '#f59e0b', 'gift',              false),
    (6,  'Side Hustle',       'income',  '#f97316', 'plus-circle',       false),
    (7,  'Other Income',      'income',  '#fb923c', 'more-horizontal',   false),
    (8,  'Rent',              'expense', '#ef4444', 'home',              false),
    (9,  'Utilities',         'expense', '#f97316', 'zap',               false),
    (10, 'Internet',          'expense', '#fb923c', 'wifi',              false),
    (11, 'Insurance',         'expense', '#ef4444', 'shield',            false),
    (12, 'Loan Payment',      'expense', '#ef4444', 'credit-card',       false),
    (13, 'Food & Drinks',     'expense', '#f59e0b', 'utensils',          false),
    (14, 'Groceries',         'expense', '#f59e0b', 'shopping-cart',     false),
    (15, 'Transportation',    'expense', '#3b82f6', 'car',               false),
    (16, 'Fuel',              'expense', '#2563eb', 'truck',             false),
    (17, 'Shopping',          'expense', '#8b5cf6', 'shopping-bag',      false),
    (18, 'Entertainment',     'expense', '#7c3aed', 'film',              false),
    (19, 'Travel',            'expense', '#60a5fa', 'plane',             false),
    (20, 'Subscriptions',     'expense', '#a78bfa', 'repeat',            false),
    (21, 'Health',            'expense', '#ec4899', 'heart',             false),
    (22, 'Education',         'expense', '#06b6d4', 'book',              false),
    (23, 'Gifts & Donations', 'expense', '#ec4899', 'gift',              false),
    (24, 'Debt Payment',      'expense', '#64748b', 'arrow-down-circle', false),
    (26, 'Savings',           'expense', '#22c55e', 'piggy-bank',        true),
    (27, 'Investments',       'expense', '#4ade80', 'trending-up',       true),
    (28, 'Miscellaneous',     'expense', '#94a3b8', 'more-horizontal',   false)
  ) as c(ord, name, type, color, icon, is_savings);

  -- Pay periods: 25th to 24th; the last one is still open
  for i in 0..6 loop
    pstart := (first_start + make_interval(months => i))::date;
    pend   := (first_start + make_interval(months => i + 1))::date - 1;
    insert into public.pay_periods (user_id, start_date, end_date, salary_amount, salary_account_id, status, notes, created_at)
    values (
      uid, pstart,
      case when i < 6 then pend end,
      case when i >= 4 then 13500000 else 12500000 end,
      a_bca,
      case when i < 6 then 'closed' else 'active' end,
      case i when 0 then 'Bulan setelah Lebaran — arus balik dan kondangan'
             when 3 then 'Liburan ke Jogja + servis laptop, lewat budget'
             when 4 then 'Naik gaji + bonus Q2' end,
      (pstart + time '09:30') at time zone 'Asia/Jakarta'
    )
    returning id into pid;
    pids := pids || pid;
  end loop;

  -- Debts and receivables (remaining amounts are the end state; payments below)
  insert into public.debts (user_id, type, counterparty, total_amount, remaining_amount, due_date, pay_from_account_id, status, notes, created_at)
  values (uid, 'debt', 'Adira Finance', 18000000, 4800000, '2027-01-28', a_bca, 'active',
          'Cicilan Honda Vario 160 — 15x Rp 1,2 jt, tiap tanggal 28', '2025-11-28 14:00+07')
  returning id into d_adira;
  insert into public.debts (user_id, type, counterparty, total_amount, remaining_amount, due_date, pay_from_account_id, status, notes, created_at)
  values (uid, 'debt', 'Kak Rina', 3000000, 1500000, '2026-10-10', a_bca, 'active',
          'Pinjam buat servis laptop, dicicil 750 rb/bulan', '2026-07-08 20:10+07')
  returning id into d_rina;
  insert into public.debts (user_id, type, counterparty, total_amount, remaining_amount, due_date, pay_from_account_id, status, notes, created_at)
  values (uid, 'debt', 'Shopee PayLater', 1240000, 620000, '2026-09-28', a_bca, 'active',
          'Headset gaming, PayLater 2x', '2026-08-28 22:40+07')
  returning id into d_paylater;
  insert into public.debts (user_id, type, counterparty, total_amount, remaining_amount, due_date, pay_from_account_id, status, notes, created_at)
  values (uid, 'receivable', 'Dimas', 1500000, 1000000, '2026-09-20', a_bca, 'active',
          'Talangin bayar kos Dimas, janji balikin tanggal 20', '2026-09-02 21:00+07')
  returning id into d_dimas;
  insert into public.debts (user_id, type, counterparty, total_amount, remaining_amount, due_date, pay_from_account_id, status, notes, created_at)
  values (uid, 'receivable', 'Sari', 600000, 600000, '2026-10-15', a_bca, 'active',
          'Talangin arisan kantor bulan ini', '2026-09-27 12:30+07')
  returning id into d_sari;
  insert into public.debts (user_id, type, counterparty, total_amount, remaining_amount, due_date, pay_from_account_id, status, notes, created_at)
  values (uid, 'debt', 'Budi', 450000, 0, '2026-04-30', a_bca, 'paid',
          'Patungan kado nikahan Rudi, ditalangin Budi', '2026-04-10 18:00+07')
  returning id into d_budi;
  insert into public.debts (user_id, type, counterparty, total_amount, remaining_amount, due_date, pay_from_account_id, status, notes, created_at)
  values (uid, 'receivable', 'Anton', 750000, 0, '2026-06-30', a_bca, 'paid',
          'Pinjam buat DP sewa motor mudik', '2026-05-02 19:20+07')
  returning id into d_anton;

  -- Wish list
  insert into public.wish_list (user_id, pay_period_id, name, estimated_price, priority, saved_amount, notes, target_date, created_at) values
    (uid, pids[3], 'MacBook Air M3',          18499000, 'high',   7000000,  'Buat kerja freelance, laptop lama sudah lemot', '2027-03-31', '2026-06-02 21:00+07'),
    (uid, pids[6], 'Liburan ke Bali',          8000000, 'medium', 2500000,  'Akhir tahun bareng teman kuliah',              '2026-12-20', '2026-08-30 20:00+07'),
    (uid, pids[2], 'Dana darurat 6 bulan',    30000000, 'high',   12500000, null,                                           null,         '2026-04-28 08:00+07'),
    (uid, pids[6], 'Sepatu lari Ortuseight',    899000, 'low',     899000,  'Buat lari pagi di GBK',                        null,         '2026-09-05 22:00+07'),
    (uid, pids[7], 'Kursi kerja ergonomis',    2450000, 'low',     600000,  null,                                           '2027-01-31', '2026-09-28 21:30+07');

  insert into public.wish_list (user_id, pay_period_id, name, estimated_price, priority, quantity, unit, price_per_unit, saved_quantity, saved_amount, notes, created_at)
  values (uid, pids[5], 'Emas Antam 10 gram', 19850000, 'medium', 10, 'gram', 1985000, 3, 0, 'Cicil 1 gram tiap gajian', '2026-07-26 20:00+07')
  returning id into w_emas;

  insert into public.wish_list (user_id, pay_period_id, name, estimated_price, priority, saved_amount, is_purchased, created_at)
  values (uid, pids[2], 'AirPods Pro 2', 3799000, 'medium', 3799000, true, '2026-04-30 22:00+07')
  returning id into w_airpods;
  insert into public.wish_list (user_id, pay_period_id, name, estimated_price, priority, saved_amount, is_purchased, notes, created_at)
  values (uid, pids[4], 'Kado ulang tahun Ibu', 850000, 'high', 850000, true, 'Tas buat Ibu', '2026-07-01 20:00+07')
  returning id into w_kado;

  -- Fixed monthly lines: (day in period, account, category, amount, note, hour)
  create temp table _fixed (k int, acc text, cat text, amount numeric, note text, hh numeric) on commit drop;
  insert into _fixed values
    (0,  'bca',   'Investments',       500000,  'Reksa dana — Bibit',             20),
    (1,  'bca',   'Rent',              2750000, 'Bayar kos — Setiabudi',          10),
    (2,  'bca',   'Internet',          385000,  'IndiHome 50 Mbps',               9),
    (2,  'bca',   'Utilities',         null,    'Token listrik PLN',              9.5),
    (4,  'bca',   'Subscriptions',     186000,  'Netflix Premium',                21),
    (4,  'bca',   'Subscriptions',     64990,   'Spotify Premium',                21),
    (6,  'gopay', 'Utilities',         105000,  'Paket data Telkomsel 35 GB',     12),
    (10, 'bca',   'Subscriptions',     45000,   'iCloud+ 200 GB',                 7),
    (15, 'bca',   'Gifts & Donations', 750000,  'Kirim uang bulanan ke Ibu',      19),
    (20, 'bca',   'Insurance',         350000,  'Asuransi kesehatan — Allianz',   10);

  for i in 0..6 loop
    pid    := pids[i + 1];
    pstart := (first_start + make_interval(months => i))::date;
    pend   := (first_start + make_interval(months => i + 1))::date - 1;
    plast  := least(pend, today);
    salary := case when i >= 4 then 13500000 else 12500000 end;

    perform pg_temp.tx(a_bca, pg_temp.cat('Salary', 'income'), pid, 'income', salary,
                       'Gaji ' || bulan[extract(month from pstart)::int], pstart, 8.5);

    for f in select * from _fixed where pstart + k <= plast loop
      perform pg_temp.tx(
        case f.acc when 'bca' then a_bca when 'gopay' then a_gopay else a_cash end,
        pg_temp.cat(f.cat), pid, 'expense',
        coalesce(f.amount, pg_temp.amt(200000, 350000, 50000)),
        f.note, pstart + f.k, f.hh);
    end loop;

    -- Transfers: nabung, tarik tunai, top up GoPay
    for f in select * from (values
      (a_bca, a_jago,  1000000::numeric, pstart),
      (a_bca, a_cash,   800000::numeric, pstart + 1),
      (a_bca, a_gopay,  600000::numeric, pstart + 1),
      (a_bca, a_cash,   500000::numeric, pstart + 14),
      (a_bca, a_gopay,  600000::numeric, pstart + 14)
    ) as x(xf, xt, xa, xd) where x.xd <= plast loop
      perform pg_temp.xfer(f.xf, f.xt, f.xa, f.xd);
    end loop;

    -- Motor installment on the 28th
    if pstart + 3 <= plast then
      perform pg_temp.debt_pay(d_adira, a_bca, 1200000, pstart + 3, 'Adira Finance');
    end if;

    -- Freelance and bonus
    if i in (1, 3, 5) and pstart + 12 <= plast then
      perform pg_temp.tx(a_bca, pg_temp.cat('Freelance', 'income'), pid, 'income',
        case i when 1 then 2500000 when 3 then 3750000 else 1800000 end,
        case i when 1 then 'Freelance — desain landing page klinik'
               when 3 then 'Freelance — UI app kasir UMKM'
               else 'Freelance — feed Instagram coffee shop' end,
        pstart + 12, 20);
    end if;
    if i = 4 then
      perform pg_temp.tx(a_bca, pg_temp.cat('Bonus', 'income'), pid, 'income', 3000000, 'Bonus kinerja Q2', pstart + 5, 10);
    end if;

    -- Daily life
    for d in select g::date from generate_series(pstart, plast, interval '1 day') g loop
      dow := extract(isodow from d)::int;

      if dow <= 5 then
        if random() < 0.45 then
          perform pg_temp.tx(a_gopay, pg_temp.cat('Food & Drinks'), pid, 'expense', pg_temp.amt(22000, 38000, 500),
            pg_temp.pick(array['Kopi Kenangan', 'Fore Coffee', 'Tuku', 'Janji Jiwa', 'Point Coffee']), d, 8);
        end if;

        r := random();
        if r < 0.45 then
          perform pg_temp.tx(a_gopay, pg_temp.cat('Transportation'), pid, 'expense', pg_temp.amt(10000, 14000, 2000), 'KRL pulang-pergi', d, 7.5);
        elsif r < 0.80 then
          perform pg_temp.tx(a_gopay, pg_temp.cat('Transportation'), pid, 'expense', pg_temp.amt(16000, 32000, 500), 'Gojek ke kantor', d, 7.5);
        elsif r < 0.90 then
          perform pg_temp.tx(a_gopay, pg_temp.cat('Transportation'), pid, 'expense', pg_temp.amt(28000, 58000, 500), 'Grab pulang lembur', d, 21);
        end if;

        if random() < 0.88 then
          acc := case when random() < 0.5 then a_cash else a_gopay end;
          perform pg_temp.tx(acc, pg_temp.cat('Food & Drinks'), pid, 'expense', pg_temp.amt(20000, 55000, 1000),
            pg_temp.pick(array['Nasi padang', 'Warteg dekat kantor', 'Ayam geprek', 'Bakso Pak Kumis', 'Soto Betawi',
                               'GoFood — Mie Gacoan', 'Nasi goreng kambing', 'Gado-gado', 'Hokben', 'Nasi campur']), d, 12.25);
        end if;

        if random() < 0.2 then
          perform pg_temp.tx(a_cash, pg_temp.cat('Groceries'), pid, 'expense', pg_temp.amt(12000, 68000, 500),
            pg_temp.pick(array['Indomaret — air mineral & snack', 'Alfamart — jajan', 'Indomaret — sabun & odol']), d, 16.5);
        end if;

        if dow = 5 and random() < 0.6 then
          perform pg_temp.tx(a_cash, pg_temp.cat('Gifts & Donations'), pid, 'expense', 20000, 'Sedekah Jumat', d, 12);
        end if;
      else
        if random() < 0.4 then
          perform pg_temp.tx(a_bca, pg_temp.cat('Food & Drinks'), pid, 'expense', pg_temp.amt(65000, 185000, 5000),
            pg_temp.pick(array['Brunch — Kopi Nako', 'Nongkrong di Blok M', 'Makan siang keluarga', 'Dimsum — Imperial Kitchen',
                               'Ngopi di Kemang', 'Yoshinoya bareng teman']), d, 13);
        end if;

        if random() < 0.3 then
          perform pg_temp.tx(a_bca, pg_temp.cat('Entertainment'), pid, 'expense', pg_temp.amt(50000, 175000, 5000),
            pg_temp.pick(array['Nonton di XXI', 'Nonton di CGV', 'Timezone', 'Karaoke Inul Vizta', 'Bowling', 'Sewa lapangan futsal']), d, 16);
        end if;

        if dow = 6 and random() < 0.85 then
          acc := case when random() < 0.7 then a_bca else a_cash end;
          perform pg_temp.tx(acc, pg_temp.cat('Groceries'), pid, 'expense', pg_temp.amt(145000, 465000, 100),
            pg_temp.pick(array['Belanja mingguan — Superindo', 'Belanja — Hypermart', 'Sayurbox', 'Pasar Santa',
                               'Belanja — Alfamart', 'Grand Lucky']), d, 10);
        end if;

        if dow = 7 and random() < 0.8 then
          perform pg_temp.tx(a_cash, pg_temp.cat('Fuel'), pid, 'expense', pg_temp.amt(60000, 120000, 5000),
            pg_temp.pick(array['Isi Pertamax', 'Isi Pertalite']), d, 9);
        end if;

        if random() < 0.06 then
          perform pg_temp.tx(a_cash, pg_temp.cat('Gifts & Donations'), pid, 'expense', pg_temp.amt(200000, 300000, 100000),
            pg_temp.pick(array['Kondangan teman kantor', 'Kondangan sepupu', 'Kondangan teman SMA']), d, 11);
        end if;
      end if;

      if random() < 0.25 then
        perform pg_temp.tx(a_bca, pg_temp.cat('Food & Drinks'), pid, 'expense', pg_temp.amt(25000, 85000, 1000),
          pg_temp.pick(array['Sate Khas Senayan', 'Martabak manis', 'Pecel lele', 'Bakmi GM', 'GoFood — Richeese',
                             'Seblak', 'Nasi uduk', 'Udon — Marugame']), d, 19.5);
      end if;

      if random() < 0.04 then
        perform pg_temp.tx(a_bca, pg_temp.cat('Shopping'), pid, 'expense', pg_temp.amt(79000, 549000, 1000),
          pg_temp.pick(array['Shopee — kaos polos', 'Tokopedia — kabel USB-C', 'Uniqlo — celana chino', 'Shopee — skincare',
                             'Tokopedia — mouse wireless', 'IKEA — rak buku', 'Shopee — sandal', 'Erigo — hoodie']), d, 22);
      end if;

      if random() < 0.035 then
        perform pg_temp.tx(a_bca, pg_temp.cat('Health'), pid, 'expense', pg_temp.amt(35000, 240000, 1000),
          pg_temp.pick(array['Apotek K24', 'Halodoc — konsultasi dokter', 'Vitamin C & D', 'Kimia Farma']), d, 18);
      end if;

      if random() < 0.03 then
        perform pg_temp.tx(a_gopay, pg_temp.cat('Other Income', 'income'), pid, 'income', pg_temp.amt(5000, 25000, 500),
          'Cashback GoPay', d, 15);
      end if;
    end loop;
  end loop;

  -- One-offs
  perform pg_temp.tx(a_bca,  pg_temp.cat('Travel'),         pg_temp.pid_for('2026-03-27'), 'expense', 465000,  'Tiket kereta Solo → Jakarta (arus balik)', '2026-03-27', 7);
  perform pg_temp.tx(a_cash, pg_temp.cat('Food & Drinks'),  pg_temp.pid_for('2026-03-28'), 'expense', 210000,  'Oleh-oleh dari Solo buat kantor',      '2026-03-28', 17);
  perform pg_temp.tx(a_bca,  pg_temp.cat('Health'),         pg_temp.pid_for('2026-04-18'), 'expense', 450000,  'Dokter gigi — tambal',                 '2026-04-18', 10);
  perform pg_temp.tx(a_bca,  pg_temp.cat('Other Income', 'income'), pg_temp.pid_for('2026-05-16'), 'income', 850000, 'Jual monitor lama — Carousell', '2026-05-16', 15);
  perform pg_temp.tx(a_bca,  pg_temp.cat('Travel'),         pg_temp.pid_for('2026-07-04'), 'expense', 1685000, 'Tiket pesawat CGK → YIA PP',           '2026-07-04', 21);
  perform pg_temp.tx(a_bca,  pg_temp.cat('Shopping'),       pg_temp.pid_for('2026-07-09'), 'expense', 2750000, 'Servis laptop + ganti SSD',            '2026-07-09', 14);
  perform pg_temp.tx(a_bca,  pg_temp.cat('Education'),      pg_temp.pid_for('2026-07-14'), 'expense', 399000,  'Kursus UI/UX — Coursera',              '2026-07-14', 20);
  perform pg_temp.tx(a_bca,  pg_temp.cat('Travel'),         pg_temp.pid_for('2026-07-17'), 'expense', 960000,  'Hotel di Prawirotaman (2 malam)',      '2026-07-17', 14);
  perform pg_temp.tx(a_cash, pg_temp.cat('Food & Drinks'),  pg_temp.pid_for('2026-07-18'), 'expense', 85000,   'Gudeg Yu Djum',                        '2026-07-18', 8);
  perform pg_temp.tx(a_cash, pg_temp.cat('Entertainment'),  pg_temp.pid_for('2026-07-18'), 'expense', 100000,  'Tiket Candi Prambanan',                '2026-07-18', 10);
  perform pg_temp.tx(a_cash, pg_temp.cat('Transportation'), pg_temp.pid_for('2026-07-18'), 'expense', 150000,  'Sewa motor 2 hari',                    '2026-07-18', 9);
  perform pg_temp.tx(a_bca,  pg_temp.cat('Shopping'),       pg_temp.pid_for('2026-07-19'), 'expense', 315000,  'Oleh-oleh bakpia & kaos Dagadu',       '2026-07-19', 16);
  perform pg_temp.tx(a_cash, pg_temp.cat('Gifts & Donations'), pg_temp.pid_for('2026-08-16'), 'expense', 50000, 'Iuran 17-an RT',                     '2026-08-16', 9);
  perform pg_temp.tx(a_cash, pg_temp.cat('Entertainment'),  pg_temp.pid_for('2026-08-17'), 'expense', 75000,   'Hadiah lomba 17-an',                   '2026-08-17', 8);

  -- Money borrowed and lent, the way the app records it: transfers linked to the debt
  perform pg_temp.tx(a_bca, null, pg_temp.pid_for('2026-07-08'), 'transfer_in',  3000000, 'Debt received — Kak Rina', '2026-07-08', 20, null, d_rina);
  perform pg_temp.tx(a_bca, null, pg_temp.pid_for('2026-05-02'), 'transfer_out', 750000,  'Lent to — Anton',          '2026-05-02', 19, null, d_anton);
  perform pg_temp.tx(a_bca, null, pg_temp.pid_for('2026-09-02'), 'transfer_out', 1500000, 'Lent to — Dimas',          '2026-09-02', 21, null, d_dimas);
  perform pg_temp.tx(a_bca, null, pg_temp.pid_for('2026-09-27'), 'transfer_out', 600000,  'Lent to — Sari',           '2026-09-27', 12, null, d_sari);

  perform pg_temp.debt_pay(d_budi,     a_bca, 450000, '2026-04-27', 'Budi');
  perform pg_temp.debt_pay(d_rina,     a_bca, 750000, '2026-08-26', 'Kak Rina');
  perform pg_temp.debt_pay(d_rina,     a_bca, 750000, '2026-09-26', 'Kak Rina');
  perform pg_temp.debt_pay(d_paylater, a_bca, 620000, '2026-09-03', 'Shopee PayLater');

  -- Collections: money back in (a transfer_in linked to the receivable), plus a history row
  tid := pg_temp.tx(a_bca, null, pg_temp.pid_for('2026-06-20'), 'transfer_in', 750000, 'Collected from — Anton', '2026-06-20', 18.5, null, d_anton);
  insert into public.debt_payments (user_id, debt_id, amount, date, account_id, transaction_id, created_at)
  values (uid, d_anton, 750000, '2026-06-20', a_bca, tid, '2026-06-20 18:30+07');
  tid := pg_temp.tx(a_bca, null, pg_temp.pid_for('2026-09-16'), 'transfer_in', 500000, 'Collected from — Dimas', '2026-09-16', 20.25, null, d_dimas);
  insert into public.debt_payments (user_id, debt_id, amount, date, account_id, transaction_id, created_at)
  values (uid, d_dimas, 500000, '2026-09-16', a_bca, tid, '2026-09-16 20:15+07');

  -- Wish purchases and gold installments
  tid := pg_temp.tx(a_bca, pg_temp.cat('Shopping'), pg_temp.pid_for('2026-06-07'), 'expense', 3799000,
                    'Buy from wishlist: AirPods Pro 2', '2026-06-07', 13, w_airpods);
  update public.wish_list set transaction_id = tid where id = w_airpods;
  tid := pg_temp.tx(a_bca, pg_temp.cat('Gifts & Donations'), pg_temp.pid_for('2026-08-12'), 'expense', 850000,
                    'Buy from wishlist: Kado ulang tahun Ibu', '2026-08-12', 18, w_kado);
  update public.wish_list set transaction_id = tid where id = w_kado;

  perform pg_temp.tx(a_bca, pg_temp.cat('Investments'), pg_temp.pid_for('2026-07-27'), 'expense', 1920000, 'Cicilan: Emas Antam 10 gram', '2026-07-27', 20, w_emas, null, null, 1);
  perform pg_temp.tx(a_bca, pg_temp.cat('Investments'), pg_temp.pid_for('2026-08-27'), 'expense', 1955000, 'Cicilan: Emas Antam 10 gram', '2026-08-27', 20, w_emas, null, null, 1);
  perform pg_temp.tx(a_bca, pg_temp.cat('Investments'), pg_temp.pid_for('2026-09-26'), 'expense', 1985000, 'Cicilan: Emas Antam 10 gram', '2026-09-26', 20, w_emas, null, null, 1);
  emas_saved := 1920000 + 1955000 + 1985000;
  update public.wish_list set saved_amount = emas_saved where id = w_emas;

  -- Category budgets
  insert into public.category_budgets (user_id, category_id, amount)
  select uid, pg_temp.cat(b.name), b.amount
  from (values
    ('Food & Drinks',  1800000),
    ('Groceries',      1300000),
    ('Transportation',  700000),
    ('Fuel',            450000),
    ('Shopping',        600000),
    ('Entertainment',   400000),
    ('Subscriptions',   300000),
    ('Health',          250000)
  ) as b(name, amount);

  -- Keep the spending accounts above water: top up from Jago if a random
  -- streak would leave one near zero.
  for f in
    select a.id,
           a.initial_balance
           + coalesce((select sum(public.transaction_effect(t.type, t.amount)) from public.transactions t where t.account_id = a.id), 0) as bal
    from public.accounts a
    where a.user_id = uid and a.id <> a_jago
  loop
    if f.bal < 150000 then
      perform pg_temp.xfer(a_jago, f.id, ceil((400000 - f.bal) / 100000) * 100000, date '2026-09-30');
    end if;
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 4. Balances and closing balances from the seeded transactions
-- ----------------------------------------------------------------------------
update public.accounts a
set balance = a.initial_balance
  + coalesce((select sum(public.transaction_effect(t.type, t.amount)) from public.transactions t where t.account_id = a.id), 0)
where a.user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35';

update public.pay_periods pp
set closing_balance =
    (select sum(initial_balance) from public.accounts where user_id = pp.user_id)
  + coalesce((select sum(public.transaction_effect(t.type, t.amount))
              from public.transactions t where t.user_id = pp.user_id and t.date <= pp.end_date), 0)
where pp.user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35' and pp.status = 'closed';

alter table public.transactions enable trigger user;
alter table public.debt_payments enable trigger user;

-- Quick look at the result
select name, type, balance from public.accounts
where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35' order by name;

select
  (select count(*) from public.transactions  where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35') as transactions,
  (select count(*) from public.pay_periods   where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35') as periods,
  (select count(*) from public.debts         where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35') as debts,
  (select count(*) from public.debt_payments where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35') as debt_payments,
  (select count(*) from public.wish_list     where user_id = 'b8bd4401-f5f7-4a19-a10d-e7281d176c35') as wishes;

commit;
