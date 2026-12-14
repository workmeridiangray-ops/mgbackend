// Workspace: AppFlowy/Notion-style pages, block editor and databases inside Business Hub.
// Pages are crm_pages rows (kind 'page' | 'database'); database rows are crm_db_rows.
import {uid, TEXT_COLORS, HIGHLIGHTS, TEXT_TYPES, CONTINUE_TYPES, BLOCK_MENU, blockFromMenu, shortcutFor, slashQuery,
  filterMenu, listNumbers, hiddenByToggles, subtree, moveBlock, canIndent, blocksToText, blocksToMarkdown, textToBlocks,
  normalizeBlocks, isSafeImageUrl, escapeHtml} from './blocks.mjs';
import {OPTION_COLORS, COLOR_NAMES, PROP_TYPES, RELATION_TARGETS, VIEW_TYPES, typeLabel, typeIcon, hasOptions, newProp, opt,
  nextColor, newDatabase, valueOf, displayValue, coerce, filterOps, needsValue, viewRows, boardGroups, groupable, monthGrid,
  shiftMonth, calculate, toCsv, normalizeDb} from './dbview.mjs';

// ── tiny DOM helper ────────────────────────────────────────────────────────
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
const btn = (text, onclick, cls, title) => h('button', {type: 'button', class: cls, onclick, title, 'aria-label': title}, text);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
function relTime(iso) {
  if (!iso) return '';
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(s)) return '';
  if (s < 50) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  return new Intl.DateTimeFormat('en-IN', {day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata'}).format(new Date(iso));
}

export const COVERS = {
  navy: 'linear-gradient(120deg,#122552 0%,#224bd1 100%)', blue: 'linear-gradient(120deg,#224bd1 0%,#6f8fe8 60%,#dbe5fb 100%)',
  slate: 'linear-gradient(120deg,#1d2b45 0%,#52617a 100%)', mist: 'linear-gradient(120deg,#dbe5fb 0%,#f7f9fc 100%)',
  steel: 'linear-gradient(120deg,#3a4a66 0%,#8a97ad 100%)', ink: 'linear-gradient(120deg,#0e1b3a 0%,#29437d 100%)',
  cloud: '#f3f6fb', ice: '#edf2fc', paper: '#f7f9fc', sand: '#f4f1ec', sage: '#e3f5ee', stone: '#e1e7f0',
};
const ICONS = ['📄','📝','📌','📋','✅','📅','📊','📈','💡','🎯','🚀','⭐','🔥','🧭','🗂️','📁','📦','🖨️','🎨','🖌️','📚','📖','✏️','🧾',
  '💰','💳','🤝','👥','📞','✉️','💬','🛠️','⚙️','🔒','🌐','🏷️','🧪','🏗️','🏭','☕','🍫','👗','🐾','🌱','🏁','📣','🗓️','🧩'];
const CALLOUT_ICONS = ['ℹ', '!', '✓', '→', '★', '§', '?', '◆'];

// ── inline HTML sanitiser (only b i u s code a span[data-c|data-h] br) ─────
const rgb = hex => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16 & 255}, ${n >> 8 & 255}, ${n & 255})`; };
const TEXT_BY_RGB = Object.fromEntries(Object.entries(TEXT_COLORS).map(([k, v]) => [rgb(v), k]));
const HL_BY_RGB = Object.fromEntries(Object.entries(HIGHLIGHTS).map(([k, v]) => [rgb(v), k]));
const TEXT_BY_HEX = Object.fromEntries(Object.entries(TEXT_COLORS).map(([k, v]) => [v.toLowerCase(), k]));
export function sanitize(html) {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + String(html || ''), 'text/html');
  const out = document.createElement('div');
  (function walk(src, dst) {
    for (const n of [...src.childNodes]) {
      if (n.nodeType === 3) { dst.append(n.textContent); continue; }
      if (n.nodeType !== 1) continue;
      let tag = n.tagName.toLowerCase();
      tag = {strong: 'b', em: 'i', strike: 's', del: 's'}[tag] || tag;
      if (tag === 'br') { dst.append(document.createElement('br')); continue; }
      if (['div', 'p', 'li', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'pre', 'tr'].includes(tag)) {
        if (dst.childNodes.length) dst.append(document.createElement('br'));
        walk(n, dst); continue;
      }
      if (['b', 'i', 'u', 's', 'code'].includes(tag)) { const e = document.createElement(tag); walk(n, e); if (e.childNodes.length) dst.append(e); continue; }
      if (tag === 'a') {
        const href = n.getAttribute('href') || '';
        if (/^(https?:|mailto:)/i.test(href)) { const e = document.createElement('a'); e.setAttribute('href', href); walk(n, e); dst.append(e); }
        else walk(n, dst);
        continue;
      }
      if (tag === 'span' || tag === 'font' || tag === 'mark') {
        let c = n.getAttribute('data-c'), hl = n.getAttribute('data-h');
        const st = n.style;
        if (!c && st && st.color) c = TEXT_BY_RGB[st.color];
        if (!c && n.getAttribute('color')) c = TEXT_BY_HEX[n.getAttribute('color').toLowerCase()];
        if (!hl && st && st.backgroundColor) hl = HL_BY_RGB[st.backgroundColor];
        if (!(c in TEXT_COLORS)) c = null;
        if (!(hl in HIGHLIGHTS)) hl = null;
        if (c || hl) { const e = document.createElement('span'); if (c) e.dataset.c = c; if (hl) e.dataset.h = hl; walk(n, e); dst.append(e); }
        else walk(n, dst);
        continue;
      }
      walk(n, dst);
    }
  })(doc.body, out);
  return out.innerHTML.replace(/(<br>)+$/, '');
}
function setInline(el, html) {
  el.innerHTML = sanitize(html);
  for (const a of el.querySelectorAll('a')) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
}

// ── caret helpers ──────────────────────────────────────────────────────────
function caretOffset(el) {
  const sel = getSelection();
  if (!sel.rangeCount) return null;
  const r = sel.getRangeAt(0);
  if (!el.contains(r.endContainer)) return null;
  const pre = r.cloneRange(); pre.selectNodeContents(el); pre.setEnd(r.endContainer, r.endOffset);
  return pre.toString().length;
}
function setCaret(el, offset) {
  el.focus();
  const len = el.textContent.length;
  let want = offset === 'end' || offset == null || offset > len ? len : Math.max(0, offset);
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node, range = document.createRange();
  while ((node = walker.nextNode())) {
    if (want <= node.textContent.length) { range.setStart(node, want); range.collapse(true); applyRange(range); return; }
    want -= node.textContent.length;
  }
  range.selectNodeContents(el); range.collapse(false); applyRange(range);
}
function applyRange(r) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
function selectRangeIn(el, start, end) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const r = document.createRange(); let node, pos = 0, setS = false;
  while ((node = walker.nextNode())) {
    const len = node.textContent.length;
    if (!setS && start <= pos + len) { r.setStart(node, start - pos); setS = true; }
    if (setS && end <= pos + len) { r.setEnd(node, end - pos); return r; }
    pos += len;
  }
  return null;
}
function splitAtCaret(el) {
  const sel = getSelection();
  if (!sel.rangeCount) return ['', ''];
  const r = sel.getRangeAt(0);
  if (!r.collapsed) r.deleteContents();
  const tail = document.createRange();
  tail.setStart(r.startContainer, r.startOffset);
  tail.setEnd(el, el.childNodes.length);
  const box = document.createElement('div'); box.append(tail.extractContents());
  return [sanitize(el.innerHTML), sanitize(box.innerHTML)];
}
function onEdgeLine(el, top) {
  const sel = getSelection();
  if (!sel.rangeCount) return true;
  const r = sel.getRangeAt(0).cloneRange(); r.collapse(true);
  const rect = r.getClientRects()[0];
  const box = el.getBoundingClientRect();
  if (!rect) return true;
  const lh = parseFloat(getComputedStyle(el).lineHeight) || 24;
  return top ? rect.top - box.top < lh * 0.9 : box.bottom - rect.bottom < lh * 0.9;
}

// ── popover (one at a time) ────────────────────────────────────────────────
let openPop = null;
function closePop() { if (openPop) { const p = openPop; openPop = null; p.el.remove(); p.onClose?.(); } }
function popover(anchor, content, {onClose, width, align = 'left', at} = {}) {
  closePop();
  const el = h('div', {class: 'ws-pop', role: 'dialog'}, content);
  if (width) el.style.width = width + 'px';
  document.body.append(el);
  const r = at || anchor.getBoundingClientRect();
  const w = el.offsetWidth, hgt = el.offsetHeight;
  let left = align === 'right' ? r.right - w : r.left;
  left = Math.max(8, Math.min(left, innerWidth - w - 8));
  let top = r.bottom + 6;
  if (top + hgt > innerHeight - 8) top = Math.max(8, r.top - hgt - 6);
  el.style.left = left + 'px'; el.style.top = top + 'px';
  openPop = {el, onClose, anchor};
  setTimeout(() => el.querySelector('input,select,button')?.focus({preventScroll: true}), 0);
  return el;
}
document.addEventListener('mousedown', e => {
  if (openPop && !openPop.el.contains(e.target) && !openPop.anchor?.contains?.(e.target)) closePop();
}, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && openPop) { closePop(); e.stopPropagation(); } }, true);

function menuList(items) {
  const box = h('div', {class: 'ws-menu'});
  for (const it of items) {
    if (it === '-') { box.append(h('hr')); continue; }
    if (it.heading) { box.append(h('div', {class: 'ws-menu-h', text: it.heading})); continue; }
    box.append(h('button', {type: 'button', class: 'ws-menu-i' + (it.danger ? ' danger' : '') + (it.on ? ' on' : ''), onclick: () => { if (!it.keep) closePop(); it.run(); }},
      h('span', {class: 'mi', text: it.icon || ''}), h('span', {class: 'ml', text: it.label}), it.hint ? h('kbd', {text: it.hint}) : null));
  }
  return box;
}

// ── modal ──────────────────────────────────────────────────────────────────
function modal(title, body, {wide} = {}) {
  const shade = h('div', {class: 'ws-shade'});
  const box = h('div', {class: 'ws-modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-label': title});
  const close = () => { shade.remove(); document.removeEventListener('keydown', esc, true); };
  const esc = e => { if (e.key === 'Escape' && !openPop) { e.preventDefault(); close(); } };
  box.append(h('div', {class: 'ws-modal-h'}, h('h2', {text: title}), btn('×', close, 'ws-x', 'Close')), body);
  shade.append(box); shade.addEventListener('mousedown', e => { if (e.target === shade) close(); });
  document.body.append(shade); document.addEventListener('keydown', esc, true);
  setTimeout(() => box.querySelector('input')?.focus(), 0);
  return {close, box};
}

// ══ Block editor ═══════════════════════════════════════════════════════════
class Editor {
  constructor(host, {blocks, onChange, ws, ownerId, compact}) {
    this.host = host; this.ws = ws; this.ownerId = ownerId; this.onChange = onChange;
    this.blocks = normalizeBlocks(blocks); if (!this.blocks.length) this.blocks = [{id: uid(), type: 'p', html: '', indent: 0}];
    this.slash = null;
    host.classList.add('ws-ed'); if (compact) host.classList.add('compact');
    host.addEventListener('keydown', e => this.keydown(e));
    host.addEventListener('input', e => this.input(e));
    host.addEventListener('paste', e => this.paste(e));
    host.addEventListener('dragover', e => this.dragover(e));
    host.addEventListener('drop', e => this.drop(e));
    host.addEventListener('dragleave', e => { if (!host.contains(e.relatedTarget)) this.dropLine?.remove(); });
    this.render();
  }
  idx(id) { return this.blocks.findIndex(b => b.id === id); }
  blockOf(node) { const el = node?.closest?.('.blk'); return el && this.host.contains(el) ? this.blocks[this.idx(el.dataset.id)] : null; }
  edOf(id) { return this.host.querySelector(`.blk[data-id="${CSS.escape(id)}"] > .blk-body .ed`); }
  changed() { this.onChange(this.blocks); }
  render() {
    const nums = listNumbers(this.blocks), hidden = hiddenByToggles(this.blocks);
    const frag = document.createDocumentFragment();
    this.blocks.forEach((b, i) => {
      const el = this.renderBlock(b, nums.get(b.id));
      if (hidden.has(b.id)) el.hidden = true;
      if (b.type === 'toggle' && b.open !== false) {
        const next = this.blocks[i + 1];
        if (!next || (next.indent || 0) <= (b.indent || 0)) el.querySelector('.blk-body').append(
          h('button', {type: 'button', class: 'blk-empty-toggle', onclick: () => { this.insertAt(i + 1, {id: uid(), type: 'p', html: '', indent: (b.indent || 0) + 1}, true); }}, 'Empty toggle. Click to add a block inside.'));
      }
      frag.append(el);
    });
    this.host.replaceChildren(frag);
  }
  renderBlock(b, num) {
    const el = h('div', {class: 'blk t-' + b.type + (b.color ? ' col-' + b.color : ''), dataset: {id: b.id}, style: `--ind:${b.indent || 0}`});
    const handle = h('button', {type: 'button', class: 'blk-drag', draggable: 'true', title: 'Drag to move · click for options', 'aria-label': 'Block options'}, '⋮⋮');
    handle.addEventListener('click', () => this.blockMenu(b, handle));
    handle.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-blk', b.id); e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging'); });
    handle.addEventListener('dragend', () => { el.classList.remove('dragging'); this.dropLine?.remove(); });
    const add = btn('+', () => { const i = this.idx(b.id) + 1; this.insertAt(i, {id: uid(), type: 'p', html: '/', indent: b.indent || 0}, true); this.openSlash(this.blocks[i]); }, 'blk-add', 'Add a block below');
    const body = h('div', {class: 'blk-body'});
    el.append(h('div', {class: 'blk-gutter'}, add, handle), body);
    const ed = (ph, cls = '') => {
      const e = h('div', {class: 'ed ' + cls, contenteditable: 'true', spellcheck: 'true', 'data-ph': ph, role: 'textbox', 'aria-multiline': 'true'});
      setInline(e, b.html); return e;
    };
    switch (b.type) {
      case 'p': body.append(ed("Type '/' for commands")); break;
      case 'h1': body.append(ed('Heading 1')); break;
      case 'h2': body.append(ed('Heading 2')); break;
      case 'h3': body.append(ed('Heading 3')); break;
      case 'todo': {
        const box = h('input', {type: 'checkbox', class: 'blk-check', 'aria-label': 'Done'}); box.checked = !!b.checked;
        box.addEventListener('change', () => { b.checked = box.checked; el.classList.toggle('done', b.checked); this.changed(); });
        el.classList.toggle('done', !!b.checked);
        body.append(box, ed('To-do')); break;
      }
      case 'bullet': body.append(h('span', {class: 'blk-mark', text: ['•', '◦', '▪'][(b.indent || 0) % 3]}), ed('List')); break;
      case 'number': body.append(h('span', {class: 'blk-mark num', text: (num || 1) + '.'}), ed('List')); break;
      case 'toggle': {
        const t = btn(b.open === false ? '▸' : '▾', () => { b.open = b.open === false; this.render(); this.changed(); }, 'blk-tog', b.open === false ? 'Expand' : 'Collapse');
        body.append(t, ed('Toggle')); break;
      }
      case 'quote': body.append(ed('Quote')); break;
      case 'callout': {
        const ic = btn(b.icon || 'ℹ', () => popover(ic, h('div', {class: 'ws-emoji'}, CALLOUT_ICONS.map(x => btn(x, () => { b.icon = x; closePop(); this.render(); this.changed(); })))), 'blk-callout-ic', 'Change icon');
        body.append(ic, ed('Write something to highlight')); break;
      }
      case 'code': {
        const pre = h('pre', {class: 'ed code', contenteditable: 'true', spellcheck: 'false', 'data-ph': 'Code', role: 'textbox'}); pre.textContent = b.text || '';
        const copy = btn('Copy', async () => { try { await navigator.clipboard.writeText(b.text || ''); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select to copy'; } setTimeout(() => copy.textContent = 'Copy', 1400); }, 'blk-copy');
        body.append(pre, copy); break;
      }
      case 'divider': body.append(h('hr', {class: 'blk-hr'})); break;
      case 'image': {
        if (b.url && isSafeImageUrl(b.url)) {
          body.append(h('figure', {class: 'blk-img'}, h('img', {src: b.url, alt: '', loading: 'lazy'}), ed('Add a caption', 'cap')));
        } else {
          const inp = h('input', {type: 'url', placeholder: 'Paste an image link (https://…)', 'aria-label': 'Image link'});
          const go = () => { if (isSafeImageUrl(inp.value.trim())) { b.url = inp.value.trim(); this.render(); this.changed(); } else inp.setCustomValidity('Use an https:// image link'), inp.reportValidity(); };
          inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
          body.append(h('div', {class: 'blk-imgin'}, h('span', {text: '🖼'}), inp, btn('Embed image', go, 'ws-btn')));
        }
        break;
      }
      case 'page': {
        const p = this.ws.page(b.page_id);
        body.append(h('button', {type: 'button', class: 'blk-pagelink' + (!p || p.deleted_at ? ' gone' : ''), onclick: () => p && this.ws.openPage(p.id)},
          p?.icon ? h('span', {class: 'pi', text: p.icon}) : h('span', {class: 'pi'}, h('i', {class: 'docic' + (p?.kind === 'database' ? ' db' : '')})), h('span', {class: 'pt', text: p ? (p.title || 'Untitled') + (p.deleted_at ? ' · in Trash' : '') : 'Page not found'})));
        break;
      }
      case 'database': {
        const p = this.ws.page(b.page_id);
        const host = h('div', {class: 'blk-db'});
        body.append(host);
        if (p && !p.deleted_at && p.kind === 'database') this.ws.renderDatabase(host, p, {inline: true, blockId: b.id});
        else host.append(h('p', {class: 'ws-muted', text: p ? 'This database is in Trash.' : 'Database not found.'}));
        break;
      }
      case 'record': {
        const r = this.ws.ctx.lookup(b.table, b.ref);
        body.append(h('button', {type: 'button', class: 'blk-record', onclick: () => r ? this.ws.ctx.openRecord(b.table, r) : null},
          h('span', {class: 'ri', text: '↗'}), h('span', {class: 'rk', text: RELATION_TARGETS[b.table] || b.table}),
          h('span', {class: 'rt', text: r ? (r.name || r.title) : (b.label || 'Record not found')})));
        break;
      }
    }
    return el;
  }
  focus(id, pos = 'end') {
    const b = this.blocks[this.idx(id)];
    const e = this.edOf(id);
    if (e) { setCaret(e, pos); return true; }
    return false;
  }
  focusNear(i, dir) {
    for (let j = i; j >= 0 && j < this.blocks.length; j += dir) {
      const el = this.host.querySelector(`.blk[data-id="${CSS.escape(this.blocks[j].id)}"]`);
      if (el && !el.hidden && this.focus(this.blocks[j].id, dir < 0 ? 'end' : 0)) return true;
    }
    return false;
  }
  insertAt(i, block, focus) {
    this.blocks.splice(i, 0, block); this.render(); this.changed();
    if (focus) this.focus(block.id, 'end');
  }
  readBlock(b) {
    const e = this.edOf(b.id); if (!e) return;
    if (b.type === 'code') b.text = e.textContent; else b.html = sanitize(e.innerHTML);
  }
  input(e) {
    const ed = e.target.closest('.ed'); if (!ed) return;
    const b = this.blockOf(ed); if (!b) return;
    this.readBlock(b);
    if (b.type !== 'code') {
      const text = ed.textContent, sc = shortcutFor(text), off = caretOffset(ed);
      if (sc && (b.type === 'p' || sc.type !== b.type) && (off === sc.strip || ((sc.type === 'code' || sc.type === 'divider') && off === text.length))) {
        const r = selectRangeIn(ed, 0, sc.strip); if (r) r.deleteContents();
        b.html = sanitize(ed.innerHTML);
        if (sc.type === 'divider') { b.type = 'divider'; delete b.html; const i = this.idx(b.id); this.blocks.splice(i + 1, 0, {id: uid(), type: 'p', html: '', indent: b.indent}); this.render(); this.focus(this.blocks[i + 1].id, 0); }
        else { Object.assign(b, blockFromMenu(sc.type), {id: b.id, indent: b.indent, html: b.html}); if (sc.checked) b.checked = true; if (b.type === 'code') { b.text = ''; delete b.html; } this.render(); this.focus(b.id, 0); }
        this.closeSlash(); this.changed(); return;
      }
    }
    if (b.type !== 'code') {
      const off = caretOffset(ed);
      const q = off == null ? null : slashQuery(ed.textContent.slice(0, off));
      if (q) this.openSlash(b, q); else this.closeSlash();
    }
    this.changed();
  }
  paste(e) {
    const ed = e.target.closest('.ed'); if (!ed) return;
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain') || '';
    const b = this.blockOf(ed);
    if (b.type === 'code' || !text.includes('\n')) { document.execCommand('insertText', false, text); return; }
    const parsed = textToBlocks(text);
    const i = this.idx(b.id);
    const empty = !ed.textContent.trim();
    if (empty) this.blocks.splice(i, 1, ...parsed); else this.blocks.splice(i + 1, 0, ...parsed);
    this.render(); this.changed(); this.focus(parsed[parsed.length - 1].id, 'end');
  }
  keydown(e) {
    const ed = e.target.closest('.ed'); if (!ed) return;
    const b = this.blockOf(ed); if (!b) return;
    const i = this.idx(b.id), mod = e.metaKey || e.ctrlKey;
    if (this.slash && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) {
      e.preventDefault();
      if (e.key === 'Escape') return this.closeSlash();
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { this.slash.sel = (this.slash.sel + (e.key === 'ArrowDown' ? 1 : -1) + this.slash.items.length) % this.slash.items.length; return this.drawSlash(); }
      const item = this.slash.items[this.slash.sel]; if (item) this.chooseSlash(item[0]);
      return;
    }
    if (e.isComposing) return;
    if (b.type === 'code') {
      if (e.key === 'Enter' && !mod) { e.preventDefault(); document.execCommand('insertText', false, '\n'); return; }
      if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '  '); return; }
      if (e.key === 'Escape' || (e.key === 'Enter' && mod)) { e.preventDefault(); this.exitTo(i); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey && !mod) {
      e.preventDefault();
      const text = ed.textContent;
      if (!text && b.type !== 'p' && TEXT_TYPES.has(b.type)) {
        if ((b.indent || 0) > 0 && CONTINUE_TYPES.has(b.type)) b.indent--; else Object.assign(b, {type: 'p'}), delete b.checked, delete b.open;
        this.render(); this.focus(b.id, 0); this.changed(); return;
      }
      const [before, after] = splitAtCaret(ed);
      b.html = before;
      let type = CONTINUE_TYPES.has(b.type) ? b.type : 'p', indent = b.indent || 0;
      if (b.type === 'toggle' && b.open !== false && !after) { type = 'p'; indent++; }
      const nb = {id: uid(), type, html: after, indent};
      if (type === 'todo') nb.checked = false;
      if (type === 'toggle') nb.open = true;
      const [, end] = b.type === 'toggle' && b.open === false ? subtree(this.blocks, i) : [i, i + 1];
      this.blocks.splice(end, 0, nb); this.render(); this.focus(nb.id, 0); this.changed(); return;
    }
    if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); document.execCommand('insertLineBreak'); return; }
    if (e.key === 'Enter' && mod && b.type === 'todo') { e.preventDefault(); b.checked = !b.checked; this.render(); this.focus(b.id, 'end'); this.changed(); return; }
    if (e.key === 'Enter' && mod && b.type === 'toggle') { e.preventDefault(); b.open = b.open === false; this.render(); this.focus(b.id, 'end'); this.changed(); return; }
    const sel = getSelection(), collapsed = sel.rangeCount && sel.getRangeAt(0).collapsed;
    if (e.key === 'Backspace' && collapsed && caretOffset(ed) === 0) {
      e.preventDefault();
      if (b.type !== 'p') { b.type = 'p'; delete b.checked; delete b.open; delete b.icon; if (b.text != null) { b.html = escapeHtml(b.text); delete b.text; } this.render(); this.focus(b.id, 0); this.changed(); return; }
      if ((b.indent || 0) > 0) { b.indent--; this.render(); this.focus(b.id, 0); this.changed(); return; }
      if (i === 0) return;
      const prev = this.blocks[i - 1];
      if (!TEXT_TYPES.has(prev.type) || prev.type === 'code') {
        if (!ed.textContent) { this.blocks.splice(i, 1); this.render(); this.focusNear(i - 1, -1); }
        else { this.blocks.splice(i - 1, 1); this.render(); this.focus(b.id, 0); }
        this.changed(); return;
      }
      const prevEd = this.edOf(prev.id);
      const at = prevEd ? prevEd.textContent.length : 0;
      prev.html = sanitize((prev.html || '') + (b.html || ''));
      this.blocks.splice(i, 1); this.render(); this.focus(prev.id, at); this.changed(); return;
    }
    if (e.key === 'Delete' && collapsed && caretOffset(ed) === ed.textContent.length && i < this.blocks.length - 1) {
      const next = this.blocks[i + 1];
      if (TEXT_TYPES.has(next.type) && next.type !== 'code') {
        e.preventDefault(); const at = ed.textContent.length;
        b.html = sanitize((b.html || '') + (next.html || '')); this.blocks.splice(i + 1, 1); this.render(); this.focus(b.id, at); this.changed();
      }
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const [s, end] = subtree(this.blocks, i);
      if (e.shiftKey) { if ((b.indent || 0) === 0) return; for (let j = s; j < end; j++) this.blocks[j].indent = Math.max(0, (this.blocks[j].indent || 0) - 1); }
      else { if (!canIndent(this.blocks, i)) return; for (let j = s; j < end; j++) this.blocks[j].indent = Math.min(6, (this.blocks[j].indent || 0) + 1); }
      const off = caretOffset(ed); this.render(); this.focus(b.id, off); this.changed(); return;
    }
    if (e.key === 'ArrowUp' && !e.shiftKey && !mod && onEdgeLine(ed, true)) { if (i > 0) { e.preventDefault(); this.focusNear(i - 1, -1); } else { e.preventDefault(); this.ws.focusTitle?.(); } return; }
    if (e.key === 'ArrowDown' && !e.shiftKey && !mod && onEdgeLine(ed, false)) { if (i < this.blocks.length - 1) { e.preventDefault(); this.focusNear(i + 1, 1); } return; }
    if (mod && e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); this.shift(b, e.key === 'ArrowUp' ? -1 : 1); return; }
    if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); this.duplicate(b); return; }
    if (mod && e.key.toLowerCase() === 'e') { e.preventDefault(); this.ws.inlineCode(); return; }
    if (mod && e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); document.execCommand('strikeThrough'); return; }
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); e.stopPropagation(); this.ws.showToolbar(true); return; }
  }
  exitTo(i) {
    if (i === this.blocks.length - 1) this.insertAt(i + 1, {id: uid(), type: 'p', html: '', indent: 0}, true);
    else this.focusNear(i + 1, 1);
  }
  shift(b, dir) {
    const i = this.idx(b.id), [s, e] = subtree(this.blocks, i);
    if (dir < 0) { if (s === 0) return; let t = s - 1; while (t > 0 && (this.blocks[t].indent || 0) > (b.indent || 0)) t--; this.blocks = moveBlock(this.blocks, s, t); }
    else { if (e >= this.blocks.length) return; const [, ne] = subtree(this.blocks, e); this.blocks = moveBlock(this.blocks, s, ne); }
    this.render(); this.focus(b.id, 'end'); this.changed();
  }
  duplicate(b) {
    const i = this.idx(b.id), [s, e] = subtree(this.blocks, i);
    const copy = this.blocks.slice(s, e).map(x => ({...structuredClone(x), id: uid()}));
    this.blocks.splice(e, 0, ...copy); this.render(); this.focus(copy[0].id, 'end'); this.changed();
  }
  remove(b) {
    const i = this.idx(b.id), [s, e] = subtree(this.blocks, i);
    this.blocks.splice(s, e - s);
    if (!this.blocks.length) this.blocks.push({id: uid(), type: 'p', html: '', indent: 0});
    this.render(); this.focusNear(Math.max(0, s - 1), s > 0 ? -1 : 1); this.changed();
  }
  convert(b, type) {
    const keep = b.type === 'code' ? escapeHtml(b.text || '') : b.html || '';
    const fresh = blockFromMenu(type);
    for (const k of ['checked', 'open', 'icon', 'text']) delete b[k];
    Object.assign(b, {...fresh, id: b.id, indent: b.indent, html: keep});
    if (type === 'code') { b.text = keep.replace(/<[^>]+>/g, ''); delete b.html; }
    this.render(); this.focus(b.id, 'end'); this.changed();
  }
  blockMenu(b, anchor) {
    const turn = BLOCK_MENU.filter(m => TEXT_TYPES.has(m[0])).map(([type, label, , icon]) => ({icon, label, on: b.type === type, run: () => this.convert(b, type)}));
    const colors = [{icon: 'A', label: 'Default colour', run: () => { delete b.color; this.render(); this.changed(); }},
      ...Object.keys(TEXT_COLORS).map(c => ({icon: '●', label: c[0].toUpperCase() + c.slice(1) + ' text', run: () => { b.color = c; this.render(); this.changed(); }})),
      ...Object.keys(HIGHLIGHTS).map(c => ({icon: '■', label: c[0].toUpperCase() + c.slice(1) + ' background', run: () => { b.color = 'bg-' + c; this.render(); this.changed(); }}))];
    const box = menuList([
      {icon: '⧉', label: 'Duplicate', hint: 'Ctrl D', run: () => this.duplicate(b)},
      {icon: '↑', label: 'Move up', hint: 'Ctrl ⇧ ↑', run: () => this.shift(b, -1)},
      {icon: '↓', label: 'Move down', hint: 'Ctrl ⇧ ↓', run: () => this.shift(b, 1)},
      {icon: '🗑', label: 'Delete', danger: true, run: () => this.remove(b)},
      '-', {heading: 'Turn into'}, ...turn, '-', {heading: 'Colour'}, ...colors,
    ]);
    box.querySelectorAll('.ws-menu-i').forEach((x, k) => { const lbl = x.textContent; const m = /(\w+) (text|background)$/.exec(lbl); if (m) x.querySelector('.mi').style.color = lbl.endsWith('text') ? TEXT_COLORS[m[1].toLowerCase()] : HIGHLIGHTS[m[1].toLowerCase()]; });
    popover(anchor, box, {width: 250});
  }
  // slash menu
  openSlash(b, q) {
    const ed = this.edOf(b.id); if (!ed) return;
    if (!q) { const off = caretOffset(ed) ?? ed.textContent.length; q = slashQuery(ed.textContent.slice(0, off)) || {query: '', start: 0}; }
    const items = filterMenu(q.query);
    if (!items.length) { this.closeSlash(); return; }
    this.slash = {block: b, ...q, items, sel: this.slash?.block === b ? Math.min(this.slash.sel, items.length - 1) : 0};
    this.drawSlash();
  }
  drawSlash() {
    const s = this.slash; if (!s) return;
    const ed = this.edOf(s.block.id); if (!ed) return this.closeSlash();
    const r = getSelection().rangeCount ? getSelection().getRangeAt(0).getBoundingClientRect() : ed.getBoundingClientRect();
    const at = r.height ? r : ed.getBoundingClientRect();
    const list = h('div', {class: 'ws-slash', role: 'listbox'}, h('div', {class: 'ws-menu-h', text: s.query ? 'Results' : 'Basic blocks'}),
      s.items.map(([type, label, desc, icon], k) => h('button', {type: 'button', class: 'ws-slash-i' + (k === s.sel ? ' on' : ''), role: 'option', 'aria-selected': String(k === s.sel),
        onmousedown: e => { e.preventDefault(); this.chooseSlash(type); }}, h('span', {class: 'si', text: icon}), h('span', {class: 'st'}, h('b', {text: label}), h('small', {text: desc})))));
    if (!this.slashEl || !document.body.contains(this.slashEl)) { this.slashEl = h('div', {class: 'ws-pop slashpop'}); document.body.append(this.slashEl); }
    this.slashEl.replaceChildren(list);
    const w = 300, hh = Math.min(380, this.slashEl.scrollHeight);
    let top = at.bottom + 6; if (top + hh > innerHeight - 8) top = Math.max(8, at.top - hh - 6);
    this.slashEl.style.left = Math.max(8, Math.min(at.left, innerWidth - w - 8)) + 'px'; this.slashEl.style.top = top + 'px';
    this.slashEl.querySelector('.on')?.scrollIntoView({block: 'nearest'});
  }
  closeSlash() { this.slash = null; this.slashEl?.remove(); this.slashEl = null; }
  async chooseSlash(type) {
    const s = this.slash; if (!s) return;
    this.closeSlash();
    const b = s.block, ed = this.edOf(b.id);
    if (ed) { const off = caretOffset(ed) ?? ed.textContent.length; const r = selectRangeIn(ed, s.start, off); if (r) r.deleteContents(); this.readBlock(b); }
    const empty = !(b.html || '').replace(/<br>/g, '').trim();
    const i = this.idx(b.id);
    const place = nb => { if (empty) this.blocks.splice(i, 1, {...nb, indent: b.indent || 0}); else this.blocks.splice(i + 1, 0, {...nb, indent: b.indent || 0}); };
    if (TEXT_TYPES.has(type)) {
      if (empty) { this.convert(b, type); return; }
      const nb = blockFromMenu(type); place(nb); this.render(); this.focus(nb.id, 0); this.changed(); return;
    }
    if (type === 'divider') { const nb = {id: uid(), type: 'divider'}; place(nb); const j = this.idx(nb.id); if (j === this.blocks.length - 1 || !TEXT_TYPES.has(this.blocks[j + 1].type)) this.blocks.splice(j + 1, 0, {id: uid(), type: 'p', html: '', indent: 0}); this.render(); this.focusNear(j + 1, 1); this.changed(); return; }
    if (type === 'image') { const nb = {id: uid(), type: 'image', url: '', html: ''}; place(nb); this.render(); this.host.querySelector(`.blk[data-id="${nb.id}"] input`)?.focus(); this.changed(); return; }
    if (type === 'page' || type === 'database') {
      const child = await this.ws.createPage(type === 'database' ? {kind: 'database', title: '', ...newDatabaseFields()} : {title: ''}, {parent: this.ownerId, linkInParent: false});
      if (!child) return;
      const nb = {id: uid(), type, page_id: child.id}; place(nb); this.render(); this.changed();
      if (type === 'page') this.ws.openPage(child.id);
      return;
    }
    if (type === 'record') {
      const anchor = this.host.querySelector(`.blk[data-id="${b.id}"]`) || this.host;
      this.ws.pickRecord(anchor, null, (table, row) => {
        const nb = {id: uid(), type: 'record', table, ref: row.id, label: row.name || row.title || ''};
        place(nb); this.render(); this.changed();
      });
    }
  }
  // drag and drop
  dragover(e) {
    if (!e.dataTransfer.types.includes('text/x-blk')) return;
    e.preventDefault();
    const el = e.target.closest?.('.blk'); if (!el || !this.host.contains(el)) return;
    const r = el.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
    this.dropAt = {id: el.dataset.id, after};
    if (!this.dropLine) this.dropLine = h('div', {class: 'blk-dropline'});
    const hr = this.host.getBoundingClientRect();
    this.dropLine.style.top = ((after ? r.bottom : r.top) - hr.top - 1) + 'px';
    this.host.append(this.dropLine);
  }
  drop(e) {
    const id = e.dataTransfer.getData('text/x-blk'); this.dropLine?.remove();
    if (!id || !this.dropAt) return; e.preventDefault();
    const from = this.idx(id), target = this.idx(this.dropAt.id); if (from < 0 || target < 0) return;
    let to = this.dropAt.after ? subtree(this.blocks, target)[1] : target;
    this.blocks = moveBlock(this.blocks, from, to); this.render(); this.changed();
  }
}
function newDatabaseFields() { const {db} = newDatabase('', 'tracker'); return {db}; }

// ══ Workspace ══════════════════════════════════════════════════════════════
export function createWorkspace(ctx) {
  const ws = {ctx};
  const D = () => ctx.getData();
  const pages = () => D().pages || (D().pages = []);
  const rowsAll = () => D().db_rows || (D().db_rows = []);
  ws.page = id => pages().find(p => p.id === id);
  const live = p => p && !p.deleted_at;
  const children = id => pages().filter(p => live(p) && (p.parent_id || null) === (id || null)).sort((a, b) => (a.position || 0) - (b.position || 0) || String(a.created_at).localeCompare(String(b.created_at)));
  const rowsOf = id => rowsAll().filter(r => r.db_id === id);
  const lookup = (t, id) => ctx.lookup(t, id);
  const DEMO_KEY = 'mg-demo-workspace-v1';
  let current = {pageId: null}, editor = null, titleEl = null;
  const expanded = new Set(store.get('mg-ws-open', []));
  const status = {text: ''};

  // ── persistence ──────────────────────────────────────────────────────
  const pending = new Map(); // key -> {kind, item, patch, timer, busy, again}
  function persistDemo() { if (ctx.isDemo) store.set(DEMO_KEY, {pages: pages().filter(p => p.ws), rows: rowsAll()}); }
  ws.loadDemo = () => {
    const saved = store.get(DEMO_KEY, null);
    if (!saved) return false;
    const keep = pages().filter(p => !p.ws);
    D().pages = [...keep, ...saved.pages.filter(p => !keep.some(k => k.id === p.id))];
    D().db_rows = saved.rows || [];
    return true;
  };
  ws.resetDemo = () => { try { localStorage.removeItem(DEMO_KEY); } catch {} location.reload(); };
  function setStatus(t) { status.text = t; const el = document.querySelector('.ws-status'); if (el) el.textContent = t; }
  function schedule(kind, item, patch, delay = 600) {
    const key = kind + ':' + item.id;
    Object.assign(item, patch);
    if (kind === 'page' && patch.blocks) item.body = blocksToText(item.blocks).slice(0, 100000);
    const p = pending.get(key) || {kind, item, patch: {}, changedProps: new Set()};
    Object.assign(p.patch, patch);
    if (kind === 'page' && patch.blocks) p.patch.body = item.body;
    if (patch.props) for (const k of Object.keys(patch._propKeys || patch.props)) p.changedProps.add(k);
    delete p.patch._propKeys; delete item._propKeys;
    pending.set(key, p);
    clearTimeout(p.timer);
    setStatus('Saving…');
    p.timer = setTimeout(() => flush(key), delay);
  }
  async function flush(key) {
    const p = pending.get(key); if (!p) return;
    if (p.busy) { p.again = true; return; }
    const patch = p.patch; p.patch = {}; const changedProps = p.changedProps; p.changedProps = new Set();
    if (!Object.keys(patch).length) { pending.delete(key); return; }
    p.busy = true;
    try {
      if (ctx.isDemo) {
        p.item.revision = (p.item.revision || 1) + 1; p.item.updated_at = new Date().toISOString(); persistDemo();
      } else {
        const table = p.kind === 'page' ? 'crm_pages' : 'crm_db_rows';
        const send = async (rev, body) => ctx.supa(`/rest/v1/${table}?id=eq.${encodeURIComponent(p.item.id)}&revision=eq.${rev}`, {method: 'PATCH', body: {...body, revision: rev + 1}});
        let res = await send(p.item.revision || 1, patch);
        if (!res?.length) {
          const [latest] = await ctx.supa(`/rest/v1/${table}?id=eq.${encodeURIComponent(p.item.id)}&select=*`);
          if (!latest) throw Error('This item no longer exists.');
          if (p.kind === 'row') {
            // Merge: keep others' cell edits, apply mine on top.
            const props = {...latest.props}; for (const k of changedProps) props[k] = p.item.props?.[k];
            const body = {...patch}; if (patch.props) body.props = props;
            res = await send(latest.revision, body);
            if (res?.length) Object.assign(p.item, res[0]);
          } else {
            conflict(p.item, latest, patch);
          }
        } else Object.assign(p.item, res[0]);
      }
      setStatus('Saved');
    } catch (e) { setStatus('Not saved'); ctx.message(e.message || 'Could not save. Check your connection.'); p.patch = {...patch, ...p.patch}; }
    finally {
      p.busy = false;
      if (p.again || Object.keys(p.patch).length) { p.again = false; p.timer = setTimeout(() => flush(key), 400); }
      else pending.delete(key);
    }
  }
  function conflict(page, latest, mine) {
    const bar = document.querySelector('.ws-conflict');
    if (bar) bar.remove();
    const el = h('div', {class: 'ws-conflict', role: 'alert'},
      h('span', {text: 'Someone else edited this page while you were typing.'}),
      btn('Load their version', () => { Object.assign(page, latest); el.remove(); ws.renderCurrent(); }, 'ws-btn'),
      btn('Keep mine', async () => { page.revision = latest.revision; el.remove(); schedule('page', page, mine, 0); }, 'ws-btn primary'));
    document.querySelector('.ws-page')?.prepend(el);
  }
  ws.flushAll = () => Promise.all([...pending.keys()].map(k => { clearTimeout(pending.get(k).timer); return flush(k); }));
  addEventListener('beforeunload', e => { if ([...pending.values()].some(p => Object.keys(p.patch).length || p.busy)) { e.preventDefault(); e.returnValue = ''; } });

  async function insert(kind, fields) {
    const now = new Date().toISOString();
    if (ctx.isDemo) {
      const row = {id: uid(), created_at: now, updated_at: now, revision: 1, ...fields};
      if (kind === 'page') { row.ws = true; pages().push(row); } else rowsAll().push(row);
      persistDemo(); return row;
    }
    const table = kind === 'page' ? 'crm_pages' : 'crm_db_rows';
    const [row] = await ctx.supa('/rest/v1/' + table, {method: 'POST', body: fields});
    (kind === 'page' ? pages() : rowsAll()).push(row);
    return row;
  }

  // ── pages ────────────────────────────────────────────────────────────
  ws.createPage = async (fields = {}, {parent = null, open = false, linkInParent = true} = {}) => {
    try {
      const sib = children(parent);
      const base = {title: '', kind: 'page', parent_id: parent, position: (sib.at(-1)?.position || 0) + 1, blocks: [{id: uid(), type: 'p', html: '', indent: 0}]};
      const data = {...base, ...fields};
      if (data.kind === 'database') { data.blocks = null; data.db = data.db || newDatabase().db; }
      if (fields.body && !fields.blocks) data.blocks = textToBlocks(fields.body);
      for (const k of ['id', 'created_at', 'updated_at', 'revision']) delete data[k];
      const page = await insert('page', data);
      if (parent && linkInParent) {
        const par = ws.page(parent);
        if (par?.kind === 'page') schedule('page', par, {blocks: [...normalizeBlocks(par.blocks || textToBlocks(par.body)), {id: uid(), type: page.kind === 'database' ? 'database' : 'page', page_id: page.id, indent: 0}]}, 200);
        expanded.add(parent); store.set('mg-ws-open', [...expanded]);
      }
      ws.renderTree();
      if (open) ws.openPage(page.id, {focusTitle: true});
      return page;
    } catch (e) { ctx.message(e.message || 'Could not create the page.'); return null; }
  };
  ws.openPage = (id, {focusTitle} = {}) => {
    const p = ws.page(id); if (!p) return;
    current = {pageId: id, focusTitle};
    const recent = store.get('mg-ws-recent', []).filter(x => x !== id); recent.unshift(id); store.set('mg-ws-recent', recent.slice(0, 12));
    let a = p.parent_id; while (a) { expanded.add(a); a = ws.page(a)?.parent_id; }
    ctx.showWorkspace();
  };
  ws.currentPage = () => current.pageId;
  ws.openHome = () => { current = {pageId: null}; ctx.showWorkspace(); };
  const ancestors = p => { const out = []; let a = p.parent_id, guard = 0; while (a && guard++ < 12) { const q = ws.page(a); if (!q) break; out.unshift(q); a = q.parent_id; } return out; };
  const title = p => p ? (p.title || (p.kind === 'database' ? 'Untitled database' : 'Untitled')) : 'Missing page';
  const icon = p => p?.icon || '';
  const iconEl = (p, cls) => p?.icon ? h('span', {class: cls, text: p.icon}) : h('span', {class: cls}, h('i', {class: 'docic' + (p?.kind === 'database' ? ' db' : ''), 'aria-hidden': 'true'}));
  ws.pageTitle = id => title(ws.page(id));

  ws.trash = async (p) => {
    const now = new Date().toISOString();
    const all = [p];
    for (let i = 0; i < all.length; i++) all.push(...pages().filter(c => c.parent_id === all[i].id && live(c)));
    for (const x of all) schedule('page', x, {deleted_at: now}, 0);
    ctx.message(`Moved “${title(p)}” to Trash.`);
    if (all.some(x => x.id === current.pageId)) { current = {pageId: null}; ctx.showWorkspace(); }
    ws.renderTree();
  };
  ws.restore = (p) => {
    const stamp = p.deleted_at; const all = [p];
    for (let i = 0; i < all.length; i++) all.push(...pages().filter(c => c.parent_id === all[i].id && c.deleted_at === stamp));
    if (p.parent_id && !live(ws.page(p.parent_id))) schedule('page', p, {parent_id: null}, 0);
    for (const x of all) schedule('page', x, {deleted_at: null}, 0);
    ws.renderTree();
  };
  ws.duplicate = async (p, parent = p.parent_id, depth = 0) => {
    const copy = await ws.createPage({title: depth ? p.title : (p.title || 'Untitled') + ' (copy)', kind: p.kind, icon: p.icon, cover: p.cover,
      blocks: p.blocks ? normalizeBlocks(p.blocks).map(b => ({...b, id: uid()})) : null, db: p.db ? structuredClone(p.db) : null,
      body: p.blocks ? undefined : p.body, full_width: p.full_width, company_id: p.company_id}, {parent, linkInParent: false});
    if (!copy) return null;
    if (p.kind === 'database') for (const r of rowsOf(p.id).filter(live)) await insert('row', {db_id: copy.id, title: r.title, props: structuredClone(r.props || {}), blocks: r.blocks, position: r.position});
    if (depth < 4) for (const c of children(p.id)) await ws.duplicate(c, copy.id, depth + 1);
    if (!depth) { ws.renderTree(); ws.openPage(copy.id); }
    return copy;
  };
  ws.moveTo = (p, parentId) => {
    let a = parentId; while (a) { if (a === p.id) return ctx.message('A page cannot move inside itself.'); a = ws.page(a)?.parent_id; }
    schedule('page', p, {parent_id: parentId || null, position: (children(parentId).at(-1)?.position || 0) + 1}, 0);
    if (parentId) { expanded.add(parentId); store.set('mg-ws-open', [...expanded]); }
    ws.renderTree(); if (current.pageId === p.id) ws.renderCurrent();
  };
  function pagePicker(anchor, onPick, {exclude} = {}) {
    const inp = h('input', {type: 'search', placeholder: 'Move to…', 'aria-label': 'Find a page'});
    const list = h('div', {class: 'ws-menu'});
    const draw = () => {
      const q = inp.value.trim().toLowerCase();
      const items = [{id: null, label: 'Top level', icon: '⌂'}, ...pages().filter(p => live(p) && p.kind === 'page' && p.id !== exclude && title(p).toLowerCase().includes(q)).slice(0, 30).map(p => ({id: p.id, label: ancestors(p).map(title).concat(title(p)).join(' / '), icon: icon(p) || '▢'}))];
      list.replaceChildren(...items.map(it => h('button', {type: 'button', class: 'ws-menu-i', onclick: () => { closePop(); onPick(it.id); }}, h('span', {class: 'mi', text: it.icon}), h('span', {class: 'ml', text: it.label}))));
    };
    inp.addEventListener('input', draw); draw();
    popover(anchor, h('div', {}, inp, list), {width: 320});
  }
  function pageMenu(p, anchor) {
    popover(anchor, menuList([
      {icon: p.favorite ? '★' : '☆', label: p.favorite ? 'Remove from favourites' : 'Add to favourites', run: () => { schedule('page', p, {favorite: !p.favorite}, 0); ws.renderTree(); if (current.pageId === p.id) ws.renderCurrent(); }},
      {icon: '⧉', label: 'Duplicate', run: () => ws.duplicate(p)},
      {icon: '↪', label: 'Move to…', run: () => pagePicker(anchor, id => ws.moveTo(p, id), {exclude: p.id})},
      {icon: '✎', label: 'Rename', run: () => renameInTree(p)},
      p.kind === 'page' ? {icon: '⇥', label: 'Copy as Markdown', run: async () => { try { await navigator.clipboard.writeText(blocksToMarkdown(normalizeBlocks(p.blocks || textToBlocks(p.body)), title(p))); ctx.message('Copied as Markdown.'); } catch { ctx.message('Copy was blocked by the browser.'); } }} : null,
      p.kind === 'page' && current.pageId === p.id ? {icon: '↔', label: p.full_width ? 'Normal width' : 'Full width', run: () => { schedule('page', p, {full_width: !p.full_width}, 0); ws.renderCurrent(); }} : null,
      '-', {icon: '🗑', label: 'Move to Trash', danger: true, run: () => ws.trash(p)},
    ].filter(Boolean)), {width: 240});
  }

  // ── sidebar tree ─────────────────────────────────────────────────────
  let treeHost = null, renaming = null;
  ws.mountTree = host => { treeHost = host; ws.renderTree(); };
  function renameInTree(p) { renaming = p.id; ws.renderTree(); }
  ws.renderTree = () => {
    if (!treeHost) return;
    const favs = pages().filter(p => live(p) && p.favorite);
    const rowFor = (p, depth) => {
      const kids = children(p.id);
      const open = expanded.has(p.id);
      const item = h('div', {class: 'tree-i' + (current.pageId === p.id ? ' on' : ''), style: `--d:${depth}`, draggable: 'true', dataset: {id: p.id}});
      const chev = btn(kids.length ? (open ? '▾' : '▸') : '•', () => { if (!kids.length) return; open ? expanded.delete(p.id) : expanded.add(p.id); store.set('mg-ws-open', [...expanded]); ws.renderTree(); }, 'tree-chev' + (kids.length ? '' : ' leaf'), open ? 'Collapse' : 'Expand');
      let label;
      if (renaming === p.id) {
        label = h('input', {class: 'tree-rename', value: p.title || '', 'aria-label': 'Page name'});
        const done = () => { if (renaming !== p.id) return; renaming = null; schedule('page', p, {title: label.value.trim().slice(0, 200)}, 0); ws.renderTree(); if (current.pageId === p.id) ws.renderCurrent(); };
        label.addEventListener('keydown', e => { if (e.key === 'Enter') done(); if (e.key === 'Escape') { renaming = null; ws.renderTree(); } });
        label.addEventListener('blur', done); setTimeout(() => { label.focus(); label.select(); }, 0);
      } else label = h('button', {type: 'button', class: 'tree-label', onclick: () => ws.openPage(p.id)}, iconEl(p, 'tree-ic'), h('span', {class: 'tree-t', text: title(p)}));
      const more = btn('⋯', () => pageMenu(p, more), 'tree-more', 'Page options');
      const add = p.kind === 'page' ? btn('+', () => ws.createPage({}, {parent: p.id, open: true}), 'tree-add', 'Add a page inside') : null;
      item.append(chev, label, more, add || '');
      item.addEventListener('dragstart', e => { e.stopPropagation(); e.dataTransfer.setData('text/x-page', p.id); });
      item.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/x-page') && p.kind === 'page') { e.preventDefault(); item.classList.add('drop'); } });
      item.addEventListener('dragleave', () => item.classList.remove('drop'));
      item.addEventListener('drop', e => { e.preventDefault(); item.classList.remove('drop'); const id = e.dataTransfer.getData('text/x-page'); const moved = ws.page(id); if (moved && id !== p.id) ws.moveTo(moved, p.id); });
      const out = [item];
      if (open) for (const k of kids) out.push(...rowFor(k, depth + 1));
      return out;
    };
    const head = (text, extra) => h('div', {class: 'tree-h'}, h('span', {text}), extra || '');
    const root = h('div', {class: 'tree-h tree-root'}, h('span', {text: 'Pages'}), btn('+', () => ws.createPage({}, {open: true}), 'tree-add show', 'New page'));
    root.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/x-page')) { e.preventDefault(); root.classList.add('drop'); } });
    root.addEventListener('dragleave', () => root.classList.remove('drop'));
    root.addEventListener('drop', e => { e.preventDefault(); root.classList.remove('drop'); const moved = ws.page(e.dataTransfer.getData('text/x-page')); if (moved) ws.moveTo(moved, null); });
    treeHost.replaceChildren(
      h('div', {class: 'tree-tools'},
        h('button', {type: 'button', class: 'tree-tool', onclick: () => ws.quickFind()}, h('span', {text: '⌕'}), h('span', {text: 'Search'}), h('kbd', {text: 'Ctrl K'})),
        h('button', {type: 'button', class: 'tree-tool', onclick: () => ws.templates()}, h('span', {text: '◫'}), h('span', {text: 'Templates'})),
        h('button', {type: 'button', class: 'tree-tool', onclick: () => ws.createPage({}, {open: true})}, h('span', {text: '＋'}), h('span', {text: 'New page'}))),
      favs.length ? head('Favourites') : '', ...favs.map(p => rowFor(p, 0)[0]),
      root, ...children(null).flatMap(p => rowFor(p, 0)),
      children(null).length ? '' : h('p', {class: 'tree-empty', text: 'No pages yet.'}),
      h('button', {type: 'button', class: 'tree-tool trash' + (current.trash ? ' on' : ''), onclick: () => ws.openTrash()}, h('span', {text: '🗑'}), h('span', {text: 'Trash'})));
  };

  // ── page view ────────────────────────────────────────────────────────
  ws.focusTitle = () => { if (titleEl) setCaret(titleEl, 'end'); };
  ws.openTrash = () => { current = {pageId: null, trash: true}; ctx.showWorkspace(); };
  ws.isTrash = () => !!current.trash;
  ws.renderCurrent = (host = ctx.host()) => {
    if (!host) return;
    closePop();
    if (current.trash) return renderTrash(host);
    const p = ws.page(current.pageId);
    if (!p) return renderHome(host);
    if (p.deleted_at) {
      host.replaceChildren(h('div', {class: 'ws-page'}, h('div', {class: 'ws-gone'}, h('h2', {text: `“${title(p)}” is in Trash`}), btn('Restore page', () => { ws.restore(p); ws.renderCurrent(); }, 'ws-btn primary'))));
      return;
    }
    const wrap = h('div', {class: 'ws-page' + (p.full_width || p.kind === 'database' ? ' full' : '')});
    const crumbs = h('nav', {class: 'ws-crumbs', 'aria-label': 'Breadcrumb'}, ...ancestors(p).flatMap(a => [h('button', {type: 'button', onclick: () => ws.openPage(a.id)}, (icon(a) ? icon(a) + ' ' : '') + title(a)), h('span', {text: '/'})]), h('span', {class: 'cur', text: (icon(p) ? icon(p) + ' ' : '') + title(p)}));
    const fav = btn(p.favorite ? '★' : '☆', () => { schedule('page', p, {favorite: !p.favorite}, 0); fav.textContent = p.favorite ? '★' : '☆'; ws.renderTree(); }, 'ws-iconbtn' + (p.favorite ? ' on' : ''), p.favorite ? 'Remove from favourites' : 'Add to favourites');
    const more = btn('⋯', () => pageMenu(p, more), 'ws-iconbtn', 'Page options');
    const bar = h('div', {class: 'ws-bar'}, crumbs, h('span', {class: 'ws-status', text: p.updated_at ? 'Edited ' + relTime(p.updated_at) : ''}), fav, more);
    wrap.append(bar);
    if (p.cover && COVERS[p.cover]) {
      const cv = h('div', {class: 'ws-cover', style: 'background:' + COVERS[p.cover]});
      cv.append(h('div', {class: 'ws-cover-tools'}, btn('Change cover', e => coverPicker(p, e.currentTarget), 'ws-chip'), btn('Remove', () => { schedule('page', p, {cover: null}, 0); ws.renderCurrent(); }, 'ws-chip')));
      wrap.append(cv);
    }
    const head = h('div', {class: 'ws-head' + (p.cover ? ' has-cover' : '')});
    if (p.icon) head.append(btn(p.icon, e => iconPicker(p, e.currentTarget), 'ws-pageicon', 'Change icon'));
    head.append(h('div', {class: 'ws-addrow'},
      p.icon ? '' : btn('☺ Add icon', e => iconPicker(p, e.currentTarget), 'ws-ghost'),
      p.cover ? '' : btn('▭ Add cover', () => { schedule('page', p, {cover: 'blue'}, 0); ws.renderCurrent(); }, 'ws-ghost')));
    titleEl = h('h1', {class: 'ws-title', contenteditable: 'true', 'data-ph': p.kind === 'database' ? 'Untitled database' : 'Untitled', role: 'textbox', 'aria-label': 'Page title'});
    titleEl.textContent = p.title || '';
    titleEl.addEventListener('input', () => { schedule('page', p, {title: titleEl.textContent.replace(/\n/g, ' ').slice(0, 200)}); const t = treeHost?.querySelector(`.tree-i[data-id="${p.id}"] .tree-t`); if (t) t.textContent = title(p); });
    titleEl.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); if (editor) { const first = editor.blocks[0]; if (first && TEXT_TYPES.has(first.type) && !(first.html || '').trim()) editor.focus(first.id, 0); else editor.insertAt(0, {id: uid(), type: 'p', html: '', indent: 0}, true); } }
      if (e.key === 'ArrowDown' && editor) { e.preventDefault(); editor.focusNear(0, 1); }
    });
    titleEl.addEventListener('paste', e => { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData.getData('text/plain') || '').replace(/\s+/g, ' ')); });
    head.append(titleEl, metaRow(p));
    wrap.append(head);
    if (p.kind === 'database') {
      const dbHost = h('div', {class: 'ws-dbhost'}); wrap.append(dbHost); host.replaceChildren(wrap);
      ws.renderDatabase(dbHost, p, {});
    } else {
      const edHost = h('div', {class: 'ws-body'}); wrap.append(edHost);
      const loose = children(p.id).filter(c => !normalizeBlocks(p.blocks || []).some(b => b.page_id === c.id));
      host.replaceChildren(wrap);
      editor = new Editor(edHost, {blocks: p.blocks?.length ? p.blocks : textToBlocks(p.body), ws, ownerId: p.id, onChange: blocks => schedule('page', p, {blocks})});
      if (loose.length) wrap.append(h('div', {class: 'ws-loose'}, h('div', {class: 'ws-menu-h', text: 'Pages inside'}), loose.map(c => h('button', {type: 'button', class: 'blk-pagelink', onclick: () => ws.openPage(c.id)}, iconEl(c, 'pi'), h('span', {class: 'pt', text: title(c)})))));
      edHost.addEventListener('mousedown', e => { if (e.target === edHost) { e.preventDefault(); const last = editor.blocks.at(-1); if (last && last.type === 'p' && !last.html) editor.focus(last.id); else editor.insertAt(editor.blocks.length, {id: uid(), type: 'p', html: '', indent: 0}, true); } });
    }
    if (current.focusTitle) { current.focusTitle = false; setCaret(titleEl, 'end'); }
    ws.renderTree();
  };
  function metaRow(p) {
    const row = h('div', {class: 'ws-meta'});
    const meeting = p.meeting_id && lookup('meetings', p.meeting_id), client = p.company_id && lookup('companies', p.company_id);
    if (meeting) row.append(h('button', {type: 'button', class: 'ws-chip', onclick: () => ctx.openRecord('meetings', meeting)}, '💬 Meeting · ' + meeting.title));
    if (client) row.append(h('button', {type: 'button', class: 'ws-chip', onclick: () => ctx.openRecord('companies', client)}, '🏢 Client · ' + client.name));
    if (p.journal_day) row.append(h('span', {class: 'ws-chip plain', text: '🗓️ Daily note · ' + p.journal_day}));
    const link = btn('+ Link to CRM', () => popover(link, menuList([
      {icon: '🏢', label: client ? 'Change client' : 'Link a client', run: () => ws.pickRecord(link, 'companies', (t, r) => { schedule('page', p, {company_id: r.id}, 0); ws.renderCurrent(); })},
      {icon: '💬', label: meeting ? 'Change meeting' : 'Link a meeting', run: () => ws.pickRecord(link, 'meetings', (t, r) => { schedule('page', p, {meeting_id: r.id}, 0); ws.renderCurrent(); })},
      client || meeting ? {icon: '✕', label: 'Remove CRM links', run: () => { schedule('page', p, {company_id: null, meeting_id: null}, 0); ws.renderCurrent(); }} : null,
    ].filter(Boolean)), {width: 230}), 'ws-ghost small');
    if (p.kind === 'page') row.append(link);
    return row;
  }
  function iconPicker(p, anchor) {
    popover(anchor, h('div', {}, h('div', {class: 'ws-emoji'}, ICONS.map(x => btn(x, () => { closePop(); schedule('page', p, {icon: x}, 0); ws.renderCurrent(); }))),
      p.icon ? btn('Remove icon', () => { closePop(); schedule('page', p, {icon: null}, 0); ws.renderCurrent(); }, 'ws-btn full') : ''), {width: 300});
  }
  function coverPicker(p, anchor) {
    popover(anchor, h('div', {class: 'ws-covers'}, Object.entries(COVERS).map(([k, v]) => h('button', {type: 'button', class: 'ws-cover-sw', style: 'background:' + v, 'aria-label': k + ' cover', onclick: () => { closePop(); schedule('page', p, {cover: k}, 0); ws.renderCurrent(); }}))), {width: 300, align: 'right'});
  }
  function renderHome(host) {
    const recent = store.get('mg-ws-recent', []).map(ws.page).filter(live).slice(0, 8);
    const top = children(null);
    const section = (name, items, empty) => h('section', {class: 'ws-index-section'},
      h('h2', {text: name}), items.length ? h('div', {class: 'ws-cards'}, items.map(cardFor)) : h('p', {class: 'ws-muted', text: empty}));
    const starterNames = new Set(['Operations Home', 'SOP · Lead to delivery', 'Meeting notes', 'Task tracker', 'Content calendar', 'Client onboarding']);
    const starters = TEMPLATES.filter(t => starterNames.has(t.name)).map(t =>
      h('button', {type: 'button', class: 'ws-starter', onclick: e => {
        const button = e.currentTarget;
        button.disabled = true;
        createFromTemplate(t, null).finally(() => { button.disabled = false; });
      }}, h('i', {class: 'docic' + (t.db ? ' db' : ''), 'aria-hidden': 'true'}),
      h('span', {}, h('b', {text: t.name}), h('small', {text: t.desc}))));
    host.replaceChildren(h('div', {class: 'ws-page'}, h('div', {class: 'ws-home'},
      h('h1', {class: 'ws-title static', text: 'Pages'}),
      h('p', {class: 'ws-muted', text: 'Write SOPs and notes in blocks, or organize records in workspace databases.'}),
      h('div', {class: 'ws-home-actions'}, btn('＋ New page', () => ws.createPage({}, {open: true}), 'ws-btn primary'), btn('▦ New database', () => ws.createPage({kind: 'database', title: '', db: newDatabase('', 'tracker').db}, {open: true}), 'ws-btn'), btn('◫ All templates', () => ws.templates(), 'ws-btn')),
      h('section', {class: 'ws-index-section'}, h('h2', {text: 'Start from a template'}),
        h('p', {class: 'ws-muted', text: 'Choose a template to add it to your workspace.'}), h('div', {class: 'ws-starters'}, starters)),
      section('Documents', top.filter(p => p.kind !== 'database'), 'Create a page or choose a document template.'),
      section('Databases', top.filter(p => p.kind === 'database'), 'Choose a database template to start with table, board and calendar views.'),
      recent.length ? section('Recently opened', recent, '') : '')));
  }
  const cardFor = p => h('button', {type: 'button', class: 'ws-card', onclick: () => ws.openPage(p.id)},
    h('span', {class: 'ws-card-cover', style: p.cover && COVERS[p.cover] ? 'background:' + COVERS[p.cover] : ''}),
    iconEl(p, 'ws-card-ic'), h('b', {text: title(p)}), h('small', {text: 'Edited ' + relTime(p.updated_at || p.created_at)}));

  function renderTrash(host) {
    const gone = pages().filter(p => p.deleted_at && (!p.parent_id || live(ws.page(p.parent_id)) || ws.page(p.parent_id)?.deleted_at !== p.deleted_at));
    const goneRows = rowsAll().filter(r => r.deleted_at && live(ws.page(r.db_id)));
    host.replaceChildren(h('div', {class: 'ws-page'}, h('div', {class: 'ws-home'},
      h('h1', {class: 'ws-title static', text: 'Trash'}),
      h('p', {class: 'ws-muted', text: 'Restore anything moved here. Items stay in Trash until an administrator removes them in the database.'}),
      gone.length || goneRows.length ? '' : h('p', {class: 'ws-empty', text: 'Trash is empty.'}),
      gone.length ? h('div', {class: 'ws-menu-h', text: 'Pages'}) : '',
      ...gone.map(p => h('div', {class: 'ws-trash-i'}, h('span', {text: (icon(p) ? icon(p) + ' ' : '') + title(p)}), h('small', {text: 'Deleted ' + relTime(p.deleted_at)}), btn('Restore', () => { ws.restore(p); renderTrash(host); }, 'ws-btn'))),
      goneRows.length ? h('div', {class: 'ws-menu-h', text: 'Database rows'}) : '',
      ...goneRows.map(r => h('div', {class: 'ws-trash-i'}, h('span', {text: (r.title || 'Untitled') + ' · in ' + title(ws.page(r.db_id))}), h('small', {text: 'Deleted ' + relTime(r.deleted_at)}), btn('Restore', () => { schedule('row', r, {deleted_at: null}, 0); renderTrash(host); }, 'ws-btn'))),
      ctx.isDemo ? h('div', {class: 'ws-demo-reset'}, h('p', {class: 'ws-muted', text: 'Preview only: your pages are saved in this browser.'}), btn('Reset sample workspace', () => ws.resetDemo(), 'ws-btn danger')) : '')));
    ws.renderTree();
  }

  // ── formatting toolbar ───────────────────────────────────────────────
  const tb = h('div', {class: 'ws-toolbar', role: 'toolbar', 'aria-label': 'Text formatting'});
  let savedRange = null;
  const cmd = (c, v) => { document.execCommand('styleWithCSS', false, c === 'foreColor' || c === 'hiliteColor'); document.execCommand(c, false, v); };
  ws.inlineCode = () => { const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return; const t = s.toString(); document.execCommand('insertHTML', false, '<code>' + escapeHtml(t) + '</code>'); };
  const tbBtn = (label, title, run, cls = '') => { const b = h('button', {type: 'button', class: cls, title, 'aria-label': title}, label); b.addEventListener('mousedown', e => { e.preventDefault(); run(b); }); return b; };
  function drawToolbar(linkMode) {
    tb.replaceChildren();
    if (linkMode) {
      const inp = h('input', {type: 'url', placeholder: 'Paste link and press Enter', 'aria-label': 'Link'});
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); const url = inp.value.trim(); if (savedRange) applyRange(savedRange); if (/^(https?:\/\/|mailto:)/i.test(url)) cmd('createLink', url); else if (url) cmd('createLink', 'https://' + url); hideToolbar(); }
        if (e.key === 'Escape') { if (savedRange) applyRange(savedRange); hideToolbar(); }
      });
      tb.append(inp); setTimeout(() => inp.focus(), 0); return;
    }
    tb.append(tbBtn('B', 'Bold (Ctrl B)', () => cmd('bold'), 'b'), tbBtn('I', 'Italic (Ctrl I)', () => cmd('italic'), 'i'), tbBtn('U', 'Underline (Ctrl U)', () => cmd('underline'), 'u'),
      tbBtn('S', 'Strikethrough (Ctrl Shift S)', () => cmd('strikeThrough'), 's'), tbBtn('</>', 'Inline code (Ctrl E)', () => ws.inlineCode()),
      tbBtn('🔗', 'Link (Ctrl K)', () => { savedRange = getSelection().getRangeAt(0).cloneRange(); drawToolbar(true); }),
      tbBtn('A', 'Text colour', b => {
        savedRange = getSelection().getRangeAt(0).cloneRange();
        const pal = h('div', {class: 'ws-palette'}, h('div', {class: 'ws-menu-h', text: 'Text colour'}),
          h('div', {class: 'sw'}, Object.entries(TEXT_COLORS).map(([k, v]) => { const x = h('button', {type: 'button', title: k, 'aria-label': k + ' text', style: 'color:' + v}, 'A'); x.addEventListener('mousedown', e => { e.preventDefault(); applyRange(savedRange); cmd('foreColor', v); closePop(); }); return x; })),
          h('div', {class: 'ws-menu-h', text: 'Highlight'}),
          h('div', {class: 'sw'}, Object.entries(HIGHLIGHTS).map(([k, v]) => { const x = h('button', {type: 'button', title: k, 'aria-label': k + ' highlight', style: 'background:' + v}, 'A'); x.addEventListener('mousedown', e => { e.preventDefault(); applyRange(savedRange); cmd('hiliteColor', v); closePop(); }); return x; })),
          (() => { const x = h('button', {type: 'button', class: 'ws-btn full'}, 'Clear formatting'); x.addEventListener('mousedown', e => { e.preventDefault(); applyRange(savedRange); cmd('removeFormat'); closePop(); }); return x; })());
        popover(b, pal, {width: 236});
      }, 'col'));
  }
  function hideToolbar() { tb.remove(); }
  ws.showToolbar = linkMode => {
    const s = getSelection();
    if (!s.rangeCount || s.isCollapsed) return hideToolbar();
    const r = s.getRangeAt(0);
    const ed = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer.closest?.('.ws-ed .ed') : r.commonAncestorContainer.parentElement?.closest('.ws-ed .ed');
    if (!ed || ed.classList.contains('code')) return hideToolbar();
    if (linkMode) savedRange = r.cloneRange();
    drawToolbar(linkMode);
    if (!tb.isConnected) document.body.append(tb);
    const rect = r.getBoundingClientRect();
    const w = tb.offsetWidth;
    tb.style.left = Math.max(8, Math.min(rect.left + rect.width / 2 - w / 2, innerWidth - w - 8)) + 'px';
    tb.style.top = Math.max(8, rect.top - tb.offsetHeight - 8) + 'px';
  };
  document.addEventListener('selectionchange', () => {
    if (tb.contains(document.activeElement) || (openPop && openPop.el.querySelector('.ws-palette'))) return;
    clearTimeout(ws._selT); ws._selT = setTimeout(() => ws.showToolbar(false), 120);
  });

  // ── record picker (CRM) ──────────────────────────────────────────────
  ws.pickRecord = (anchor, onlyTable, onPick, {multi, selected = []} = {}) => {
    let table = onlyTable || 'leads';
    const inp = h('input', {type: 'search', placeholder: 'Search…', 'aria-label': 'Search records'});
    const tabs = onlyTable ? '' : h('div', {class: 'ws-tabs small'});
    const list = h('div', {class: 'ws-menu ws-scroll'});
    const label = r => r.name || r.title || '(untitled)';
    const draw = () => {
      if (tabs) tabs.replaceChildren(...Object.entries(RELATION_TARGETS).map(([k, v]) => { const b = btn(v, () => { table = k; draw(); }, k === table ? 'on' : ''); return b; }));
      const q = inp.value.trim().toLowerCase();
      const items = (D()[table] || []).filter(r => label(r).toLowerCase().includes(q)).slice(0, 40);
      list.replaceChildren(...items.map(r => h('button', {type: 'button', class: 'ws-menu-i' + (selected.includes(r.id) ? ' on' : ''), onclick: () => { if (!multi) closePop(); onPick(table, r); if (multi) { const i = selected.indexOf(r.id); i < 0 ? selected.push(r.id) : selected.splice(i, 1); draw(); } }},
        h('span', {class: 'mi', text: selected.includes(r.id) ? '✓' : '↗'}), h('span', {class: 'ml', text: label(r)}))));
      if (!items.length) list.append(h('p', {class: 'ws-muted pad', text: 'No matching records.'}));
    };
    inp.addEventListener('input', draw); draw();
    popover(anchor, h('div', {}, tabs, inp, list), {width: 320});
  };

  // ── quick find ───────────────────────────────────────────────────────
  ws.quickFind = () => {
    const inp = h('input', {type: 'search', class: 'ws-qf-in', placeholder: 'Search pages, databases and CRM records', 'aria-label': 'Search'});
    const list = h('div', {class: 'ws-qf-list', role: 'listbox'});
    let items = [], sel = 0;
    const m = modal('Search', h('div', {}, inp, list), {wide: true});
    const draw = () => {
      const q = inp.value.trim().toLowerCase();
      if (!q) {
        items = store.get('mg-ws-recent', []).map(ws.page).filter(live).map(p => ({group: 'Recent pages', label: title(p), sub: ancestors(p).map(title).join(' / '), icon: icon(p) || '▢', go: () => ws.openPage(p.id)}));
      } else {
        const pg = pages().filter(p => live(p) && (title(p).toLowerCase().includes(q) || String(p.body || '').toLowerCase().includes(q))).slice(0, 10)
          .map(p => ({group: 'Pages', label: title(p), sub: ancestors(p).map(title).join(' / ') || (String(p.body || '').toLowerCase().includes(q) && !title(p).toLowerCase().includes(q) ? 'Matches page text' : ''), icon: icon(p) || '▢', go: () => ws.openPage(p.id)}));
        const rw = rowsAll().filter(r => live(r) && live(ws.page(r.db_id)) && (r.title || '').toLowerCase().includes(q)).slice(0, 8)
          .map(r => ({group: 'Database rows', label: r.title || 'Untitled', sub: title(ws.page(r.db_id)), icon: '▤', go: () => ws.openRow(r)}));
        const crm = ctx.crmSearch(q).slice(0, 10).map(x => ({group: 'CRM', label: x.label, sub: x.kind, icon: '↗', go: x.go}));
        items = [...pg, ...rw, ...crm];
      }
      sel = Math.min(sel, Math.max(0, items.length - 1));
      list.replaceChildren(); let last = '';
      items.forEach((it, k) => {
        if (it.group !== last) { list.append(h('div', {class: 'ws-menu-h', text: it.group})); last = it.group; }
        list.append(h('button', {type: 'button', class: 'ws-qf-i' + (k === sel ? ' on' : ''), role: 'option', 'aria-selected': String(k === sel), onclick: () => { m.close(); it.go(); }},
          h('span', {class: 'mi', text: it.icon}), h('span', {class: 'ml', text: it.label}), it.sub ? h('small', {text: it.sub}) : ''));
      });
      if (!items.length) list.append(h('p', {class: 'ws-muted pad', text: q ? 'No results.' : 'Type to search.'}));
      list.querySelector('.on')?.scrollIntoView({block: 'nearest'});
    };
    inp.addEventListener('input', () => { sel = 0; draw(); });
    inp.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(1, items.length); draw(); }
      if (e.key === 'Enter' && items[sel]) { e.preventDefault(); m.close(); items[sel].go(); }
    });
    draw();
  };

  // ── templates ────────────────────────────────────────────────────────
  async function createFromTemplate(t, parent, {sampleRows = false} = {}) {
    if (!t.db) return ws.createPage({title: t.name, cover: t.cover, blocks: textToBlocks(t.body)}, {parent, open: true});
    const page = await ws.createPage({kind: 'database', title: t.name, db: t.db()}, {parent, open: false});
    if (!page) return;
    if (sampleRows) {
      let pos = 0;
      for (const row of t.rows?.(page.db) || []) await insert('row', {db_id: page.id, position: ++pos, ...row});
    }
    ws.openPage(page.id);
  }
  ws.templates = () => {
    const parent = ws.page(current.pageId)?.kind === 'page' ? current.pageId : null;
    const make = t => { m.close(); createFromTemplate(t, parent, {sampleRows: ctx.isDemo}); };
    const card = t => h('button', {type: 'button', class: 'ws-tpl', onclick: () => make(t)}, h('span', {class: 'ws-tpl-ic'}, h('i', {class: 'docic' + (t.db ? ' db' : ''), 'aria-hidden': 'true'})), h('b', {text: t.name}), h('small', {text: t.desc}));
    const m = modal('Templates', h('div', {},
      h('div', {class: 'ws-menu-h', text: 'Pages'}), h('div', {class: 'ws-tpls'}, TEMPLATES.filter(t => !t.db).map(card)),
      h('div', {class: 'ws-menu-h', text: 'Databases'}), h('div', {class: 'ws-tpls'}, TEMPLATES.filter(t => t.db).map(card)),
      parent ? h('p', {class: 'ws-muted', text: 'New pages are added inside “' + title(ws.page(parent)) + '”.'}) : ''), {wide: true});
  };

  // ══ Databases ════════════════════════════════════════════════════════
  const viewState = store.get('mg-ws-views', {});
  const searchState = {}, monthState = {};
  const saveDb = (p, delay = 300) => schedule('page', p, {db: p.db}, delay);
  ws.renderDatabase = (host, p, {inline, blockId} = {}) => {
    p.db = normalizeDb(p.db);
    const db = p.db, key = blockId || p.id;
    let view = db.views.find(v => v.id === viewState[key]) || db.views[0];
    const today = ctx.today();
    const rerender = () => ws.renderDatabase(host, p, {inline, blockId});
    const rows = () => viewRows(rowsOf(p.id), db, view, {today, search: searchState[key] || '', lookup});
    const visible = () => db.props.filter(x => !(view.hidden || []).includes(x.id));
    const wrap = h('div', {class: 'db' + (inline ? ' inline' : '')});
    // header
    const tabs = h('div', {class: 'db-tabs', role: 'tablist'});
    for (const v of db.views) {
      const t = h('button', {type: 'button', role: 'tab', 'aria-selected': String(v === view), class: v === view ? 'on' : '', onclick: () => { if (v === view) return viewMenu(t); viewState[key] = v.id; store.set('mg-ws-views', viewState); rerender(); }},
        h('span', {class: 'vi', text: (VIEW_TYPES.find(x => x[0] === v.type) || [, , '▦'])[2]}), v.name);
      tabs.append(t);
    }
    const addView = btn('+', () => popover(addView, menuList(VIEW_TYPES.map(([type, name, ic]) => ({icon: ic, label: name, run: () => {
      const v = {id: 'v' + uid().slice(0, 8), name, type, sort: [], filters: [], hidden: []};
      if (type === 'board') v.groupBy = db.props.find(groupable)?.id;
      if (type === 'calendar') v.dateProp = db.props.find(x => x.type === 'date')?.id;
      db.views.push(v); viewState[key] = v.id; store.set('mg-ws-views', viewState); saveDb(p); rerender();
    }}))), {width: 200}), 'db-addview', 'Add a view');
    tabs.append(addView);
    const search = h('input', {type: 'search', class: 'db-search', placeholder: 'Search', 'aria-label': 'Search rows', value: searchState[key] || ''});
    search.addEventListener('input', () => { searchState[key] = search.value; drawBody(); });
    const nF = (view.filters || []).length, nS = (view.sort || []).length;
    const fBtn = btn('Filter' + (nF ? ' · ' + nF : ''), () => filterPop(fBtn), 'db-tool' + (nF ? ' on' : ''));
    const sBtn = btn('Sort' + (nS ? ' · ' + nS : ''), () => sortPop(sBtn), 'db-tool' + (nS ? ' on' : ''));
    const pBtn = btn('Properties', () => propsPop(pBtn), 'db-tool');
    const vBtn = btn('⋯', () => viewMenu(vBtn), 'db-tool', 'View options');
    const newBtn = btn('New', () => addRow({}, true), 'ws-btn primary small');
    const head = h('div', {class: 'db-head'});
    if (inline) head.append(h('button', {type: 'button', class: 'db-inline-title', onclick: () => ws.openPage(p.id)}, (icon(p) ? icon(p) + ' ' : '') + title(p)));
    head.append(tabs, h('div', {class: 'db-tools'}, search, fBtn, sBtn, pBtn, vBtn, newBtn));
    const body = h('div', {class: 'db-body'});
    wrap.append(head, body);
    host.replaceChildren(wrap);
    drawBody();

    function drawBody() {
      const list = rows();
      if (view.type === 'board') return drawBoard(list);
      if (view.type === 'calendar') return drawCalendar(list);
      if (view.type === 'gallery') return drawGallery(list);
      if (view.type === 'list') return drawList(list);
      return drawGrid(list);
    }
    async function addRow(values = {}, open) {
      const all = rowsOf(p.id);
      const filled = {...values};
      for (const f of view.filters || []) { const pr = db.props.find(x => x.id === f.prop); if (pr && hasOptions(pr.type) && f.op === 'is' && f.value && filled[pr.id] == null) filled[pr.id] = pr.type === 'multi' ? [f.value] : f.value; }
      const t = filled.title || ''; delete filled.title;
      try {
        const r = await insert('row', {db_id: p.id, title: t, props: filled, position: Math.max(0, ...all.map(x => x.position || 0)) + 1});
        drawBody(); if (open) ws.openRow(r, rerender);
        return r;
      } catch (e) { ctx.message(e.message || 'Could not add the row.'); }
    }
    const setProp = (r, prop, value) => {
      if (prop.type === 'title') schedule('row', r, {title: String(value || '').slice(0, 500)});
      else schedule('row', r, {props: {...r.props, [prop.id]: coerce(prop, value)}, _propKeys: {[prop.id]: 1}});
    };
    ws._setProp = setProp;
    // grid
    function drawGrid(list) {
      const cols = visible();
      const table = h('table', {class: 'dbg'});
      const hr = h('tr');
      for (const pr of cols) { const th = h('th', {style: view.widths?.[pr.id] ? `width:${view.widths[pr.id]}px` : ''}); const b = btn('', () => propMenu(pr, b), 'dbg-th'); b.append(h('span', {class: 'pi', text: typeIcon(pr.type)}), h('span', {text: pr.name})); th.append(b); hr.append(th); }
      const addCol = btn('+', () => addPropPop(addCol), 'dbg-add', 'Add a property');
      hr.append(h('th', {class: 'dbg-addth'}, addCol));
      const tb = h('tbody');
      for (const r of list) {
        const tr = h('tr', {dataset: {id: r.id}});
        cols.forEach((pr, k) => {
          const td = h('td', {class: 'c-' + pr.type});
          td.append(cellEditor(r, pr, {compact: true}));
          if (k === 0) td.append(btn('Open', () => ws.openRow(r, rerender), 'dbg-open', 'Open row'));
          tr.append(td);
        });
        tr.append(h('td', {class: 'dbg-rowmenu'}, btn('⋯', e => rowMenu(r, e.currentTarget), 'ws-iconbtn small', 'Row options')));
        tb.append(tr);
      }
      const foot = h('tfoot', {}, h('tr', {}, h('td', {colspan: cols.length + 1}, btn('+ New row', () => addRow({}, false).then(nr => { if (nr) setTimeout(() => body.querySelector(`tr[data-id="${nr.id}"] input`)?.focus(), 0); }), 'dbg-new'))),
        h('tr', {class: 'dbg-calc'}, ...cols.map((pr, k) => {
          const kind = view.calc?.[pr.id] || (k === 0 ? 'count' : pr.type === 'number' ? 'sum' : '');
          const v = kind ? calculate(list, pr, kind) : null;
          const c = btn(kind ? ({count: 'Count', sum: 'Sum', avg: 'Average', min: 'Min', max: 'Max', filled: 'Filled', empty: 'Empty', checked: 'Checked'}[kind] + ' ' + (v ?? '—')) : 'Calculate', () => popover(c, menuList(
            [['', 'None'], ['count', 'Count all'], ['filled', 'Count filled'], ['empty', 'Count empty'], ...(pr.type === 'number' ? [['sum', 'Sum'], ['avg', 'Average'], ['min', 'Min'], ['max', 'Max']] : []), ...(pr.type === 'checkbox' ? [['checked', 'Checked']] : [])]
              .map(([k2, l]) => ({label: l, on: kind === k2, run: () => { view.calc = {...view.calc, [pr.id]: k2}; saveDb(p); drawBody(); }}))), {width: 180}), 'dbg-calcbtn');
          return h('td', {}, c);
        }), h('td')));
      table.append(h('thead', {}, hr), tb, foot);
      body.replaceChildren(h('div', {class: 'dbg-wrap'}, table), list.length ? '' : h('p', {class: 'ws-muted pad', text: (searchState[key] || nF) ? 'No rows match this view.' : 'No rows yet. Click “+ New row”.'}));
    }
    // board
    function drawBoard(list) {
      let gp = db.props.find(x => x.id === view.groupBy);
      if (!gp || !groupable(gp)) {
        const cand = db.props.find(groupable);
        if (cand) { view.groupBy = cand.id; gp = cand; saveDb(p); }
        else return body.replaceChildren(h('div', {class: 'db-empty'}, h('p', {text: 'A board groups cards by a Select or Status property.'}), btn('Add a Status property', () => { const s = newProp('status', 'Status', db.props); db.props.push(s); view.groupBy = s.id; saveDb(p); rerender(); }, 'ws-btn primary')));
      }
      const groups = boardGroups(list, gp);
      const board = h('div', {class: 'dbb'});
      for (const g of groups) {
        if (g.id === null && !g.rows.length && gp.type !== 'person') continue;
        const [bg, ink] = OPTION_COLORS[g.color] || OPTION_COLORS.gray;
        const col = h('div', {class: 'dbb-col', dataset: {g: String(g.id)}, style: `--tint:${bg};--oink:${ink}`});
        col.append(h('div', {class: 'dbb-h'}, h('span', {class: 'dbb-pill'}, h('i'), g.name), h('small', {text: String(g.rows.length)})));
        for (const r of g.rows) col.append(cardEl(r, true));
        col.append(btn('＋ New', () => addRow(gp.type === 'checkbox' ? {[gp.id]: g.id} : g.id == null ? {} : {[gp.id]: gp.type === 'multi' ? [g.id] : g.id}, true), 'dbb-new'));
        col.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/x-row')) { e.preventDefault(); col.classList.add('drop'); } });
        col.addEventListener('dragleave', e => { if (!col.contains(e.relatedTarget)) col.classList.remove('drop'); });
        col.addEventListener('drop', e => {
          e.preventDefault(); col.classList.remove('drop');
          const r = rowsOf(p.id).find(x => x.id === e.dataTransfer.getData('text/x-row')); if (!r) return;
          const val = gp.type === 'checkbox' ? g.id : g.id == null ? (gp.type === 'multi' ? [] : null) : gp.type === 'multi' ? [g.id] : g.id;
          setProp(r, gp, val); drawBody();
        });
        board.append(col);
      }
      body.replaceChildren(h('div', {class: 'dbb-wrap'}, board));
    }
    function chipsFor(r, skip) {
      const out = h('div', {class: 'card-props'});
      for (const pr of visible()) {
        if (pr.type === 'title' || pr.id === skip) continue;
        const v = valueOf(r, pr);
        if (v == null || v === '' || v === false || (Array.isArray(v) && !v.length)) continue;
        out.append(valueChip(r, pr));
        if (out.childElementCount >= 4) break;
      }
      return out;
    }
    function cardEl(r, draggable) {
      const c = h('button', {type: 'button', class: 'db-card', draggable: draggable ? 'true' : null, onclick: () => ws.openRow(r, rerender)},
        h('b', {}, h('span', {class: 'card-ic', 'aria-hidden': 'true', text: '✓'}), r.title || 'Untitled'), chipsFor(r, view.groupBy));
      if (draggable) c.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-row', r.id); e.dataTransfer.effectAllowed = 'move'; });
      return c;
    }
    // calendar
    function drawCalendar(list) {
      let dp = db.props.find(x => x.id === view.dateProp && x.type === 'date');
      if (!dp) {
        const cand = db.props.find(x => x.type === 'date');
        if (cand) { view.dateProp = cand.id; dp = cand; saveDb(p); }
        else return body.replaceChildren(h('div', {class: 'db-empty'}, h('p', {text: 'A calendar places rows by a Date property.'}), btn('Add a Date property', () => { const d = newProp('date', 'Date', db.props); db.props.push(d); view.dateProp = d.id; saveDb(p); rerender(); }, 'ws-btn primary')));
      }
      const month = monthState[key] || today.slice(0, 7);
      const label = new Intl.DateTimeFormat('en-IN', {month: 'long', year: 'numeric', timeZone: 'UTC'}).format(new Date(month + '-15T00:00:00Z'));
      const nav = h('div', {class: 'dbc-nav'}, h('b', {text: label}), btn('‹', () => { monthState[key] = shiftMonth(month, -1); drawBody(); }, 'ws-iconbtn', 'Previous month'), btn('Today', () => { monthState[key] = today.slice(0, 7); drawBody(); }, 'ws-btn small'), btn('›', () => { monthState[key] = shiftMonth(month, 1); drawBody(); }, 'ws-iconbtn', 'Next month'));
      const grid = h('div', {class: 'dbc'});
      for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) grid.append(h('div', {class: 'dbc-dow', text: d}));
      const byDay = new Map();
      for (const r of list) { const v = r.props?.[dp.id]; if (v) { const k = String(v).slice(0, 10); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(r); } }
      for (const c of monthGrid(month)) {
        const cell = h('div', {class: 'dbc-day' + (c.inMonth ? '' : ' out') + (c.iso === today ? ' today' : ''), dataset: {day: c.iso}});
        cell.append(h('div', {class: 'dbc-num'}, h('span', {text: String(c.day)}), btn('+', () => addRow({[dp.id]: c.iso}, true), 'dbc-add', 'Add on ' + c.iso)));
        for (const r of byDay.get(c.iso) || []) { const e = h('button', {type: 'button', class: 'dbc-ev', draggable: 'true', onclick: () => ws.openRow(r, rerender)}, r.title || 'Untitled'); e.addEventListener('dragstart', ev => ev.dataTransfer.setData('text/x-row', r.id)); cell.append(e); }
        cell.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/x-row')) { e.preventDefault(); cell.classList.add('drop'); } });
        cell.addEventListener('dragleave', () => cell.classList.remove('drop'));
        cell.addEventListener('drop', e => { e.preventDefault(); cell.classList.remove('drop'); const r = rowsOf(p.id).find(x => x.id === e.dataTransfer.getData('text/x-row')); if (r) { setProp(r, dp, c.iso); drawBody(); } });
        grid.append(cell);
      }
      const undated = list.filter(r => !r.props?.[dp.id]);
      body.replaceChildren(nav, h('div', {class: 'dbc-wrap'}, grid), undated.length ? h('details', {class: 'dbc-undated'}, h('summary', {text: undated.length + ' without a date'}), undated.map(r => cardEl(r, false))) : '');
    }
    function drawGallery(list) {
      body.replaceChildren(h('div', {class: 'dbgal'}, list.map(r => cardEl(r, false)), btn('+ New', () => addRow({}, true), 'db-card new')));
    }
    function drawList(list) {
      body.replaceChildren(h('div', {class: 'dbl'}, list.map(r => h('button', {type: 'button', class: 'dbl-i', onclick: () => ws.openRow(r, rerender)}, h('span', {text: '📄'}), h('b', {text: r.title || 'Untitled'}), chipsFor(r))), btn('+ New', () => addRow({}, true), 'dbg-new')));
    }
    // popovers
    function filterPop(anchor) {
      const box = h('div', {class: 'db-fs'});
      const draw = () => {
        box.replaceChildren();
        (view.filters || []).forEach((f, i) => {
          const pr = db.props.find(x => x.id === f.prop) || db.props[0];
          const ps = h('select', {'aria-label': 'Property'}, db.props.map(x => h('option', {value: x.id, text: x.name, selected: x.id === pr.id ? '' : null})));
          const ops = filterOps(pr.type);
          const os = h('select', {'aria-label': 'Condition'}, ops.map(([k, l]) => h('option', {value: k, text: l, selected: k === f.op ? '' : null})));
          let val;
          if (!needsValue(f.op)) val = h('span');
          else if (hasOptions(pr.type)) val = h('select', {'aria-label': 'Value'}, h('option', {value: '', text: 'Choose…'}), (pr.options || []).map(o => h('option', {value: o.id, text: o.name, selected: o.id === f.value ? '' : null})));
          else if (pr.type === 'relation') val = h('select', {'aria-label': 'Value'}, h('option', {value: '', text: 'Choose…'}), (D()[pr.target] || []).slice(0, 200).map(o => h('option', {value: o.id, text: o.name || o.title, selected: o.id === f.value ? '' : null})));
          else val = h('input', {type: ['date', 'created', 'updated'].includes(pr.type) ? 'date' : pr.type === 'number' ? 'number' : 'text', value: f.value ?? '', 'aria-label': 'Value'});
          ps.addEventListener('change', () => { f.prop = ps.value; f.op = filterOps(db.props.find(x => x.id === f.prop).type)[0][0]; f.value = ''; saveDb(p); draw(); drawBody(); refreshTools(); });
          os.addEventListener('change', () => { f.op = os.value; saveDb(p); draw(); drawBody(); });
          val.addEventListener?.('input', () => { f.value = val.value; saveDb(p); drawBody(); });
          val.addEventListener?.('change', () => { f.value = val.value; saveDb(p); drawBody(); });
          box.append(h('div', {class: 'db-fs-row'}, ps, os, val, btn('×', () => { view.filters.splice(i, 1); saveDb(p); draw(); drawBody(); refreshTools(); }, 'ws-iconbtn small', 'Remove filter')));
        });
        box.append(btn('+ Add filter', () => { const pr = db.props[0]; (view.filters ||= []).push({prop: pr.id, op: filterOps(pr.type)[0][0], value: ''}); saveDb(p); draw(); refreshTools(); }, 'ws-btn small'));
      };
      draw(); popover(anchor, box, {width: 460, align: 'right'});
    }
    function sortPop(anchor) {
      const box = h('div', {class: 'db-fs'});
      const draw = () => {
        box.replaceChildren();
        (view.sort || []).forEach((s, i) => {
          const ps = h('select', {'aria-label': 'Sort by'}, db.props.map(x => h('option', {value: x.id, text: x.name, selected: x.id === s.prop ? '' : null})));
          const ds = h('select', {'aria-label': 'Direction'}, h('option', {value: 'asc', text: 'Ascending', selected: s.dir !== 'desc' ? '' : null}), h('option', {value: 'desc', text: 'Descending', selected: s.dir === 'desc' ? '' : null}));
          ps.addEventListener('change', () => { s.prop = ps.value; saveDb(p); drawBody(); });
          ds.addEventListener('change', () => { s.dir = ds.value; saveDb(p); drawBody(); });
          box.append(h('div', {class: 'db-fs-row'}, ps, ds, btn('×', () => { view.sort.splice(i, 1); saveDb(p); draw(); drawBody(); refreshTools(); }, 'ws-iconbtn small', 'Remove sort')));
        });
        box.append(btn('+ Add sort', () => { (view.sort ||= []).push({prop: db.props[0].id, dir: 'asc'}); saveDb(p); draw(); drawBody(); refreshTools(); }, 'ws-btn small'));
      };
      draw(); popover(anchor, box, {width: 360, align: 'right'});
    }
    function refreshTools() { const nf = (view.filters || []).length, ns = (view.sort || []).length; fBtn.textContent = 'Filter' + (nf ? ' · ' + nf : ''); fBtn.classList.toggle('on', !!nf); sBtn.textContent = 'Sort' + (ns ? ' · ' + ns : ''); sBtn.classList.toggle('on', !!ns); }
    function propsPop(anchor) {
      const box = h('div', {class: 'ws-menu'});
      const draw = () => box.replaceChildren(...db.props.map(pr => {
        const shown = !(view.hidden || []).includes(pr.id);
        return h('label', {class: 'ws-menu-i check'}, (() => { const c = h('input', {type: 'checkbox', disabled: pr.type === 'title' ? '' : null}); c.checked = shown; c.addEventListener('change', () => { view.hidden = c.checked ? (view.hidden || []).filter(x => x !== pr.id) : [...(view.hidden || []), pr.id]; saveDb(p); drawBody(); }); return c; })(),
          h('span', {class: 'mi', text: typeIcon(pr.type)}), h('span', {class: 'ml', text: pr.name}));
      }), btn('+ Add a property', () => addPropPop(anchor), 'ws-btn small full'));
      draw(); popover(anchor, box, {width: 250, align: 'right'});
    }
    function viewMenu(anchor) {
      const items = [
        {icon: '✎', label: 'Rename view', run: () => { const inp = h('input', {value: view.name, 'aria-label': 'View name'}); inp.addEventListener('keydown', e => { if (e.key === 'Enter') { view.name = inp.value.trim() || view.name; saveDb(p); closePop(); rerender(); } }); popover(anchor, inp, {width: 220, align: 'right'}); }},
        {heading: 'Layout'}, ...VIEW_TYPES.map(([t, n, ic]) => ({icon: ic, label: n, on: view.type === t, run: () => { view.type = t; saveDb(p); rerender(); }})),
      ];
      if (view.type === 'board') items.push({heading: 'Group by'}, ...db.props.filter(groupable).map(pr => ({icon: typeIcon(pr.type), label: pr.name, on: view.groupBy === pr.id, run: () => { view.groupBy = pr.id; saveDb(p); drawBody(); }})));
      if (view.type === 'calendar') items.push({heading: 'Show by'}, ...db.props.filter(x => x.type === 'date').map(pr => ({icon: '📅', label: pr.name, on: view.dateProp === pr.id, run: () => { view.dateProp = pr.id; saveDb(p); drawBody(); }})));
      items.push('-',
        {icon: '⇩', label: 'Copy as CSV', run: async () => { try { await navigator.clipboard.writeText(toCsv(rows(), visible(), lookup)); ctx.message('Copied ' + rows().length + ' rows as CSV.'); } catch { ctx.message('Copy was blocked by the browser.'); } }},
        {icon: '⧉', label: 'Duplicate view', run: () => { const v = {...structuredClone(view), id: 'v' + uid().slice(0, 8), name: view.name + ' copy'}; db.views.push(v); viewState[key] = v.id; store.set('mg-ws-views', viewState); saveDb(p); rerender(); }},
        db.views.length > 1 ? {icon: '🗑', label: 'Delete view', danger: true, run: () => { db.views = db.views.filter(v => v !== view); saveDb(p); rerender(); }} : null);
      popover(anchor, menuList(items.filter(Boolean)), {width: 230, align: 'right'});
    }
    function addPropPop(anchor) {
      popover(anchor, menuList(PROP_TYPES.filter(([t]) => t !== 'title').map(([t, n, ic]) => ({icon: ic, label: n, run: () => { const pr = newProp(t, n, db.props); db.props.push(pr); view.hidden = (view.hidden || []).filter(x => x !== pr.id); saveDb(p); rerender(); setTimeout(() => { const th = [...host.querySelectorAll('.dbg-th')].find(x => x.textContent.endsWith(pr.name)); if (th) propMenu(pr, th); }, 30); }}))), {width: 220});
    }
    function propMenu(pr, anchor) {
      const box = h('div', {class: 'db-pm'});
      const name = h('input', {value: pr.name, 'aria-label': 'Property name'});
      name.addEventListener('change', () => { pr.name = name.value.trim().slice(0, 80) || pr.name; saveDb(p); drawBody(); });
      name.addEventListener('keydown', e => { if (e.key === 'Enter') { name.blur(); closePop(); } });
      box.append(name);
      if (pr.type !== 'title') {
        const ts = h('select', {'aria-label': 'Property type'}, PROP_TYPES.map(([t, n]) => h('option', {value: t, text: n, selected: t === pr.type ? '' : null})));
        ts.addEventListener('change', () => { changeType(pr, ts.value); closePop(); rerender(); });
        box.append(h('label', {class: 'db-pm-l'}, 'Type', ts));
        if (pr.type === 'relation') {
          const rs = h('select', {'aria-label': 'Related records'}, Object.entries(RELATION_TARGETS).map(([k, v]) => h('option', {value: k, text: v, selected: k === pr.target ? '' : null})));
          rs.addEventListener('change', () => { pr.target = rs.value; saveDb(p); drawBody(); });
          box.append(h('label', {class: 'db-pm-l'}, 'Links to', rs));
        }
        if (pr.type === 'number') {
          const fs = h('select', {'aria-label': 'Number format'}, [['number', 'Number'], ['inr', 'Rupees (₹)'], ['percent', 'Percent']].map(([k, v]) => h('option', {value: k, text: v, selected: k === (pr.format || 'number') ? '' : null})));
          fs.addEventListener('change', () => { pr.format = fs.value; saveDb(p); drawBody(); });
          box.append(h('label', {class: 'db-pm-l'}, 'Format', fs));
        }
        if (hasOptions(pr.type)) box.append(h('div', {class: 'ws-menu-h', text: 'Options'}), optionsEditor(pr, () => { saveDb(p); drawBody(); }));
      }
      const del = btn('Delete property', () => { if (del.dataset.sure) { db.props = db.props.filter(x => x !== pr); for (const v of db.views) { v.filters = (v.filters || []).filter(f => f.prop !== pr.id); v.sort = (v.sort || []).filter(s => s.prop !== pr.id); if (v.groupBy === pr.id) delete v.groupBy; if (v.dateProp === pr.id) delete v.dateProp; } closePop(); saveDb(p); rerender(); } else { del.dataset.sure = '1'; del.textContent = 'Click again to delete'; } }, 'ws-btn danger small full');
      box.append(menuList([
        {icon: '↑', label: 'Sort ascending', run: () => { view.sort = [{prop: pr.id, dir: 'asc'}]; saveDb(p); rerender(); }},
        {icon: '↓', label: 'Sort descending', run: () => { view.sort = [{prop: pr.id, dir: 'desc'}]; saveDb(p); rerender(); }},
        pr.type !== 'title' ? {icon: '◌', label: 'Hide in view', run: () => { view.hidden = [...(view.hidden || []), pr.id]; saveDb(p); drawBody(); }} : null,
      ].filter(Boolean)), pr.type !== 'title' ? del : '');
      popover(anchor, box, {width: 270});
    }
    function changeType(pr, type) {
      const old = {...pr, options: pr.options ? [...pr.options] : undefined};
      const list = rowsOf(p.id);
      const texts = new Map(list.map(r => [r.id, displayValue(r, old, lookup)]));
      pr.type = type; delete pr.target; delete pr.format;
      if (hasOptions(type)) {
        if (!hasOptions(old.type)) {
          pr.options = [];
          for (const t of new Set([...texts.values()].flatMap(t => t.split(',').map(s => s.trim())).filter(Boolean))) pr.options.push(opt(t.slice(0, 80), nextColor(pr.options)));
        }
      } else delete pr.options;
      if (type === 'relation') pr.target = 'leads';
      for (const r of list) {
        const t = texts.get(r.id); let v = null;
        if (hasOptions(type)) { const ids = t.split(',').map(s => s.trim()).filter(Boolean).map(n => pr.options.find(o => o.name === n.slice(0, 80))?.id).filter(Boolean); v = type === 'multi' ? ids : ids[0] || null; if (hasOptions(old.type)) v = type === 'multi' ? [].concat(r.props?.[pr.id] || []) : [].concat(r.props?.[pr.id] || [])[0] || null; }
        else if (type === 'checkbox') v = /^(yes|true|1|x|done)$/i.test(t);
        else if (type === 'relation') v = [];
        else v = coerce(pr, t);
        schedule('row', r, {props: {...r.props, [pr.id]: v}, _propKeys: {[pr.id]: 1}}, 300);
      }
      saveDb(p);
    }
    function rowMenu(r, anchor) {
      popover(anchor, menuList([
        {icon: '↗', label: 'Open', run: () => ws.openRow(r, rerender)},
        {icon: '⧉', label: 'Duplicate', run: () => addRow({...structuredClone(r.props || {}), title: r.title}, false)},
        {icon: '🗑', label: 'Move to Trash', danger: true, run: () => { schedule('row', r, {deleted_at: new Date().toISOString()}, 0); drawBody(); }},
      ]), {width: 200, align: 'right'});
    }
  };

  // option editor shared by property menu and the cell picker
  function optionsEditor(pr, onChange) {
    const box = h('div', {class: 'db-opts'});
    const draw = () => {
      box.replaceChildren(...(pr.options || []).map((o, i) => {
        const [bg, ink] = OPTION_COLORS[o.color] || OPTION_COLORS.gray;
        const name = h('input', {value: o.name, 'aria-label': 'Option name', style: `background:${bg};color:${ink}`});
        name.addEventListener('change', () => { o.name = name.value.trim().slice(0, 80) || o.name; onChange(); });
        const col = btn('●', () => { o.color = COLOR_NAMES[(COLOR_NAMES.indexOf(o.color) + 1) % COLOR_NAMES.length]; onChange(); draw(); }, 'db-opt-col', 'Change colour');
        col.style.color = ink;
        const up = i ? btn('↑', () => { pr.options.splice(i - 1, 0, pr.options.splice(i, 1)[0]); onChange(); draw(); }, 'ws-iconbtn small', 'Move up') : h('span', {class: 'sp'});
        const del = btn('×', () => { pr.options.splice(i, 1); onChange(); draw(); }, 'ws-iconbtn small', 'Delete option');
        return h('div', {class: 'db-opt-row'}, col, name, up, del);
      }), btn('+ Add option', () => { (pr.options ||= []).push(opt('Option ' + ((pr.options.length || 0) + 1), nextColor(pr.options))); onChange(); draw(); box.querySelector('.db-opt-row:last-of-type input')?.select(); }, 'ws-btn small'));
    };
    draw(); return box;
  }

  function valueChip(r, pr) {
    const v = valueOf(r, pr);
    if (hasOptions(pr.type)) {
      const ids = Array.isArray(v) ? v : v ? [v] : [];
      return h('span', {class: 'chips'}, ids.map(id => { const o = (pr.options || []).find(x => x.id === id); if (!o) return ''; const [bg, ink] = OPTION_COLORS[o.color] || OPTION_COLORS.gray; return h('span', {class: 'opt', style: `background:${bg};color:${ink}`, text: o.name}); }));
    }
    if (pr.type === 'checkbox') return h('span', {class: 'opt plain', text: '☑ ' + pr.name});
    if (pr.type === 'person') return h('span', {class: 'person'}, h('i', {'aria-hidden': 'true', text: (String(v).trim()[0] || '?').toUpperCase()}), h('u', {text: String(v)}));
    if (pr.type === 'relation') return h('span', {class: 'person rel'}, ...[].concat(v).map(id => { const rec = lookup(pr.target, id); return rec ? h('u', {text: '↗ ' + (rec.name || rec.title)}) : ''; }));
    if (pr.type === 'date') return h('span', {class: 'datev' + (String(v) < ctx.today() ? ' late' : ''), text: new Intl.DateTimeFormat('en-IN', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}).format(new Date(v + 'T00:00:00Z'))});
    return h('span', {class: 'opt plain', text: displayValue(r, pr, lookup)});
  }

  // cell / property editors (grid cells and the row peek)
  function cellEditor(r, pr, {compact} = {}) {
    const set = val => ws._setProp(r, pr, val);
    const v = valueOf(r, pr);
    switch (pr.type) {
      case 'title': case 'text': case 'email': case 'phone': case 'person': {
        const inp = h('input', {class: 'cell-in' + (pr.type === 'title' ? ' title' : ''), value: v ?? '', type: pr.type === 'email' ? 'email' : pr.type === 'phone' ? 'tel' : 'text', placeholder: compact ? '' : 'Empty', 'aria-label': pr.name, list: pr.type === 'person' ? 'ws-people' : null});
        inp.addEventListener('input', () => set(inp.value));
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const tr = inp.closest('tr'); const next = tr?.nextElementSibling?.querySelectorAll('td')[[...tr.children].indexOf(inp.closest('td'))]?.querySelector('input'); next ? next.focus() : inp.blur(); } });
        return inp;
      }
      case 'number': {
        const inp = h('input', {class: 'cell-in num', value: v ?? '', inputmode: 'decimal', placeholder: compact ? '' : 'Empty', 'aria-label': pr.name});
        inp.addEventListener('change', () => { set(inp.value); inp.value = r.props?.[pr.id] ?? ''; });
        return inp;
      }
      case 'url': {
        const inp = h('input', {class: 'cell-in', value: v ?? '', type: 'url', placeholder: compact ? '' : 'Empty', 'aria-label': pr.name});
        inp.addEventListener('change', () => { set(inp.value); inp.value = r.props?.[pr.id] ?? ''; });
        return h('span', {class: 'cell-url'}, inp, v ? h('a', {href: v, target: '_blank', rel: 'noopener noreferrer', title: 'Open link', 'aria-label': 'Open link'}, '↗') : '');
      }
      case 'date': {
        const inp = h('input', {class: 'cell-in', type: 'date', value: v || '', 'aria-label': pr.name});
        if (v && v < ctx.today()) inp.classList.add('late');
        inp.addEventListener('change', () => set(inp.value));
        return inp;
      }
      case 'checkbox': {
        const c = h('input', {type: 'checkbox', class: 'cell-check', 'aria-label': pr.name}); c.checked = v === true;
        c.addEventListener('change', () => set(c.checked));
        return c;
      }
      case 'select': case 'status': case 'multi': {
        const b = h('button', {type: 'button', class: 'cell-btn', 'aria-label': pr.name});
        const draw = () => { const val = r.props?.[pr.id]; b.replaceChildren(valueChip(r, pr)); if (!val || (Array.isArray(val) && !val.length)) b.append(h('span', {class: 'ph', text: compact ? '' : 'Empty'})); };
        draw();
        b.addEventListener('click', () => optionPicker(b, r, pr, draw));
        return b;
      }
      case 'relation': {
        const b = h('button', {type: 'button', class: 'cell-btn', 'aria-label': pr.name});
        const draw = () => { const ids = r.props?.[pr.id] || []; b.replaceChildren(...ids.map(id => { const rec = lookup(pr.target, id); return rec ? h('span', {class: 'opt rel', text: '↗ ' + (rec.name || rec.title)}) : ''; })); if (!ids.length) b.append(h('span', {class: 'ph', text: compact ? '' : 'Empty'})); };
        draw();
        b.addEventListener('click', () => {
          const sel = [...(r.props?.[pr.id] || [])];
          ws.pickRecord(b, pr.target, (t, rec) => { const i = sel.indexOf(rec.id); const next = i < 0 ? [...sel, rec.id] : sel.filter(x => x !== rec.id); set(next); draw(); }, {multi: true, selected: sel});
        });
        return b;
      }
      default: return h('span', {class: 'cell-ro', text: displayValue(r, pr, lookup)});
    }
  }
  function optionPicker(anchor, r, pr, redraw) {
    const multi = pr.type === 'multi';
    const inp = h('input', {type: 'search', placeholder: multi ? 'Search or add options' : 'Search or add an option', 'aria-label': 'Option'});
    const list = h('div', {class: 'ws-menu ws-scroll'});
    const page = pages().find(x => x.id === r.db_id);
    const draw = () => {
      const q = inp.value.trim().toLowerCase();
      const cur = [].concat(r.props?.[pr.id] || []);
      const opts = (pr.options || []).filter(o => o.name.toLowerCase().includes(q));
      list.replaceChildren(...opts.map(o => {
        const [bg, ink] = OPTION_COLORS[o.color] || OPTION_COLORS.gray;
        return h('button', {type: 'button', class: 'ws-menu-i' + (cur.includes(o.id) ? ' on' : ''), onclick: () => choose(o.id)}, h('span', {class: 'mi', text: cur.includes(o.id) ? '✓' : ''}), h('span', {class: 'opt', style: `background:${bg};color:${ink}`, text: o.name}));
      }));
      if (q && !(pr.options || []).some(o => o.name.toLowerCase() === q)) list.append(h('button', {type: 'button', class: 'ws-menu-i', onclick: () => create()}, h('span', {class: 'mi', text: '+'}), h('span', {class: 'ml', text: 'Create “' + inp.value.trim() + '”'})));
      if (cur.length) list.append(h('hr'), h('button', {type: 'button', class: 'ws-menu-i', onclick: () => { ws._setProp(r, pr, multi ? [] : null); redraw(); draw(); if (!multi) closePop(); }}, h('span', {class: 'mi', text: '✕'}), h('span', {class: 'ml', text: 'Clear'})));
      list.append(h('hr'), h('button', {type: 'button', class: 'ws-menu-i', onclick: () => { closePop(); popover(anchor, h('div', {class: 'db-pm'}, h('div', {class: 'ws-menu-h', text: pr.name + ' options'}), optionsEditor(pr, () => { saveDb(page); redraw(); })), {width: 300}); }}, h('span', {class: 'mi', text: '✎'}), h('span', {class: 'ml', text: 'Edit options'})));
    };
    const choose = id => {
      const cur = [].concat(r.props?.[pr.id] || []);
      if (multi) ws._setProp(r, pr, cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]);
      else ws._setProp(r, pr, cur[0] === id ? null : id);
      redraw(); if (multi) { inp.value = ''; draw(); } else closePop();
    };
    const create = () => { const o = opt(inp.value.trim().slice(0, 80), nextColor(pr.options)); (pr.options ||= []).push(o); saveDb(page, 0); inp.value = ''; choose(o.id); };
    inp.addEventListener('input', draw);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const q = inp.value.trim().toLowerCase(); const hit = (pr.options || []).find(o => o.name.toLowerCase() === q) || (pr.options || []).find(o => o.name.toLowerCase().includes(q)); if (q && !hit) create(); else if (hit) choose(hit.id); } });
    draw(); popover(anchor, h('div', {}, inp, list), {width: 260});
  }

  // ── row side peek ────────────────────────────────────────────────────
  let peek = null;
  ws.openRow = (r, onClose) => {
    const p = ws.page(r.db_id); if (!p) return;
    p.db = normalizeDb(p.db);
    peek?.close();
    const shade = h('div', {class: 'ws-peek-shade'});
    const panel = h('aside', {class: 'ws-peek', role: 'dialog', 'aria-label': r.title || 'Row'});
    const close = () => { shade.remove(); panel.remove(); document.removeEventListener('keydown', esc, true); peek = null; onClose?.(); if (current.pageId === p.id) ws.renderCurrent(); };
    const esc = e => {
      if (e.key !== 'Escape' || openPop) return;
      e.preventDefault();
      const focused = panel.querySelector('.ed:focus, input:focus, textarea:focus');
      if (focused) focused.blur(); else close();
    };
    shade.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc, true);
    const props = h('div', {class: 'peek-props'});
    const drawProps = () => props.replaceChildren(...p.db.props.filter(pr => pr.type !== 'title').map(pr => {
      const lb = btn('', () => {}, 'peek-l'); lb.append(h('span', {class: 'pi', text: typeIcon(pr.type)}), h('span', {text: pr.name})); lb.disabled = true;
      return h('div', {class: 'peek-row'}, lb, h('div', {class: 'peek-v c-' + pr.type}, cellEditor(r, pr)));
    }));
    const t = h('textarea', {class: 'peek-title', rows: 1, placeholder: 'Untitled', 'aria-label': 'Title'}); t.value = r.title || '';
    const fit = () => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };
    t.addEventListener('input', () => { schedule('row', r, {title: t.value.replace(/\n/g, ' ').slice(0, 500)}); fit(); });
    t.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ed.focusNear(0, 1); } });
    const edHost = h('div', {class: 'peek-body'});
    const more = btn('⋯', () => popover(more, menuList([
      {icon: '🗑', label: 'Move to Trash', danger: true, run: () => { schedule('row', r, {deleted_at: new Date().toISOString()}, 0); close(); }},
    ]), {width: 200, align: 'right'}), 'ws-iconbtn', 'Row options');
    panel.append(h('div', {class: 'peek-bar'}, btn('»', close, 'ws-iconbtn', 'Close'), h('span', {class: 'ws-muted', text: 'In ' + title(p)}), h('span', {class: 'ws-status'}), more),
      h('div', {class: 'peek-in'}, t, props, h('hr'), edHost));
    document.body.append(shade, panel);
    drawProps(); fit();
    const ed = new Editor(edHost, {blocks: r.blocks?.length ? r.blocks : [{id: uid(), type: 'p', html: '', indent: 0}], ws, ownerId: p.id, compact: true, onChange: blocks => schedule('row', r, {blocks})});
    peek = {close};
    setTimeout(() => { if (!r.title) t.focus(); }, 0);
  };

  ws.searchItems = q => {
    const s = q.toLowerCase();
    return [...pages().filter(p => live(p) && (title(p).toLowerCase().includes(s) || String(p.body || '').toLowerCase().includes(s))).map(p => ({key: 'pages', row: p, label: (icon(p) ? icon(p) + ' ' : '') + title(p)})),
      ...rowsAll().filter(r => live(r) && live(ws.page(r.db_id)) && (r.title || '').toLowerCase().includes(s)).map(r => ({key: 'db_rows', row: r, label: '▤ ' + (r.title || 'Untitled') + ' · ' + title(ws.page(r.db_id))}))];
  };

  // people datalist for person properties
  const people = h('datalist', {id: 'ws-people'}); document.body.append(people);
  ws.refreshPeople = () => people.replaceChildren(...ctx.owners().map(n => h('option', {value: n})));

  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !e.target.closest?.('.ws-ed')) { e.preventDefault(); ws.quickFind(); }
  });
  return ws;
}

// ── templates (page bodies use the same plain-text syntax as textToBlocks) ──
const T = (name, icon, desc, body, cover) => ({name, icon, desc, body, cover});
export const TEMPLATES = [
  T('Operations Home', '🧭', 'Daily checklist and links for the team', '## Today\n- [ ] Open Focus and work the top five\n- [ ] Review new enquiries in Intake Review and assign owners\n- [ ] Check today’s calls, meetings and proof deadlines\n- [ ] Clear blockers in Waiting / blocked\n## Weekly\n- [ ] Review the Leads board and move stale deals\n- [ ] Check invoices with a balance due this week\n- [ ] Update SOPs that changed\n## How we work\nUse Tasks for internal work. Give every commitment an owner and a date. Keep client follow-ups on the lead record.', 'navy'),
  T('SOP · Lead to delivery', '📋', 'Step-by-step from enquiry to invoice', '## Purpose\nOne way to take a client from enquiry to delivery without dropping details.\n## Steps\n1. Open the lead. Confirm service, quantity, delivery location, deadline and owner.\n2. Record specs and the next action. Packaging: size, material, finish and artwork. Books: trim size, pages, binding and quantity.\n3. Save the quote link and sent date. Move the lead to Quote Sent; the follow-up task is created for you.\n4. After approval, record the production owner, proof deadline and dispatch date.\n5. Save final approval, tracking and the invoice reference on the client record.\n## Checklist\n- [ ] Quote saved and sent\n- [ ] Approval recorded with date\n- [ ] Production job created\n- [ ] Invoice raised', 'slate'),
  T('Meeting notes', '💬', 'Attendees, decisions and actions', '## Attendees\n- \n## Agenda\n1. \n## Decisions\n- \n## Action items\n- [ ] Owner · task · due date\n## Open questions\n- '),
  T('Project brief', '🎯', 'Objective, scope, deliverables, approvals', '## Objective\nWhat success looks like for the client.\n## Scope\n- In scope\n- Out of scope\n## Deliverables\n- [ ] \n## Specifications\nSizes, materials, finishes, page count, quantities.\n## Timeline\n- Proof by:\n- Delivery by:\n## Approvals\nApprover, revision and date for each sign-off.', 'blue'),
  T('Brand book', '🎨', 'Palette, type, assets and approvals', '## Brand\nWebsite · meridiangray.in\nServices · websites, CRM and ERP, automation, marketing, print and publishing\n## Palette\nLink the approved swatches.\n## Typography\nLink the approved typefaces and licences.\n## Assets\n- Master logos\n- Quote templates\n- Packaging reference files\n## Approvals\nAdd an approver, version and date for each approved asset.', 'mist'),
  T('Daily update', '🗓️', 'Progress, blockers, tomorrow', '## Progress\n- \n## Blockers\n- \n## Tomorrow\n- [ ] '),
  T('Weekly review', '📈', 'Wins, numbers and next week', '## Wins\n- \n## Numbers\n- New leads:\n- Quotes sent:\n- Won:\n- Collected:\n## Problems\n- \n## Next week\n- [ ] ', 'steel'),
  {name: 'Task tracker', icon: '✅', desc: 'Status, owner, priority, due date · board and calendar', db: () => {
    const {db} = newDatabase('', 'tracker');
    db.props[1].options = [opt('Not started', 'yellow'), opt('In progress', 'blue'), opt('Pending', 'orange'), opt('Completed', 'green')];
    const owner = newProp('person', 'Owner', db.props); const pri = newProp('select', 'Priority', db.props);
    pri.options = [opt('High', 'rose'), opt('Medium', 'yellow'), opt('Low', 'gray')];
    db.props[2].name = 'Due';
    db.props.push(owner, pri); return db;
  }, rows: db => { const [, st, due, , pri] = db.props; const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
    return [{title: 'Send revised dieline', props: {[st.id]: st.options[1].id, [due.id]: d(1), [pri.id]: pri.options[0].id}}, {title: 'Book print slot', props: {[st.id]: st.options[0].id, [due.id]: d(3), [pri.id]: pri.options[1].id}}, {title: 'Archive old artwork', props: {[st.id]: st.options[3].id, [pri.id]: pri.options[2].id}}]; }},
  {name: 'Content calendar', icon: '📣', desc: 'Posts by channel and publish date', db: () => {
    const {db} = newDatabase('', 'tracker'); db.props[1].name = 'Stage'; db.props[1].options = [opt('Idea', 'gray'), opt('Drafting', 'yellow'), opt('Scheduled', 'blue'), opt('Published', 'green')]; db.props[2].name = 'Publish date';
    const ch = newProp('multi', 'Channel', db.props); ch.options = [opt('Instagram', 'pink'), opt('LinkedIn', 'blue'), opt('Blog', 'purple'), opt('Email', 'orange')];
    db.props.push(ch); db.views[1].name = 'Pipeline'; return db; }},
  {name: 'Vendors', icon: '🏭', desc: 'Suppliers, contacts and ratings', db: () => {
    const {db} = newDatabase('', 'blank');
    const cat = newProp('select', 'Category', db.props); cat.options = [opt('Printing', 'blue'), opt('Packaging', 'green'), opt('Paper', 'yellow'), opt('Courier', 'orange')];
    db.props.push(cat, newProp('person', 'Contact', db.props), newProp('phone', 'Phone', db.props), newProp('url', 'Website', db.props));
    const rating = newProp('number', 'Rating', db.props); db.props.push(rating);
    db.views.push({id: 'vb', name: 'By category', type: 'board', groupBy: cat.id, sort: [], filters: [], hidden: []}); return db; }},
  {name: 'Client onboarding', icon: '🤝', desc: 'Kickoff checklist per client, linked to Accounts', db: () => {
    const {db} = newDatabase('', 'tracker'); db.props[1].options = [opt('Signed', 'gray'), opt('Kickoff booked', 'yellow'), opt('Access received', 'blue'), opt('Live', 'green')]; db.props[2].name = 'Kickoff';
    const client = newProp('relation', 'Client', db.props); client.target = 'companies';
    db.props.push(client, newProp('person', 'Owner', db.props)); return db; }},
];
