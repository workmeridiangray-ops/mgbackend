// Loads the real CRM screens into jsdom against the in-memory Supabase stand-in.
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import * as esbuild from 'esbuild';
import {createStore} from './mock-supabase.mjs';

const root = new URL('../public/', import.meta.url);
export async function loadApp({seed, signedIn = true, url = 'https://crm.test/', api = {}} = {}) {
  const store = createStore(seed);
  const bundle = await esbuild.build({entryPoints: [new URL('app.mjs', root).pathname], bundle: true, format: 'esm', write: false, logLevel: 'silent'});
  let code = bundle.outputFiles[0].text.replace(/^export\s*\{[^}]*\};?\s*$/gm, '');
  const html = readFileSync(new URL('index.html', root), 'utf8').replace(/<script[^>]*><\/script>/, '');
  const dom = new JSDOM(html, {url, runScripts: 'outside-only', pretendToBeVisual: true});
  const w = dom.window;
  const errors = [];
  w.addEventListener('error', e => errors.push(String(e.error?.stack || e.message)));
  w.addEventListener('unhandledrejection', e => errors.push('unhandled: ' + String(e.reason?.stack || e.reason)));
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  w.print = () => { w.__printed = (w.__printed || 0) + 1; };
  w.document.execCommand = () => true;
  w.scrollTo = () => {};
  w.Element.prototype.scrollIntoView = function () {};
  w.URL.createObjectURL = () => 'blob:test';
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () { w.__downloads = [...(w.__downloads || []), this.download]; };
  w.crypto.subtle = globalThis.crypto.subtle;
  w.crypto.randomUUID = () => globalThis.crypto.randomUUID();
  w.fetch = async (url, init) => {
    const u = new URL(url, 'https://crm.test/');
    if (api[u.pathname]) { const out = await api[u.pathname](init); return new w.Response(JSON.stringify(out.body), {status: out.status || 200}); }
    if (u.pathname === '/api/config') return new w.Response(JSON.stringify({url: 'https://db.test', key: 'pk_test'}), {status: 200});
    const res = await store.handle(u.href, init);
    return new w.Response(await res.text(), {status: res.status, headers: {'Content-Type': 'application/json'}});
  };
  if (!w.Response) w.Response = Response;
  if (signedIn) w.sessionStorage.setItem('mg-session', JSON.stringify({access_token: 'tok', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600, user: {id: 'u1', email: 'founder@example.test'}}));
  const origErr = w.console.error;
  w.console.error = (...a) => { errors.push('console: ' + a.join(' ')); };
  w.eval('(async()=>{' + code + '\n})().catch(e=>{window.__bootError=String(e&&e.stack||e)})');
  await settle(w);
  return {window: w, document: w.document, store, errors, settle: () => settle(w)};
}
export async function settle(w, ms = 30) { for (let i = 0; i < 5; i++) await new Promise(r => w.setTimeout(r, ms)); }
