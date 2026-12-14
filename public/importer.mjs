// CSV import for leads, contacts and accounts, with column matching, a preview and duplicate checks.

/** RFC 4180 CSV parser: quoted fields, doubled quotes, commas and line breaks inside quotes, CRLF or LF. */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  const s = String(text).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(v => v.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(v => v.trim() !== '')) rows.push(row);
  if (!rows.length) return {headers: [], records: []};
  const headers = rows[0].map(h => h.trim());
  const records = rows.slice(1).map(r => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()])));
  return {headers, records};
}

export const TARGETS = {
  leads: [
    ['title', 'Enquiry / deal name', ['enquiry', 'deal', 'title', 'subject', 'opportunity', 'service', 'requirement summary']],
    ['company', 'Company', ['company', 'company name', 'account', 'organisation', 'organization', 'business']],
    ['contact', 'Contact name', ['name', 'contact', 'contact name', 'full name', 'person', 'point of contact']],
    ['email', 'Email', ['email', 'e-mail', 'email address', 'mail']],
    ['phone', 'Phone', ['phone', 'mobile', 'whatsapp', 'phone number', 'contact number']],
    ['city', 'City', ['city', 'location', 'town']],
    ['industry', 'Industry', ['industry', 'sector', 'category', 'funnel']],
    ['stage', 'Stage', ['stage', 'status', 'pipeline stage']],
    ['owner', 'Owner', ['owner', 'handler', 'assigned to', 'sales rep']],
    ['amount', 'Deal value', ['amount', 'value', 'deal value', 'budget']],
    ['source', 'Source', ['source', 'lead source', 'channel', 'utm source']],
    ['requirement', 'Requirement / notes', ['requirement', 'brief', 'notes', 'message', 'details', 'description']],
  ],
  contacts: [
    ['name', 'Contact name', ['name', 'contact', 'contact name', 'full name']],
    ['company', 'Company', ['company', 'company name', 'account', 'organisation', 'organization']],
    ['designation', 'Designation', ['designation', 'title', 'job title', 'role', 'position']],
    ['email', 'Email', ['email', 'e-mail', 'email address']],
    ['phone', 'Phone', ['phone', 'mobile', 'whatsapp', 'phone number']],
  ],
  companies: [
    ['name', 'Company name', ['company', 'company name', 'name', 'account', 'organisation', 'organization']],
    ['industry', 'Industry', ['industry', 'sector', 'category']],
    ['city', 'City', ['city', 'location']],
    ['country', 'Country', ['country']],
    ['size', 'Company size', ['size', 'company size', 'employees', 'headcount']],
    ['website', 'Website', ['website', 'url', 'site', 'domain']],
  ],
};

const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Best CSV header for each target field, matched on common column names. */
export function guessMapping(kind, headers) {
  const map = {}, used = new Set();
  for (const [key, , names] of TARGETS[kind]) {
    const hit = headers.find(h => !used.has(h) && (names.includes(norm(h)) || norm(h) === key));
    if (hit) { map[key] = hit; used.add(hit); }
  }
  return map;
}

const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const money = v => { const n = Number(String(v || '').replace(/[₹,\s]|inr|rs\.?/gi, '')); return Number.isFinite(n) && n >= 0 ? n : null; };

/**
 * Turns CSV records into rows to create, reusing existing companies and contacts and skipping duplicates.
 * Returns {companies, contacts, leads, skipped:[{line, reason}]}; links between new rows use temporary keys.
 */
export function planImport(kind, records, map, data, {funnels = {}, stages = []} = {}) {
  const get = (r, key) => (map[key] ? String(r[map[key]] ?? '').trim() : '');
  const companyByName = new Map((data.companies || []).map(c => [norm(c.name), {id: c.id}]));
  const contactByEmail = new Map((data.contacts || []).filter(c => c.email).map(c => [c.email.toLowerCase(), {id: c.id}]));
  const leadKeys = new Set((data.leads || []).map(l => norm(l.title) + '|' + (l.company_id || '')));
  const out = {companies: [], contacts: [], leads: [], skipped: []};
  const funnelByName = new Map(Object.entries(funnels).flatMap(([k, v]) => [[norm(k), k], [norm(v), k]]));
  const stageByName = new Map(stages.map(s => [norm(s), s]));
  const company = name => {
    const key = norm(name);
    if (!key) return null;
    if (!companyByName.has(key)) { const ref = {tmp: 'c' + out.companies.length}; out.companies.push({ref, row: {name: name.trim()}}); companyByName.set(key, ref); }
    return companyByName.get(key);
  };
  records.forEach((r, index) => {
    const line = index + 2;
    const email = get(r, 'email').toLowerCase();
    if (email && !validEmail(email)) { out.skipped.push({line, reason: 'email "' + email + '" is not valid'}); return; }
    if (kind === 'companies') {
      const name = get(r, 'name');
      if (!name) { out.skipped.push({line, reason: 'no company name'}); return; }
      if (companyByName.has(norm(name))) { out.skipped.push({line, reason: name + ' already exists'}); return; }
      const row = {name};
      for (const k of ['industry', 'city', 'country', 'size', 'website']) if (get(r, k)) row[k] = get(r, k);
      const ref = {tmp: 'c' + out.companies.length};
      out.companies.push({ref, row}); companyByName.set(norm(name), ref);
      return;
    }
    if (kind === 'contacts') {
      const name = get(r, 'name');
      if (!name) { out.skipped.push({line, reason: 'no contact name'}); return; }
      if (email && contactByEmail.has(email)) { out.skipped.push({line, reason: email + ' already exists'}); return; }
      const row = {name};
      for (const k of ['designation', 'phone']) if (get(r, k)) row[k] = get(r, k);
      if (email) row.email = email;
      const ref = {tmp: 'p' + out.contacts.length};
      out.contacts.push({ref, row, company: company(get(r, 'company'))});
      if (email) contactByEmail.set(email, ref);
      return;
    }
    // leads
    const companyName = get(r, 'company'), contactName = get(r, 'contact');
    const title = get(r, 'title') || [companyName || contactName, get(r, 'requirement').slice(0, 60)].filter(Boolean).join(' · ');
    if (!title) { out.skipped.push({line, reason: 'no enquiry, company or contact name'}); return; }
    const companyRef = company(companyName);
    if (companyRef?.id && leadKeys.has(norm(title) + '|' + companyRef.id)) { out.skipped.push({line, reason: '"' + title + '" already exists for this company'}); return; }
    let contactRef = email ? contactByEmail.get(email) : null;
    if (!contactRef && (contactName || email)) {
      contactRef = {tmp: 'p' + out.contacts.length};
      const row = {name: contactName || email};
      if (email) row.email = email;
      if (get(r, 'phone')) row.phone = get(r, 'phone');
      out.contacts.push({ref: contactRef, row, company: companyRef});
      if (email) contactByEmail.set(email, contactRef);
    }
    const row = {title, funnel: funnelByName.get(norm(get(r, 'industry'))) || 'triage', stage: stageByName.get(norm(get(r, 'stage'))) || 'New', currency: 'INR'};
    if (get(r, 'owner')) row.owner = get(r, 'owner');
    if (get(r, 'source')) row.source = get(r, 'source');
    if (get(r, 'requirement')) row.requirement = get(r, 'requirement');
    const amount = money(get(r, 'amount')); if (amount != null && get(r, 'amount')) row.amount = amount;
    if (get(r, 'city') && companyRef?.tmp) out.companies.find(c => c.ref === companyRef).row.city ??= get(r, 'city');
    if (get(r, 'industry') && companyRef?.tmp) out.companies.find(c => c.ref === companyRef).row.industry ??= get(r, 'industry');
    out.leads.push({row, company: companyRef, contact: contactRef});
    if (companyRef?.id) leadKeys.add(norm(title) + '|' + companyRef.id);
  });
  return out;
}

/** Writes a plan to the database in batches, companies first so contacts and leads can point at them. */
export async function runImport(plan, supa, onProgress = () => {}) {
  const insert = async (table, rows) => {
    const made = [];
    for (let i = 0; i < rows.length; i += 100) {
      const batch = await supa('/rest/v1/' + table, {method: 'POST', body: rows.slice(i, i + 100)});
      if (!Array.isArray(batch) || batch.length !== rows.slice(i, i + 100).length) throw Error('The database did not save every row in ' + table + '.');
      made.push(...batch);
      onProgress(table, made.length, rows.length);
    }
    return made;
  };
  const idOf = ref => ref?.id ?? ref?.saved ?? null;
  const companies = await insert('crm_companies', plan.companies.map(c => c.row));
  plan.companies.forEach((c, i) => { c.ref.saved = companies[i].id; });
  const contacts = await insert('crm_contacts', plan.contacts.map(c => ({...c.row, company_id: idOf(c.company)})));
  plan.contacts.forEach((c, i) => { c.ref.saved = contacts[i].id; });
  const leads = await insert('crm_leads', plan.leads.map(l => ({...l.row, company_id: idOf(l.company), contact_id: idOf(l.contact)})));
  return {companies: companies.length, contacts: contacts.length, leads: leads.length};
}

/** Opens the import flow in the record dialog. */
export function openImport(kind, ctx) {
  const {$, node, data, funnels, stages, supa, refresh, render, message} = ctx;
  const titles = {leads: 'Import leads', contacts: 'Import contacts', companies: 'Import accounts'};
  $('dialog-title').textContent = titles[kind];
  $('form-message').textContent = '';
  $('related').replaceChildren(); $('related').hidden = true;
  const fieldsHost = $('fields'); fieldsHost.replaceChildren();
  const save = $('save'); save.textContent = 'Import'; save.disabled = true;
  const pick = node('label', 'CSV file (first row has the column names)');
  const file = node('input'); file.type = 'file'; file.accept = '.csv,text/csv'; file.name = 'csv';
  pick.append(file); pick.className = 'full'; fieldsHost.append(pick);
  const help = node('p', kind === 'leads' ? 'Each row becomes a lead. Companies and contacts are created or matched by name and email.' : 'Rows that already exist are skipped.', 'subtle full');
  fieldsHost.append(help);
  const mapHost = node('div', undefined, 'fields full import-map'); fieldsHost.append(mapHost);
  const preview = node('div', undefined, 'full import-preview'); fieldsHost.append(preview);
  let parsed = null, map = {}, plan = null;
  const recompute = () => {
    plan = planImport(kind, parsed.records, map, data, {funnels, stages});
    const lines = [];
    if (kind === 'leads') lines.push(plural(plan.leads.length, 'lead', 'leads'), plural(plan.companies.length, 'new account', 'new accounts'), plural(plan.contacts.length, 'new contact', 'new contacts'));
    if (kind === 'contacts') lines.push(plural(plan.contacts.length, 'contact', 'contacts'), plural(plan.companies.length, 'new account', 'new accounts'));
    if (kind === 'companies') lines.push(plural(plan.companies.length, 'account', 'accounts'));
    preview.replaceChildren(node('p', 'Ready to add ' + lines.join(', ') + '.'));
    if (plan.skipped.length) {
      const list = node('ul', undefined, 'subtle');
      for (const s of plan.skipped.slice(0, 8)) list.append(node('li', 'Row ' + s.line + ': ' + s.reason));
      if (plan.skipped.length > 8) list.append(node('li', 'and ' + (plan.skipped.length - 8) + ' more rows skipped'));
      preview.append(node('p', plural(plan.skipped.length, 'row', 'rows') + ' will be skipped:'), list);
    }
    const count = plan.leads.length + plan.contacts.length + plan.companies.length;
    save.disabled = !count;
  };
  file.onchange = async () => {
    const f = file.files[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { $('form-message').textContent = 'Choose a CSV under 5 MB.'; return; }
    parsed = parseCsv(await f.text());
    if (!parsed.records.length) { $('form-message').textContent = 'That file has no rows under the header.'; return; }
    if (parsed.records.length > 5000) { $('form-message').textContent = 'Import up to 5,000 rows at a time.'; parsed = null; return; }
    map = guessMapping(kind, parsed.headers);
    mapHost.replaceChildren();
    for (const [key, caption] of TARGETS[kind]) {
      const label = node('label', caption), select = node('select');
      select.append(new Option('Not in this file', ''));
      for (const h of parsed.headers) select.append(new Option(h, h));
      select.value = map[key] || '';
      select.onchange = () => { if (select.value) map[key] = select.value; else delete map[key]; recompute(); };
      label.append(select); mapHost.append(label);
    }
    $('form-message').textContent = parsed.records.length + ' rows found. Check the columns, then import.';
    recompute();
  };
  $('record-form').onsubmit = async event => {
    event.preventDefault();
    if (!plan) return;
    save.disabled = true;
    try {
      const done = await runImport(plan, supa, (table, n, of) => { $('form-message').textContent = 'Saving ' + table.replace('crm_', '') + ' ' + n + ' of ' + of + '…'; });
      $('record-dialog').close();
      await refresh(); render();
      message('Imported ' + [done.leads && plural(done.leads, 'lead', 'leads'), done.contacts && plural(done.contacts, 'contact', 'contacts'), done.companies && plural(done.companies, 'account', 'accounts')].filter(Boolean).join(', ') + '.');
    } catch (e) {
      $('form-message').textContent = e.message + ' Rows saved before this point are kept; run the same file again and they will be skipped.';
      save.disabled = false;
    }
  };
  $('record-dialog').showModal();
}
