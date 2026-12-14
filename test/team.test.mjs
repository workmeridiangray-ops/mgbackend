import assert from 'node:assert/strict';
import worker from '../src/worker.mjs';
import {loadApp} from './run-app.mjs';
import {seed} from './seed.mjs';

// ── Worker: /api/team/* ──
const env = {SUPABASE_URL: 'https://db.test', SUPABASE_PUBLISHABLE_KEY: 'pk', SUPABASE_SERVICE_ROLE_KEY: 'sk'};
const OWNER = '11111111-1111-4111-8111-111111111111', ADMIN = '22222222-2222-4222-8222-222222222222', NEW = '33333333-3333-4333-8333-333333333333';
let members, sent;
const reset = () => { members = [{user_id: OWNER, role: 'owner'}, {user_id: ADMIN, role: 'admin'}]; sent = []; };
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url); sent.push({url: u.pathname + u.search, method: init.method || 'GET', body: init.body && JSON.parse(init.body)});
  const r = (b, s = 200) => new Response(JSON.stringify(b), {status: s});
  if (u.pathname === '/auth/v1/user') { const t = init.headers.Authorization.slice(7); return t === 'bad' ? r({}, 401) : r({id: t === 'owner' ? OWNER : t === 'admin' ? ADMIN : NEW, email: t + '@x.test'}); }
  if (u.pathname === '/rest/v1/crm_members' && (init.method || 'GET') === 'GET') {
    const id = u.searchParams.get('user_id')?.slice(3); return r(id ? members.filter(m => m.user_id === id) : members);
  }
  if (u.pathname === '/auth/v1/invite') return r({id: NEW, email: init.body && JSON.parse(init.body).email});
  if (u.pathname === '/rest/v1/crm_members' && init.method === 'POST') { const b = JSON.parse(init.body); members.push(b); return r([b], 201); }
  if (u.pathname === '/rest/v1/crm_members' && init.method === 'PATCH') { const id = u.searchParams.get('user_id').slice(3); const m = members.find(x => x.user_id === id); Object.assign(m, JSON.parse(init.body)); return r([m]); }
  if (u.pathname === '/rest/v1/crm_members' && init.method === 'DELETE') { const id = u.searchParams.get('user_id').slice(3); members = members.filter(x => x.user_id !== id); return r([]); }
  return r({}, 404);
};
const call = (path, token, body) => worker.fetch(new Request('https://crm.test' + path, {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token}, body: JSON.stringify(body)}), env);
reset();
assert.equal((await call('/api/team/invite', 'bad', {email: 'a@b.co'})).status, 401);
assert.equal((await call('/api/team/invite', 'stranger', {email: 'a@b.co'})).status, 401); // not a member
let res = await call('/api/team/invite', 'admin', {email: 'Ria@Studio.co', role: 'member'});
assert.equal(res.status, 201);
assert.deepEqual(members.at(-1).email, 'ria@studio.co');
assert.ok(sent.find(s => s.url.startsWith('/auth/v1/invite?redirect_to=https%3A%2F%2Fcrm.test%2F')));
assert.equal((await call('/api/team/invite', 'admin', {email: 'x@y.co', role: 'owner'})).status, 403);
assert.equal((await call('/api/team/role', 'admin', {user_id: OWNER, role: 'member'})).status, 403);
assert.equal((await call('/api/team/role', 'owner', {user_id: OWNER, role: 'member'})).status, 400); // last owner
assert.equal((await call('/api/team/remove', 'owner', {user_id: OWNER})).status, 400); // self
res = await call('/api/team/role', 'owner', {user_id: NEW, role: 'admin'});
assert.equal(res.status, 200); assert.equal(members.find(m => m.user_id === NEW).role, 'admin');
res = await call('/api/team/remove', 'admin', {user_id: NEW});
assert.equal(res.status, 200); assert.equal(members.some(m => m.user_id === NEW), false);
const member = {user_id: NEW, role: 'member'}; members.push(member);
assert.equal((await call('/api/team/invite', 'member', {email: 'z@y.co'})).status, 403); // a plain member cannot invite
// existing routes still answer
assert.equal((await worker.fetch(new Request('https://crm.test/api/nope'), {...env, ASSETS: {fetch: () => new Response('x')}})).status, 404);

// ── Screen: Team access panel ──
const data = seed();
data.crm_members = [{user_id: 'u1', role: 'owner', email: 'founder@example.test', created_at: '2026-12-09T00:00:00Z'}, {user_id: 'u2', role: 'member', email: 'ria@studio.co'}];
const calls = [];
const app = await loadApp({seed: data, api: {'/api/team/invite': async init => { calls.push(JSON.parse(init.body)); return {status: 201, body: {ok: true, emailed: true}}; }}});
const doc = app.document, w = app.window;
doc.querySelector('[data-screen="team"]').click(); await app.settle();
const panel = doc.querySelector('.team-access');
assert.match(panel.textContent, /founder@example.test \(you\)/);
assert.equal(panel.querySelectorAll('select').length, 2); // ria's role + invite role
const form = panel.querySelector('form');
form.querySelector('input').value = 'new@studio.co';
form.dispatchEvent(new w.Event('submit', {cancelable: true})); await app.settle();
assert.deepEqual(calls, [{email: 'new@studio.co', role: 'member'}]);
assert.match(doc.querySelector('.team-access').textContent + doc.getElementById('records').textContent, /Team/);

// ── Screen: invite link lands, person sets a password ──
const app2 = await loadApp({seed: seed(), signedIn: false, url: 'https://crm.test/#access_token=abc&refresh_token=r&expires_at=9999999999&type=invite'});
const d2 = app2.document;
assert.equal(d2.getElementById('set-password').hidden, false);
assert.match(d2.querySelector('#login h1').textContent, /Welcome/);
assert.equal(app2.window.location.hash, '');
const sp = d2.getElementById('set-password');
sp.elements.password.value = 'longenough1'; sp.elements.confirm.value = 'different1';
sp.dispatchEvent(new app2.window.Event('submit', {cancelable: true})); await app2.settle();
assert.match(d2.getElementById('login-message').textContent, /do not match/);
sp.elements.confirm.value = 'longenough1';
sp.dispatchEvent(new app2.window.Event('submit', {cancelable: true})); await app2.settle();
const put = app2.store.calls.find(c => c.method === 'PUT' && c.path === '/auth/v1/user');
assert.deepEqual(put.body, {password: 'longenough1'});
assert.equal(d2.getElementById('workspace').hidden, false);
assert.deepEqual([...app.errors, ...app2.errors], []);
console.log('team ok');
process.exit(0);
