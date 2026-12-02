-- Spending someone else paid for.
--
-- A friend pays half of a 100k purchase, or buys the coffee you were about to buy. Only
-- the part you paid leaves an account, so only that is `amount`: balances, budgets and
-- period totals stay "my own money". The rest is `covered_amount`, kept beside it so the
-- app can show how much others covered and what living really cost (paid + covered).
--
--   * Only spending can be covered.
--   * A gift paid in full by someone else is an expense of 0 with the whole value covered,
--     so `amount` may now be 0, but a row still has to be worth something.
--
-- Nothing that moves money reads covered_amount: the balance trigger, period_summaries
-- and the closed-period guard are unchanged, so it can be edited like a note.

alter table public.transactions
  add column if not exists covered_amount numeric not null default 0;

-- amount > 0, made by the baseline (and by hand, under another name, in production):
-- found by what it checks, replaced below.
do $$
declare
  r record;
begin
  for r in
    select conname from pg_constraint
     where conrelid = 'public.transactions'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ~ '\mamount > \(?0'
  loop
    execute format('alter table public.transactions drop constraint %I', r.conname);
  end loop;
end;
$$;

alter table public.transactions
  drop constraint if exists transactions_amount_check,
  drop constraint if exists transactions_covered_amount_check,
  drop constraint if exists transactions_worth_something_check,
  add constraint transactions_amount_check check (amount >= 0),
  add constraint transactions_covered_amount_check
    check (covered_amount >= 0 and (covered_amount = 0 or type = 'expense')),
  add constraint transactions_worth_something_check check (amount > 0 or covered_amount > 0);


-- Editing an entry's money can change what was covered in the same step: a gift paid in
-- full (0 paid, 80k covered) edited into a 100k income has to drop the cover and take the
-- amount together, or one of the checks above refuses the half-way row. p_covered_amount
-- left out (an older app) keeps what was covered; income never keeps any.
drop function if exists public.replace_transaction(uuid, uuid, uuid, uuid, text, numeric, text, date);

create or replace function public.replace_transaction(
  p_id             uuid,
  p_pay_period_id  uuid,
  p_account_id     uuid,
  p_category_id    uuid,
  p_type           text,
  p_amount         numeric,
  p_note           text,
  p_date           date,
  p_covered_amount numeric default null
) returns public.transactions
language plpgsql
set search_path = public
as $$
declare
  v_new public.transactions;
begin
  if p_type not in ('income', 'expense') then
    raise exception 'Only income and expenses can be edited this way.';
  end if;

  update public.transactions
     set pay_period_id = p_pay_period_id, account_id = p_account_id, category_id = p_category_id,
         type = p_type, amount = p_amount, note = p_note, date = p_date,
         covered_amount = case when p_type = 'expense' then coalesce(p_covered_amount, covered_amount) else 0 end
   where id = p_id
  returning * into v_new;

  if not found then
    raise exception 'Transaction not found';
  end if;
  return v_new;
end;
$$;

revoke execute on function public.replace_transaction(uuid, uuid, uuid, uuid, text, numeric, text, date, numeric) from public, anon;
grant execute on function public.replace_transaction(uuid, uuid, uuid, uuid, text, numeric, text, date, numeric) to authenticated;
