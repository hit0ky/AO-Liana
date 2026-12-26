import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const DISCORD_GATE_INTERVAL_MS = 30 * 60 * 1000;
export const DISCORD_GATE_POLL_MS = 3000;

export function createDiscordGate({
  configPath = '',
  checkPresence = async () => ({ running: false, checked: true }),
  onSignal = () => {},
  intervalMs = DISCORD_GATE_INTERVAL_MS,
  pollMs = DISCORD_GATE_POLL_MS,
  now = () => Date.now(),
  setTimeoutImpl = (fn, ms) => setTimeout(fn, ms),
  clearTimeoutImpl = id => clearTimeout(id),
  setIntervalImpl = (fn, ms) => setInterval(fn, ms),
  clearIntervalImpl = id => clearInterval(id)
} = {}) {
  let confirmed = false;
  let confirmedAt = 0;
  if (configPath) {
    try {
      const saved = JSON.parse(readFileSync(configPath, 'utf8'));
      if (saved && saved.confirmed === true) {
        confirmed = true;
        confirmedAt = Number(saved.confirmedAt) || 0;
      }
    } catch { }
  }
  let started = false;
  let visible = false;
  let nextAt = 0;
  let checkTimer = null;
  let pollTimer = null;
  let checking = false;
  let polling = false;

  const state = () => ({ confirmed, visible, nextAt });
  const emit = signal => { try { onSignal(signal); } catch { } };
  const clearCheckTimer = () => {
    if (checkTimer !== null) { clearTimeoutImpl(checkTimer); checkTimer = null; }
  };
  const clearPollTimer = () => {
    if (pollTimer !== null) { clearIntervalImpl(pollTimer); pollTimer = null; }
  };
  const persist = () => {
    if (!configPath) return;
    try {
      mkdirSync(path.dirname(configPath), { recursive: true });
      writeFileSync(configPath, JSON.stringify({ version: 1, confirmed, confirmedAt: confirmedAt || null }, null, 2));
    } catch { }
  };
  const scheduleCheck = delay => {
    clearCheckTimer();
    if (!started || confirmed) { nextAt = 0; return; }
    const wait = Math.max(0, delay);
    nextAt = now() + wait;
    checkTimer = setTimeoutImpl(() => {
      checkTimer = null;
      nextAt = 0;
      void runCheck();
    }, wait);
    if (checkTimer && typeof checkTimer.unref === 'function') checkTimer.unref();
  };
  const startPolling = () => {
    clearPollTimer();
    if (!started || confirmed) return;
    pollTimer = setIntervalImpl(() => { void pollPresence(); }, pollMs);
    if (pollTimer && typeof pollTimer.unref === 'function') pollTimer.unref();
  };
  const hide = () => {
    visible = false;
    clearPollTimer();
    emit('hide');
  };
  const show = () => {
    if (!started || confirmed || visible) return;
    clearCheckTimer();
    nextAt = 0;
    visible = true;
    emit('show');
    startPolling();
  };
  async function runCheck() {
    if (!started || confirmed || visible || checking) return;
    checking = true;
    let result = null;
    try { result = await checkPresence(); } catch { result = null; }
    checking = false;
    if (!started || confirmed || visible) return;
    if (result && result.running === true) {
      scheduleCheck(intervalMs);
      return;
    }
    show();
  }
  async function pollPresence() {
    if (!started || confirmed || !visible || polling) return;
    polling = true;
    let result = null;
    try { result = await checkPresence(); } catch { result = null; }
    polling = false;
    if (!started || confirmed || !visible) return;
    if (result && result.running === true) {
      hide();
      scheduleCheck(intervalMs);
    }
  }

  return {
    state,
    start() {
      if (started) return Promise.resolve(state());
      started = true;
      if (confirmed) return Promise.resolve(state());
      return runCheck().then(state);
    },
    confirm() {
      if (confirmed) return state();
      confirmed = true;
      confirmedAt = now();
      visible = false;
      nextAt = 0;
      clearCheckTimer();
      clearPollTimer();
      persist();
      emit('hide');
      return state();
    },
    dismiss() {
      if (confirmed) return state();
      visible = false;
      clearPollTimer();
      emit('hide');
      if (started) scheduleCheck(intervalMs);
      else nextAt = 0;
      return state();
    }
  };
}
