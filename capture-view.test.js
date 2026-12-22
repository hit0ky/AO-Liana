import test from 'node:test';
import assert from 'node:assert/strict';
import { captureShell, captureLive, captureStatus, lootCsv, topStats, npcapBanner, NPCAP_INSTALL_URL } from './capture-view.js';

const h = {
  heading: (kicker, title, subtitle, actions) => `<header>${kicker}|${title}|${subtitle}|${actions}</header>`,
  button: (label, icon, action) => `<button data-action="${action}">${label}</button>`,
  esc: value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  I: icon => `<i>${icon}</i>`,
  itemImage: id => `<img src="/item-image/${id}">`,
  itemLabel: id => ({ T4_BAG: 'Bag', T5_SWORD: 'Sword' }[id] || id)
};

test('captureStatus renders state, traffic and localized errors', () => {
  assert.match(captureStatus(null, 'ru', h), /Загрузка/);
  const stopped = captureStatus({ status: 'stopped' }, 'ru', h);
  assert.match(stopped, /capture-dot idle/);
  assert.match(stopped, /Захват остановлен/);
  assert.match(stopped, /Адаптер не выбран/);

  const running = captureStatus({
    status: 'running', adapter: { description: 'RZ616 <Wi-Fi>' },
    traffic: { datagrams: 12, events: 3, errors: 1, encrypted: 0 }, lastPacketAt: Date.now()
  }, 'ru', h);
  assert.match(running, /capture-dot ok/);
  assert.match(running, /RZ616 &lt;Wi-Fi&gt;/);
  assert.match(running, /Пакетов: 12/);
  assert.match(running, /Событий: 3/);
  assert.match(running, /Ошибок: 1/);
  assert.doesNotMatch(running, /capture-hint/);

  const stale = captureStatus({
    status: 'running', adapter: { description: 'Wi-Fi' }, traffic: { datagrams: 1, events: 1 }, lastPacketAt: Date.now() - 30000
  }, 'ru', h);
  assert.match(stale, /capture-hint/);

  const failed = captureStatus({ status: 'error', error: 'npcap_missing', errorDetail: '<wpcap.dll>' }, 'ru', h);
  assert.match(failed, /capture-dot err/);
  assert.match(failed, /Npcap не установлен/);
  assert.match(failed, /&lt;wpcap\.dll&gt;/);
  assert.match(failed, new RegExp('href="' + NPCAP_INSTALL_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"'));
  assert.match(failed, /target="_blank"/);
  assert.match(failed, /Установить Npcap/);
});

test('npcapBanner renders install notice and link only for Npcap errors', () => {
  assert.equal(npcapBanner(''), '');
  assert.equal(npcapBanner('helper_missing'), '');
  const missing = npcapBanner('npcap_missing');
  assert.match(missing, /class="npcap-banner"/);
  assert.match(missing, /Npcap не установлен/);
  assert.match(missing, /Лут-логер, DPS-метр и оверлей/);
  assert.match(missing, /href="https:\/\/npcap\.com\/"/);
  assert.match(missing, /target="_blank" rel="noopener noreferrer"/);
  assert.match(missing, /Установить Npcap/);
  assert.match(missing, /data-action="npcap-dismiss"/);
  assert.match(missing, /aria-label="Скрыть"/);
  const badArch = npcapBanner('npcap_bad_arch');
  assert.match(badArch, /несовместима/);
  assert.match(badArch, /href="https:\/\/npcap\.com\/"/);
  assert.match(badArch, /Установить Npcap/);
});

test('captureShell builds controls, adapter options and start/stop buttons', () => {
  const adapters = [
    { name: '\\Device\\NPF_A', description: 'RZ616 "Wi-Fi"', ipv4: ['192.168.1.10'], up: true, running: true, loopback: false },
    { name: '\\Device\\NPF_B', description: 'Down NIC', ipv4: [], up: false, running: true, loopback: false }
  ];
  const stopped = captureShell('loot', { status: 'stopped', identity: { name: 'Hero' } }, 'ru', h, {
    adapters, adapterChoice: '\\Device\\NPF_A', identityDraft: 'Dr"x', busy: false
  });
  assert.match(stopped, /Лут-логер/);
  assert.match(stopped, /Живой журнал добычи/);
  assert.match(stopped, /data-action="capture-start"/);
  assert.match(stopped, /data-action="capture-export-loot"/);
  assert.match(stopped, /data-action="capture-reset-loot"/);
  assert.match(stopped, /RZ616 &quot;Wi-Fi&quot; · 192\.168\.1\.10/);
  assert.doesNotMatch(stopped, /Down NIC/);
  assert.match(stopped, /value="Dr&quot;x"/);
  assert.match(stopped, /Авто \(рекомендуется\)/);
  assert.match(stopped, /<div id="capture-live"/);

  const running = captureShell('dps', {
    status: 'running', adapter: { name: '\\Device\\NPF_A', description: 'Current NIC' }, identity: {}
  }, 'ru', h, { adapters, adapterChoice: '\\Device\\NPF_B', identityDraft: '', busy: false });
  assert.match(running, /DPS-метр/);
  assert.match(running, /data-action="capture-stop"/);
  assert.match(running, /<select id="capture-adapter" disabled>/);
  assert.match(running, /data-action="capture-reset-dps"/);
  assert.match(running, /Current NIC/);

  const error = captureShell('loot', { status: 'stopped' }, 'ru', h, { adapters: [], adaptersError: 'no_adapter' });
  assert.match(error, /Не найдено активное сетевое подключение/);
  const npcap = captureShell('loot', { status: 'stopped' }, 'ru', h, { adapters: [], adaptersError: 'npcap_missing' });
  assert.match(npcap, /href="https:\/\/npcap\.com\/"/);
  assert.match(npcap, /Установить Npcap/);
});

test('lootCsv exports chronological item rows with quoting', () => {
  const data = {
    loot: {
      rows: [
        { ts: 3000, looter: 'Ally', lootedFrom: '', itemIndex: 9999, itemId: '', quantity: 3 },
        { ts: 2000, looter: 'Ally', lootedFrom: 'Chest; "big"', itemIndex: 1841, itemId: 'T4_BAG', quantity: 2 },
        { ts: 1000, looter: 'Hero', lootedFrom: 'Corpse', itemIndex: 1841, itemId: 'T4_BAG', quantity: 5 }
      ]
    }
  };
  const csv = lootCsv(data, 'ru', h);
  const lines = csv.trim().split('\n');
  assert.equal(lines[0], 'timestamp_utc;looted_by;looted_from;item_id;item_name;quantity');
  assert.equal(lines[1], '1970-01-01T00:00:01.000Z;Hero;Corpse;T4_BAG;Bag;5');
  assert.equal(lines[2], '1970-01-01T00:00:02.000Z;Ally;"Chest; ""big""";T4_BAG;Bag;2');
  assert.equal(lines[3], '1970-01-01T00:00:03.000Z;Ally;;#9999;Item #9999;3');
});

test('captureLive renders item loot rows with identity and party badges and no silver', () => {
  const data = {
    identity: { name: 'Hero' },
    party: ['Ally'],
    loot: {
      totalEvents: 2,
      rows: [
        { ts: 2000, looter: 'Ally', lootedFrom: 'Chest', itemIndex: 1841, itemId: 'T4_BAG', quantity: 5 },
        { ts: 1000, looter: 'Hero', lootedFrom: '<Corpse>', itemIndex: 1841, itemId: 'T4_BAG', quantity: 2 }
      ],
      totals: [{ itemIndex: 1841, itemId: 'T4_BAG', quantity: 7, count: 2 }, { itemIndex: 9999, itemId: '', quantity: 3, count: 1 }]
    }
  };
  const html = captureLive('loot', data, 'ru', h);
  assert.doesNotMatch(html, /Серебро/);
  assert.match(html, /Журнал лута/);
  assert.match(html, /&lt;Corpse&gt;/);
  assert.match(html, /capture-you">Вы</);
  assert.match(html, /capture-party">Группа</);
  assert.match(html, /<img src="\/item-image\/T4_BAG">/);
  assert.match(html, /Bag/);
  assert.match(html, /Предмет #9999/);
  assert.match(html, /×7/);
  assert.match(html, /×3/);
});

test('captureLive renders one continuous meter with separated groups, names and bind buttons', () => {
  const data = {
    dps: {
      encounter: {
        active: true, elapsedMs: 2000, totalDamage: 300, totalHealing: 40, taken: 10,
        rows: [
          { id: '100', name: 'Hero', damage: 200, healing: 0, dps: 100, hps: 0, share: 2 / 3, isLocal: true, isParty: false },
          { id: '200', name: 'Ally', damage: 50, healing: 40, dps: 25, hps: 20, share: 1 / 6, isLocal: false, isParty: true },
          { id: '400', name: '#400', damage: 50, healing: 0, dps: 25, hps: 0, share: 1 / 6, isLocal: false, isParty: false }
        ]
      }
    }
  };
  const html = captureLive('dps', data, 'ru', h);
  assert.match(html, /Метр урона/);
  assert.match(html, /Бой идёт/);
  assert.match(html, /capture-local-row/);
  assert.match(html, /capture-you">Вы</);
  assert.match(html, /capture-party">Группа</);
  assert.match(html, /Вы и группа/);
  assert.match(html, /Другие игроки/);
  assert.match(html, /dps-tone-0/);
  assert.match(html, /dps-bar/);
  assert.match(html, /dps-row-heal/);
  assert.match(html, /data-action="capture-bind-200"/);
  assert.match(html, /data-action="capture-bind-400"/);
  assert.doesNotMatch(html, /data-action="capture-bind-100"/);
  assert.doesNotMatch(html, /История боёв/);
  assert.match(html, /Метр суммирует весь бой/);

  const paused = captureLive('dps', {
    dps: {
      encounter: {
        active: false, elapsedMs: 1500, totalDamage: 10, totalHealing: 0, taken: 0,
        rows: [{ id: '100', name: 'Hero', damage: 10, healing: 0, dps: 6.7, hps: 0, share: 1, isLocal: true, isParty: false }]
      }
    }
  }, 'ru', h);
  assert.match(paused, /Пауза/);

  const empty = captureLive('dps', { dps: { encounter: null } }, 'ru', h);
  assert.match(empty, /Ожидание боя/);
  assert.match(empty, /Боевых событий пока нет/);
  assert.doesNotMatch(empty, /История боёв/);
});

test('capture views show nickname hints, party roster and guild labels', () => {
  const hint = captureStatus({
    status: 'running', adapter: { description: 'Wi-Fi' }, traffic: { datagrams: 500, events: 120, errors: 0 },
    identity: { name: 'Hit0ky', auto: false }, lastPacketAt: Date.now()
  }, 'ru', h);
  assert.match(hint, /Захват запущен после входа в игру/);

  const data = {
    identity: { name: 'Hit0ky' },
    party: ['Hit0ky', 'Ally'],
    partyKnown: true,
    dps: {
      encounter: {
        active: true, elapsedMs: 2000, totalDamage: 300, totalHealing: 0, taken: 0,
        rows: [
          { id: '100', name: 'Hit0ky', guild: 'GuildA', damage: 200, healing: 0, dps: 100, hps: 0, share: 2 / 3, isLocal: true, isParty: false },
          { id: '200', name: 'Ally', guild: '', damage: 60, healing: 0, dps: 30, hps: 0, share: 0.2, isLocal: false, isParty: true },
          { id: '48059', name: '#48059', guild: '', damage: 40, healing: 0, dps: 20, hps: 0, share: 0.13, isLocal: false, isParty: false }
        ]
      },
      history: []
    }
  };
  const html = captureLive('dps', data, 'ru', h);
  assert.match(html, /dps-roster/);
  assert.match(html, /dps-roster-chip local/);
  assert.match(html, /Ally/);
  assert.match(html, /dps-avatar local/);
  assert.match(html, /dps-avatar party/);
  assert.match(html, /dps-avatar unknown/);
  assert.match(html, /GuildA/);
  assert.match(html, /Ник неизвестен<small>#48059<\/small>/);
  assert.match(html, /смена локации/);
});

test('capture views show live player stats counters with icons in loot and dps views', () => {
  const data = {
    stats: { pveFame: 15025, fameCredits: 995, might: 6.3, favor: 16.6, lastAt: 1234 },
    loot: { totalEvents: 0, rows: [], totals: [] },
    dps: { encounter: null }
  };
  for (const view of ['loot', 'dps']) {
    const html = captureLive(view, data, 'ru', h);
    assert.match(html, /player-stats-panel/);
    assert.match(html, /data-action="capture-reset-stats"/);
    assert.match(html, /stats-cols-4/);
    assert.match(html, /<i>sword<\/i>.*?<b>15\s025<\/b><span>Слава PvE<\/span>/);
    assert.match(html, /<i>spark<\/i>.*?<b>995<\/b><span>Свободка<\/span>/);
    assert.match(html, /<i>might<\/i>.*?<b>6,3<\/b><span>Могущество<\/span>/);
    assert.match(html, /<i>favor<\/i>.*?<b>16,6<\/b><span>Благосклонность<\/span>/);
  }
  const empty = captureLive('loot', { loot: { totalEvents: 0, rows: [], totals: [] } }, 'ru', h);
  assert.match(empty, /Статистика игрока/);
  assert.match(empty, /<b>0<\/b><span>Слава PvE<\/span>/);
  assert.doesNotMatch(empty, /Серебро/);
});

test('topStats renders header fame counters without the portal', () => {
  const html = topStats({ pveFame: 1234567, fameCredits: 42, might: 150.5, favor: 12.5 }, 'ru', h.I, x => x);
  assert.match(html, /data-top-stat="pveFame"/);
  assert.match(html, /1\s234\s567/);
  assert.match(html, /Слава PvE/);
  assert.match(html, /data-top-stat="fameCredits"/);
  assert.match(html, /Свободка/);
  assert.match(html, /data-top-stat="might"/);
  assert.match(html, /Могущество/);
  assert.match(html, /150,5/);
  assert.match(html, /data-top-stat="favor"/);
  assert.match(html, /Благосклонность/);
  assert.match(html, /12,5/);
  assert.equal(html.includes('Портал'), false);
  assert.equal(html.includes('data-top-stat="portal"'), false);
  const empty = topStats(null, 'en', h.I, x => ({ 'Слава PvE': 'PvE fame', 'Свободка': 'Fame credits', 'Могущество': 'Might', 'Благосклонность': 'Favor' }[x] || x));
  assert.match(empty, /PvE fame/);
  assert.match(empty, /data-top-stat="fameCredits"/);
  assert.match(empty, /Fame credits/);
  assert.match(empty, /Might/);
  assert.match(empty, /Favor/);
});
