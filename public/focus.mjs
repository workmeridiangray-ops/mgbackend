// Priority engine shared by the browser (Focus screen) and tests.
// The database function public.crm_task_score in 007_focus.sql uses the same weights,
// so the API brief and the screen rank work identically. Change both together.

export const WEIGHTS = Object.freeze({
  priority: {High: 30, Medium: 15, Low: 5},
  overdue: 40, overduePerDay: 2, overdueDayCap: 10,
  dueToday: 35, dueTomorrow: 20, dueThisWeek: 10,
  inProgress: 15, upNext: 10, pinned: 40, hotDeal: 10, stale: 5,
});
export const HOT_STAGES = ['Quote Sent', 'Negotiation'];
export const WAITING = ['Blocked', 'Waiting'];
export const PROGRESS = ['To do', 'Up next', 'In progress', 'Blocked', 'Waiting'];

const dayMs = 86400000;
const indiaDay = stamp => new Date(Date.parse(stamp) + 19800000).toISOString().slice(0, 10);
const days = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / dayMs);

/** Score one open task. `today` is YYYY-MM-DD in Asia/Kolkata. */
export function scoreTask(task, today, leadStage) {
  const w = WEIGHTS;
  const reasons = [];
  let score = w.priority[task.priority] ?? w.priority.Medium;
  if ((task.priority || 'Medium') === 'High') reasons.push('High priority');
  let bucket = 'No date';
  if (task.due_on) {
    const gap = days(today, task.due_on);
    if (gap < 0) {
      score += w.overdue + Math.min(-gap, w.overdueDayCap) * w.overduePerDay;
      bucket = 'Overdue';
      reasons.push(-gap === 1 ? 'Overdue 1 day' : `Overdue ${-gap} days`);
    } else if (gap === 0) { score += w.dueToday; bucket = 'Today'; reasons.push('Due today'); }
    else if (gap === 1) { score += w.dueTomorrow; bucket = 'This week'; reasons.push('Due tomorrow'); }
    else if (gap <= 7) { score += w.dueThisWeek; bucket = 'This week'; }
    else bucket = 'Later';
  } else if (task.created_at && days(indiaDay(task.created_at), today) > 14) {
    score += w.stale; reasons.push('Undated for 2+ weeks');
  }
  if (task.progress === 'In progress') { score += w.inProgress; reasons.push('In progress'); }
  if (task.progress === 'Up next') { score += w.upNext; reasons.push('Up next'); }
  if (task.pinned) { score += w.pinned; reasons.push('Pinned'); if (bucket !== 'Overdue') bucket = 'Today'; }
  if (HOT_STAGES.includes(leadStage)) { score += w.hotDeal; reasons.push(leadStage); }
  if (WAITING.includes(task.progress)) bucket = 'Waiting';
  if (task.snoozed_until && task.snoozed_until > today) bucket = 'Snoozed';
  return {score, bucket, reasons};
}

/** Rank open tasks. Returns rows with {task, score, bucket, reasons}, highest first. */
export function rankTasks(tasks, today, {leads = [], owner = ''} = {}) {
  const stage = new Map(leads.map(l => [l.id, l.stage]));
  const who = owner.trim().toLowerCase();
  return tasks
    .filter(t => !t.done)
    .filter(t => !who || (who === '__unassigned' ? !t.owner : (t.owner || '').trim().toLowerCase() === who))
    .map(task => ({task, ...scoreTask(task, today, stage.get(task.lead_id))}))
    .sort((a, b) => b.score - a.score || (a.task.due_on || '9999').localeCompare(b.task.due_on || '9999') || a.task.title.localeCompare(b.task.title));
}

/** Notion-Home style summary used by the Focus screen. */
export function focusBoard(ranked, limit = 5) {
  const active = ranked.filter(r => !['Waiting', 'Snoozed'].includes(r.bucket));
  const group = name => ranked.filter(r => r.bucket === name);
  return {
    focus: active.slice(0, limit),
    overdue: group('Overdue'), today: group('Today'), week: group('This week'),
    later: [...group('Later'), ...group('No date')], waiting: group('Waiting'), snoozed: group('Snoozed'),
  };
}
