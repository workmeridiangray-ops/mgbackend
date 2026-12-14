import assert from 'node:assert/strict';
import {nowIST, dueReminders, dueCount} from '../public/reminders.mjs';
import {loadApp} from './run-app.mjs';
import {seed} from './seed.mjs';
assert.equal(nowIST(new Date('2026-12-14T03:45:00Z')), '2026-12-14T09:15');
assert.equal(nowIST(new Date('2026-12-14T18:40:00Z')), '2026-12-15T00:10');
const data = {
  meetings: [{id: 1, title: 'Review', starts_at: '2026-12-14T15:10', status: 'Scheduled'}, {id: 2, title: 'Later', starts_at: '2026-12-14T16:00', status: 'Scheduled'},
    {id: 3, title: 'Gone', starts_at: '2026-12-14T15:05', status: 'Cancelled'}],
  calls: [{id: 4, title: 'Ring Vik', starts_at: '2026-12-14T15:00'}],
  tasks: [{due_on: '2026-12-14'}, {due_on: '2026-12-10'}, {due_on: '2026-12-10', done: true}, {due_on: '2026-12-20'}],
};
let r = dueReminders(data, '2026-12-14T15:00', new Set());
assert.deepEqual(r.map(x => x.text), ['Meeting at 15:10: Review', 'Call at 15:00: Ring Vik', '2 follow-ups due today, 1 of them overdue']);
r = dueReminders(data, '2026-12-14T15:00', new Set(r.map(x => x.id)));
assert.equal(r.length, 0);
assert.equal(dueReminders(data, '2026-12-14T08:00', new Set()).filter(x => x.key === 'tasks').length, 0);
assert.equal(dueCount(data.tasks, '2026-12-14'), 2);

const app = await loadApp({seed: seed()});
const doc = app.document;
assert.match(doc.getElementById('due').textContent, /^Due today · 2$/);
assert.equal(doc.getElementById('alerts').textContent, 'Turn on reminders');
doc.getElementById('alerts').click(); await app.settle();
assert.match(doc.querySelector('.reminder-stack').textContent, /cannot show desktop reminders/);
assert.deepEqual(app.errors, []);
console.log('reminders ok');
process.exit(0);
