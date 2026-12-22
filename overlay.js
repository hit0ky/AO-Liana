import { overlayBody, OVERLAY_SCALE_MIN, OVERLAY_SCALE_MAX } from './overlay-view.js';

const root = document.getElementById('overlay-body');
const moveBar = document.getElementById('ov-move');
const moveText = document.getElementById('ov-move-text');
const moveDone = document.getElementById('ov-move-done');
const zoomTitle = document.getElementById('ov-zoom-title');
const zoomLabel = document.getElementById('ov-zoom-label');
const zoomOut = document.getElementById('ov-zoom-out');
const zoomIn = document.getElementById('ov-zoom-in');
let zones = {}, config = null, state = null, language = 'ru', lastHeight = 0, detectedZone = '', moveMode = false, lastHtml = '';
try { if (localStorage.getItem('avalon-language') === 'en') language = 'en'; } catch { }

function scaleOf(cfg) {
  const value = Number(cfg?.scale);
  return Number.isFinite(value) ? Math.round(Math.max(OVERLAY_SCALE_MIN, Math.min(OVERLAY_SCALE_MAX, value)) * 100) / 100 : 1;
}

function updateZoom() {
  const scale = scaleOf(config);
  const percent = Math.round(scale * 100);
  if (zoomLabel) zoomLabel.textContent = percent + '%';
  if (zoomOut) zoomOut.disabled = scale <= OVERLAY_SCALE_MIN + 0.001;
  if (zoomIn) zoomIn.disabled = scale >= OVERLAY_SCALE_MAX - 0.001;
  if (zoomTitle) zoomTitle.textContent = language === 'en' ? 'Scale' : 'Масштаб';
  const outLabel = language === 'en' ? 'Shrink overlay' : 'Уменьшить оверлей';
  const inLabel = language === 'en' ? 'Enlarge overlay' : 'Увеличить оверлей';
  if (zoomOut) { zoomOut.title = outLabel; zoomOut.setAttribute('aria-label', outLabel); }
  if (zoomIn) { zoomIn.title = inLabel; zoomIn.setAttribute('aria-label', inLabel); }
}

async function stepScale(direction) {
  if (!config) return;
  const current = Math.round(scaleOf(config) * 100);
  const next = Math.max(Math.round(OVERLAY_SCALE_MIN * 100), Math.min(Math.round(OVERLAY_SCALE_MAX * 100), current + direction * 5)) / 100;
  if (next === current / 100) return;
  try {
    const updated = await fetch('/api/overlay/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scale: next })
    }).then(res => res.json());
    if (updated && typeof updated === 'object') { config = updated; updateZoom(); render(); }
  } catch { }
}

function post(message) {
  try { window.chrome && window.chrome.webview && window.chrome.webview.postMessage(message); } catch { }
}

function postHeight() {
  if (dragging || !root) return;
  let content = root.getBoundingClientRect().height;
  if (moveBar && !moveBar.hidden) content += moveBar.getBoundingClientRect().height + 8;
  if (!content) return;
  const height = Math.min(720, Math.max(40, Math.ceil(content + 23)));
  if (height === lastHeight) return;
  lastHeight = height;
  post('h:' + height);
}

function resolveZone() {
  if (!detectedZone) return null;
  const data = zones[detectedZone];
  return data ? { name: detectedZone, ...data } : { name: detectedZone, missing: true };
}

function render() {
  if (!config || dragging) return;
  const html = overlayBody(state, config, resolveZone(), language);
  if (html === lastHtml) return;
  lastHtml = html;
  root.innerHTML = html;
  postHeight();
}

async function toggleCollapsed() {
  if (!config || !config.enabled) return;
  try {
    const next = await fetch('/api/overlay/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ collapsed: !config.collapsed })
    }).then(res => res.json());
    if (next && typeof next === 'object') { config = next; render(); }
  } catch { }
}

async function setMove(active) {
  try {
    const next = await fetch('/api/overlay/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: active === true })
    }).then(res => res.json());
    applyMove(next && next.active === true);
  } catch { }
}

function applyMove(next) {
  if (moveText) moveText.textContent = language === 'en' ? 'Drag the overlay with the mouse' : 'Перетащите оверлей мышью';
  if (moveDone) moveDone.textContent = language === 'en' ? 'Done' : 'Готово';
  updateZoom();
  const active = next === true;
  if (active === moveMode) return;
  if (!active && dragging) finishDrag();
  moveMode = active;
  document.body.classList.toggle('movable', moveMode);
  if (moveBar) moveBar.hidden = !moveMode;
  postHeight();
}

async function poll() {
  try {
    const [nextConfig, nextState, nextLive, nextMove] = await Promise.all([
      fetch('/api/overlay/config').then(res => res.json()),
      fetch('/api/capture/state').then(res => res.json()),
      fetch('/api/overlay/live').then(res => res.json()),
      fetch('/api/overlay/move').then(res => res.json())
    ]);
    try { language = localStorage.getItem('avalon-language') === 'en' ? 'en' : 'ru'; } catch { }
    config = nextConfig;
    state = nextState;
    detectedZone = typeof nextLive?.zone === 'string' ? nextLive.zone : '';
    applyMove(nextMove?.active === true);
    updateZoom();
    if (config.enabled) render();
  } catch { }
}

let liveBusy = false;
async function pollLive() {
  if (liveBusy || !config || !config.enabled || dragging || document.hidden) return;
  liveBusy = true;
  try {
    const [next, nextMove] = await Promise.all([
      fetch('/api/overlay/live').then(res => res.json()),
      fetch('/api/overlay/move').then(res => res.json())
    ]);
    const zone = typeof next?.zone === 'string' ? next.zone : '';
    applyMove(nextMove?.active === true);
    if (zone !== detectedZone) { detectedZone = zone; render(); }
  } catch { }
  liveBusy = false;
}

let dragging = false, dragId = null, lastX = 0, lastY = 0, accX = 0, accY = 0;

document.addEventListener('pointerdown', event => {
  if (!moveMode || event.button !== 0 || dragging) return;
  if (event.target && event.target.closest && event.target.closest('#ov-move, [data-ov-toggle], [data-ov-move]')) return;
  dragging = true;
  dragId = event.pointerId;
  lastX = event.screenX;
  lastY = event.screenY;
  accX = 0;
  accY = 0;
  event.preventDefault();
  try { document.documentElement.setPointerCapture(event.pointerId); } catch { }
  document.body.classList.add('dragging');
});

document.addEventListener('pointermove', event => {
  if (!dragging || event.pointerId !== dragId) return;
  accX += event.screenX - lastX;
  accY += event.screenY - lastY;
  lastX = event.screenX;
  lastY = event.screenY;
  const dx = Math.trunc(accX), dy = Math.trunc(accY);
  if (!dx && !dy) return;
  accX -= dx;
  accY -= dy;
  post('d:' + dx + ':' + dy);
});

function finishDrag() {
  if (!dragging) return;
  dragging = false;
  dragId = null;
  document.body.classList.remove('dragging');
  post('d:end');
  postHeight();
}

function endDrag(event) {
  if (!dragging || event.pointerId !== dragId) return;
  finishDrag();
}
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', endDrag);

document.addEventListener('click', event => {
  const target = event.target && event.target.closest ? event.target : null;
  if (!target || dragging) return;
  if (target.closest('[data-ov-move]')) { void setMove(!moveMode); return; }
  if (target.closest('[data-ov-toggle]')) void toggleCollapsed();
});

if (moveDone) moveDone.addEventListener('click', () => {
  moveDone.blur();
  void setMove(false);
});

if (zoomOut) zoomOut.addEventListener('click', () => { zoomOut.blur(); void stepScale(-1); });
if (zoomIn) zoomIn.addEventListener('click', () => { zoomIn.blur(); void stepScale(1); });

fetch('/data/zones.json').then(res => res.json()).then(data => { zones = data; render(); }).catch(() => { });
document.addEventListener('visibilitychange', () => { if (!document.hidden) void poll(); });
if (window.ResizeObserver) new ResizeObserver(postHeight).observe(root);
void poll();
setInterval(() => void poll(), 1000);
setInterval(() => void pollLive(), 250);
