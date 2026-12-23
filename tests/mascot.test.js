import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MASCOT_EMOTIONS, mascotAsset, mascotImg, moodHtml, welcomeMascotBody,
  eventFameAverages, killReaction, killPillHtml, statsReaction,
  statsMascotHtml, craftReaction, craftMascotHtml
} from '../mascot.js';

test('mascot assets and markup are safe and normalized', () => {
  assert.deepEqual([...MASCOT_EMOTIONS], ['wave', 'happy', 'angry', 'party', 'sad', 'think', 'sleepy', 'sparkle']);
  assert.equal(mascotAsset('happy'), '/assets/mascot-happy.png');
  assert.equal(mascotAsset('unknown'), '/assets/mascot-wave.png');
  assert.equal(mascotAsset('../evil'), '/assets/mascot-wave.png');
  const img = mascotImg('angry', { className: 'x" y', alt: '<b>', size: 48 });
  assert.match(img, /src="\/assets\/mascot-angry\.png"/);
  assert.match(img, /class="mascot-img mascot-angry x&quot; y"/);
  assert.match(img, /alt="&lt;b&gt;"/);
  assert.match(img, /width="48" height="48"/);
  assert.match(img, /loading="lazy"/);
  const mood = moodHtml({ emotion: 'nope', label: '<i>', detail: '&' }, 'extra"');
  assert.match(mood, /class="mascot-mood mascot-mood-wave extra&quot;"/);
  assert.match(mood, /<b>&lt;i&gt;<\/b><small>&amp;<\/small>/);
});

test('welcome mascot greets in all languages', () => {
  const ru = welcomeMascotBody('ru');
  assert.match(ru, /src="\/assets\/mascot-wave\.png"/);
  assert.match(ru, /Привет! Я — Лиана/);
  assert.doesNotMatch(ru, /помогу с порталами/);
  assert.doesNotMatch(ru, /Я радуюсь/);
  assert.match(ru, /data-action="welcome-start"/);
  assert.match(ru, /class="lang-pill active" data-welcome-language="ru" aria-pressed="true">Русский/);
  assert.match(ru, /data-welcome-language="en" aria-pressed="false">English/);
  assert.match(ru, /Язык интерфейса/);
  const en = welcomeMascotBody('en');
  assert.match(en, /Hi! I am Liana/);
  assert.match(en, />Start</);
  assert.doesNotMatch(en, /Привет/);
  assert.match(en, /class="lang-pill active" data-welcome-language="en" aria-pressed="true">English/);
  assert.match(en, /Interface language/);
  assert.match(welcomeMascotBody('de'), /Hallo! Ich bin Liana/);
  assert.match(welcomeMascotBody('es'), /¡Hola! Soy Liana/);
  const fallback = welcomeMascotBody();
  assert.match(fallback, /Hi! I am Liana/);
  assert.match(fallback, /data-welcome-language="en" aria-pressed="true"/);
});

test('event fame averages ignore empty entries', () => {
  const entries = [
    { kind: 'kill', e: { TotalVictimKillFame: 100 } },
    { kind: 'kill', e: { TotalVictimKillFame: 200 } },
    { kind: 'kill', e: { TotalVictimKillFame: 0 } },
    { kind: 'death', e: { TotalVictimKillFame: -5 } },
    { kind: 'death', e: { TotalVictimKillFame: 80 } },
    { kind: 'other', e: { TotalVictimKillFame: 999 } }
  ];
  assert.deepEqual(eventFameAverages(entries), { kill: 150, death: 80 });
  assert.deepEqual(eventFameAverages(null), { kill: 0, death: 0 });
  assert.deepEqual(eventFameAverages([]), { kill: 0, death: 0 });
});

test('kill reactions follow fame thresholds', () => {
  assert.equal(killReaction('kill', 150, 100).emotion, 'party');
  assert.equal(killReaction('kill', 150, 100).label, 'Богатый фраг!');
  assert.equal(killReaction('kill', 80, 100).emotion, 'happy');
  assert.equal(killReaction('kill', 50, 100).emotion, 'happy');
  assert.equal(killReaction('kill', 49, 100).emotion, 'sad');
  assert.equal(killReaction('kill', 49, 100).label, 'Слабый килл');
  assert.equal(killReaction('kill', 10, 0).emotion, 'happy');
  assert.equal(killReaction('death', 150, 100).emotion, 'angry');
  assert.equal(killReaction('death', 150, 100).label, 'Дорогая потеря');
  assert.equal(killReaction('death', 149, 100).emotion, 'sad');
  assert.equal(killReaction('death', 149, 100).label, 'Не повезло');
  assert.equal(killReaction('death', 10, 0).emotion, 'sad');
  const en = killReaction('kill', 150, 100, 'en');
  assert.equal(en.label, 'Big kill!');
  assert.equal(killReaction('kill', 150, 100, 'de').label, 'Lohnender Kill!');
  assert.equal(killReaction('kill', 150, 100, 'es').label, '¡Gran baja!');
  const pill = killPillHtml(en);
  assert.match(pill, /class="event-mascot event-mascot-party"/);
  assert.match(pill, /title="Big kill!"/);
  assert.match(pill, /<span>Big kill!<\/span>/);
});

test('stats reactions cover loading, error, empty and balance states', () => {
  assert.equal(statsReaction({ loading: true }).emotion, 'think');
  assert.equal(statsReaction({}).emotion, 'think');
  assert.equal(statsReaction({ error: true }).emotion, 'sad');
  assert.equal(statsReaction({ sum: { kills: 0, deaths: 0, gained: 0, lost: 0 } }).emotion, 'sleepy');
  assert.equal(statsReaction({ sum: { kills: 2, deaths: 1, gained: 500, lost: 200 } }).emotion, 'party');
  assert.equal(statsReaction({ sum: { kills: 1, deaths: 3, gained: 100, lost: 300 } }).emotion, 'angry');
  assert.equal(statsReaction({ sum: { kills: 3, deaths: 1, gained: 100, lost: 120 } }).emotion, 'sad');
  assert.equal(statsReaction({ sum: { kills: 2, deaths: 2, gained: 100, lost: 300 } }).emotion, 'angry');
  assert.equal(statsReaction({ sum: { kills: 1, deaths: 1, gained: 250, lost: 250 } }).emotion, 'sparkle');
  assert.equal(statsReaction({ error: true }, 'en').label, 'Could not value the fights');
  const html = statsMascotHtml({ sum: { kills: 1, deaths: 0, gained: 10, lost: 0 } }, 'ru');
  assert.match(html, /mascot-stats/);
  assert.match(html, /Ты в плюсе!/);
  assert.match(html, /src="\/assets\/mascot-party\.png"/);
});

test('craft reactions highlight place, missing prices and profit', () => {
  const angry = craftReaction({ rate: 10, bestRate: 20, bestPlace: 'Fort Sterling', needsPrices: false, profit: 100 });
  assert.equal(angry.emotion, 'angry');
  assert.equal(angry.optimal, false);
  assert.equal(angry.label, 'Не лучшее место');
  assert.equal(angry.detail, 'Лучший вариант: Fort Sterling — 20%');

  const near = craftReaction({ rate: 15, bestRate: 15.04 });
  assert.equal(near.optimal, true);
  assert.equal(near.emotion, 'happy');

  assert.equal(craftReaction({ rate: 15, bestRate: 15, needsPrices: true, profit: null }).emotion, 'think');
  assert.equal(craftReaction({ rate: 15, bestRate: 15, needsPrices: false, profit: -5 }).emotion, 'sad');
  assert.equal(craftReaction({ rate: 15, bestRate: 15, needsPrices: false, profit: -5 }).label, 'Крафт в минусе');
  assert.equal(craftReaction({ rate: 15, bestRate: 15, needsPrices: false, profit: 25 }).emotion, 'sparkle');
  assert.equal(craftReaction({ rate: 15, bestRate: 15, needsPrices: false, profit: 25 }).label, 'Отличный расчёт!');
  assert.equal(craftReaction({ rate: 15, bestRate: 15, needsPrices: false, profit: 0 }).emotion, 'happy');

  const custom = craftReaction({ rate: 5, bestRate: 12.34, bestPlace: 'Hideout', profit: null }, 'ru', v => v.toFixed(1));
  assert.equal(custom.detail, 'Лучший вариант: Hideout — 12.3%');
  const en = craftReaction({ rate: 10, bestRate: 20, bestPlace: 'Lymhurst' }, 'en');
  assert.equal(en.label, 'Not the best spot');
  assert.match(en.detail, /^Best option: Lymhurst/);
  const html = craftMascotHtml(en);
  assert.match(html, /mascot-craft/);
  assert.match(html, /src="\/assets\/mascot-angry\.png"/);
});
