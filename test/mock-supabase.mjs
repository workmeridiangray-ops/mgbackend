// In-memory stand-in for the Supabase REST API, enough for the CRM screens.
export function createStore(seed) {
  const tables = structuredClone(seed);
  const calls = [];
  let n = 1000;
  const id = () => '00000000-0000-4000-8000-' + String(n++).padStart(12, '0');
  function parse(url) {
    const u = new URL(url);
    return {path: u.pathname, q: u.searchParams};
  }
  function filterRows(rows, q) {
    let out = rows;
    for (const [k, v] of q) {
      if (['select', 'order', 'offset', 'limit'].includes(k)) continue;
      const m = /^(eq|neq|in|is)\.(.*)$/.exec(v);
      if (!m) continue;
      const [, op, val] = m;
      if (op === 'eq') out = out.filter(r => String(r[k]) === decodeURIComponent(val));
      if (op === 'neq') out = out.filter(r => String(r[k]) !== decodeURIComponent(val));
      if (op === 'is') out = out.filter(r => (val === 'null' ? r[k] == null : String(r[k]) === val));
      if (op === 'in') { const set = new Set(val.replace(/^\(|\)$/g, '').split(',')); out = out.filter(r => set.has(String(r[k]))); }
    }
    return out;
  }
  async function handle(url, init = {}) {
    const method = (init.method || 'GET').toUpperCase();
    const {path, q} = parse(url);
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({method, path, query: Object.fromEntries(q), body});
    const ok = (data, status = 200) => new Response(JSON.stringify(data), {status, headers: {'Content-Type': 'application/json'}});
    if (path === '/auth/v1/token') return ok({access_token: 'fresh', refresh_token: 'r2', expires_at: Math.floor(Date.now() / 1000) + 3600, user: {id: 'u1', email: 'founder@example.test'}});
    if (path === '/auth/v1/logout') return ok({});
    if (path === '/auth/v1/user') return ok(method === 'PUT' ? {id: 'u1', email: 'founder@example.test'} : {id: 'u1', email: 'founder@example.test'});
    if (path === '/auth/v1/recover') return ok({});
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.slice('/rest/v1/rpc/'.length);
      const handler = seed.__rpc?.[fn];
      if (handler) return ok(await handler(body, tables, id));
      return ok({error: 'no such rpc ' + fn}, 404);
    }
    const table = path.replace('/rest/v1/', '');
    if (!(table in tables)) return ok({message: 'relation does not exist: ' + table}, 404);
    let rows = tables[table];
    if (method === 'GET') {
      let out = filterRows(rows, q);
      const offset = Number(q.get('offset') || 0), limit = Number(q.get('limit') || 1e9);
      return ok(out.slice(offset, offset + limit));
    }
    if (method === 'POST') {
      const list = (Array.isArray(body) ? body : [body]).map(r => ({id: id(), created_at: new Date().toISOString(), ...r}));
      rows.unshift(...list);
      return ok(list, 201);
    }
    if (method === 'PATCH') {
      const hit = filterRows(rows, q);
      for (const r of hit) Object.assign(r, body, {updated_at: new Date().toISOString()});
      return ok(hit);
    }
    if (method === 'DELETE') {
      const hit = filterRows(rows, q);
      tables[table] = rows.filter(r => !hit.includes(r));
      return ok(hit);
    }
    return ok({message: 'unsupported'}, 405);
  }
  return {tables, calls, handle};
}
