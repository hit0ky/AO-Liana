import { translate } from './i18n.js';
import { mascotImg } from './mascot.js';
import { formatBuffTime } from './overlay-view.js';

export const BUFF_ALERT_MS = 15000;
export const FOOD_ALERT_MS = 60000;
export const BUFF_ALERT_DISPLAY_MS = 9000;
export const FOOD_ALERT_DISPLAY_MS = 12000;

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

export function isFoodBuff(buff) {
  return /^FOOD_/i.test(String(buff?.name || '').trim());
}

export function collectBuffAlerts(buffs, now, seen, options = {}) {
  const buffAlertMs = Number(options.buffAlertMs) > 0 ? Number(options.buffAlertMs) : BUFF_ALERT_MS;
  const foodAlertMs = Number(options.foodAlertMs) > 0 ? Number(options.foodAlertMs) : FOOD_ALERT_MS;
  const list = Array.isArray(buffs) ? buffs : [];
  const active = new Set();
  const alerts = [];
  for (const buff of list) {
    if (!buff || typeof buff !== 'object' || buff.kind === 'debuff') continue;
    const name = typeof buff.name === 'string' ? buff.name : '';
    if (!name) continue;
    const endsAt = Number(buff.endsAt);
    const hasEndsAt = Number.isFinite(endsAt) && endsAt > 0;
    const remaining = hasEndsAt ? endsAt - now : Number(buff.remainingMs);
    if (!Number.isFinite(remaining) || remaining <= 0) continue;
    const food = isFoodBuff(buff);
    const key = String(buff.id ?? name) + ':' + (hasEndsAt ? Math.round(endsAt) : Math.round(now + remaining));
    active.add(key);
    if (seen.has(key)) continue;
    if (remaining > (food ? foodAlertMs : buffAlertMs)) continue;
    seen.add(key);
    alerts.push({ key, food, name, remainingMs: remaining });
  }
  for (const key of [...seen]) {
    if (!active.has(key)) seen.delete(key);
  }
  alerts.sort((a, b) => Number(b.food) - Number(a.food) || a.remainingMs - b.remainingMs);
  return alerts;
}

export function buffAlertDisplayMs(alert) {
  return alert?.food === true ? FOOD_ALERT_DISPLAY_MS : BUFF_ALERT_DISPLAY_MS;
}

export function buffAlertHtml(alert, language = 'ru') {
  const food = alert?.food === true;
  const t = text => translate(text, language);
  const title = t(food ? 'Еда заканчивается!' : 'Эффект заканчивается!');
  const detail = t(food
    ? 'Лиана напоминает: пора перекусить, чтобы не потерять бонусы еды.'
    : 'Лиана напоминает: обновите эффект, пока он не закончился.');
  const name = food ? '' : '<span class="buff-alert-name">' + escape(alert?.name || '') + '</span>';
  const time = formatBuffTime(alert?.remainingMs);
  return '<div class="buff-alert-card' + (food ? ' food' : '') + '">' +
    '<div class="buff-alert-mascot" aria-hidden="true">' + mascotImg('think') + '</div>' +
    '<div class="buff-alert-copy">' +
      '<b>' + escape(title) + '</b>' +
      '<span>' + escape(detail) + '</span>' +
      '<div class="buff-alert-meta">' + name + '<span class="buff-alert-time">' + escape(t('Осталось')) + ': ' + escape(time) + '</span></div>' +
    '</div>' +
  '</div>';
}
