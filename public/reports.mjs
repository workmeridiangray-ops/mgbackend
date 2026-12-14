// Reports: sales pipeline, conversion, revenue, money owed and team workload.
// Pure helpers are exported for tests; renderReports draws the screen.

const OPEN = s => !['Won', 'Lost'].includes(s);
const day = value => String(value || '').slice(0, 10);

/** Start day (inclusive) of a named period, or '' for all time. Indian financial year starts 1 April. */
export function periodStart(period, today) {
  const [y, m] = today.split('-').map(Number);
  if (period === 'month') return today.slice(0, 8) + '01';
  if (period === 'quarter') { const d = new Date(Date.UTC(y, m - 1, Number(today.slice(8)))); d.setUTCDate(d.getUTCDate() - 89); return d.toISOString().slice(0, 10); }
  if (period === 'fy') return (m >= 4 ? y : y - 1) + '-04-01';
  return '';
}

export function pipeline(leads, stages) {
  return stages.map(stage => {
    const rows = leads.filter(l => l.stage === stage);
    return {stage, count: rows.length, value: rows.reduce((s, l) => s + Math.round(Number(l.amount || 0) * 100), 0)};
  });
}

export function conversion(leads, key) {
  const groups = new Map();
  for (const l of leads) {
    const name = (typeof key === 'function' ? key(l) : l[key]) || 'Not set';
    const g = groups.get(name) || {name, leads: 0, won: 0, lost: 0, open: 0, value: 0};
    g.leads++;
    if (l.stage === 'Won') { g.won++; g.value += Math.round(Number(l.amount || 0) * 100); }
    else if (l.stage === 'Lost') g.lost++;
    else g.open++;
    groups.set(name, g);
  }
  return [...groups.values()].map(g => ({...g, rate: g.won + g.lost ? Math.round(g.won * 100 / (g.won + g.lost)) : null}))
    .sort((a, b) => b.leads - a.leads);
}

/** Days past due for each unpaid invoice, bucketed. */
export function aging(invoices, balance, today) {
  const buckets = [['Not yet due', -Infinity, 0], ['1–30 days', 1, 30], ['31–60 days', 31, 60], ['61–90 days', 61, 90], ['Over 90 days', 91, Infinity]]
    .map(([name, from, to]) => ({name, from, to, amount: 0, items: []}));
  const base = Date.parse(today + 'T00:00:00Z');
  for (const bill of invoices) {
    const owed = balance(bill);
    if (owed <= 0) continue;
    const due = bill.due_on || bill.issued;
    const late = Math.floor((base - Date.parse(due + 'T00:00:00Z')) / 864e5);
    const bucket = buckets.find(b => late >= b.from && late <= b.to) || buckets[0];
    bucket.amount += owed; bucket.items.push({bill, owed, late});
  }
  return buckets;
}

export function monthly(invoices, payments, total, months, today) {
  const keys = [];
  const [y, m] = today.split('-').map(Number);
  for (let i = months - 1; i >= 0; i--) { const d = new Date(Date.UTC(y, m - 1 - i, 1)); keys.push(d.toISOString().slice(0, 7)); }
  const rows = new Map(keys.map(k => [k, {month: k, invoiced: 0, received: 0}]));
  for (const b of invoices) rows.get(day(b.issued).slice(0, 7)) && (rows.get(day(b.issued).slice(0, 7)).invoiced += total(b));
  for (const p of payments) rows.get(day(p.issued).slice(0, 7)) && (rows.get(day(p.issued).slice(0, 7)).received += Math.round(Number(p.amount || 0) * 100) + Math.round(Number(p.tds || 0) * 100));
  return [...rows.values()];
}

/** Open leads with nothing planned: no open task with a date, and no activity in the last `days` days. */
export function staleLeads(data, today, days = 14) {
  const cutoff = new Date(Date.parse(today + 'T00:00:00Z') - days * 864e5).toISOString().slice(0, 10);
  const planned = new Set(data.tasks.filter(t => !t.done && t.due_on).map(t => t.lead_id));
  const recent = new Set();
  for (const key of ['notes', 'emails', 'meetings', 'calls', 'tasks'])
    for (const r of data[key] || []) if (day(r.created_at || r.starts_at) >= cutoff) recent.add(r.lead_id);
  return data.leads.filter(l => OPEN(l.stage) && !planned.has(l.id) && !recent.has(l.id) && day(l.updated_at || l.created_at) < cutoff);
}

export function workload(tasks, today) {
  const map = new Map();
  for (const t of tasks) {
    if (t.done) continue;
    const name = t.owner || 'Unassigned';
    const w = map.get(name) || {owner: name, open: 0, overdue: 0, today: 0};
    w.open++;
    if (t.due_on && t.due_on < today) w.overdue++;
    if (t.due_on === today) w.today++;
    map.set(name, w);
  }
  return [...map.values()].sort((a, b) => b.overdue - a.overdue || b.open - a.open);
}

const PERIODS = [['month', 'This month'], ['quarter', 'Last 90 days'], ['fy', 'This financial year'], ['all', 'All time']];
let period = 'fy';

export function renderReports(host, ctx) {
  const {data, node, money, total, balance, today, stages, funnels, open, action} = ctx;
  const t = today();
  const from = periodStart(period, t);
  const inPeriod = value => !from || day(value) >= from;
  host.replaceChildren();

  const bar = node('div', undefined, 'tabs report-periods');
  for (const [key, name] of PERIODS) {
    const b = node('button', name); b.type = 'button';
    b.setAttribute('aria-pressed', String(key === period));
    b.onclick = () => { period = key; renderReports(host, ctx); };
    bar.append(b);
  }
  host.append(bar);

  const leads = data.leads || [];
  const newLeads = leads.filter(l => inPeriod(l.created_at));
  const invoices = (data.bills || []).filter(b => b.kind === 'Invoice');
  const invoiced = invoices.filter(b => inPeriod(b.issued)).reduce((s, b) => s + total(b), 0);
  const received = (data.payments || []).filter(p => inPeriod(p.issued)).reduce((s, p) => s + Math.round(Number(p.amount || 0) * 100), 0);
  const expenses = (data.costs || []).filter(c => inPeriod(c.issued)).reduce((s, c) => s + Math.round(Number(c.amount || 0) * 100), 0);
  const outstanding = invoices.reduce((s, b) => s + Math.max(0, balance(b)), 0);
  const overdue = invoices.filter(b => balance(b) > 0 && (b.due_on || b.issued) < t).reduce((s, b) => s + balance(b), 0);
  const closed = newLeads.filter(l => !OPEN(l.stage));
  const won = closed.filter(l => l.stage === 'Won');
  const openValue = leads.filter(l => OPEN(l.stage)).reduce((s, l) => s + Math.round(Number(l.amount || 0) * 100), 0);

  const tiles = node('section', undefined, 'metrics report-tiles');
  for (const [title, value] of [
    ['New leads', newLeads.length],
    ['Win rate', closed.length ? Math.round(won.length * 100 / closed.length) + '%' : '—'],
    ['Open pipeline', money(openValue)],
    ['Invoiced', money(invoiced)],
    ['Received', money(received)],
    ['Expenses', money(expenses)],
    ['Outstanding', money(outstanding)],
    ['Overdue', money(overdue)],
  ]) { const a = node('article'); a.append(node('strong', String(value)), node('span', title)); tiles.append(a); }
  host.append(tiles);

  const table = (caption, headers, rows, note) => {
    const panel = node('section', undefined, 'home-panel report-panel');
    panel.append(node('h2', caption));
    if (note) panel.append(node('p', note, 'subtle'));
    const wrap = node('div', undefined, 'table-wrap'), tb = node('table');
    const head = tb.createTHead().insertRow();
    for (const h of headers) head.append(node('th', h));
    const body = tb.createTBody();
    for (const cells of rows) {
      const tr = body.insertRow();
      for (const c of cells) { const td = tr.insertCell(); if (c instanceof ctx.Node) td.append(c); else td.textContent = c ?? '—'; }
    }
    if (!rows.length) { const tr = body.insertRow(); const td = tr.insertCell(); td.colSpan = headers.length; td.textContent = 'Nothing here yet.'; }
    wrap.append(tb); panel.append(wrap); host.append(panel);
    return panel;
  };
  const barCell = (value, max) => { const s = node('span', undefined, 'report-bar'); s.style.width = (max ? Math.round(value * 100 / max) : 0) + '%'; return s; };

  const pipe = pipeline(leads, stages);
  const maxCount = Math.max(1, ...pipe.map(p => p.count));
  table('Pipeline by stage', ['Stage', 'Leads', '', 'Value'], pipe.map(p => [p.stage, String(p.count), barCell(p.count, maxCount), money(p.value)]), 'All leads, as they stand today.');

  table('Where leads come from', ['Source', 'Leads', 'Won', 'Lost', 'Win rate', 'Won value'],
    conversion(newLeads, 'source').map(g => [g.name, String(g.leads), String(g.won), String(g.lost), g.rate == null ? '—' : g.rate + '%', money(g.value)]));
  table('By industry', ['Industry', 'Leads', 'Open', 'Won', 'Win rate'],
    conversion(newLeads, l => funnels[l.funnel] || l.funnel).map(g => [g.name, String(g.leads), String(g.open), String(g.won), g.rate == null ? '—' : g.rate + '%']));

  const months = monthly(invoices, data.payments || [], total, 12, t);
  const maxMoney = Math.max(1, ...months.map(m => Math.max(m.invoiced, m.received)));
  table('Last 12 months', ['Month', 'Invoiced', '', 'Received', ''], months.map(m => [
    new Intl.DateTimeFormat('en-IN', {month: 'short', year: 'numeric', timeZone: 'UTC'}).format(new Date(m.month + '-01T00:00:00Z')),
    money(m.invoiced), barCell(m.invoiced, maxMoney), money(m.received), barCell(m.received, maxMoney)]));

  const ages = aging(invoices, balance, t);
  const ageRows = [];
  for (const b of ages) {
    ageRows.push([b.name, money(b.amount), String(b.items.length), '']);
    for (const item of b.items.sort((x, y) => y.late - x.late).slice(0, 5)) {
      const client = ctx.lookup('companies', item.bill.company_id)?.name || '';
      ageRows.push(['', money(item.owed), '', action(item.bill.title + (client ? ' · ' + client : '') + (item.late > 0 ? ' · ' + item.late + ' days late' : ''), () => open('bills', item.bill))]);
    }
  }
  table('Money owed to you', ['Age', 'Amount', 'Invoices', 'Invoice'], ageRows);

  table('Team workload', ['Owner', 'Open tasks', 'Due today', 'Overdue'], workload(data.tasks || [], t).map(w => [w.owner, String(w.open), String(w.today), String(w.overdue)]));

  const stale = staleLeads(data, t);
  table('Leads with no next step', ['Lead', 'Stage', 'Owner'], stale.slice(0, 15).map(l => [action(l.title, () => open('leads', l)), l.stage, l.owner || 'Unassigned']),
    stale.length ? stale.length + ' open leads have no dated follow-up and nothing logged in 14 days.' : 'Every open lead has a next step.');
}
