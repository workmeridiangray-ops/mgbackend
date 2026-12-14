// Block document model shared by the editor and tests. No DOM access here.

export const uid = () => (globalThis.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2)));

// Notion text and highlight colours (light theme).
export const TEXT_COLORS = {
  gray: '#787774', brown: '#9F6B53', orange: '#D9730D', yellow: '#CB912F', green: '#448361',
  blue: '#337EA9', purple: '#9065B0', pink: '#C14C8A', red: '#D44C47',
};
export const HIGHLIGHTS = {
  gray: '#F1F1EF', brown: '#F4EEEE', orange: '#FBECDD', yellow: '#FBF3DB', green: '#EDF3EC',
  blue: '#E7F3F8', purple: '#F6F3F9', pink: '#FAF1F5', red: '#FDEBEC',
};

export const TEXT_TYPES = new Set(['p', 'h1', 'h2', 'h3', 'todo', 'bullet', 'number', 'toggle', 'quote', 'callout', 'code']);
export const LIST_TYPES = new Set(['todo', 'bullet', 'number', 'toggle']);
export const CONTINUE_TYPES = new Set(['todo', 'bullet', 'number', 'toggle']);

// Slash-menu catalogue. `keys` are extra search words.
export const BLOCK_MENU = [
  ['p', 'Text', 'Plain paragraph', 'Aa', 'paragraph plain'],
  ['h1', 'Heading 1', 'Big section heading', 'H1', 'title'],
  ['h2', 'Heading 2', 'Medium section heading', 'H2', 'subtitle'],
  ['h3', 'Heading 3', 'Small section heading', 'H3', ''],
  ['todo', 'To-do list', 'Track tasks with a checkbox', '☐', 'checkbox task check'],
  ['bullet', 'Bulleted list', 'Simple bulleted list', '•', 'unordered ul'],
  ['number', 'Numbered list', 'List with numbering', '1.', 'ordered ol'],
  ['toggle', 'Toggle list', 'Hide content inside', '▸', 'collapse expand'],
  ['quote', 'Quote', 'Capture a quote', '❝', 'blockquote'],
  ['callout', 'Callout', 'Make writing stand out', '💡', 'note info'],
  ['divider', 'Divider', 'Visually divide blocks', '—', 'hr line separator'],
  ['code', 'Code', 'Capture a code snippet', '</>', 'snippet pre'],
  ['image', 'Image', 'Embed an image from a link', '🖼', 'picture photo'],
  ['page', 'Page', 'Embed a sub-page', '📄', 'subpage new'],
  ['database', 'Database', 'Inline table, board or calendar', '▦', 'table grid board calendar'],
  ['record', 'Link to CRM record', 'Lead, account, project or task', '↗', 'mention link crm lead'],
];

export function blockFromMenu(type) {
  const b = {id: uid(), type, html: '', indent: 0};
  if (type === 'todo') b.checked = false;
  if (type === 'toggle') b.open = true;
  if (type === 'callout') b.icon = 'ℹ';
  if (type === 'code') b.text = '';
  return b;
}

/** Markdown shortcut at the start of a paragraph. Returns {type, strip} or null. */
export function shortcutFor(text) {
  const rules = [
    [/^###\s/, 'h3'], [/^##\s/, 'h2'], [/^#\s/, 'h1'],
    [/^\[[ x]?\]\s/i, 'todo'], [/^[-*+]\s/, 'bullet'], [/^1[.)]\s/, 'number'],
    [/^>\s/, 'toggle'], [/^["“]\s/, 'quote'], [/^```$/, 'code'], [/^---$/, 'divider'],
  ];
  for (const [re, type] of rules) {
    const m = re.exec(text);
    if (m) return {type, strip: m[0].length, checked: type === 'todo' && /x/i.test(m[0])};
  }
  return null;
}

/** Find the slash command being typed just before the caret, e.g. "Hello /hea" → {query:'hea', start:6}. */
export function slashQuery(textBeforeCaret) {
  const m = /(^|\s)\/([^\s/]{0,24})$/.exec(textBeforeCaret);
  if (!m) return null;
  return {query: m[2], start: textBeforeCaret.length - m[2].length - 1};
}

export function filterMenu(query) {
  const q = (query || '').toLowerCase();
  if (!q) return BLOCK_MENU;
  return BLOCK_MENU.filter(([type, label, , , keys]) => (label + ' ' + type + ' ' + keys).toLowerCase().includes(q))
    .sort((a, b) => Number(!a[1].toLowerCase().startsWith(q)) - Number(!b[1].toLowerCase().startsWith(q)));
}

/** Numbering for numbered lists: consecutive "number" blocks at the same indent. */
export function listNumbers(blocks) {
  const out = new Map();
  const counters = [];
  for (const b of blocks) {
    const ind = b.indent || 0;
    counters.length = Math.min(counters.length, ind + 1);
    if (b.type === 'number') {
      counters[ind] = (counters[ind] || 0) + 1;
      out.set(b.id, counters[ind]);
    } else {
      counters[ind] = 0;
    }
  }
  return out;
}

/** Ids hidden because an ancestor toggle is closed. Children are following blocks with deeper indent. */
export function hiddenByToggles(blocks) {
  const hidden = new Set();
  let closedAt = -1;
  for (const b of blocks) {
    const ind = b.indent || 0;
    if (closedAt >= 0 && ind > closedAt) { hidden.add(b.id); continue; }
    closedAt = -1;
    if (b.type === 'toggle' && b.open === false) closedAt = ind;
  }
  return hidden;
}

/** Index range [start, end) of a block plus its children (deeper-indented followers). */
export function subtree(blocks, index) {
  const ind = blocks[index].indent || 0;
  let end = index + 1;
  while (end < blocks.length && (blocks[end].indent || 0) > ind) end++;
  return [index, end];
}

/** Move block at `from` (with its children) so it lands before index `to` (index in the original array). */
export function moveBlock(blocks, from, to) {
  const [s, e] = subtree(blocks, from);
  if (to >= s && to <= e) return blocks.slice();
  const chunk = blocks.slice(s, e);
  const rest = blocks.slice(0, s).concat(blocks.slice(e));
  const at = to > s ? to - chunk.length : to;
  const delta = (rest[at - 1] ? Math.min(rest[at - 1].indent || 0, chunk[0].indent || 0) : 0) - (chunk[0].indent || 0);
  const moved = chunk.map(b => ({...b, indent: Math.max(0, (b.indent || 0) + delta)}));
  return rest.slice(0, at).concat(moved, rest.slice(at));
}

export function canIndent(blocks, index) {
  if (index === 0) return false;
  return (blocks[index].indent || 0) <= (blocks[index - 1].indent || 0) && (blocks[index].indent || 0) < 6;
}

// Plain text from limited inline HTML (b, i, u, s, code, a, span, br).
export function htmlToText(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}
export const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

/** Plain-text version of a page, saved to crm_pages.body for search and the API. */
export function blocksToText(blocks) {
  const nums = listNumbers(blocks);
  return blocks.map(b => {
    const pad = '  '.repeat(b.indent || 0);
    const t = b.type === 'code' ? (b.text || '') : htmlToText(b.html);
    switch (b.type) {
      case 'h1': case 'h2': case 'h3': return t;
      case 'todo': return pad + (b.checked ? '[x] ' : '[ ] ') + t;
      case 'bullet': case 'toggle': return pad + '- ' + t;
      case 'number': return pad + nums.get(b.id) + '. ' + t;
      case 'divider': return '---';
      case 'image': return b.url ? '[image] ' + b.url : '';
      case 'page': return '';
      case 'database': return '';
      case 'record': return b.label ? '→ ' + b.label : '';
      default: return pad + t;
    }
  }).filter((line, i, all) => line !== '' || (i > 0 && all[i - 1] !== '')).join('\n').trim();
}

/** Markdown export. */
export function blocksToMarkdown(blocks, title = '') {
  const nums = listNumbers(blocks);
  const inline = html => String(html || '')
    .replace(/<br\s*\/?>/gi, '  \n')
    .replace(/<b>(.*?)<\/b>/gi, '**$1**').replace(/<i>(.*?)<\/i>/gi, '*$1*').replace(/<s>(.*?)<\/s>/gi, '~~$1~~')
    .replace(/<code>(.*?)<\/code>/gi, '`$1`').replace(/<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gi, '[$2]($1)');
  const lines = title ? ['# ' + title, ''] : [];
  for (const b of blocks) {
    const pad = '  '.repeat(b.indent || 0);
    const t = htmlToText(inline(b.html));
    const line = {
      h1: '# ' + t, h2: '## ' + t, h3: '### ' + t, todo: pad + (b.checked ? '- [x] ' : '- [ ] ') + t,
      bullet: pad + '- ' + t, toggle: pad + '- ' + t, number: pad + nums.get(b.id) + '. ' + t,
      quote: '> ' + t, callout: '> ' + (b.icon || '💡') + ' ' + t, divider: '---',
      code: '```\n' + (b.text || '') + '\n```', image: b.url ? '![' + t + '](' + b.url + ')' : '',
      record: b.label ? '→ ' + b.label : '', page: b.label ? '📄 ' + b.label : '', database: '',
    }[b.type] ?? pad + t;
    lines.push(line);
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

/** Turn old plain-text page bodies (and API meeting minutes) into blocks. */
export function textToBlocks(text) {
  const blocks = [];
  let code = null;
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    if (code) {
      if (raw.trim() === '```') { blocks.push(code); code = null; } else code.text += (code.text ? '\n' : '') + raw;
      continue;
    }
    if (raw.trim() === '```') { code = {...blockFromMenu('code')}; continue; }
    const indent = Math.min(6, Math.floor((raw.match(/^ */)[0].length) / 2));
    const line = raw.trim();
    if (!line) { if (blocks.length && blocks[blocks.length - 1].html !== '') blocks.push({id: uid(), type: 'p', html: '', indent: 0}); continue; }
    const num = /^(\d+)[.)]\s+(.*)$/.exec(line);
    const sc = shortcutFor(line);
    if (num) blocks.push({id: uid(), type: 'number', html: escapeHtml(num[2]), indent});
    else if (sc && sc.type === 'divider') blocks.push({id: uid(), type: 'divider', indent: 0});
    else if (/^- \[[ x]\]\s/i.test(line)) blocks.push({id: uid(), type: 'todo', checked: /x/i.test(line[3]), html: escapeHtml(line.slice(6)), indent});
    else if (sc && sc.type !== 'code' && sc.type !== 'toggle') blocks.push({id: uid(), type: sc.type, checked: sc.checked || undefined, html: escapeHtml(line.slice(sc.strip)), indent});
    else blocks.push({id: uid(), type: 'p', html: escapeHtml(line), indent});
  }
  if (code) blocks.push(code);
  while (blocks.length && blocks[blocks.length - 1].type === 'p' && !blocks[blocks.length - 1].html) blocks.pop();
  return blocks.length ? blocks : [{id: uid(), type: 'p', html: '', indent: 0}];
}

/** Defensive normalisation of stored blocks before rendering. */
const SAFE_URL = /^(https:\/\/|data:image\/(png|jpe?g|gif|webp);base64,)/i;
export function normalizeBlocks(list) {
  const known = new Set(BLOCK_MENU.map(m => m[0]));
  const out = [];
  for (const b of Array.isArray(list) ? list : []) {
    if (!b || typeof b !== 'object' || !known.has(b.type)) continue;
    const n = {id: typeof b.id === 'string' && b.id ? b.id.slice(0, 64) : uid(), type: b.type,
      indent: Math.max(0, Math.min(6, Number(b.indent) || 0))};
    if (TEXT_TYPES.has(b.type) && b.type !== 'code') n.html = typeof b.html === 'string' ? b.html.slice(0, 20000) : '';
    if (b.type === 'code') n.text = typeof b.text === 'string' ? b.text.slice(0, 50000) : htmlToText(b.html);
    if (b.type === 'todo') n.checked = Boolean(b.checked);
    if (b.type === 'toggle') n.open = b.open !== false;
    if (b.type === 'callout') n.icon = typeof b.icon === 'string' ? b.icon.slice(0, 8) : 'ℹ';
    if (b.type === 'image') { n.url = typeof b.url === 'string' && SAFE_URL.test(b.url) ? b.url : ''; n.html = typeof b.html === 'string' ? b.html.slice(0, 2000) : ''; }
    if (b.type === 'page' || b.type === 'database') n.page_id = typeof b.page_id === 'string' ? b.page_id : '';
    if (b.type === 'database') n.view_id = typeof b.view_id === 'string' ? b.view_id : '';
    if (b.type === 'record') { n.table = String(b.table || ''); n.ref = String(b.ref || ''); n.label = String(b.label || '').slice(0, 200); }
    if (typeof b.color === 'string' && (b.color in TEXT_COLORS || b.color.replace('bg-', '') in HIGHLIGHTS)) n.color = b.color;
    out.push(n);
  }
  return out;
}
export const isSafeImageUrl = url => SAFE_URL.test(String(url || ''));
