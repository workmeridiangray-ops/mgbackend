// Database model shared by the workspace UI and tests. No DOM access here.
import {uid} from './blocks.mjs';

// AppFlowy option tints (light) with readable ink for each.
export const OPTION_COLORS = {
  purple: ['#efeafd', '#4a2b9b'], pink: ['#fbeaf3', '#8a2f63'], rose: ['#fff0ed', '#a03222'],
  orange: ['#fff1e6', '#8a4513'], yellow: ['#fff2d2', '#805400'], lime: ['#eef6e0', '#4d6b00'],
  green: ['#e3f5ee', '#166348'], aqua: ['#e3f4f6', '#0f5f63'], blue: ['#edf2fc', '#193ba7'], gray: ['#eef1f6', '#3a4a66'],
};
export const COLOR_NAMES = Object.keys(OPTION_COLORS);

export const PROP_TYPES = [
  ['text', 'Text', 'Aa'], ['number', 'Number', '#'], ['select', 'Select', '◉'], ['multi', 'Multi-select', '☰'],
  ['status', 'Status', '◐'], ['date', 'Date', '📅'], ['checkbox', 'Checkbox', '☑'], ['person', 'Person', '👤'],
  ['url', 'URL', '🔗'], ['email', 'Email', '@'], ['phone', 'Phone', '☏'], ['relation', 'CRM relation', '↗'],
  ['created', 'Created time', '🕓'], ['updated', 'Last edited', '🕓'],
];
export const RELATION_TARGETS = {leads: 'Leads', companies: 'Accounts', contacts: 'Contacts', projects: 'Projects', tasks: 'Tasks', opportunities: 'Opportunities'};
export const VIEW_TYPES = [['grid', 'Table', '▦'], ['board', 'Board', '▥'], ['calendar', 'Calendar', '▤'], ['gallery', 'Gallery', '▣'], ['list', 'List', '☰']];

export const typeLabel = t => (PROP_TYPES.find(p => p[0] === t) || [t, t])[1];
export const typeIcon = t => t === 'title' ? 'Aa' : (PROP_TYPES.find(p => p[0] === t) || [, , '•'])[2];
export const hasOptions = t => t === 'select' || t === 'multi' || t === 'status';

export function newProp(type, name, existing = []) {
  const p = {id: 'p' + uid().replace(/-/g, '').slice(0, 10), name: uniqueName(name || typeLabel(type), existing.map(e => e.name)), type};
  if (type === 'status') p.options = [opt('Not started', 'gray'), opt('In progress', 'blue'), opt('Done', 'green')];
  else if (hasOptions(type)) p.options = [];
  if (type === 'relation') p.target = 'leads';
  if (type === 'number') p.format = 'number';
  return p;
}
export const opt = (name, color) => ({id: 'o' + uid().replace(/-/g, '').slice(0, 8), name, color: color || COLOR_NAMES[Math.floor(Math.random() * COLOR_NAMES.length)]});
function uniqueName(name, names) {
  if (!names.includes(name)) return name;
  let i = 2; while (names.includes(name + ' ' + i)) i++;
  return name + ' ' + i;
}
export function nextColor(options) {
  const used = new Set((options || []).map(o => o.color));
  return COLOR_NAMES.find(c => !used.has(c)) || COLOR_NAMES[(options || []).length % COLOR_NAMES.length];
}

export function newDatabase(name = 'Untitled database', preset = 'blank') {
  const title = {id: 'title', name: 'Name', type: 'title'};
  const props = [title];
  if (preset !== 'blank') {
    const s = newProp('status', 'Status', props); props.push(s);
    const d = newProp('date', 'Date', props); props.push(d);
  }
  const views = [{id: 'v' + uid().slice(0, 8), name: 'Table', type: 'grid', sort: [], filters: [], hidden: []}];
  if (preset !== 'blank') {
    views.push({id: 'v' + uid().slice(0, 8), name: 'Board', type: 'board', groupBy: props[1].id, sort: [], filters: [], hidden: []});
    views.push({id: 'v' + uid().slice(0, 8), name: 'Calendar', type: 'calendar', dateProp: props[2].id, sort: [], filters: [], hidden: []});
  }
  return {name, db: {props, views}};
}

/** Value of a property on a row (title lives on row.title, times on the row). */
export function valueOf(row, prop) {
  if (prop.type === 'title') return row.title || '';
  if (prop.type === 'created') return row.created_at || '';
  if (prop.type === 'updated') return row.updated_at || '';
  return row.props?.[prop.id];
}

/** Text for searching, sorting and CSV. `lookup(table,id)` resolves relations. */
export function displayValue(row, prop, lookup = () => null) {
  const v = valueOf(row, prop);
  if (v == null || v === '') return '';
  switch (prop.type) {
    case 'select': case 'status': return (prop.options || []).find(o => o.id === v)?.name || '';
    case 'multi': return (Array.isArray(v) ? v : []).map(id => (prop.options || []).find(o => o.id === id)?.name).filter(Boolean).join(', ');
    case 'checkbox': return v ? 'Yes' : 'No';
    case 'relation': return (Array.isArray(v) ? v : []).map(id => { const r = lookup(prop.target, id); return r ? (r.name || r.title) : ''; }).filter(Boolean).join(', ');
    case 'created': case 'updated': return String(v).slice(0, 10);
    case 'number': return formatNumber(v, prop.format);
    default: return String(v);
  }
}
export function formatNumber(v, format) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '';
  if (format === 'inr') return new Intl.NumberFormat('en-IN', {style: 'currency', currency: 'INR', maximumFractionDigits: 2}).format(n);
  if (format === 'percent') return n + '%';
  return new Intl.NumberFormat('en-IN', {maximumFractionDigits: 4}).format(n);
}

/** Coerce an edited value to what the type stores. */
export function coerce(prop, raw) {
  switch (prop.type) {
    case 'number': { if (raw === '' || raw == null) return null; const n = Number(String(raw).replace(/[,₹\s]/g, '')); return Number.isFinite(n) ? n : null; }
    case 'checkbox': return Boolean(raw);
    case 'date': return /^\d{4}-\d{2}-\d{2}$/.test(raw || '') ? raw : null;
    case 'multi': case 'relation': return Array.isArray(raw) ? [...new Set(raw.map(String))] : [];
    case 'url': { const s = String(raw || '').trim(); if (!s) return null; return /^https?:\/\//i.test(s) ? s : 'https://' + s; }
    default: { const s = String(raw ?? '').slice(0, 5000); return s === '' ? null : s; }
  }
}

// Filters ---------------------------------------------------------------
export function filterOps(type) {
  if (type === 'checkbox') return [['checked', 'is checked'], ['unchecked', 'is not checked']];
  if (type === 'number') return [['eq', '='], ['ne', '≠'], ['gt', '>'], ['lt', '<'], ['empty', 'is empty'], ['filled', 'is not empty']];
  if (type === 'date' || type === 'created' || type === 'updated') return [['on', 'is'], ['before', 'is before'], ['after', 'is after'], ['past', 'is overdue'], ['empty', 'is empty'], ['filled', 'is not empty']];
  if (hasOptions(type)) return [['is', 'is'], ['not', 'is not'], ['empty', 'is empty'], ['filled', 'is not empty']];
  if (type === 'relation') return [['has', 'contains'], ['empty', 'is empty'], ['filled', 'is not empty']];
  return [['contains', 'contains'], ['ncontains', 'does not contain'], ['is', 'is'], ['empty', 'is empty'], ['filled', 'is not empty']];
}
export const needsValue = op => !['empty', 'filled', 'checked', 'unchecked', 'past'].includes(op);

export function matchFilter(row, prop, f, today) {
  const v = valueOf(row, prop);
  const empty = v == null || v === '' || (Array.isArray(v) && !v.length);
  switch (f.op) {
    case 'empty': return empty;
    case 'filled': return !empty;
    case 'checked': return v === true;
    case 'unchecked': return v !== true;
  }
  if (f.value == null || f.value === '') return true; // half-built filter: ignore
  const t = prop.type;
  if (t === 'number') {
    if (empty) return false;
    const a = Number(v), b = Number(f.value);
    return {eq: a === b, ne: a !== b, gt: a > b, lt: a < b}[f.op] ?? true;
  }
  if (t === 'date' || t === 'created' || t === 'updated') {
    if (empty) return false;
    const d = String(v).slice(0, 10);
    if (f.op === 'past') return d < today;
    return {on: d === f.value, before: d < f.value, after: d > f.value}[f.op] ?? true;
  }
  if (hasOptions(t)) {
    const has = Array.isArray(v) ? v.includes(f.value) : v === f.value;
    return f.op === 'not' ? !has : has;
  }
  if (t === 'relation') return Array.isArray(v) && v.includes(f.value);
  const s = String(v ?? '').toLowerCase(), q = String(f.value).toLowerCase();
  return {contains: s.includes(q), ncontains: !s.includes(q), is: s === q}[f.op] ?? true;
}
// 'past' needs no value but must still run:
export function rowMatches(row, props, filters, today) {
  return (filters || []).every(f => {
    const p = props.find(x => x.id === f.prop);
    if (!p) return true;
    if (f.op === 'past') { const v = valueOf(row, p); return v ? String(v).slice(0, 10) < today : false; }
    return matchFilter(row, p, f, today);
  });
}

export function sortRows(rows, props, sorts, lookup) {
  const list = rows.slice();
  const active = (sorts || []).map(s => [props.find(p => p.id === s.prop), s.dir === 'desc' ? -1 : 1]).filter(([p]) => p);
  list.sort((a, b) => {
    for (const [p, dir] of active) {
      const c = compareValues(a, b, p, lookup);
      if (c) return c * dir;
    }
    return (a.position ?? 0) - (b.position ?? 0) || String(a.created_at || '').localeCompare(String(b.created_at || ''));
  });
  return list;
}
function compareValues(a, b, p, lookup) {
  const va = valueOf(a, p), vb = valueOf(b, p);
  const ea = va == null || va === '' || (Array.isArray(va) && !va.length), eb = vb == null || vb === '' || (Array.isArray(vb) && !vb.length);
  if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1; // empties last
  if (p.type === 'number') return Number(va) - Number(vb);
  if (p.type === 'checkbox') return Number(vb) - Number(va);
  if (hasOptions(p.type) && !Array.isArray(va)) {
    const order = (p.options || []).map(o => o.id);
    return order.indexOf(va) - order.indexOf(vb);
  }
  return displayValue(a, p, lookup).localeCompare(displayValue(b, p, lookup), 'en', {numeric: true, sensitivity: 'base'});
}

export function searchRows(rows, props, q, lookup) {
  const s = (q || '').trim().toLowerCase();
  if (!s) return rows;
  return rows.filter(r => props.some(p => displayValue(r, p, lookup).toLowerCase().includes(s)));
}

/** Rows visible in a view, in order. */
export function viewRows(rows, db, view, {today, search = '', lookup} = {}) {
  const live = rows.filter(r => !r.deleted_at);
  const matched = searchRows(live.filter(r => rowMatches(r, db.props, view.filters, today)), db.props, search, lookup);
  return sortRows(matched, db.props, view.sort, lookup);
}

/** Board columns for a select/status/checkbox/person prop. */
export function boardGroups(rows, prop) {
  if (!prop) return [{id: null, name: 'All', rows}];
  if (prop.type === 'checkbox') return [{id: true, name: 'Checked', rows: rows.filter(r => r.props?.[prop.id] === true)}, {id: false, name: 'Unchecked', rows: rows.filter(r => r.props?.[prop.id] !== true)}];
  if (hasOptions(prop.type)) {
    const groups = (prop.options || []).map(o => ({id: o.id, name: o.name, color: o.color, rows: []}));
    const none = {id: null, name: 'No ' + prop.name, rows: []};
    for (const r of rows) {
      const v = r.props?.[prop.id];
      const ids = Array.isArray(v) ? v : v ? [v] : [];
      const hit = groups.filter(g => ids.includes(g.id));
      if (hit.length) hit.forEach(g => g.rows.push(r)); else none.rows.push(r);
    }
    return [none, ...groups];
  }
  const map = new Map();
  for (const r of rows) {
    const k = String(r.props?.[prop.id] ?? '').trim();
    if (!map.has(k)) map.set(k, {id: k || null, name: k || 'No ' + prop.name, rows: []});
    map.get(k).rows.push(r);
  }
  return [...map.values()];
}
export const groupable = p => p && (hasOptions(p.type) || p.type === 'checkbox' || p.type === 'person');

/** Six-week month grid (Monday first) for a YYYY-MM month string. */
export function monthGrid(month) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const start = new Date(Date.UTC(y, m - 1, 1 - lead));
  return Array.from({length: 42}, (_, i) => {
    const d = new Date(start); d.setUTCDate(start.getUTCDate() + i);
    const iso = d.toISOString().slice(0, 10);
    return {iso, day: d.getUTCDate(), inMonth: d.getUTCMonth() === m - 1};
  });
}
export function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/** Position for inserting between neighbours (fractional ordering). */
export function between(a, b) {
  if (a == null && b == null) return 1;
  if (a == null) return b - 1;
  if (b == null) return a + 1;
  return (a + b) / 2;
}

/** Footer calculation for a column. */
export function calculate(rows, prop, kind) {
  const vals = rows.map(r => valueOf(r, prop));
  const filled = vals.filter(v => !(v == null || v === '' || (Array.isArray(v) && !v.length)));
  if (kind === 'count') return rows.length;
  if (kind === 'filled') return filled.length;
  if (kind === 'empty') return rows.length - filled.length;
  if (kind === 'checked') return vals.filter(v => v === true).length;
  const nums = filled.map(Number).filter(Number.isFinite);
  if (!nums.length) return null;
  if (kind === 'sum') return nums.reduce((a, b) => a + b, 0);
  if (kind === 'avg') return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length * 100) / 100;
  if (kind === 'min') return Math.min(...nums);
  if (kind === 'max') return Math.max(...nums);
  return null;
}

/** CSV export of a view (formula-injection safe). */
export function toCsv(rows, props, lookup) {
  const cell = v => { let s = String(v ?? ''); if (/^[\s]*[=+@-]/.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s; return '"' + s.replaceAll('"', '""') + '"'; };
  return [props.map(p => cell(p.name)).join(','), ...rows.map(r => props.map(p => cell(displayValue(r, p, lookup))).join(','))].join('\r\n');
}

/** Basic shape validation for a stored database definition. */
export function normalizeDb(db) {
  const props = Array.isArray(db?.props) ? db.props.filter(p => p && typeof p.id === 'string' && typeof p.name === 'string') : [];
  if (!props.some(p => p.type === 'title')) props.unshift({id: 'title', name: 'Name', type: 'title'});
  const views = Array.isArray(db?.views) && db.views.length ? db.views : [{id: 'v1', name: 'Table', type: 'grid'}];
  return {props, views: views.map(v => ({sort: [], filters: [], hidden: [], ...v}))};
}
