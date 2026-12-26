import { discordGateBody } from './mascot.js';
import { translate, normalizeLanguage } from './i18n.js';

const body = document.getElementById('gate-body');
const closeButton = document.getElementById('gate-close');
const statusEl = document.getElementById('gate-status');
const hosted = !!(window.chrome && window.chrome.webview);
const invitePattern = /^https:\/\/(discord\.gg|discord\.com|www\.discord\.com|discordapp\.com)\//i;
const defaultInvite = 'https://discord.gg/J4mpNpfyCP';
const VERIFY_POLL_MS = 1200;
const VERIFY_TIMEOUT_MS = 5 * 60 * 1000;
const ERROR_KEYS = {
  not_member: 'Аккаунт не состоит в Discord-сервере AO Liana.',
  cancelled: 'Авторизация отменена.',
  generic: 'Не удалось проверить вход. Попробуй ещё раз.'
};
let language = 'en';
let inviteUrl = defaultInvite;
let renderedKey = '';
let busy = false;
let dismissing = false;
let statusKey = '';
let verifyTimer = 0;
let verifyStartedAt = 0;
try { language = normalizeLanguage(localStorage.getItem('avalon-language')); } catch { }

function applyShellLabels() {
  const label = translate('Закрыть', language);
  closeButton.title = label;
  closeButton.setAttribute('aria-label', label);
  document.documentElement.lang = language;
}

function applyStatus() {
  statusEl.textContent = statusKey ? translate(statusKey, language) : '';
}

function setStatusKey(key) {
  statusKey = key || '';
  applyStatus();
}

function render(force = false) {
  applyShellLabels();
  const key = language + '\n' + inviteUrl;
  if (!force && key === renderedKey) return;
  renderedKey = key;
  body.innerHTML = discordGateBody(inviteUrl, language);
  if (busy) setBusy(true);
  applyStatus();
}

function setBusy(next) {
  busy = next;
  body.classList.toggle('busy', busy);
  for (const button of body.querySelectorAll('button, a')) button.disabled = busy;
  body.style.pointerEvents = busy ? 'none' : '';
}

function hideGate() {
  setStatusKey('');
  if (hosted) {
    try { window.chrome.webview.postMessage('hide'); } catch { }
    return;
  }
  document.documentElement.classList.add('gate-hidden');
}

async function loadLanguage() {
  try {
    const response = await fetch('/api/client/state');
    if (!response.ok) return;
    const state = await response.json();
    if (state && state.language) language = normalizeLanguage(state.language, language);
  } catch { }
}

async function loadInvite() {
  try {
    const response = await fetch('/api/discord');
    if (!response.ok) return;
    const data = await response.json();
    if (data && typeof data.url === 'string' && invitePattern.test(data.url)) inviteUrl = data.url;
  } catch { }
}

async function refresh(force = false) {
  await Promise.all([loadLanguage(), loadInvite()]);
  render(force);
}

async function postGate(action) {
  const response = await fetch('/api/discord/gate/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}'
  });
  if (!response.ok) throw new Error('gate_' + response.status);
  return response.json();
}

function stopVerifyPolling() {
  if (verifyTimer) {
    clearTimeout(verifyTimer);
    verifyTimer = 0;
  }
  verifyStartedAt = 0;
}

function resetVerify() {
  stopVerifyPolling();
  setBusy(false);
  setStatusKey('');
}

function showVerifyError(error) {
  stopVerifyPolling();
  setBusy(false);
  setStatusKey(ERROR_KEYS[error] || ERROR_KEYS.generic);
}

function openExternalUrl(url) {
  if (hosted) {
    try {
      window.chrome.webview.postMessage('open:' + url);
      return;
    } catch { }
  }
  const opened = window.open(url, '_blank', 'noopener');
  if (!opened) window.location.href = url;
}

async function checkVerifyStatus() {
  verifyTimer = 0;
  if (!busy) return;
  let state = null;
  try {
    const response = await fetch('/api/discord/gate/verify/status', { cache: 'no-store' });
    if (response.ok) state = await response.json();
  } catch { }
  if (state && state.status === 'success') {
    stopVerifyPolling();
    setBusy(false);
    setStatusKey('');
    hideGate();
    return;
  }
  if (state && (state.status === 'error' || state.status === 'idle')) {
    showVerifyError(state.error || 'generic');
    return;
  }
  if (!verifyStartedAt || Date.now() - verifyStartedAt > VERIFY_TIMEOUT_MS) {
    showVerifyError('generic');
    return;
  }
  verifyTimer = setTimeout(() => { void checkVerifyStatus(); }, VERIFY_POLL_MS);
}

async function verifyGate() {
  if (busy) return;
  setBusy(true);
  setStatusKey('Открываю Discord…');
  try {
    const response = await fetch('/api/discord/gate/verify/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    });
    if (!response.ok) throw new Error('verify_start');
    const data = await response.json();
    if (data && data.confirmed) {
      resetVerify();
      hideGate();
      return;
    }
    const authUrl = data && typeof data.url === 'string' ? data.url : '';
    if (!/^https:\/\/discord\.com\/oauth2\/authorize\?/i.test(authUrl)) throw new Error('verify_url');
    setStatusKey('Подтверди вход в браузере…');
    verifyStartedAt = Date.now();
    openExternalUrl(authUrl);
    verifyTimer = setTimeout(() => { void checkVerifyStatus(); }, VERIFY_POLL_MS);
  } catch {
    showVerifyError('generic');
  }
}

async function dismissGate() {
  if (dismissing) return;
  dismissing = true;
  stopVerifyPolling();
  setBusy(false);
  setStatusKey('');
  try { await postGate('dismiss'); }
  catch { }
  finally {
    dismissing = false;
    hideGate();
  }
}

closeButton.addEventListener('click', () => { void dismissGate(); });
body.addEventListener('click', event => {
  const target = event.target && event.target.closest ? event.target.closest('[data-action]') : null;
  if (!target) return;
  if (target.dataset.action === 'discord-joined') { void verifyGate(); }
});

if (hosted) {
  window.chrome.webview.addEventListener('message', event => {
    if (event.data !== 'show') return;
    resetVerify();
    void refresh(true);
  });
}
window.addEventListener('storage', event => {
  if (event.key !== 'avalon-language') return;
  language = normalizeLanguage(event.newValue, language);
  render(true);
});

void refresh(true);
