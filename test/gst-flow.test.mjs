// Company details, a GST invoice, and a payment with TDS, driven through the real screens.
import assert from 'node:assert/strict';
import {loadApp} from './run-app.mjs';
import {seed} from './seed.mjs';
const data = seed();
data.crm_settings = [{id: 's1', legal_name: 'Meridian Gray LLP', state: 'Maharashtra', gstin: '27AAPFU0939F1ZV', invoice_prefix: 'MG-INV-', default_gst_rate: 18, upi_id: 'mg@upi', account_number: '123456789012', created_at: new Date().toISOString()}];
data.crm_bills.find(b => b.title === 'MG-INV-002').gst_rate = 18; // Lotus, Karnataka-less company -> unknown state
data.crm_companies[1].state = 'Karnataka';
const app = await loadApp({seed: data});
const {document: doc, window: w, errors, store} = app;
const nav = key => doc.querySelector(`#navigation [data-screen="${key}"]`);
const field = name => doc.querySelector(`#fields [name="${name}"]`);
const submit = async () => { doc.getElementById('record-form').dispatchEvent(new w.Event('submit', {cancelable: true})); await app.settle(); };

// Settings screen shows details and masks the account number
nav('settings').click(); await app.settle();
const shown = doc.getElementById('records').textContent;
assert.match(shown, /Meridian Gray LLP/); assert.match(shown, /•••• 9012/); assert.doesNotMatch(shown, /123456789012/);
// Bad GSTIN is refused
doc.getElementById('create').click(); await app.settle();
field('gstin').value = '27AAPFU0939F1ZX'; await submit();
assert.match(doc.getElementById('form-message').textContent, /GSTIN does not look right/);
doc.getElementById('record-dialog').open = false;

// Invoice to a Karnataka client from Maharashtra: IGST, total includes tax
nav('bills').click(); await app.settle();
const inv = [...doc.querySelectorAll('#records td:first-child button')].find(b => b.textContent === 'MG-INV-002');
inv.click(); await app.settle();
const paper = doc.querySelector('.paper').textContent;
assert.match(paper, /Tax invoice/); assert.match(paper, /IGST @ 18%/); assert.match(paper, /35,400/);
assert.match(paper, /Rupees Thirty Five Thousand Four Hundred Only/);
assert.match(paper, /UPI mg@upi/);
doc.getElementById('record-dialog').open = false;

// New invoice gets the next number, and switching to Quotation switches the number
doc.getElementById('create').click(); await app.settle();
assert.equal(field('title').value, 'MG-Q-002');
field('kind').value = 'Invoice'; field('kind').dispatchEvent(new w.Event('change')); assert.equal(field('title').value, 'MG-INV-003');
assert.equal(field('gst_rate').value, '18');
doc.getElementById('record-dialog').open = false;

// Payment with TDS clears the balance; overpaying with TDS is refused
nav('payments').click(); await app.settle();
doc.getElementById('create').click(); await app.settle();
field('title').value = 'RCPT-2'; field('bill_id').value = '00000000-0000-4000-8000-000000000053';
field('amount').value = '34800'; field('tds').value = '1000'; await submit();
assert.match(doc.getElementById('form-message').textContent, /within the outstanding balance/);
field('amount').value = '34800'; field('tds').value = '600'; await submit();
const post = store.calls.findLast(c => c.method === 'POST' && c.path === '/rest/v1/crm_payments');
assert.equal(post.body.tds, '600');
assert.deepEqual(errors, []);
console.log('gst flow ok');
process.exit(0);
