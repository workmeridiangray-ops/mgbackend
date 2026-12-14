// "Who can sign in" panel on the Team screen: invite people, change roles, remove access.
// The Worker does the privileged work (/api/team/*); this panel only calls it with the signed-in token.

const ROLE_HELP = {owner: 'Everything, including other owners', admin: 'Everything, can invite and change roles', member: 'Day-to-day work'};

export function teamAccessPanel({node, data, session, onChanged, fetchImpl = fetch}) {
  const panel = node('section', undefined, 'home-panel team-access');
  panel.append(node('h2', 'Who can sign in'));
  const members = data.members || [];
  const me = members.find(m => m.user_id === session?.user?.id);
  const canManage = ['owner', 'admin'].includes(me?.role);
  const status = node('p', '', 'subtle'); status.setAttribute('role', 'status');
  const call = async (path, body) => {
    const res = await fetchImpl('/api/team/' + path, {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token}, body: JSON.stringify(body)});
    const out = await res.json().catch(() => ({}));
    if (res.status === 404 && out.error === 'Unknown route') throw Error('Team invites go live with the next update of the CRM.');
    if (!res.ok) throw Error(out.error || 'That did not work. Try again.');
    return out;
  };
  if (!members.length) {
    panel.append(node('p', 'Team access needs the database update in migrations/001_gst_team_automations.sql.', 'subtle'));
    return panel;
  }
  const wrap = node('div', undefined, 'table-wrap'), table = node('table');
  const head = table.createTHead().insertRow();
  for (const h of ['Email', 'Role', 'Since', '']) head.append(node('th', h));
  const body = table.createTBody();
  for (const m of [...members].sort((a, b) => String(a.email || '').localeCompare(String(b.email || '')))) {
    const tr = body.insertRow();
    tr.insertCell().textContent = (m.email || 'Account ' + m.user_id.slice(0, 8)) + (m.user_id === session?.user?.id ? ' (you)' : '');
    const roleCell = tr.insertCell();
    const editable = canManage && m.user_id !== session?.user?.id && (m.role !== 'owner' || me.role === 'owner');
    if (editable) {
      const select = node('select');
      for (const r of ['member', 'admin', ...(me.role === 'owner' ? ['owner'] : [])]) select.append(new Option(r[0].toUpperCase() + r.slice(1), r));
      select.value = m.role || 'member';
      select.setAttribute('aria-label', 'Role for ' + (m.email || 'member'));
      select.onchange = async () => {
        select.disabled = true;
        try { await call('role', {user_id: m.user_id, role: select.value}); status.textContent = 'Role updated.'; await onChanged(); }
        catch (e) { status.textContent = e.message; select.value = m.role || 'member'; select.disabled = false; }
      };
      roleCell.append(select);
    } else roleCell.textContent = (m.role || 'member')[0].toUpperCase() + (m.role || 'member').slice(1);
    roleCell.title = ROLE_HELP[m.role || 'member'];
    tr.insertCell().textContent = String(m.invited_at || m.created_at || '').slice(0, 10) || '—';
    const actionCell = tr.insertCell();
    if (editable) {
      const remove = node('button', 'Remove access'); remove.type = 'button';
      remove.onclick = async () => {
        if (remove.dataset.armed !== '1') { remove.dataset.armed = '1'; remove.textContent = 'Click again to remove'; return; }
        remove.disabled = true;
        try { await call('remove', {user_id: m.user_id}); status.textContent = 'Access removed.'; await onChanged(); }
        catch (e) { status.textContent = e.message; remove.disabled = false; }
      };
      actionCell.append(remove);
    }
  }
  wrap.append(table); panel.append(wrap);
  if (canManage) {
    const form = node('form', undefined, 'team-invite');
    const email = node('input'); email.type = 'email'; email.required = true; email.placeholder = 'name@company.com'; email.setAttribute('aria-label', 'Email to invite');
    const role = node('select'); role.setAttribute('aria-label', 'Role for the new person');
    for (const r of ['member', 'admin']) role.append(new Option(r[0].toUpperCase() + r.slice(1), r));
    const send = node('button', 'Send invite'); send.type = 'submit'; send.className = 'primary';
    form.append(email, role, send);
    form.onsubmit = async event => {
      event.preventDefault();
      send.disabled = true;
      try {
        const out = await call('invite', {email: email.value.trim(), role: role.value});
        status.textContent = out.emailed ? 'Invite sent to ' + email.value.trim() + '. They set a password from the email.' : email.value.trim() + ' already had an account, so they can sign in now.';
        form.reset(); await onChanged();
      } catch (e) { status.textContent = e.message; }
      finally { send.disabled = false; }
    };
    panel.append(form);
  } else panel.append(node('p', 'Ask an owner or admin to invite someone.', 'subtle'));
  panel.append(status);
  return panel;
}
