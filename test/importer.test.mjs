import assert from 'node:assert/strict';
import {parseCsv, guessMapping, planImport, runImport} from '../public/importer.mjs';
import {loadApp} from './run-app.mjs';
import {seed} from './seed.mjs';

const csv = '﻿Company Name,Contact,Email,Phone,Industry,Lead Source,Budget,Notes\r\n' +
  'Saffron Foods,Asha Rao,asha@saffron.test,+91 98,Food & Beverage,Referral,"₹1,20,000","Wants ""fast"" site,\nand CRM"\r\n' +
  'New Bakery,Ravi,ravi@bakery.test,,Food & Beverage,Instagram,50000,Menu\n' +
  'New Bakery,Meera,not-an-email,,,,,\n' +
  ',,,,,,,\n' +
  'Lone Wolf,,,,Unknown,,abc,\n';
const p = parseCsv(csv);
assert.deepEqual(p.headers, ['Company Name', 'Contact', 'Email', 'Phone', 'Industry', 'Lead Source', 'Budget', 'Notes']);
assert.equal(p.records.length, 4);
assert.equal(p.records[0].Notes, 'Wants "fast" site,\nand CRM');
const map = guessMapping('leads', p.headers);
assert.deepEqual(map, {company: 'Company Name', contact: 'Contact', email: 'Email', phone: 'Phone', industry: 'Industry', amount: 'Budget', source: 'Lead Source', requirement: 'Notes'});
const data = seed();
const db = {companies: data.crm_companies, contacts: data.crm_contacts, leads: data.crm_leads};
const plan = planImport('leads', p.records, map, db, {funnels: {'food-beverage': 'Food & Beverage'}, stages: ['New', 'Won']});
assert.equal(plan.leads.length, 3);
assert.equal(plan.companies.length, 2); // New Bakery, Lone Wolf; Saffron reused
assert.equal(plan.contacts.length, 1); // Ravi; Asha reused by email
assert.deepEqual(plan.skipped, [{line: 4, reason: 'email "not-an-email" is not valid'}]);
assert.equal(plan.leads[0].row.amount, 120000);
assert.equal(plan.leads[0].row.funnel, 'food-beverage');
assert.equal(plan.leads[0].company.id, data.crm_companies[0].id);
assert.equal(plan.leads[2].row.funnel, 'triage');
assert.equal(plan.leads[2].row.amount, undefined);
// Re-running the same leads against data that now has them skips them
const again = planImport('companies', parseCsv('name\nSaffron Foods\nFresh Co').records, {name: 'name'}, db);
assert.deepEqual([again.companies.length, again.skipped.length], [1, 1]);

// Through the screen
const app = await loadApp({seed: seed()});
const {document: doc, window: w, store} = app;
doc.querySelector('[data-screen="leads"]').click(); await app.settle();
assert.equal(doc.getElementById('import').hidden, false);
doc.getElementById('import').click(); await app.settle();
const input = doc.querySelector('#fields input[type=file]');
Object.defineProperty(input, 'files', {value: [new w.File([csv], 'leads.csv', {type: 'text/csv'})]});
input.dispatchEvent(new w.Event('change')); await app.settle();
assert.match(doc.querySelector('.import-preview').textContent, /Ready to add 3 leads, 2 new accounts, 1 new contact/);
doc.getElementById('record-form').dispatchEvent(new w.Event('submit', {cancelable: true})); await app.settle(); await app.settle();
assert.match(doc.getElementById('message').textContent, /Imported 3 leads, 1 contact, 2 accounts/);
const bakery = store.tables.crm_companies.find(c => c.name === 'New Bakery');
const ravi = store.tables.crm_contacts.find(c => c.email === 'ravi@bakery.test');
assert.equal(ravi.company_id, bakery.id);
assert.ok(store.tables.crm_leads.some(l => l.company_id === bakery.id && l.contact_id === ravi.id));
assert.deepEqual(app.errors, []);
doc.querySelector('[data-screen="bills"]').click(); await app.settle();
assert.equal(doc.getElementById('import').hidden, true);
console.log('importer ok');
process.exit(0);
