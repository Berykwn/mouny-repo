-- Undo a close.
--
-- Closing a period was final, so a wrong date or a mistaken tap stayed forever, and a step
-- that can't be taken back is one people put off: the period ran on as "day 39" instead.
-- reopen_last_period takes the last close back, as long as nothing has happened since:
--
--   * only the newest closed period, so periods never reopen out of order;
--   * the period opened after it (if any) has no transactions and no wishes in it, and is
--     removed: with nothing in it there is nothing to lose, and the reopened period runs on
--     as the active one, as if it had never closed.
--
-- Once something is recorded in the new period, the close stands, as before.
--
-- pay_periods_guard still refuses to reopen or change a closed period; it lets this one
-- function through with a transaction-local flag that only it sets.

create or replace function public.pay_periods_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_first date;
  v_last  date;
begin
  if auth.uid() is null then
    return new;
  end if;

  -- reopen_last_period, after its own checks.
  if current_setting('mouny.reopen_period', true) = 'on' then
    return new;
  end if;

  if old.status = 'closed' then
    if new.status <> 'closed'
       or new.start_date <> old.start_date
       or new.end_date is distinct from old.end_date
       or new.closing_balance is distinct from old.closing_balance then
      raise exception 'A closed period can''t be reopened or changed.';
    end if;
    return new;
  end if;

  if new.start_date <> old.start_date then
    select min(date) into v_first from public.transactions where pay_period_id = new.id;
    if v_first < new.start_date then
      raise exception 'This period has transactions from %, so it can''t start after that.', to_char(v_first, 'DD Mon YYYY');
    end if;
  end if;

  if new.status = 'closed' then
    new.end_date := coalesce(new.end_date, current_date);
    select max(date) into v_last from public.transactions where pay_period_id = new.id;
    if v_last > new.end_date then
      raise exception 'This period has transactions up to %, so it can''t close before that.', to_char(v_last, 'DD Mon YYYY');
    end if;
    -- The money across every account at the moment it closes.
    new.closing_balance := (select coalesce(sum(balance), 0) from public.accounts where user_id = new.user_id);
  end if;

  return new;
end;
$$;


create or replace function public.reopen_last_period()
returns public.pay_periods
language plpgsql
set search_path = public
as $$
declare
  v_last   public.pay_periods;
  v_active public.pay_periods;
begin
  if auth.uid() is null then
    raise exception 'Sign in again to continue.';
  end if;

  select * into v_last
    from public.pay_periods
   where user_id = auth.uid() and status = 'closed'
   order by start_date desc
   limit 1
   for update;
  if not found then
    raise exception 'There''s no closed period to reopen.';
  end if;

  select * into v_active
    from public.pay_periods
   where user_id = auth.uid() and status = 'active'
   for update;

  if found then
    if v_active.start_date < v_last.start_date then
      raise exception 'Only the latest period can be reopened.';
    end if;
    if exists (select 1 from public.transactions where pay_period_id = v_active.id)
       or exists (select 1 from public.wish_list where pay_period_id = v_active.id) then
      raise exception 'Something is already recorded in the new period, so the close can''t be undone.';
    end if;
    -- Empty, so nothing is lost; the one-active-period rule needs it gone first.
    delete from public.pay_periods where id = v_active.id;
  end if;

  perform set_config('mouny.reopen_period', 'on', true);
  update public.pay_periods
     set status = 'active', end_date = null, closing_balance = null
   where id = v_last.id
  returning * into v_last;
  perform set_config('mouny.reopen_period', 'off', true);

  return v_last;
end;
$$;

revoke execute on function public.reopen_last_period() from public, anon;
grant execute on function public.reopen_last_period() to authenticated;
