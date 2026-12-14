// Runs migrations/001 against a stand-in of the current CRM tables in Postgres (PGlite), twice.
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
  create table crm_members (user_id uuid primary key, created_at timestamptz default now());
  create table crm_companies (id uuid primary key default gen_random_uuid(), name text not null, created_at timestamptz default now());
  create table crm_bills (id uuid primary key default gen_random_uuid(), title text, kind text, quantity numeric, rate numeric, created_at timestamptz default now());
  create table crm_payments (id uuid primary key default gen_random_uuid(), bill_id uuid, amount numeric, created_at timestamptz default now());
  create table crm_rules (id uuid primary key default gen_random_uuid(), title text, event text, action text, delay_days int, enabled boolean, created_at timestamptz default now());
  create table crm_tasks (id uuid primary key default gen_random_uuid(), title text not null, lead_id uuid, project_id uuid, due_on date, done boolean default false,
    priority text, task_type text, source_id text, owner text, created_at timestamptz default now());
  create table crm_projects (id uuid primary key default gen_random_uuid(), title text, status text, created_at timestamptz default now());
  create table crm_designs (id uuid primary key default gen_random_uuid(), title text, project_id uuid, approved_at timestamptz, created_at timestamptz default now());
  create table crm_jobs (id uuid primary key default gen_random_uuid(), title text, project_id uuid, status text, created_at timestamptz default now());
  create table crm_opportunities (id uuid primary key default gen_random_uuid(), title text, lead_id uuid, stage text, created_at timestamptz default now());
  create table crm_leads (id uuid primary key default gen_random_uuid(), title text, stage text, created_at timestamptz default now());
  insert into auth.users values ('11111111-1111-4111-8111-111111111111', 'founder@x.test');
  insert into crm_members (user_id) values ('11111111-1111-4111-8111-111111111111');
  insert into crm_bills (title, kind, quantity, rate) values ('OLD-1', 'Invoice', 1, 1000);
`);
const sql = readFileSync(new URL('../migrations/001_gst_team_automations.sql', import.meta.url), 'utf8');
await db.exec(sql);
await db.exec(sql); // second run is harmless

const one = async (q, p) => (await db.query(q, p)).rows[0];
assert.deepEqual(await one(`select role, email from crm_members`), {role: 'owner', email: 'founder@x.test'});
assert.equal(Number((await one(`select gst_rate from crm_bills where title = 'OLD-1'`)).gst_rate), 0);
await assert.rejects(db.query(`update crm_bills set gst_rate = 7`), /gst_rate_check/);
await assert.rejects(db.query(`insert into crm_settings (legal_name) values ('A'), ('B')`), /crm_settings_one_row/);
await db.query(`insert into crm_settings (legal_name, state) values ('Meridian Gray', 'Maharashtra')`);

// automations
await db.exec(`insert into crm_rules (title, event, action, delay_days, enabled) values
  ('r1', 'Project delivered', 'Ask for a review', 3, true), ('r2', 'Project delivered', 'Off rule', 1, false),
  ('r3', 'Lead won', 'Send welcome kit', 0, true), ('r4', 'Design approved', 'Book printing', 1, true)`);
const {id: project} = await one(`insert into crm_projects (title, status) values ('Saffron site', 'In progress') returning id`);
await db.query(`update crm_projects set status = 'Delivered' where id = $1`, [project]);
await db.query(`update crm_projects set title = 'Saffron site v2' where id = $1`, [project]); // still Delivered, no new task
await db.query(`update crm_projects set status = 'In progress' where id = $1`, [project]);
await db.query(`update crm_projects set status = 'Delivered' where id = $1`, [project]); // delivered again: same rule+project, no duplicate
let tasks = (await db.query(`select title, project_id, due_on - (now() at time zone 'Asia/Kolkata')::date as days, task_type from crm_tasks order by title`)).rows;
assert.deepEqual(tasks.map(t => [t.title, t.days, t.task_type]), [['Ask for a review · Saffron site', 3, 'Automation']]);
await db.query(`insert into crm_leads (title, stage) values ('Big deal', 'Won')`);
await db.query(`insert into crm_designs (title, approved_at) values ('Logo', now())`);
tasks = (await db.query(`select title from crm_tasks order by title`)).rows.map(r => r.title);
assert.deepEqual(tasks, ['Ask for a review · Saffron site', 'Book printing · Logo', 'Send welcome kit · Big deal']);
// a broken automation never blocks the save
await db.exec(`alter table crm_tasks add column must_have text not null default 'x'; alter table crm_tasks alter column must_have drop default;`);
await db.query(`insert into crm_leads (title, stage) values ('Another', 'Won')`);
assert.equal(Number((await one(`select count(*) from crm_leads`)).count), 2);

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
