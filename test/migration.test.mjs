// Runs migrations/001 twice against a copy of the live CRM schema (tables, triggers and the functions it replaces).
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const db = new PGlite();
await db.exec(`
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select nullif(current_setting('test.role', true), '') $$;
  create role authenticated;
  create table crm_members (user_id uuid primary key);
  create table crm_companies (id uuid primary key default gen_random_uuid(), name text not null, created_at timestamptz not null default now());
  create table crm_bills (id uuid primary key default gen_random_uuid(), title text not null, created_at timestamptz not null default now(), kind text not null,
    company_id uuid not null, issued date not null, due_on date, body text not null, quantity numeric not null, rate numeric not null, terms text, line_items jsonb, source_quote_id uuid);
  create table crm_payments (id uuid primary key default gen_random_uuid(), title text not null, created_at timestamptz not null default now(), bill_id uuid not null,
    issued date not null, amount numeric not null, method text, reference text);
  create table crm_rules (id uuid primary key default gen_random_uuid(), title text not null, created_at timestamptz not null default now(), event text not null,
    action text not null, delay_days integer not null, enabled boolean);
  create table crm_tasks (id uuid primary key default gen_random_uuid(), lead_id uuid, title text not null, due_on date, done boolean not null default false,
    created_at timestamptz not null default now(), automation_key text, priority text not null default 'Medium', owner text, notes text, project_id uuid,
    source_id text, source_url text, task_type text, progress text not null default 'To do', pinned boolean not null default false);
  create table crm_projects (id uuid primary key default gen_random_uuid(), title text, status text, created_at timestamptz default now());
  create table crm_designs (id uuid primary key default gen_random_uuid(), title text, project_id uuid, status text, approved_at timestamptz, created_at timestamptz default now());
  create table crm_jobs (id uuid primary key default gen_random_uuid(), title text, project_id uuid, status text, created_at timestamptz default now());
  create table crm_opportunities (id uuid primary key default gen_random_uuid(), title text, lead_id uuid, stage text, created_at timestamptz default now());
  create table crm_leads (id uuid primary key default gen_random_uuid(), title text, stage text, created_at timestamptz default now());

  -- the live versions, as read from the database on 14 Dec 2026
  CREATE OR REPLACE FUNCTION public.crm_check_payment() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $function$ declare invoice public.crm_bills; paid numeric; begin if tg_table_name='crm_payments' then select * into invoice from public.crm_bills where id=new.bill_id for update; if invoice.kind is distinct from 'Invoice' then raise exception 'Invoice required'; end if; select coalesce(sum(amount),0)+new.amount into paid from public.crm_payments where bill_id=invoice.id and id<>new.id; else invoice:=new; select coalesce(sum(amount),0) into paid from public.crm_payments where bill_id=new.id; if paid>0 and (new.kind<>'Invoice' or new.company_id<>old.company_id) then raise exception 'Payments already recorded'; end if; end if; if paid>round(invoice.quantity*invoice.rate,2) then raise exception 'Payment exceeds invoice'; end if; return new; end $function$;
  CREATE OR REPLACE FUNCTION public.crm_run_rule() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $function$ declare event_name text; prior jsonb:=to_jsonb(old); item jsonb:=to_jsonb(new); begin if tg_table_name='crm_projects' and tg_op='INSERT' then event_name:='Project created'; elsif tg_table_name='crm_opportunities' and item->>'stage'='Won' and prior->>'stage' is distinct from 'Won' then event_name:='Opportunity won'; elsif prior->>'status' is distinct from item->>'status' then event_name:=case tg_table_name|| (item->>'status') when 'crm_designsApproved' then 'Design approved' when 'crm_jobsDispatched' then 'Job dispatched' when 'crm_projectsDelivered' then 'Project delivered' end; end if; insert into public.crm_tasks(title,lead_id,due_on) select left(action||' · '||new.title,200),(item->>'lead_id')::uuid,(now() at time zone 'Asia/Kolkata')::date+delay_days from public.crm_rules where enabled and event=event_name; return new; end $function$;
  create trigger validate_invoice before update on crm_bills for each row execute function crm_check_payment();
  create trigger validate_payment before insert or update on crm_payments for each row execute function crm_check_payment();
  create trigger project_rules after insert or update on crm_projects for each row execute function crm_run_rule();
  create trigger design_rules after update on crm_designs for each row execute function crm_run_rule();
  create trigger job_rules after update on crm_jobs for each row execute function crm_run_rule();
  create trigger deal_rules after insert or update on crm_opportunities for each row execute function crm_run_rule();

  insert into auth.users values ('11111111-1111-4111-8111-111111111111', 'founder@x.test');
  insert into crm_members (user_id) values ('11111111-1111-4111-8111-111111111111');
  insert into crm_companies (id, name) values ('22222222-2222-4222-8222-222222222222', 'Saffron');
`);
const sql = readFileSync(new URL('../migrations/001_gst_team_automations.sql', import.meta.url), 'utf8');
await db.exec(sql);
await db.exec(sql); // a second run changes nothing

const one = async (q, p) => (await db.query(q, p)).rows[0];
const all = async (q, p) => (await db.query(q, p)).rows;
assert.deepEqual(await one(`select role, email from crm_members`), {role: 'owner', email: 'founder@x.test'});
assert.deepEqual((await all(`select name from crm_migration_backup order by name`)).map(r => r.name), ['crm_check_payment', 'crm_run_rule']);
assert.match((await one(`select definition from crm_migration_backup where name = 'crm_check_payment'`)).definition, /paid>round\(invoice.quantity\*invoice.rate,2\)/);
await assert.rejects(db.query(`insert into crm_settings (legal_name) values ('A'), ('B')`), /crm_settings_one_row/);

// payments: GST counts toward the total, TDS counts as settled, overpaying is refused
const {id: bill} = await one(`insert into crm_bills (title, kind, company_id, issued, body, quantity, rate, gst_rate) values ('MG-INV-001', 'Invoice', '22222222-2222-4222-8222-222222222222', current_date, 'Build', 1, 100000, 18) returning id`);
await db.query(`insert into crm_payments (title, bill_id, issued, amount, tds) values ('R1', $1, current_date, 100000, 2000)`, [bill]);
await db.query(`insert into crm_payments (title, bill_id, issued, amount) values ('R2', $1, current_date, 16000)`, [bill]); // 118000 settled
await assert.rejects(db.query(`insert into crm_payments (title, bill_id, issued, amount) values ('R3', $1, current_date, 1)`, [bill]), /Payment exceeds invoice/);
await assert.rejects(db.query(`update crm_bills set gst_rate = 0 where id = $1`, [bill]), /Payment exceeds invoice/);
await assert.rejects(db.query(`update crm_bills set gst_rate = 30 where id = $1`, [bill]), /gst_rate_check/);

// automations: existing events still work, Lead won is new, project link is kept, no repeats
await db.exec(`insert into crm_rules (title, event, action, delay_days, enabled) values
  ('r1', 'Project delivered', 'Ask for a review', 3, true), ('r2', 'Project delivered', 'Off rule', 1, false),
  ('r3', 'Lead won', 'Send welcome kit', 0, true), ('r4', 'Design approved', 'Book printing', 1, true), ('r5', 'Project created', 'Kickoff call', 1, true)`);
const {id: project} = await one(`insert into crm_projects (title, status) values ('Saffron site', 'In progress') returning id`);
await db.query(`update crm_projects set status = 'Delivered' where id = $1`, [project]);
await db.query(`update crm_projects set status = 'In progress' where id = $1`, [project]);
await db.query(`update crm_projects set status = 'Delivered' where id = $1`, [project]);
const {id: design} = await one(`insert into crm_designs (title, project_id, status) values ('Logo', $1, 'In design') returning id`, [project]);
await db.query(`update crm_designs set status = 'Approved' where id = $1`, [design]);
await db.query(`insert into crm_leads (title, stage) values ('Big deal', 'New')`);
await db.query(`update crm_leads set stage = 'Won'`);
const tasks = await all(`select title, project_id is not null as has_project, lead_id is not null as has_lead, task_type, due_on - (now() at time zone 'Asia/Kolkata')::date as days from crm_tasks order by title`);
assert.deepEqual(tasks.map(t => [t.title, t.has_project, t.has_lead, t.task_type, t.days]), [
  ['Ask for a review · Saffron site', true, false, 'Automation', 3],
  ['Book printing · Logo', true, false, 'Automation', 1],
  ['Kickoff call · Saffron site', true, false, 'Automation', 1],
  ['Send welcome kit · Big deal', false, true, 'Automation', 0],
]);

// roles: a signed-in member cannot change roles; the team service can
await db.exec(`grant usage on schema public, auth to authenticated; grant select, update on crm_members to authenticated; grant execute on all functions in schema auth to authenticated;
  create policy test_self_update on crm_members for update to authenticated using (true) with check (true);`); // in case the live database lets people edit their own row
await db.exec(`set test.role = 'authenticated'; set test.uid = '11111111-1111-4111-8111-111111111111'; set role authenticated;`);
await assert.rejects(db.query(`update crm_members set role = 'member'`), /Roles are changed from the Team screen/);
assert.equal((await one(`select public.crm_role() as r`)).r, 'owner');
await db.exec(`reset role; set test.role = 'service_role';`);
await db.query(`update crm_members set role = 'admin'`);
assert.equal((await one(`select role from crm_members`)).role, 'admin');
console.log('migration ok');
