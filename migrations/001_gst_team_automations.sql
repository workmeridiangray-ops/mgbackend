-- 001 · GST invoices, company details, TDS, team roles, and "Lead won" automations.
-- Run once in the Supabase SQL editor before deploying this version of the CRM.
-- Every step checks what is already there, so running it a second time changes nothing.

begin;

-- ── Company details used on invoices (a single row) ────────────────────────────
create table if not exists public.crm_settings (
  id uuid primary key default gen_random_uuid(),
  legal_name text, trade_name text, address text, state text, gstin text, pan text, email text, phone text,
  bank_name text, account_name text, account_number text, ifsc text, upi_id text,
  invoice_prefix text, quote_prefix text, default_gst_rate numeric, default_sac text, invoice_terms text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists crm_settings_one_row on public.crm_settings ((true));

-- ── GST on accounts and documents, TDS on receipts ─────────────────────────────
alter table public.crm_companies
  add column if not exists gstin text,
  add column if not exists state text,
  add column if not exists billing_address text;
alter table public.crm_bills
  add column if not exists gst_rate numeric not null default 0,
  add column if not exists sac text,
  add column if not exists place_of_supply text;
alter table public.crm_payments
  add column if not exists tds numeric not null default 0;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'crm_bills_gst_rate_check') then
    alter table public.crm_bills add constraint crm_bills_gst_rate_check check (gst_rate in (0, 5, 12, 18, 28));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'crm_payments_tds_check') then
    alter table public.crm_payments add constraint crm_payments_tds_check check (tds >= 0);
  end if;
end $$;

-- ── Team roles ─────────────────────────────────────────────────────────────────
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'crm_members' and column_name = 'role') then
    alter table public.crm_members add column role text not null default 'member';
    -- Everyone who already had access keeps full control.
    update public.crm_members set role = 'owner';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'crm_members_role_check') then
    alter table public.crm_members add constraint crm_members_role_check check (role in ('owner', 'admin', 'member'));
  end if;
end $$;
alter table public.crm_members
  add column if not exists email text,
  add column if not exists invited_at timestamptz,
  add column if not exists invited_by uuid;
create unique index if not exists crm_members_user_id_unique on public.crm_members (user_id);
update public.crm_members m set email = u.email from auth.users u where u.id = m.user_id and m.email is null;

-- The caller's role, or null if they are not in the workspace.
create or replace function public.crm_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.crm_members where user_id = auth.uid()
$$;
grant execute on function public.crm_role() to authenticated;

-- Roles change only through the CRM's team service (service role) or the SQL editor.
create or replace function public.crm_members_guard() returns trigger
language plpgsql as $$
begin
  if new.role is distinct from old.role
     and coalesce(auth.role(), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'Roles are changed from the Team screen';
  end if;
  return new;
end $$;
drop trigger if exists crm_members_guard on public.crm_members;
create trigger crm_members_guard before update on public.crm_members for each row execute function public.crm_members_guard();

-- Everyone in the workspace can see who else has access.
alter table public.crm_members enable row level security;
drop policy if exists crm_members_team_read on public.crm_members;
create policy crm_members_team_read on public.crm_members for select to authenticated using (public.crm_role() is not null);

-- Company details: everyone reads, owners and admins edit.
alter table public.crm_settings enable row level security;
drop policy if exists crm_settings_read on public.crm_settings;
create policy crm_settings_read on public.crm_settings for select to authenticated using (public.crm_role() is not null);
drop policy if exists crm_settings_write on public.crm_settings;
create policy crm_settings_write on public.crm_settings for all to authenticated
  using (public.crm_role() in ('owner', 'admin')) with check (public.crm_role() in ('owner', 'admin'));
grant select, insert, update on public.crm_settings to authenticated;

-- ── Keep a copy of the database functions this file replaces, for rollback ─────
create table if not exists public.crm_migration_backup (
  migration text not null, name text not null, definition text not null, saved_at timestamptz not null default now(),
  primary key (migration, name)
);
insert into public.crm_migration_backup (migration, name, definition)
select '001', p.proname, pg_get_functiondef(p.oid)
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('crm_check_payment', 'crm_run_rule')
on conflict (migration, name) do nothing;
alter table public.crm_migration_backup enable row level security;

-- ── Payments may not exceed the invoice total including GST; TDS counts as settled ──
create or replace function public.crm_check_payment() returns trigger
language plpgsql set search_path to '' as $function$
declare invoice public.crm_bills; paid numeric; taxable numeric; invoice_total numeric;
begin
  if tg_table_name = 'crm_payments' then
    select * into invoice from public.crm_bills where id = new.bill_id for update;
    if invoice.kind is distinct from 'Invoice' then raise exception 'Invoice required'; end if;
    select coalesce(sum(amount + coalesce(tds, 0)), 0) + new.amount + coalesce(new.tds, 0) into paid
      from public.crm_payments where bill_id = invoice.id and id <> new.id;
  else
    invoice := new;
    select coalesce(sum(amount + coalesce(tds, 0)), 0) into paid from public.crm_payments where bill_id = new.id;
    if paid > 0 and (new.kind <> 'Invoice' or new.company_id <> old.company_id) then raise exception 'Payments already recorded'; end if;
  end if;
  taxable := round(invoice.quantity * invoice.rate, 2);
  invoice_total := taxable + round(taxable * coalesce(invoice.gst_rate, 0) / 100, 2);
  if paid > invoice_total then raise exception 'Payment exceeds invoice'; end if;
  return new;
end $function$;

-- ── Automations: the existing rules engine, plus "Lead won", the project link, and no repeats ──
create or replace function public.crm_run_rule() returns trigger
language plpgsql set search_path to '' as $function$
declare event_name text; prior jsonb := to_jsonb(old); item jsonb := to_jsonb(new);
begin
  if tg_table_name = 'crm_projects' and tg_op = 'INSERT' then event_name := 'Project created';
  elsif tg_table_name = 'crm_opportunities' and item->>'stage' = 'Won' and prior->>'stage' is distinct from 'Won' then event_name := 'Opportunity won';
  elsif tg_table_name = 'crm_leads' and item->>'stage' = 'Won' and prior->>'stage' is distinct from 'Won' then event_name := 'Lead won';
  elsif prior->>'status' is distinct from item->>'status' then
    event_name := case tg_table_name || (item->>'status')
      when 'crm_designsApproved' then 'Design approved' when 'crm_jobsDispatched' then 'Job dispatched'
      when 'crm_projectsDelivered' then 'Project delivered' end;
  end if;
  if event_name is null then return new; end if;
  insert into public.crm_tasks (title, lead_id, project_id, due_on, task_type, source_id)
  select left(r.action || ' · ' || new.title, 200),
         case when tg_table_name = 'crm_leads' then new.id else (item->>'lead_id')::uuid end,
         case when tg_table_name = 'crm_projects' then new.id else (item->>'project_id')::uuid end,
         (now() at time zone 'Asia/Kolkata')::date + r.delay_days, 'Automation', 'rule:' || r.id || ':' || new.id
  from public.crm_rules r
  where r.enabled and r.event = event_name
    and not exists (select 1 from public.crm_tasks t where t.source_id = 'rule:' || r.id || ':' || new.id);
  return new;
end $function$;
drop trigger if exists lead_rules on public.crm_leads;
create trigger lead_rules after insert or update on public.crm_leads for each row execute function public.crm_run_rule();

commit;
