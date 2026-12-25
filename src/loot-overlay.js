import { marketId, itemNames, tierLabel } from './item-search.js';
import { translate, normalizeLanguage } from './i18n.js';
import { readPerfPrefs, PERF_PREFS_KEY, perfDelay, createAdaptiveTimer } from './perf.js';

const root = document.getElementById('loot-root');
const stage = document.getElementById('loot-stage');
const feed = document.getElementById('loot-feed');
const title = document.getElementById('loot-title');
const collapsedLabel = document.getElementById('loot-collapsed-label');
const collapsedName = document.getElementById('loot-collapsed-name');
const collapsedQty = document.getElementById('loot-collapsed-qty');
const editBar = document.getElementById('loot-edit');
const editText = document.getElementById('loot-edit-text');
const editHint = document.getElementById('loot-edit-hint');
const editDone = document.getElementById('loot-edit-done');
const resizeHandle = document.getElementById('loot-resize');
const previewNames = Array.from(document.querySelectorAll('[data-preview-name]'));
const previewSubs = Array.from(document.querySelectorAll('[data-preview-sub]'));
const hosted = !!(window.chrome && window.chrome.webview);
const LEAVE_MS = 2520;
const CLEAR_MS = 480;
const localIcons = new Set(['T4_BAG', 'T4_CLOTH', 'T4_LEATHER', 'T4_METALBAR', 'T4_WOOD', 'T4_MAIN_SWORD', 'T4_MAIN_FIRESTAFF', 'T4_2H_BOW', 'T4_MAIN_HOLYSTAFF', 'T4_2H_INFERNOSTAFF', 'T4_2H_CLEAVER_HELL', 'T4_2H_CLAYMORE']);

let language = 'en';
try { language = normalizeLanguage(localStorage.getItem('avalon-language')); } catch { }
let localized = {};
let english = {};
const items = new Map();
const seen = new Set();
let leaveTimer = null;
let clearTimer = null;
let lastHeight = 0;
let heightFrame = 0;
let editing = false;
let collapsed = false;
let simpleUi = false;
let perfPrefs = readPerfPrefs();
let simpleRaw = null, perfRaw = null, noAnim = false;
let maxRows = 5;
let latestRow = null;
let corner = 'br';
let resizing = false, dragging = false, pointerMode = '', dragId = null, lastX = 0, lastY = 0, accX = 0, accY = 0;
let localDragPosition = false;
let stateBusy = false;
let lootEnabled = false;
let feedArmed = false;
let feedAfter = 0;
let feedBusy = false;
let uiScale = 1, lastScaleMsg = -1e9;

function post(message) {
  try { window.chrome && window.chrome.webview && window.chrome.webview.postMessage(message); } catch { }
}

function setUiScale(next) {
  const value = Math.round(Math.min(2, Math.max(0.5, Number(next) || 1)) * 100) / 100;
  if (Math.abs(value - uiScale) < 0.001) return;
  uiScale = value;
  document.documentElement.style.setProperty('--ui-scale', String(value));
  postHeight();
  scheduleHeight();
}

function postHeight() {
  heightFrame = 0;
  if (!stage) return;
  const height = Math.min(620, Math.max(40, Math.ceil(stage.offsetHeight / uiScale)));
  if (height === lastHeight) return;
  lastHeight = height;
  post('h:' + height);
}

function scheduleHeight() {
  if (heightFrame) return;
  heightFrame = requestAnimationFrame(postHeight);
}

function labelFor(row) {
  const id = typeof row?.itemId === 'string' ? row.itemId : '';
  if (id) {
    const pair = itemNames(id, localized, english);
    const text = pair[language === 'ru' ? 1 : 0];
    if (text) return text;
  }
  return translate('Предмет #', language) + (row?.itemIndex ?? '—');
}

function subFor(row) {
  const id = typeof row?.itemId === 'string' ? row.itemId : '';
  return id ? tierLabel(id) : '';
}

function iconFor(row, icon) {
  icon.classList.add('image-missing');
  const raw = typeof row?.itemId === 'string' ? row.itemId : '';
  if (!raw) return;
  const id = marketId(raw);
  if (!/^[A-Z0-9_@.-]{2,100}$/.test(id)) return;
  const img = document.createElement('img');
  img.alt = '';
  img.decoding = 'async';
  img.addEventListener('error', () => icon.classList.add('image-missing'));
  img.src = localIcons.has(id) ? '/assets/' + id + '.png' : '/item-image/' + encodeURIComponent(id);
  icon.insertBefore(img, icon.firstChild);
  icon.classList.remove('image-missing');
}

function buildRow(row) {
  const el = document.createElement('div');
  el.className = 'loot-row';
  el.dataset.lootId = String(row.id);
  const icon = document.createElement('span');
  icon.className = 'loot-icon';
  icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10l4 6-9 12L3 9z M3 9h18 M9 3l3 18 M15 3l-3 18"/></svg>';
  iconFor(row, icon);
  const main = document.createElement('span');
  main.className = 'loot-main';
  const name = document.createElement('b');
  name.className = 'loot-name';
  const sub = document.createElement('small');
  sub.className = 'loot-sub';
  main.append(name, sub);
  el.append(icon, main);
  const quantity = Math.round(Number(row.quantity) || 0);
  let qty = null;
  if (quantity > 1) {
    qty = document.createElement('span');
    qty.className = 'loot-qty';
    qty.textContent = '×' + quantity;
    el.append(qty);
  }
  const entry = { row, name, sub, icon };
  items.set(String(row.id), entry);
  applyLabels(entry);
  return el;
}

function applyLabels(entry) {
  entry.name.textContent = labelFor(entry.row);
  entry.sub.textContent = subFor(entry.row);
}

function setCorner(next) {
  const value = ['tr', 'tl', 'br', 'bl'].includes(next) ? next : 'br';
  if (value === corner && document.body.dataset.corner === value) return;
  corner = value;
  document.body.dataset.corner = corner;
}

function refreshLabels() {
  document.documentElement.lang = language;
  if (title) title.textContent = translate('Подобрано', language);
  if (collapsedLabel) collapsedLabel.textContent = translate('Подобрано', language);
  if (editText) editText.textContent = translate('Перетащите окошко мышью', language);
  if (editHint) editHint.textContent = translate('Потяните за уголок, чтобы изменить размер', language);
  if (editDone) editDone.textContent = translate('Готово', language);
  const names = [translate('Пример предмета', language), translate('Пример ресурса', language)];
  const preview = translate('Предпросмотр', language);
  const subs = ['T5 · ' + preview, 'T6 · ' + preview];
  previewNames.forEach((el, index) => { el.textContent = names[index] || names[0]; });
  previewSubs.forEach((el, index) => { el.textContent = subs[index] || subs[0]; });
  for (const entry of items.values()) applyLabels(entry);
  updateCollapsedStrip();
}

function updateCollapsedStrip() {
  if (collapsedName) collapsedName.textContent = latestRow ? labelFor(latestRow) : '';
  if (collapsedQty) {
    const quantity = Math.round(Number(latestRow?.quantity) || 0);
    collapsedQty.textContent = quantity > 1 ? '×' + quantity : '';
  }
}

function applyCollapsed(active) {
  const next = active === true;
  if (next === collapsed && document.body.classList.contains('collapsed') === next) return;
  collapsed = next;
  document.body.classList.toggle('collapsed', collapsed);
  scheduleHeight();
}

function readSimpleUi() {
  try { return localStorage.getItem('avalon-simplified-ui') === '1'; } catch { return false; }
}

function applySimpleUi(active) {
  const next = active === true;
  if (next === simpleUi && document.documentElement.classList.contains('simple-ui') === next) return;
  simpleUi = next;
  document.documentElement.classList.toggle('simple-ui', simpleUi);
}

function applyAnimations(active) {
  const next = active === true;
  if (next === noAnim && document.documentElement.classList.contains('no-anim') === next) return;
  noAnim = next;
  document.documentElement.classList.toggle('no-anim', noAnim);
}

function syncUiPrefs() {
  let simpleValue = '', perfValue = '';
  try {
    simpleValue = localStorage.getItem('avalon-simplified-ui') || '';
    perfValue = localStorage.getItem(PERF_PREFS_KEY) || '';
  } catch { }
  if (simpleValue !== simpleRaw) {
    simpleRaw = simpleValue;
    applySimpleUi(readSimpleUi());
  }
  if (perfValue !== perfRaw) {
    perfRaw = perfValue;
    perfPrefs = readPerfPrefs();
  }
  applyAnimations(perfPrefs.animations === false);
}

function applyEditing(active) {
  const next = active === true;
  if (next === editing) return;
  if (!next && pointerMode) finishInteraction();
  editing = next;
  document.documentElement.classList.toggle('editing', editing);
  document.body.classList.toggle('editing', editing);
  if (editBar) editBar.hidden = !editing;
  if (root) root.classList.toggle('editing', editing);
  refreshLabels();
  scheduleHeight();
}

function armLeave() {
  if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = null; }
  if (clearTimer) { clearTimeout(clearTimer); clearTimer = null; }
  leaveTimer = setTimeout(() => {
    leaveTimer = null;
    if (!items.size) return;
    root.classList.add('leaving');
    clearTimer = setTimeout(() => {
      clearTimer = null;
      clearRows();
    }, CLEAR_MS);
  }, LEAVE_MS);
}

function addRow(row) {
  if (!row || typeof row !== 'object') return;
  if (row.id === undefined || row.id === null) return;
  const key = String(row.id);
  if (seen.has(key)) return;
  if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = null; }
  root.classList.remove('leaving');
  seen.add(key);
  while (items.size >= maxRows) {
    const oldest = items.keys().next().value;
    const entry = items.get(oldest);
    if (entry?.el?.parentNode) entry.el.parentNode.removeChild(entry.el);
    items.delete(oldest);
  }
  const el = buildRow(row);
  const entry = items.get(key);
  if (entry) entry.el = el;
  feed.append(el);
  latestRow = row;
  updateCollapsedStrip();
  root.classList.remove('empty');
  armLeave();
  scheduleHeight();
  post('loot-active');
}

function clearRows() {
  if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = null; }
  if (clearTimer) { clearTimeout(clearTimer); clearTimer = null; }
  root.classList.remove('leaving');
  for (const entry of items.values()) if (entry?.el?.parentNode) entry.el.parentNode.removeChild(entry.el);
  items.clear();
  seen.clear();
  feed.replaceChildren();
  latestRow = null;
  updateCollapsedStrip();
  root.classList.add('empty');
  scheduleHeight();
}

function applyRows(next) {
  const numeric = Number(next);
  const value = Number.isFinite(numeric) ? Math.min(5, Math.max(1, Math.round(numeric))) : 5;
  if (value === maxRows) return;
  maxRows = value;
  while (items.size > maxRows) {
    const oldest = items.keys().next().value;
    const entry = items.get(oldest);
    if (entry?.el?.parentNode) entry.el.parentNode.removeChild(entry.el);
    items.delete(oldest);
  }
  scheduleHeight();
}

function handleMessage(raw) {
  let data = raw;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { return; }
  }
  if (!data || typeof data !== 'object') return;
  if (data.type === 'clear') { clearRows(); return; }
  if (data.type === 'loot') { addRow(data.row); return; }
  if (data.type === 'scale') { lastScaleMsg = performance.now(); setUiScale(data.scaleY); return; }
  if (data.type === 'edit') {
    if (typeof data.corner === 'string') { localDragPosition = false; setCorner(data.corner); }
    if (typeof data.collapsed === 'boolean') applyCollapsed(data.collapsed);
    if (typeof data.rows === 'number') applyRows(data.rows);
    applyEditing(data.active === true);
    return;
  }
}

if (window.chrome && window.chrome.webview) {
  window.chrome.webview.addEventListener('message', event => handleMessage(event.data));
}

function syncLanguage() {
  let next = 'en';
  try { next = normalizeLanguage(localStorage.getItem('avalon-language')); } catch { }
  if (next !== language) { language = next; refreshLabels(); scheduleHeight(); }
}

async function pollState() {
  if (stateBusy || document.hidden) return;
  stateBusy = true;
  try {
    const [cfg, edit] = await Promise.all([
      fetch('/api/overlay/config').then(res => res.json()),
      fetch('/api/overlay/loot-edit').then(res => res.json())
    ]);
    const loot = cfg?.loot;
    if (loot) {
      const positioned = typeof loot.x === 'number' && typeof loot.y === 'number';
      if (!pointerMode) {
        if (positioned) { localDragPosition = false; setCorner('tl'); }
        else if (!localDragPosition) setCorner(loot.corner);
      }
      applyCollapsed(loot.collapsed === true);
      applyRows(loot.rows);
      syncUiPrefs();
      if (!pointerMode && performance.now() - lastScaleMsg > 1500) setUiScale(loot.scaleY);
    }
    applyEditing(cfg?.loot?.enabled === true && edit?.active === true);
    lootEnabled = cfg?.loot?.enabled === true;
    if (!lootEnabled) feedArmed = false;
  } catch { }
  stateBusy = false;
}

// Rows also arrive over WebView2 messages; this feed keeps the overlay working even if a message is missed.
async function pollLoot() {
  if (feedBusy || !lootEnabled || document.hidden) return;
  feedBusy = true;
  try {
    const res = await fetch('/api/overlay/loot-feed?after=' + feedAfter).then(r => r.json());
    if (res && typeof res === 'object') {
      const cursorRaw = Number(res.cursor);
      const cursor = Number.isFinite(cursorRaw) ? Math.max(0, Math.trunc(cursorRaw)) : feedAfter;
      if (!feedArmed) {
        feedArmed = true;
        feedAfter = Math.max(feedAfter, cursor);
      } else {
        if (cursor < feedAfter) feedAfter = cursor;
        if (Array.isArray(res.rows)) for (const row of res.rows) addRow(row);
        feedAfter = Math.max(feedAfter, cursor);
      }
    }
  } catch { }
  feedBusy = false;
}

document.addEventListener('pointerdown', event => {
  if (!editing || event.button !== 0 || pointerMode) return;
  if (event.target?.closest?.('button')) return;
  const resize = event.target === resizeHandle;
  if (resize) resizing = true; else { dragging = true; localDragPosition = true; setCorner('tl'); }
  pointerMode = resize ? 'r' : 'd';
  dragId = event.pointerId;
  lastX = event.screenX;
  lastY = event.screenY;
  accX = 0;
  accY = 0;
  document.body.classList.toggle('dragging', dragging);
  event.preventDefault();
  try { document.documentElement.setPointerCapture(event.pointerId); } catch { }
});

document.addEventListener('pointermove', event => {
  if (!pointerMode || event.pointerId !== dragId) return;
  accX += event.screenX - lastX;
  accY += event.screenY - lastY;
  lastX = event.screenX;
  lastY = event.screenY;
  const dx = Math.trunc(accX), dy = Math.trunc(accY);
  if (!dx && !dy) return;
  accX -= dx;
  accY -= dy;
  post(pointerMode + ':' + dx + ':' + dy);
}, { passive: true });

function finishInteraction() {
  if (!pointerMode) return;
  const mode = pointerMode;
  pointerMode = '';
  resizing = false;
  dragging = false;
  dragId = null;
  document.body.classList.remove('dragging');
  post(mode + ':end');
  scheduleHeight();
}

function endPointer(event) {
  if (!pointerMode || event.pointerId !== dragId) return;
  finishInteraction();
}
document.addEventListener('pointerup', endPointer);
document.addEventListener('pointercancel', endPointer);

if (editDone) editDone.addEventListener('click', async () => {
  editDone.blur();
  try {
    const result = await fetch('/api/overlay/loot-edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: false })
    }).then(res => res.json());
    applyEditing(result?.active === true);
  } catch { applyEditing(false); }
});

Promise.all([
  fetch('/data/item-names.json').then(res => res.json()).catch(() => ({})),
  fetch('/data/names.json').then(res => res.json()).catch(() => ({}))
]).then(([pair, fallback]) => {
  localized = pair && typeof pair === 'object' ? pair : {};
  english = fallback && typeof fallback === 'object' ? fallback : {};
  refreshLabels();
  scheduleHeight();
});

refreshLabels();
document.body.dataset.corner = corner;
const languageTimer = createAdaptiveTimer(() => syncLanguage(), () => perfDelay(perfPrefs, 'ui'));
const stateTimer = createAdaptiveTimer(() => pollState(), () => perfDelay(perfPrefs, 'state'));
const lootTimer = createAdaptiveTimer(() => pollLoot(), () => perfDelay(perfPrefs, 'loot'));
const timers = [languageTimer, stateTimer, lootTimer];
const startTimers = () => { for (const timer of timers) timer.start(); };
const stopTimers = () => { for (const timer of timers) timer.stop(); };
const rescheduleTimers = () => { for (const timer of timers) timer.reschedule(); };
syncUiPrefs();
window.addEventListener('storage', event => {
  if (event.key !== 'avalon-simplified-ui' && event.key !== PERF_PREFS_KEY) return;
  syncUiPrefs();
  if (event.key === PERF_PREFS_KEY) rescheduleTimers();
});
if (window.ResizeObserver) new ResizeObserver(scheduleHeight).observe(stage || root);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { stopTimers(); return; }
  syncUiPrefs();
  syncLanguage();
  void pollState();
  void pollLoot();
  startTimers();
});
void pollState();
if (!document.hidden) startTimers();
scheduleHeight();
