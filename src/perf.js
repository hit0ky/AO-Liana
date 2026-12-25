export const PERF_PREFS_KEY = 'avalon-perf-prefs';

export const PERF_RATES = {
  fast: { id: 'fast', label: 'Быстрая', capture: 500, trades: 1000, route: 1000, config: 500, overlay: 300, loot: 250, state: 500, buffs: 300, ui: 500 },
  normal: { id: 'normal', label: 'Стандартная', capture: 1000, trades: 2000, route: 2000, config: 1000, overlay: 500, loot: 500, state: 1000, buffs: 500, ui: 1000 },
  eco: { id: 'eco', label: 'Экономная', capture: 2000, trades: 4000, route: 4000, config: 2000, overlay: 1000, loot: 1000, state: 2000, buffs: 1000, ui: 2000 }
};

export const DEFAULT_PERF = { rate: 'normal', animations: true };

export function normalizePerfPrefs(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  return {
    rate: Object.prototype.hasOwnProperty.call(PERF_RATES, input.rate) ? input.rate : DEFAULT_PERF.rate,
    animations: input.animations !== false
  };
}

export function readPerfPrefs(storage) {
  try {
    const store = storage || globalThis.localStorage;
    return normalizePerfPrefs(JSON.parse(store.getItem(PERF_PREFS_KEY) || '{}'));
  } catch {
    return { ...DEFAULT_PERF };
  }
}

export function writePerfPrefs(patch = {}, storage) {
  const store = storage || globalThis.localStorage;
  const next = normalizePerfPrefs({ ...readPerfPrefs(store), ...(patch && typeof patch === 'object' ? patch : {}) });
  try { store.setItem(PERF_PREFS_KEY, JSON.stringify(next)); } catch { }
  return next;
}

export function perfRate(prefs) {
  return PERF_RATES[prefs?.rate] || PERF_RATES.normal;
}

export function perfDelay(prefs, kind) {
  const rate = perfRate(prefs);
  return Number(rate[kind]) || PERF_RATES.normal[kind] || 1000;
}

export function createAdaptiveTimer(task, delayFn) {
  let timer = 0;
  let active = false;
  let seq = 0;
  const nextDelay = () => Math.max(100, Number(delayFn()) || 1000);
  const run = async () => {
    if (!active) return;
    const mine = seq;
    timer = 0;
    try { await task(); } catch { }
    if (!active || mine !== seq) return;
    timer = setTimeout(run, nextDelay());
  };
  const stop = () => {
    active = false;
    seq++;
    if (timer) { clearTimeout(timer); timer = 0; }
  };
  return {
    start() {
      if (active) return;
      active = true;
      seq++;
      timer = setTimeout(run, nextDelay());
    },
    stop,
    reschedule() {
      if (!active) return;
      stop();
      active = true;
      seq++;
      timer = setTimeout(run, nextDelay());
    },
    get active() { return active; }
  };
}
