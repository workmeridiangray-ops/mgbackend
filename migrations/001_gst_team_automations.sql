-- 001 · GST invoices, company details, TDS, team roles, and automations that create tasks.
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

-- ── Automations: each enabled rule creates a follow-up task when its event happens ──
create or replace function public.crm_fire_rules(p_event text, p_ref uuid, p_title text, p_lead uuid, p_project uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r record;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  for r in select * from public.crm_rules where enabled and event = p_event loop
    insert into public.crm_tasks (title, lead_id, project_id, due_on, done, priority, task_type, source_id)
    select left(r.action || coalesce(' · ' || p_title, ''), 200), p_lead, p_project, today + coalesce(r.delay_days, 0)::int,
           false, 'Medium', 'Automation', 'rule:' || r.id || ':' || p_ref
    where not exists (select 1 from public.crm_tasks t where t.source_id = 'rule:' || r.id || ':' || p_ref);
  end loop;
exception when others then
  -- An automation must never stop the save that triggered it.
  raise warning 'crm automation % skipped: %', p_event, sqlerrm;
end $$;

create or replace function public.crm_rules_on_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'crm_projects' then
    if tg_op = 'INSERT' then perform public.crm_fire_rules('Project created', new.id, new.title, null, new.id); end if;
    if new.status = 'Delivered' and (tg_op = 'INSERT' or old.status is distinct from 'Delivered') then
      perform public.crm_fire_rules('Project delivered', new.id, new.title, null, new.id);
    end if;
  elsif tg_table_name = 'crm_designs' then
    if new.approved_at is not null and (tg_op = 'INSERT' or old.approved_at is null) then
      perform public.crm_fire_rules('Design approved', new.id, new.title, null, new.project_id);
    end if;
  elsif tg_table_name = 'crm_jobs' then
    if new.status = 'Dispatched' and (tg_op = 'INSERT' or old.status is distinct from 'Dispatched') then
      perform public.crm_fire_rules('Job dispatched', new.id, new.title, null, new.project_id);
    end if;
  elsif tg_table_name = 'crm_opportunities' then
    if new.stage = 'Won' and (tg_op = 'INSERT' or old.stage is distinct from 'Won') then
      perform public.crm_fire_rules('Opportunity won', new.id, new.title, new.lead_id, null);
    end if;
  elsif tg_table_name = 'crm_leads' then
    if new.stage = 'Won' and (tg_op = 'INSERT' or old.stage is distinct from 'Won') then
      perform public.crm_fire_rules('Lead won', new.id, new.title, new.id, null);
    end if;
  end if;
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['crm_projects', 'crm_designs', 'crm_jobs', 'crm_opportunities', 'crm_leads'] loop
    execute format('drop trigger if exists crm_rules_on_change on public.%I', t);
    execute format('create trigger crm_rules_on_change after insert or update on public.%I for each row execute function public.crm_rules_on_change()', t);
  end loop;
end $$;

commit;
