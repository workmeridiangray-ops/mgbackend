// Opens every screen and every record dialog, and fails on any script error.
import {loadApp} from './run-app.mjs';
import {seed} from './seed.mjs';
const data = seed();
if (process.env.V1) delete data.crm_settings; // database before migration 001
const app = await loadApp({seed: data});
const {document: doc, errors} = app;
const fail = [];
if (app.window.__bootError) fail.push('boot: ' + app.window.__bootError);
if (doc.getElementById('workspace').hidden) fail.push('workspace not shown after sign-in');
const navs = [...doc.querySelectorAll('#navigation [data-screen], #navigation [data-funnel]')];
for (const b of navs) {
  const name = b.dataset.screen || 'funnel:' + b.dataset.funnel;
  const before = errors.length;
  b.click(); await app.settle();
  const title = doc.getElementById('title').textContent;
  const recs = doc.getElementById('records');
  if (errors.length > before) fail.push(name + ': ' + errors.slice(before).join(' | '));
  if (!title) fail.push(name + ': no title');
  // open each record button on this screen (first 3) and the create dialog
  const buttons = [...recs.querySelectorAll('td:first-child button')].slice(0, 3);
  for (const rb of buttons) {
    const e0 = errors.length; rb.click(); await app.settle();
    if (errors.length > e0) fail.push(name + ' open record: ' + errors.slice(e0).join(' | '));
    doc.getElementById('record-dialog').open = false;
  }
  const create = doc.getElementById('create');
  if (!create.hidden && create.textContent) {
    const e0 = errors.length; create.click(); await app.settle();
    if (errors.length > e0) fail.push(name + ' create: ' + errors.slice(e0).join(' | '));
    doc.getElementById('record-dialog').open = false;
  }
  console.log('ok', name.padEnd(28), '|', title, '|', recs.textContent.length, 'chars');
}
// global search and due
doc.getElementById('global').value = 'saffron';
doc.getElementById('global').dispatchEvent(new app.window.Event('input')); await app.settle();
if (!doc.getElementById('hits').textContent.includes('Saffron')) fail.push('global search found nothing for saffron');
console.log((process.env.V1 ? '[before migration] ' : '[after migration] ') + (fail.length ? 'FAIL\n' + fail.join('\n') : 'ALL SCREENS OK'));
process.exit(fail.length ? 1 : 0);
