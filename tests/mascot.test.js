import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MASCOT_EMOTIONS, mascotAsset, mascotImg, moodHtml, welcomeMascotBody, npcapReminderBody, updateReminderBody, discordGateBody,
  eventFameAverages, killReaction, killPillHtml, statsReaction,
  statsMascotHtml, craftReaction, craftMascotHtml
} from '../src/mascot.js';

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

test('discord gate asks to join with the mascot and translates in all languages', () => {
  const ru = discordGateBody('https://discord.gg/TestInvite', 'ru');
  assert.match(ru, /src="\/assets\/mascot-wave\.png"/);
  assert.match(ru, /Лиана ждёт тебя в Discord/);
  assert.match(ru, /зайди в Discord-сервер AO Liana/);
  assert.match(ru, /id="discord-gate-link" href="https:\/\/discord\.gg\/TestInvite"/);
  assert.match(ru, /target="_blank" rel="noopener noreferrer"/);
  assert.match(ru, /data-action="discord-joined"/);
  assert.doesNotMatch(ru, /data-action="discord-recheck"/);
  assert.match(ru, /Окно можно закрыть — Лиана напомнит снова через 30 минут/);
  assert.match(ru, /Открыть Discord/);
  assert.match(ru, /Я уже вошёл/);

  const en = discordGateBody('https://discord.gg/TestInvite', 'en');
  assert.match(en, /Liana is waiting for you on Discord/);
  assert.match(en, /30 minutes/);
  assert.match(en, /Open Discord/);
  assert.match(en, /I have joined/);
  assert.doesNotMatch(en, /Лиана ждёт/);

  assert.match(discordGateBody('https://discord.gg/TestInvite', 'de'), /Liana wartet auf dich auf Discord/);
  assert.match(discordGateBody('https://discord.gg/TestInvite', 'es'), /Liana te espera en Discord/);

  const unsafe = discordGateBody('javascript:alert(1)', 'ru');
  assert.doesNotMatch(unsafe, /javascript:/);
  assert.match(unsafe, /href="https:\/\/discord\.gg\/J4mpNpfyCP"/);
});

test('npcap reminder uses the mascot and translates in all languages', () => {
  const ru = npcapReminderBody('ru');
  assert.match(ru, /src="\/assets\/mascot-think\.png"/);
  assert.match(ru, /Лиана напоминает: нужен Npcap/);
  assert.match(ru, /лут-логер, DPS-метр, история трейдов, эффекты/);
  assert.match(ru, /data-action="npcap-remind-install"/);
  assert.match(ru, /data-action="npcap-remind-later"/);
  assert.match(ru, /href="https:\/\/npcap\.com\/"/);
  assert.match(ru, /target="_blank" rel="noopener noreferrer"/);
  assert.match(ru, /Скачать вручную/);
  assert.match(ru, /Установить Npcap/);
  assert.match(ru, /Позже/);

  const en = npcapReminderBody('en');
  assert.match(en, /Liana reminds you: Npcap is required/);
  assert.match(en, /Later/);
  assert.doesNotMatch(en, /Лиана напоминает/);

  assert.match(npcapReminderBody('de'), /Liana erinnert: Npcap wird benötigt/);
  assert.match(npcapReminderBody('es'), /Liana recuerda: se necesita Npcap/);
});

test('update reminder offers installing a new version with the mascot in all languages', () => {
  const available = {
    desktop: true, status: 'available', updateAvailable: true, latestVersion: '2.6.0',
    assetName: 'AO-Liana-2.6.0-Windows-x64.zip',
    releaseUrl: 'https://github.com/hit0ky/AO-Liana/releases/tag/v2.6.0'
  };
  const ru = updateReminderBody(available, 'ru');
  assert.match(ru, /mascot-sparkle\.png/);
  assert.match(ru, /update-reminder-stage/);
  assert.match(ru, /Лиана напоминает: доступно обновление/);
  assert.match(ru, /v2\.6\.0/);
  assert.match(ru, /data-action="update-remind-install"/);
  assert.match(ru, /data-action="update-remind-later"/);
  assert.match(ru, /Скачать обновление/);
  assert.match(ru, /href="https:\/\/github\.com\/hit0ky\/AO-Liana\/releases\/tag\/v2\.6\.0"/);
  assert.match(ru, /target="_blank" rel="noopener noreferrer"/);
  assert.match(ru, /разделе «Настройки»/);
  assert.doesNotMatch(ru, /data-action="update-remind-apply"/);

  const ready = updateReminderBody({ ...available, status: 'ready' }, 'ru');
  assert.match(ready, /Лиана напоминает: обновление готово/);
  assert.match(ready, /data-action="update-remind-apply"/);
  assert.match(ready, /Перезапустить и установить/);
  assert.doesNotMatch(ready, /data-action="update-remind-install"/);

  const browser = updateReminderBody({ ...available, desktop: false }, 'en');
  assert.match(browser, /Liana reminds you: update available/);
  assert.match(browser, />Download update</);
  assert.doesNotMatch(browser, /data-action="update-remind-install"/);
  assert.match(browser, />Download update<\/a>/);

  const en = updateReminderBody(available, 'en');
  assert.match(en, /Liana reminds you: update available/);
  assert.match(en, /Download update/);
  assert.match(en, /Open release on GitHub/);
  assert.match(en, /Later/);
  assert.doesNotMatch(en, /Лиана напоминает/);

  const de = updateReminderBody(available, 'de');
  assert.match(de, /Liana erinnert: Update verfügbar/);
  assert.match(de, /Update herunterladen/);
  assert.match(de, /Später/);

  const es = updateReminderBody({ ...available, status: 'ready' }, 'es');
  assert.match(es, /Liana recuerda: actualización lista/);
  assert.match(es, /Reiniciar e instalar/);
  assert.match(es, /Más tarde/);

  const unsafe = updateReminderBody({ desktop: false, status: 'available', latestVersion: '2.6.0<b>', releaseUrl: 'javascript:alert(1)' }, 'ru');
  assert.doesNotMatch(unsafe, /javascript:/);
  assert.match(unsafe, /v2\.6\.0&lt;b&gt;/);
  assert.doesNotMatch(unsafe, /v2\.6\.0<b>/);
  assert.match(unsafe, /https:\/\/github\.com\/hit0ky\/AO-Liana\/releases\/latest/);

  const noted = updateReminderBody({ ...available, releaseNotes: ['Первое изменение', '<b>Второе</b>', 'Третье', 'Четвёртое', 'Пятое'] }, 'ru');
  assert.match(noted, /<div class="update-reminder-notes"><b>Что нового<\/b><ul><li>Первое изменение<\/li><li>&lt;b&gt;Второе&lt;\/b&gt;<\/li><li>Третье<\/li><li>Четвёртое<\/li><\/ul><\/div>/);
  assert.doesNotMatch(noted, /<b>Второе<\/b>/);
  assert.doesNotMatch(noted, /Пятое/);
  assert.match(updateReminderBody({ ...available, releaseNotes: ['English note'] }, 'en'), /<b>What’s new<\/b>/);
  assert.doesNotMatch(updateReminderBody({ ...available, releaseNotes: [] }, 'ru'), /update-reminder-notes/);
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
