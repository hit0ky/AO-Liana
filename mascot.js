import { translate } from './i18n.js';

export const MASCOT_EMOTIONS = Object.freeze(['wave', 'happy', 'angry', 'party', 'sad', 'think', 'sleepy', 'sparkle']);

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const normalizeEmotion = emotion => MASCOT_EMOTIONS.includes(emotion) ? emotion : 'wave';

export function mascotAsset(emotion) {
  return '/assets/mascot-' + normalizeEmotion(emotion) + '.png';
}

export function mascotImg(emotion, options = {}) {
  const id = normalizeEmotion(emotion);
  const classes = ['mascot-img', 'mascot-' + id, options.className].filter(Boolean).join(' ');
  const alt = options.alt == null ? '' : String(options.alt);
  const size = Number(options.size) > 0
    ? ' width="' + Math.round(Number(options.size)) + '" height="' + Math.round(Number(options.size)) + '"'
    : '';
  return '<img class="' + escape(classes) + '" src="' + mascotAsset(id) + '" alt="' + escape(alt) + '" loading="lazy" decoding="async" draggable="false"' + size + '>';
}

const REACTIONS = {
  killBig: { emotion: 'party', label: 'Богатый фраг!', detail: 'Добыча выше обычной' },
  killGood: { emotion: 'happy', label: 'Хороший килл!', detail: 'Лиана радуется' },
  killWeak: { emotion: 'sad', label: 'Слабый килл', detail: 'Мало славы за бой' },
  deathHeavy: { emotion: 'angry', label: 'Дорогая потеря', detail: 'Лиана злится' },
  deathNormal: { emotion: 'sad', label: 'Не повезло', detail: 'Лиана грустит' },
  statsLoading: { emotion: 'think', label: 'Считаю добычу…', detail: 'Загружаю цены на предметы' },
  statsError: { emotion: 'sad', label: 'Не удалось оценить бои', detail: 'Цены недоступны — попробуй позже' },
  statsEmpty: { emotion: 'sleepy', label: 'Пока тихо', detail: 'За этот период боёв нет' },
  statsParty: { emotion: 'party', label: 'Ты в плюсе!', detail: 'Добыча перекрывает потери' },
  statsAngry: { emotion: 'angry', label: 'Минус в боях', detail: 'Потери заметно больше добычи' },
  statsSad: { emotion: 'sad', label: 'Небольшой минус', detail: 'Потери чуть больше добычи' },
  statsEven: { emotion: 'sparkle', label: 'Ровный баланс', detail: 'Добыча и потери сошлись' },
  craftPrices: { emotion: 'think', label: 'Нужны цены', detail: 'Заполни цены материалов и продажи' },
  craftLoss: { emotion: 'sad', label: 'Крафт в минусе', detail: 'Прибыль отрицательная — проверь цены' },
  craftProfit: { emotion: 'sparkle', label: 'Отличный расчёт!', detail: 'Лучший бонус и прибыль в плюсе' },
  craftReady: { emotion: 'happy', label: 'Всё готово', detail: 'Лучший бонус выбран.' }
};

function reactionFor(key, language) {
  const item = REACTIONS[key];
  return { emotion: item.emotion, label: translate(item.label, language), detail: translate(item.detail, language) };
}

export function moodHtml(reaction, extraClass = '') {
  const value = reaction || { emotion: 'think', label: '', detail: '' };
  return '<div class="mascot-mood mascot-mood-' + escape(normalizeEmotion(value.emotion)) + (extraClass ? ' ' + escape(extraClass) : '') + '">' +
    '<div class="mascot-avatar">' + mascotImg(value.emotion) + '</div>' +
    '<div class="mascot-speech"><b>' + escape(value.label) + '</b><small>' + escape(value.detail) + '</small></div></div>';
}

const WELCOME_LANGUAGES = [['ru', 'Русский'], ['en', 'English'], ['de', 'Deutsch'], ['es', 'Español']];

export function welcomeMascotBody(language = 'en') {
  const t = text => translate(text, language);
  const active = WELCOME_LANGUAGES.some(([code]) => code === language) ? language : 'en';
  const label = t('Язык интерфейса');
  const choices = WELCOME_LANGUAGES.map(([code, name]) =>
    '<button type="button" class="lang-pill' + (code === active ? ' active' : '') + '" data-welcome-language="' + code + '" aria-pressed="' + (code === active ? 'true' : 'false') + '">' + escape(name) + '</button>'
  ).join('');
  return '<div class="welcome-lang">' +
    '<span class="welcome-lang-label">' + escape(label) + '</span>' +
    '<div class="welcome-lang-options" role="group" aria-label="' + escape(label) + '">' + choices + '</div>' +
    '</div>' +
    '<div class="mascot-welcome">' +
    '<div class="mascot-stage mascot-stage-wave">' + mascotImg('wave', { className: 'mascot-hero' }) + '</div>' +
    '<div class="mascot-welcome-copy">' +
      '<h3>' + escape(t('Привет! Я — Лиана')) + '</h3>' +
    '</div></div>' +
    '<div class="mascot-welcome-actions"><button class="btn primary" type="button" data-action="welcome-start">' + escape(t('Начать')) + '</button></div>';
}

export function eventFameAverages(entries = []) {
  const sums = { kill: 0, death: 0 };
  const counts = { kill: 0, death: 0 };
  for (const item of Array.isArray(entries) ? entries : []) {
    const kind = item?.kind;
    if (kind !== 'kill' && kind !== 'death') continue;
    const fame = Number(item?.e?.TotalVictimKillFame) || 0;
    if (fame <= 0) continue;
    sums[kind] += fame;
    counts[kind]++;
  }
  return {
    kill: counts.kill ? sums.kill / counts.kill : 0,
    death: counts.death ? sums.death / counts.death : 0
  };
}

export function killReaction(kind, fame, averageFame = 0, language = 'ru') {
  const value = Number(fame) || 0;
  const average = Number(averageFame) || 0;
  const ratio = average > 0 ? value / average : 1;
  let key;
  if (kind === 'death') key = ratio >= 1.5 ? 'deathHeavy' : 'deathNormal';
  else if (ratio >= 1.5) key = 'killBig';
  else if (average > 0 && ratio < 0.5) key = 'killWeak';
  else key = 'killGood';
  return reactionFor(key, language);
}

export function killPillHtml(reaction) {
  const value = reaction || {};
  return '<span class="event-mascot event-mascot-' + escape(normalizeEmotion(value.emotion)) + '" title="' + escape(value.label || '') + '">' +
    mascotImg(value.emotion) + '<span>' + escape(value.label || '') + '</span></span>';
}

export function statsReaction({ loading = false, error = false, sum = null } = {}, language = 'ru') {
  if (error) return reactionFor('statsError', language);
  if (loading || !sum) return reactionFor('statsLoading', language);
  const events = (Number(sum.kills) || 0) + (Number(sum.deaths) || 0);
  if (!events) return reactionFor('statsEmpty', language);
  const net = (Number(sum.gained) || 0) - (Number(sum.lost) || 0);
  if (net > 0) return reactionFor('statsParty', language);
  if (net < 0) {
    const heavy = (Number(sum.lost) || 0) >= (Number(sum.gained) || 0) * 1.5 || (Number(sum.deaths) || 0) > (Number(sum.kills) || 0);
    return reactionFor(heavy ? 'statsAngry' : 'statsSad', language);
  }
  return reactionFor('statsEven', language);
}

export function statsMascotHtml(options = {}, language = 'ru') {
  return moodHtml(statsReaction(options, language), 'mascot-stats');
}

const defaultFormat = value => String(Math.round((Number(value) || 0) * 10) / 10);

export function craftReaction({ rate = 0, bestRate = 0, bestPlace = '', needsPrices = false, profit = null } = {}, language = 'ru', format = defaultFormat) {
  const current = Number(rate) || 0;
  const best = Math.max(current, Number(bestRate) || 0);
  const fmt = typeof format === 'function' ? format : defaultFormat;
  if (best - current > 0.05) {
    return {
      emotion: 'angry',
      label: translate('Не лучшее место', language),
      detail: translate('Лучший вариант', language) + ': ' + (bestPlace || '—') + ' — ' + fmt(best) + '%',
      optimal: false
    };
  }
  if (needsPrices) return { ...reactionFor('craftPrices', language), optimal: true };
  const value = Number(profit);
  if (Number.isFinite(value) && value < 0) return { ...reactionFor('craftLoss', language), optimal: true };
  if (Number.isFinite(value) && value > 0) return { ...reactionFor('craftProfit', language), optimal: true };
  return { ...reactionFor('craftReady', language), optimal: true };
}

export function craftMascotHtml(reaction) {
  return moodHtml(reaction, 'mascot-craft');
}
