import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { normalizeMacros } from './macro-view.js';

export function encodeMacrosSignal(macros) {
  return 'macros=' + Buffer.from(JSON.stringify(normalizeMacros(macros)), 'utf8').toString('base64');
}

export function createMacroSettings({ configPath = '', onSignal = () => {} } = {}) {
  let macros = normalizeMacros(null);
  if (configPath) {
    try { macros = normalizeMacros(JSON.parse(readFileSync(configPath, 'utf8'))); } catch { }
  }
  const signal = () => onSignal(encodeMacrosSignal(macros));
  return {
    get: () => normalizeMacros(macros),
    update(patch = {}) {
      const clean = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
      macros = normalizeMacros(clean, macros);
      if (configPath) {
        try { mkdirSync(path.dirname(configPath), { recursive: true }); writeFileSync(configPath, JSON.stringify(macros, null, 2)); } catch { }
      }
      signal();
      return normalizeMacros(macros);
    },
    signal
  };
}
