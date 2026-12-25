import { translate } from './i18n.js';
import { mascotImg } from './mascot.js';
import { formatBuffTime } from './overlay-view.js';

export const REMINDER_BEFORE_MS = 5 * 60 * 1000;
export const BUFF_ALERT_MS = REMINDER_BEFORE_MS;
export const FOOD_ALERT_MS = REMINDER_BEFORE_MS;
export const ALERT_DISPLAY_MS = 3000;
export const BUFF_ALERT_DISPLAY_MS = ALERT_DISPLAY_MS;
export const FOOD_ALERT_DISPLAY_MS = ALERT_DISPLAY_MS;

const FAME_SCROLL_BUFFS = new Set(['T6_GENERAL_FAMEBUFF_SPELL']);
const DRAGON_FAME_BUFFS = new Set(['QUESTITEM_STANDING_DRAGONS_FAME_BUFF', 'QUESTITEM_STANDING_DRAGONS_STRONG_FAME_BUFF']);

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

export function isFoodBuff(buff) {
  return /^FOOD_/i.test(String(buff?.name || '').trim());
}

export function buffAlertKind(buff) {
  const name = String(buff?.name || '').trim().toUpperCase();
  if (!name) return '';
  if (isFoodBuff({ name })) return 'food';
  if (FAME_SCROLL_BUFFS.has(name)) return 'fameScroll';
  if (DRAGON_FAME_BUFFS.has(name)) return 'dragon';
  return '';
}

export function buffDisplayName(buff, language = 'ru') {
  const raw = typeof buff === 'string' ? buff : buff?.name;
  const name = String(raw || '').trim().toUpperCase();
  const t = text => translate(text, language);
  if (FAME_SCROLL_BUFFS.has(name)) return t('Свиток славы');
  if (DRAGON_FAME_BUFFS.has(name)) return t(name.includes('_STRONG_') ? 'Сильное благословение дракона' : 'Благословение дракона');
  if (/^FOOD_/.test(name)) {
    if (/SEAWEED/.test(name)) return t('Салат из водорослей');
    if (/GRILLEDFISH/.test(name)) return t('Жареная рыба');
    if (/FRESHWATER/.test(name)) return t('Речная рыба');
    if (/SALTWATER/.test(name)) return t('Морская рыба');
    if (/EASTER_CHOCOLATE/.test(name)) return t('Пасхальный шоколад');
    if (/CASTSPEED_CDR_HEALBONUS/.test(name)) return t('Омлет с бонусом к лечению');
    if (/CASTSPEED_CDR/.test(name)) return t('Омлет');
    if (/LIFESTEAL/.test(name)) return t('Еда на вампиризм');
    if (/MAXHP/.test(name)) return t('Еда на здоровье');
    if (/HEALTH_REG|HEALCAST_HP/.test(name)) return t('Еда на регенерацию');
    if (/HEALBONUS|HEALCAST/.test(name)) return t('Еда на лечение');
    if (/DMG/.test(name)) return t('Еда на урон');
    if (/CRAFTING/.test(name)) return t('Еда на крафт');
    if (/LOAD_GATHER/.test(name)) return t('Еда на сбор');
    return t('Еда');
  }
  return '';
}

export function collectBuffAlerts(buffs, now, seen, options = {}) {
  const reminderBeforeMs = Number(options.reminderBeforeMs) > 0 ? Number(options.reminderBeforeMs) : REMINDER_BEFORE_MS;
  const list = Array.isArray(buffs) ? buffs : [];
  const active = new Set();
  const alerts = [];
  for (const buff of list) {
    if (!buff || typeof buff !== 'object' || buff.kind === 'debuff') continue;
    const name = typeof buff.name === 'string' ? buff.name : '';
    if (!name) continue;
    const kind = buffAlertKind(buff);
    if (!kind) continue;
    const endsAt = Number(buff.endsAt);
    const hasEndsAt = Number.isFinite(endsAt) && endsAt > 0;
    const remaining = hasEndsAt ? endsAt - now : Number(buff.remainingMs);
    if (!Number.isFinite(remaining) || remaining <= 0) continue;
    const key = String(buff.id ?? name) + ':' + (hasEndsAt ? Math.round(endsAt) : Math.round(now + remaining));
    active.add(key);
    if (seen.has(key)) continue;
    if (remaining > reminderBeforeMs) continue;
    seen.add(key);
    alerts.push({ key, kind, food: kind === 'food', name, remainingMs: remaining });
  }
  for (const key of [...seen]) {
    if (!active.has(key)) seen.delete(key);
  }
  alerts.sort((a, b) => Number(b.food) - Number(a.food) || a.remainingMs - b.remainingMs);
  return alerts;
}

export function buffAlertDisplayMs() {
  return ALERT_DISPLAY_MS;
}

export function buffAlertText(alert, language = 'ru') {
  const kind = alert?.kind || buffAlertKind(alert) || (alert?.food === true ? 'food' : '');
  const t = text => translate(text, language);
  const title = kind === 'food'
    ? t('Еда заканчивается!')
    : kind === 'dragon'
      ? t('Благословение дракона заканчивается!')
      : t('Свиток славы заканчивается!');
  const detail = kind === 'food'
    ? t('Лиана напоминает: пора перекусить, чтобы не потерять бонусы еды.')
    : kind === 'dragon'
      ? t('Лиана напоминает: обновите благословение дракона, пока оно не закончилось.')
      : t('Лиана напоминает: обновите свиток славы, пока он не закончился.');
  const fallbackName = kind === 'food' ? 'Еда' : kind === 'dragon' ? 'Благословение дракона' : 'Свиток славы';
  const displayName = buffDisplayName(alert?.name || '', language) || t(fallbackName);
  const time = formatBuffTime(alert?.remainingMs);
  return {
    kind,
    title,
    detail,
    name: displayName,
    time,
    timeText: t('Осталось') + ': ' + time,
    displayMs: ALERT_DISPLAY_MS
  };
}

export function buffAlertHtml(alert, language = 'ru') {
  const text = buffAlertText(alert, language);
  const classes = 'buff-alert-card' + (text.kind === 'food' ? ' food' : text.kind === 'dragon' ? ' dragon' : ' fame-scroll');
  return '<div class="' + classes + '">' +
    '<div class="buff-alert-mascot" aria-hidden="true">' + mascotImg('think') + '</div>' +
    '<div class="buff-alert-copy">' +
      '<b>' + escape(text.title) + '</b>' +
      '<span>' + escape(text.detail) + '</span>' +
      '<div class="buff-alert-meta"><span class="buff-alert-name">' + escape(text.name) + '</span><span class="buff-alert-time">' + escape(text.timeText) + '</span></div>' +
    '</div>' +
  '</div>';
}
