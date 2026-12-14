// Reminders: a count of follow-ups due on the "Due today" button, a heads-up before meetings and calls,
// and a morning nudge for the day's follow-ups. Desktop notifications are opt-in; in-app banners always work.

const STORE = 'mg-reminders';

/** Current time in India as 'YYYY-MM-DDTHH:mm'. */
export function nowIST(date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(date).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
const addMinutes = (stamp, minutes) => new Date(Date.parse(stamp + ':00Z') + minutes * 60000).toISOString().slice(0, 16);

/**
 * What to remind about right now. `seen` holds keys already shown, so each reminder fires once.
 * Meetings and calls: from `lead` minutes before the start until the start. Follow-ups: once a day from 09:30.
 */
export function dueReminders(data, now, seen, {lead = 15} = {}) {
  const out = [];
  const until = addMinutes(now, lead);
  for (const key of ['meetings', 'calls']) {
    for (const row of data[key] || []) {
      if (row.status && row.status !== 'Scheduled') continue;
      const start = String(row.starts_at || '').slice(0, 16);
      if (!start || start < now || start > until) continue;
      const id = key + ':' + row.id + ':' + start;
      if (seen.has(id)) continue;
      out.push({id, key, row, text: (key === 'meetings' ? 'Meeting' : 'Call') + ' at ' + start.slice(11) + ': ' + row.title});
    }
  }
  const today = now.slice(0, 10);
  if (now.slice(11) >= '09:30') {
    const due = (data.tasks || []).filter(t => !t.done && t.due_on && t.due_on <= today);
    const id = 'tasks:' + today;
    if (due.length && !seen.has(id)) {
      const late = due.filter(t => t.due_on < today).length;
      out.push({id, key: 'tasks', text: due.length + (due.length === 1 ? ' follow-up' : ' follow-ups') + ' due today' + (late ? ', ' + late + ' of them overdue' : '')});
    }
  }
  return out;
}

export function dueCount(tasks, today) {
  return (tasks || []).filter(t => !t.done && t.due_on && t.due_on <= today).length;
}

export function startReminders({$, node, getData, today, onOpen, win = globalThis}) {
  const load = () => { try { return JSON.parse(win.localStorage.getItem(STORE) || '{}'); } catch { return {}; } };
  const save = state => { try { win.localStorage.setItem(STORE, JSON.stringify(state)); } catch {} };
  let state = load();
  const seen = () => new Set(state.seen || []);
  const toggle = $('alerts');
  const paint = () => {
    const allowed = 'Notification' in win && win.Notification.permission === 'granted';
    toggle.textContent = state.desktop && allowed ? 'Reminders on' : 'Turn on reminders';
    toggle.setAttribute('aria-pressed', String(Boolean(state.desktop && allowed)));
  };
  toggle.onclick = async () => {
    if (state.desktop) { state.desktop = false; save(state); paint(); return; }
    if (!('Notification' in win)) { banner({text: 'This browser cannot show desktop reminders. You will still see them here.'}); return; }
    const answer = win.Notification.permission === 'granted' ? 'granted' : await win.Notification.requestPermission();
    state.desktop = answer === 'granted';
    if (!state.desktop) banner({text: 'Desktop reminders are blocked for this site in your browser settings. You will still see them here.'});
    save(state); paint();
  };
  const host = node('div', undefined, 'reminder-stack'); host.setAttribute('role', 'status');
  win.document.body.append(host);
  function banner(item) {
    const box = node('div', undefined, 'reminder');
    box.append(node('span', item.text));
    if (item.key) { const open = node('button', 'Open'); open.type = 'button'; open.onclick = () => { box.remove(); onOpen(item); }; box.append(open); }
    const close = node('button', '×'); close.type = 'button'; close.setAttribute('aria-label', 'Dismiss'); close.onclick = () => box.remove();
    box.append(close);
    host.append(box);
  }
  function tick() {
    const data = getData();
    if (!data?.tasks) return;
    const count = dueCount(data.tasks, today());
    $('due').textContent = count ? 'Due today · ' + count : 'Due today';
    const items = dueReminders(data, nowIST(), seen());
    if (!items.length) return;
    state.seen = [...seen(), ...items.map(i => i.id)].slice(-200);
    save(state);
    for (const item of items) {
      banner(item);
      if (state.desktop && 'Notification' in win && win.Notification.permission === 'granted') {
        try { const n = new win.Notification('Meridian Gray', {body: item.text, tag: item.id}); n.onclick = () => { win.focus(); onOpen(item); }; } catch {}
      }
    }
  }
  paint();
  tick();
  const timer = win.setInterval(tick, 60000);
  return {tick, stop: () => win.clearInterval(timer)};
}
