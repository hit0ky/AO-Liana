import test from 'node:test';
import assert from 'node:assert/strict';
import { captureShell, captureAdapterBody, captureLive, captureStatus, hasGearUpAdapter, lootCsv, dpsChatText, topStats, formatTracking, npcapBanner, weaponType, WEAPON_COLORS, NPCAP_INSTALL_URL, NPCAP_ERROR_CODES, NPCAP_FUNCTIONAL_CODES, NPCAP_DIAGNOSTIC_CODES, npcapInstallErrorMessage, npcapCaptureErrorMessage, npcapDiagnostics, npcapDiagnosticsHtml, npcapDiagnosticCode } from '../src/capture-view.js';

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
  assert.match(stale, /можно сменить во время захвата/);
  assert.match(stale, /VPN\/TUN и физический адаптер/);
  assert.match(stale, /zapret/);
  assert.match(stale, /GearUP/);

  const failed = captureStatus({ status: 'error', error: 'npcap_missing', errorDetail: '<wpcap.dll>', npcap: { status: 'idle' } }, 'ru', h);
  assert.match(failed, /capture-dot err/);
  assert.match(failed, /Npcap не установлен/);
  assert.match(failed, /&lt;wpcap\.dll&gt;/);
  assert.match(failed, /data-action="npcap-install"/);
  assert.match(failed, /data-action="npcap-install-file"/);
  assert.match(failed, /Установить из файла/);
  assert.match(failed, /Установить Npcap/);
  assert.match(failed, new RegExp('href="' + NPCAP_INSTALL_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"'));
  assert.match(failed, /target="_blank"/);
  assert.match(failed, /Скачать вручную/);
  const denied = captureStatus({ status: 'error', error: 'open_denied' }, 'ru', h);
  assert.match(denied, /Restrict Npcap driver/);
  assert.match(denied, /только администраторами/);
  assert.match(npcapCaptureErrorMessage('open_denied', 'en'), /administrators only/);
});

test('captureStatus shows the Npcap backend and Npcap errors only', () => {
  const running = captureStatus({
    status: 'running', backend: 'npcap', adapter: { description: 'RZ616 Wi-Fi 6E' },
    traffic: { datagrams: 4, events: 1 }, lastPacketAt: Date.now()
  }, 'ru', h);
  assert.match(running, /RZ616 Wi-Fi 6E · Npcap/);
  const legacy = captureStatus({
    status: 'running', backend: 'windivert', adapter: { description: 'Wi-Fi' },
    traffic: { datagrams: 1, events: 1 }, lastPacketAt: Date.now()
  }, 'ru', h);
  assert.match(legacy, /Wi-Fi · WinDivert/);
  const unavailable = captureStatus({ status: 'error', error: 'npcap_unavailable', npcap: { status: 'error', error: 'not_detected' } }, 'ru', h);
  assert.match(unavailable, /Npcap установлен, но недоступен/);
  assert.match(unavailable, /data-action="npcap-install"/);
  const busy = captureStatus({ status: 'error', error: 'npcap_missing', npcap: { status: 'installing' } }, 'ru', h);
  assert.match(busy, /Идёт установка Npcap…/);
  assert.doesNotMatch(busy, /data-action="npcap-install"/);
  assert.doesNotMatch(busy, /резервного захвата|WinDivert|raw-сокет/);
});

test('npcapBanner renders automatic install actions, progress and errors', () => {
  assert.equal(npcapBanner(''), '');
  assert.equal(npcapBanner('helper_missing'), '');
  const missing = npcapBanner('npcap_missing');
  assert.match(missing, /class="npcap-banner"/);
  assert.match(missing, /npcap-banner-mascot/);
  assert.match(missing, /src="\/assets\/mascot-think\.png"/);
  assert.match(missing, /Npcap не установлен/);
  assert.match(missing, /Лут-логер, DPS-метр и оверлей/);
  assert.match(missing, /data-action="npcap-install"/);
  assert.match(missing, /data-action="npcap-install-file"/);
  assert.match(missing, /Установить из файла/);
  assert.match(missing, /Установить Npcap/);
  assert.match(missing, /href="https:\/\/npcap\.com\/"/);
  assert.match(missing, /target="_blank" rel="noopener noreferrer"/);
  assert.match(missing, /Скачать вручную/);
  assert.match(missing, /data-action="npcap-dismiss"/);
  assert.match(missing, /aria-label="Скрыть"/);
  const badArch = npcapBanner('npcap_bad_arch');
  assert.match(badArch, /несовместима/);
  assert.match(badArch, /data-action="npcap-install"/);
  const downloading = npcapBanner('npcap_missing', { status: 'downloading' });
  assert.match(downloading, /Загрузка установщика Npcap…/);
  assert.doesNotMatch(downloading, /data-action="npcap-install"/);
  const installing = npcapBanner('npcap_missing', { status: 'installing' });
  assert.match(installing, /Установите Npcap в открывшемся окне/);
  assert.match(installing, /UAC/);
  assert.doesNotMatch(installing, /data-action="npcap-install"/);
  const cancelled = npcapBanner('', { status: 'cancelled', error: 'cancelled' });
  assert.match(cancelled, /Установка Npcap отменена/);
  assert.match(cancelled, /data-action="npcap-install"/);
  const failed = npcapBanner('', { status: 'error', error: 'verify_failed' });
  assert.match(failed, /цифровую подпись/);
  assert.match(failed, /data-action="npcap-install"/);
  const installed = npcapBanner('npcap_missing', { status: 'installed' });
  assert.match(installed, /Npcap установлен\. Запускаем захват/);
  assert.match(installed, /src="\/assets\/mascot-happy\.png"/);
  assert.doesNotMatch(installed, /data-action="npcap-install"/);
  assert.match(npcapBanner('', { status: 'error', error: 'verify_failed' }), /src="\/assets\/mascot-sad\.png"/);
  const uninstalling = npcapBanner('', { status: 'uninstalling' });
  assert.match(uninstalling, /Удаление Npcap… Подтвердите запрос UAC\./);
  assert.equal(uninstalling.includes('data-action="npcap-install"'), false);
  assert.equal(uninstalling.includes('data-action="npcap-uninstall"'), false);
  const uninstallCancelled = npcapBanner('', { status: 'cancelled', error: 'uninstall_cancelled' });
  assert.match(uninstallCancelled, /Удаление Npcap отменено\. Npcap остался установлен\./);
  const uninstallFailed = npcapBanner('', { status: 'error', error: 'not_removed' });
  assert.match(uninstallFailed, /Npcap не удалился/);
});

test('npcap error messages are localized for settings', () => {
  assert.match(npcapInstallErrorMessage('verify_failed', 'en'), /digital signature/);
  assert.match(npcapInstallErrorMessage('cancelled', 'de'), /abgebrochen/);
  assert.match(npcapInstallErrorMessage('unknown', 'es'), /instalación de Npcap no se completó/);
  assert.match(npcapInstallErrorMessage('verify_failed'), /цифровую подпись/);
  assert.match(npcapInstallErrorMessage('uninstall_failed', 'en'), /Could not uninstall Npcap/);
  assert.match(npcapInstallErrorMessage('uninstaller_missing', 'de'), /Npcap-Deinstaller/);
  assert.match(npcapInstallErrorMessage('not_removed', 'es'), /Npcap no se desinstaló/);
  assert.match(npcapInstallErrorMessage('uninstall_cancelled'), /Удаление Npcap отменено/);
  assert.equal(npcapCaptureErrorMessage('helper_missing', 'en'), 'The capture module capture-host.exe was not found. Reinstall the application.');
  assert.equal(npcapCaptureErrorMessage('helper_missing', 'ru'), 'Не найден модуль захвата capture-host.exe. Переустановите приложение.');
  assert.match(npcapCaptureErrorMessage('unknown', 'de'), /Erfassungsmodul/);
  assert.equal(npcapCaptureErrorMessage('npcap_access_denied', 'ru'), 'Npcap установлен, но Windows не разрешает открыть драйвер захвата.');
  assert.match(npcapCaptureErrorMessage('npcap_driver_not_running', 'en'), /capture service is not running/);
  assert.match(npcapCaptureErrorMessage('npcap_no_adapters', 'de'), /keinen aktiven Netzwerkadapter/);
  assert.match(npcapCaptureErrorMessage('npcap_filter_failed', 'es'), /filtro de captura/);
});

test('npcap diagnostics describe possible problems and fixes in every language', () => {
  for (const code of NPCAP_FUNCTIONAL_CODES) {
    assert.ok(NPCAP_ERROR_CODES.includes(code));
    assert.ok(NPCAP_DIAGNOSTIC_CODES.includes(code));
    const ru = npcapDiagnostics(code, 'ru');
    assert.ok(ru && ru.problems.length >= 3 && ru.fixes.length >= 3, code);
    assert.equal(ru.code, code);
    assert.match(npcapDiagnosticsHtml(code, 'ru'), new RegExp('data-npcap-diagnostics="' + code + '"'));
    const en = npcapDiagnostics(code, 'en');
    assert.ok(en.problems.every(item => /[A-Za-z]/.test(item) && !/[А-Яа-яЁё]/.test(item)), code + ' en problems');
    assert.ok(en.fixes.every(item => /[A-Za-z]/.test(item) && !/[А-Яа-яЁё]/.test(item)), code + ' en fixes');
    const de = npcapDiagnostics(code, 'de');
    const es = npcapDiagnostics(code, 'es');
    assert.ok(de.problems.length === ru.problems.length && de.fixes.length === ru.fixes.length);
    assert.ok(es.problems.length === ru.problems.length && es.fixes.length === ru.fixes.length);
  }
  assert.equal(npcapDiagnosticCode('open_denied'), 'npcap_access_denied');
  assert.equal(npcapDiagnosticCode('open_failed'), 'npcap_open_failed');
  assert.equal(npcapDiagnosticCode('filter_failed'), 'npcap_filter_failed');
  assert.equal(npcapDiagnosticCode('unsupported_linktype'), 'npcap_unsupported_adapter');
  assert.equal(npcapDiagnosticCode('no_adapter'), 'npcap_no_adapters');
  assert.equal(npcapDiagnosticCode('helper_failed'), '');
  assert.equal(npcapDiagnostics('helper_failed', 'en'), null);
  const html = npcapDiagnosticsHtml('npcap_access_denied', 'ru', { collapsible: true, open: true });
  assert.match(html, /<details class="npcap-diagnostics-details" open>/);
  assert.match(html, /Возможные проблемы/);
  assert.match(html, /Как исправить/);
  assert.match(html, /Restrict Npcap driver/);
  assert.match(npcapDiagnosticsHtml('npcap_driver_not_running', 'ru'), /services\.msc/);
});

test('npcapBanner and capture views show functional diagnostics for Npcap that is installed but not working', () => {
  const banner = npcapBanner('npcap_driver_not_running');
  assert.match(banner, /Драйвер Npcap установлен, но служба захвата не запущена/);
  assert.match(banner, /data-npcap-diagnostics="npcap_driver_not_running"/);
  assert.match(banner, /Возможные проблемы/);
  assert.match(banner, /Как исправить/);
  assert.match(banner, /Npcap Packet Driver \(NPF\)/);
  assert.match(banner, /data-action="npcap-install"/);
  assert.match(banner, /data-action="npcap-dismiss"/);
  const busy = npcapBanner('npcap_driver_not_running', { status: 'installing' });
  assert.doesNotMatch(busy, /data-npcap-diagnostics/);

  const failed = captureStatus({ status: 'error', error: 'open_denied' }, 'ru', h);
  assert.match(failed, /data-npcap-diagnostics="npcap_access_denied"/);
  assert.match(failed, /Restrict Npcap driver/);
  const adapterError = captureAdapterBody({ adapters: [], adaptersError: 'npcap_no_adapters', npcap: { status: 'idle' } }, h);
  assert.match(adapterError, /не нашёл ни одного активного сетевого адаптера/);
  assert.match(adapterError, /data-npcap-diagnostics="npcap_no_adapters"/);
  assert.match(adapterError, /Обновить адаптеры/);
  assert.match(adapterError, /data-action="npcap-install"/);
});

test('captureShell builds controls and keeps adapter selection out of the capture screen', () => {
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
  assert.doesNotMatch(stopped, /id="capture-adapter"/);
  assert.doesNotMatch(stopped, /data-action="capture-adapters-refresh"/);
  assert.match(stopped, /value="Dr&quot;x"/);
  assert.match(stopped, /<div id="capture-live"/);

  const running = captureShell('dps', {
    status: 'running', adapter: { name: '\\Device\\NPF_A', description: 'Current NIC' }, identity: {}
  }, 'ru', h, { adapters, adapterChoice: '\\Device\\NPF_B', identityDraft: '', busy: false });
  assert.match(running, /DPS-метр/);
  assert.match(running, /data-action="capture-stop"/);
  assert.doesNotMatch(running, /id="capture-adapter"/);
  assert.match(running, /data-action="capture-reset-dps"/);
  assert.match(running, /Current NIC/);

  const error = captureShell('loot', { status: 'stopped' }, 'ru', h, { adapters: [], adaptersError: 'no_adapter' });
  assert.match(error, /Не найдено активное сетевое подключение/);
  const vpnShell = captureShell('loot', { status: 'stopped' }, 'ru', h, {
    adapters: [{ name: '\\Device\\NPF_VPN', description: 'WireGuard Tunnel', ipv4: ['10.8.0.2'], up: true, running: true, loopback: false, defaultRoute: true }],
    adapterChoice: '', identityDraft: '', busy: false
  });
  assert.match(vpnShell, /Обнаружен VPN\/прокси-адаптер/);
  assert.match(vpnShell, /в настройках → «Захват трафика»/);
  const npcap = captureShell('loot', { status: 'stopped' }, 'ru', h, { adapters: [], adaptersError: 'npcap_missing', npcap: { status: 'idle' } });
  assert.match(npcap, /data-action="npcap-install"/);
  assert.match(npcap, /href="https:\/\/npcap\.com\/"/);
  assert.match(npcap, /Скачать вручную/);
  assert.doesNotMatch(npcap, /резервн/);
});

test('captureAdapterBody renders all adapters and allows switching while running', () => {
  const adapters = [
    { name: '\\Device\\NPF_WIFI', description: 'RZ616 "Wi-Fi"', ipv4: ['192.168.1.10'], up: true, running: true, loopback: false },
    { name: '\\Device\\NPF_DOWN', description: 'Down NIC', ipv4: [], up: false, running: true, loopback: false },
    { name: '\\Device\\NPF_VPN', description: 'WireGuard Tunnel', ipv4: ['10.8.0.2'], up: true, running: true, loopback: false, defaultRoute: true },
    { name: '\\Device\\NPF_HV', description: 'Hyper-V Virtual Ethernet Adapter', ipv4: ['172.16.0.1'], up: true, running: true, loopback: false },
    { name: '\\Device\\NPF_LOOP', description: 'Loopback Pseudo-Interface', ipv4: [], up: true, running: true, loopback: true }
  ];
  const panel = captureAdapterBody({ adapters, adapterChoice: '\\Device\\NPF_WIFI' }, h);
  assert.match(panel, /id="capture-adapter"/);
  assert.match(panel, /data-action="capture-adapters-refresh"/);
  assert.match(panel, /Авто \(рекомендуется\)/);
  assert.match(panel, /RZ616 &quot;Wi-Fi&quot; · 192\.168\.1\.10/);
  assert.match(panel, /Down NIC/);
  assert.match(panel, /не активен/);
  assert.match(panel, /WireGuard Tunnel/);
  assert.match(panel, /основной маршрут/);
  assert.match(panel, /VPN\/TUN/);
  assert.match(panel, /Hyper-V Virtual Ethernet Adapter/);
  assert.match(panel, /виртуальный/);
  assert.match(panel, /Loopback Pseudo-Interface/);
  assert.match(panel, /Показаны все адаптеры Npcap/);
  assert.match(panel, /Обнаружен VPN\/прокси-адаптер/);
  assert.ok(panel.indexOf('WireGuard Tunnel') < panel.indexOf('RZ616 &quot;Wi-Fi&quot;'));
  assert.ok(panel.indexOf('RZ616 &quot;Wi-Fi&quot;') < panel.indexOf('Loopback Pseudo-Interface'));

  const running = captureAdapterBody({
    adapters, adapterChoice: '\\Device\\NPF_DOWN', running: true, activeAdapterName: '\\Device\\NPF_WIFI', busy: false
  }, h);
  assert.match(running, /<select id="capture-adapter" aria-label="Сетевой адаптер">/);
  assert.doesNotMatch(running, /<select id="capture-adapter"[^>]*disabled/);
  assert.match(running, /value="\\Device\\NPF_WIFI" selected>/);
  assert.match(running, /Захват активен\. Смените адаптер или способ захвата — захват перезапустится автоматически\./);

  const busy = captureAdapterBody({
    adapters, adapterChoice: '\\Device\\NPF_DOWN', running: true, activeAdapterName: '\\Device\\NPF_WIFI', busy: true
  }, h);
  assert.match(busy, /<select id="capture-adapter" aria-label="Сетевой адаптер" disabled>/);
  assert.match(busy, /value="\\Device\\NPF_DOWN" selected>/);

  const missingChoice = captureAdapterBody({ adapters: [], adapterChoice: '\\Device\\Old NIC' }, h);
  assert.match(missingChoice, /<option value="\\Device\\Old NIC" selected>\\Device\\Old NIC<\/option>/);

  const failed = captureAdapterBody({ adapters: [], adaptersError: 'npcap_missing', npcap: { status: 'idle' } }, h);
  assert.match(failed, /data-action="npcap-install"/);
  assert.match(failed, /data-action="npcap-install-file"/);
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

test('lootLive filters rows, summary and metrics by selected player', () => {
  const data = {
    identity: { name: 'Hero' },
    party: ['Ally'],
    loot: {
      totalEvents: 9,
      rows: [
        { ts: 3000, looter: 'Ally', lootedFrom: 'Chest', itemIndex: 1841, itemId: 'T4_BAG', quantity: 3 },
        { ts: 2000, looter: 'Hero', lootedFrom: 'Corpse', itemIndex: 4123, itemId: 'T5_SWORD', quantity: 4 },
        { ts: 1000, looter: 'Ally', lootedFrom: 'Chest', itemIndex: 1841, itemId: 'T4_BAG', quantity: 5 }
      ],
      totals: [
        { itemIndex: 1841, itemId: 'T4_BAG', quantity: 7, count: 2 },
        { itemIndex: 4123, itemId: 'T5_SWORD', quantity: 4, count: 1 },
        { itemIndex: 9999, itemId: '', quantity: 6, count: 1 }
      ],
      players: [
        { name: 'Ally', events: 6, totals: [{ itemIndex: 1841, itemId: 'T4_BAG', quantity: 12, count: 5 }, { itemIndex: 9999, itemId: '', quantity: 6, count: 1 }] },
        { name: 'Hero', events: 3, totals: [{ itemIndex: 4123, itemId: 'T5_SWORD', quantity: 4, count: 1 }] }
      ]
    }
  };
  const all = captureLive('loot', data, 'ru', h);
  assert.match(all, /data-capture-loot-player/);
  assert.match(all, /<option value="" selected>Все игроки<\/option>/);
  assert.match(all, /<option value="Ally">Ally<\/option>/);
  assert.match(all, /<option value="Hero">Hero<\/option>/);
  assert.match(all, /×7/);
  assert.match(all, /T5_SWORD/);

  const ally = captureLive('loot', data, 'ru', h, { lootPlayer: 'ally' });
  assert.match(ally, /<option value="Ally" selected>Ally<\/option>/);
  assert.match(ally, /×12/);
  assert.match(ally, /×6/);
  assert.match(ally, /<div class="metric-value">18<\/div>/);
  assert.match(ally, /<div class="metric-value">6<\/div>/);
  assert.doesNotMatch(ally, /T5_SWORD/);
  assert.doesNotMatch(ally, /Corpse/);
  assert.match(ally, /Chest/);

  const old = captureLive('loot', {
    ...data,
    loot: { ...data.loot, rows: data.loot.rows.filter(row => row.looter === 'Hero') }
  }, 'ru', h, { lootPlayer: 'Ally' });
  assert.match(old, /×12/);
  assert.match(old, /У игрока нет событий в последнем журнале\./);
  assert.doesNotMatch(old, /T5_SWORD/);
});

test('captureLive renders one continuous party-only meter without bind buttons', () => {
  const data = {
    dps: {
      encounter: {
        active: true, elapsedMs: 2000, totalDamage: 250, totalHealing: 40, taken: 10,
        rows: [
          { id: '100', name: 'Hero', damage: 200, healing: 0, dps: 100, hps: 0, share: 0.8, isLocal: true, isParty: false },
          { id: '200', name: 'Ally', damage: 50, healing: 40, dps: 25, hps: 20, share: 0.2, isLocal: false, isParty: true },
          { id: '400', name: '#400', damage: 50, healing: 0, dps: 25, hps: 0, share: 0, isLocal: false, isParty: false }
        ]
      }
    }
  };
  const html = captureLive('dps', data, 'ru', h);
  assert.match(html, /Метр урона/);
  assert.match(html, /Бой идёт/);
  assert.match(html, /dps-tabs/);
  assert.match(html, /data-action="capture-dps-tab-meter"/);
  assert.match(html, /data-action="capture-dps-tab-top"/);
  assert.match(html, /data-action="capture-dps-tab-self"/);
  assert.match(html, /data-action="capture-copy-dps"/);
  assert.match(html, /Скопировать для чата/);
  assert.match(html, /dps-toolbar/);
  assert.match(html, /data-capture-dps-sort/);
  assert.doesNotMatch(html, /data-capture-dps-scope/);
  assert.match(html, /capture-fight-meta/);
  assert.match(html, /capture-local-row/);
  assert.match(html, /capture-you">Вы</);
  assert.match(html, /capture-party">Группа</);
  assert.match(html, /class="dps-bar" style="width:100\.0%"/);
  assert.match(html, /class="dps-bar" style="width:25\.0%"/);
  assert.match(html, /dps-rank">1<\/span>.*?Hero/);
  assert.match(html, /dps-pct">80\.0%</);
  assert.match(html, /dps-row-heal/);
  assert.match(html, /dps-heal-line/);
  assert.doesNotMatch(html, /data-action="capture-bind-/);
  assert.doesNotMatch(html, /Это я/);
  assert.doesNotMatch(html, /#400/);
  assert.doesNotMatch(html, /История боёв/);
  assert.match(html, /Метр суммирует весь бой до нажатия «Сбросить бой»/);
  assert.doesNotMatch(html, /смены локации/);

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

test('dpsChatText builds a simplified party-only chat summary', () => {
  const data = {
    dps: {
      encounter: {
        active: false, elapsedMs: 60000, totalDamage: 330, totalHealing: 80, taken: 15,
        rows: [
          { id: '1', name: 'Hero', weaponId: 'T5_SWORD', damage: 250, dps: 250, healing: 80, hps: 80, isLocal: true, isParty: false },
          { id: '2', name: 'Ally', damage: 80, dps: 80, healing: 0, hps: 0, isLocal: false, isParty: true },
          { id: '4', name: '#4', damage: 0, dps: 0, healing: 0, hps: 0, isLocal: false, isParty: true },
          { id: '9', name: 'Outsider', damage: 999, dps: 999, healing: 0, hps: 0, isLocal: false, isParty: false }
        ]
      }
    }
  };
  const ru = dpsChatText(data, 'ru');
  assert.equal(ru, [
    '1. Hero: 75,76%',
    '2. Ally: 24,24%',
    '3. #4: 0,00%'
  ].join('\n'));
  assert.doesNotMatch(ru, /Outsider/);
  const en = dpsChatText(data, 'en');
  assert.equal(en, '1. Hero: 75.76%\n2. Ally: 24.24%\n3. #4: 0.00%');
  assert.equal(dpsChatText(data, 'en', 'dps'), '1. Hero: 250.00 DPS\n2. Ally: 80.00 DPS\n3. #4: 0.00 DPS');
  assert.equal(dpsChatText(data, 'en', 'healing'), '1. Hero: 100.00%\n2. Ally: 0.00%\n3. #4: 0.00%');
  assert.equal(dpsChatText(data, 'en', 'hps'), '1. Hero: 80.00 HPS\n2. Ally: 0.00 HPS\n3. #4: 0.00 HPS');
  assert.equal(dpsChatText({ dps: { encounter: null } }, 'ru'), '');
});

test('weaponType maps weapon item ids to StatisticsAnalysis-style weapon colors', () => {
  assert.equal(weaponType('T5_SWORD'), 'sword');
  assert.equal(weaponType('T4_BAG'), 'unknown');
  assert.equal(weaponType(''), 'unknown');
  assert.equal(weaponType('T8_MAIN_FIRESTAFF@3'), 'fire');
  assert.equal(weaponType('T8_2H_INFERNOSTAFF_MORGANA'), 'fire');
  assert.equal(weaponType('T8_2H_CROSSBOWLARGE_MORGANA'), 'crossbow');
  assert.equal(weaponType('T8_2H_BOW'), 'bow');
  assert.equal(weaponType('T8_2H_WARBOW'), 'bow');
  assert.equal(weaponType('T8_2H_ARCANESTAFF'), 'arcane');
  assert.equal(weaponType('T8_2H_ENIGMATICORB_MORGANA'), 'arcane');
  assert.equal(weaponType('T8_2H_NATURESTAFF_KEEPER'), 'nature');
  assert.equal(weaponType('T8_2H_HOLYSTAFF_UNDEAD'), 'holy');
  assert.equal(weaponType('T8_MAIN_DAGGER_HELL'), 'dagger');
  assert.equal(weaponType('T8_2H_CLAWPAIR'), 'dagger');
  assert.equal(weaponType('T8_2H_DOUBLEBLADEDSTAFF'), 'quarterstaff');
  assert.equal(weaponType('T8_2H_SHAPESHIFTER_HELL'), 'shapeshifter');
  assert.equal(weaponType('T8_2H_KNUCKLES_KEEPER'), 'knuckles');
  assert.equal(weaponType('T8_2H_HAMMER_AVALON'), 'hammer');
  assert.equal(weaponType('T8_2H_FLAIL'), 'mace');
  assert.equal(weaponType('T8_2H_HALBERD'), 'axe');
  assert.equal(weaponType('T8_2H_DUALSICKLE_UNDEAD'), 'axe');
  assert.equal(weaponType('T8_2H_SPEAR'), 'spear');
  assert.equal(weaponType('T8_2H_FROSTSTAFF'), 'frost');
  assert.equal(weaponType('T8_2H_CURSEDSTAFF'), 'cursed');
  assert.equal(WEAPON_COLORS.sword, '#FAA307');
  assert.equal(WEAPON_COLORS.fire, '#C9561D');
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
          { id: '48059', name: '#48059', guild: '', damage: 40, healing: 0, dps: 20, hps: 0, share: 0.13, isLocal: false, isParty: true }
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
  assert.match(html, /GuildA/);
  assert.match(html, /Ник неизвестен<small>#48059<\/small>/);
  assert.match(html, /смена локации/);
});

test('captureLive shows equipped weapons and lets unknown rows pick an unbound party name', () => {
  const data = {
    identity: { name: 'Hit0ky' },
    party: ['Hit0ky', 'Ally', 'Mate'],
    partyKnown: true,
    dps: {
      encounter: {
        active: false, elapsedMs: 2000, totalDamage: 300, totalHealing: 0, taken: 0,
        rows: [
          { id: '100', name: 'Hit0ky', weaponId: 'T5_SWORD', damage: 200, healing: 0, dps: 100, hps: 0, share: 2 / 3, isLocal: true, isParty: false },
          { id: '200', name: 'Ally', weaponId: 'T4_BAG', damage: 60, healing: 0, dps: 30, hps: 0, share: 0.2, isLocal: false, isParty: true },
          { id: '48059', name: '#48059', weaponId: 'T5_SWORD', damage: 40, healing: 0, dps: 20, hps: 0, share: 0.13, isLocal: false, isParty: true }
        ]
      }
    }
  };
  const html = captureLive('dps', data, 'ru', h);
  assert.match(html, /dps-row-meta/);
  assert.match(html, /dps-slot weapon" data-weapon="sword"/);
  assert.match(html, /data-weapon="sword" style="--bar:#FAA307"/);
  assert.match(html, /data-weapon="unknown" style="--bar:#5A6577"/);
  assert.match(html, /dps-weapon/);
  assert.match(html, /<img src="\/item-image\/T5_SWORD">/);
  assert.match(html, /dps-weapon-name">Sword</);
  assert.match(html, /data-capture-assign="48059"/);
  assert.match(html, /<option value="Mate">Mate<\/option>/);
  assert.doesNotMatch(html, /<option value="Hit0ky">/);
  assert.doesNotMatch(html, /<option value="Ally">/);

  const withoutWeapon = captureLive('dps', {
    identity: { name: 'Hit0ky' }, party: ['Hit0ky'], partyKnown: true,
    dps: { encounter: { active: false, elapsedMs: 1000, totalDamage: 10, totalHealing: 0, taken: 0, rows: [
      { id: '1', name: '#1', damage: 10, healing: 0, dps: 10, hps: 0, share: 1, isLocal: false, isParty: false }
    ] } }
  }, 'ru', h);
  assert.doesNotMatch(withoutWeapon, /dps-weapon/);
  assert.doesNotMatch(withoutWeapon, /capture-assign/);
});

test('captureLive sorts party rows and hides non-party rows', () => {
  const data = {
    dps: {
      encounter: {
        active: false, elapsedMs: 4000, totalDamage: 250, totalHealing: 80, taken: 15,
        rows: [
          { id: '100', name: 'Hero', weaponId: 'T5_SWORD', damage: 200, dps: 40, healing: 0, hps: 0, isLocal: true, isParty: false },
          { id: '200', name: 'Ally', weaponId: 'T5_FIRESTAFF', damage: 50, dps: 100, healing: 80, hps: 20, isLocal: false, isParty: true },
          { id: '48059', name: '#48059', weaponId: 'T5_CURSEDSTAFF', damage: 100, dps: 10, healing: 0, hps: 0, isLocal: false, isParty: false }
        ]
      }
    }
  };
  const byDamage = captureLive('dps', data, 'ru', h);
  assert.ok(byDamage.indexOf('>Hero<') < byDamage.indexOf('>Ally<'));
  assert.doesNotMatch(byDamage, /#48059/);
  assert.match(byDamage, /dps-pct">80\.0%</);
  assert.doesNotMatch(byDamage, /data-capture-dps-scope/);

  const byDps = captureLive('dps', data, 'ru', h, { dpsSort: 'dps' });
  assert.ok(byDps.indexOf('>Ally<') < byDps.indexOf('>Hero<'));
  assert.doesNotMatch(byDps, /#48059/);
  assert.match(byDps, /<option value="dps" selected>/);
  assert.match(byDps, /<b class="dps-value">100<\/b>/);

  const byHealing = captureLive('dps', data, 'ru', h, { dpsSort: 'healing' });
  assert.ok(byHealing.indexOf('>Ally<') < byHealing.indexOf('>Hero<'));
  assert.match(byHealing, /dps-pct">100\.0%</);
  assert.match(byHealing, /<option value="healing" selected>/);
  assert.match(byHealing, /<b class="dps-value">80<\/b>/);

  const onlyOutsider = captureLive('dps', {
    dps: { encounter: { active: false, elapsedMs: 1000, totalDamage: 10, totalHealing: 0, taken: 0, rows: [
      { id: '48059', name: 'Stranger', damage: 10, dps: 10, healing: 0, hps: 0, isLocal: false, isParty: false }
    ] } }
  }, 'ru', h);
  assert.match(onlyOutsider, /Боевых событий пока нет/);
  assert.doesNotMatch(onlyOutsider, /Stranger/);
});

test('captureLive top tab shows highlight cards and top-5 lists', () => {
  const data = {
    dps: {
      encounter: {
        active: false, elapsedMs: 4000, totalDamage: 350, totalHealing: 80, taken: 15,
        rows: [
          { id: '100', name: 'Hero', weaponId: 'T5_SWORD', damage: 200, dps: 40, healing: 0, hps: 0, isLocal: true, isParty: false },
          { id: '200', name: 'Ally', weaponId: 'T5_FIRESTAFF', damage: 50, dps: 100, healing: 80, hps: 20, isLocal: false, isParty: true },
          { id: '48059', name: '#48059', weaponId: 'T5_CURSEDSTAFF', damage: 100, dps: 10, healing: 0, hps: 0, isLocal: false, isParty: false }
        ]
      }
    }
  };
  const html = captureLive('dps', data, 'ru', h, { dpsTab: 'top' });
  assert.match(html, /class="dps-tab active" data-action="capture-dps-tab-top"/);
  assert.match(html, /Лучший урон/);
  assert.match(html, /Лучший DPS/);
  assert.match(html, /Лучший хилер/);
  assert.match(html, /Лучший HPS/);
  assert.match(html, /Топ по урону/);
  assert.match(html, /Топ по DPS/);
  assert.match(html, /Топ по исцелению/);
  assert.match(html, /Топ по HPS/);
  assert.match(html, /dps-highlight-healing.*?Ally/s);
  assert.match(html, /dps-highlight-dps.*?Ally/s);
  assert.match(html, /dps-highlight-damage.*?Hero/s);
  assert.match(html, /dps-top-fill/);
  assert.doesNotMatch(html, /data-capture-dps-sort/);

  const noHealing = captureLive('dps', {
    dps: { encounter: { active: false, elapsedMs: 1000, totalDamage: 10, totalHealing: 0, taken: 0, rows: [
      { id: '100', name: 'Hero', damage: 10, dps: 10, healing: 0, hps: 0, isLocal: true, isParty: false }
    ] } }
  }, 'ru', h, { dpsTab: 'top' });
  assert.match(noHealing, /Исцеления в этом бою пока нет\./);
  assert.match(noHealing, /dps-highlight-healing.*?—/s);
});

test('captureLive self tab shows the linked player summary or a bind prompt', () => {
  const data = {
    identity: { name: 'Hero' },
    dps: {
      encounter: {
        active: false, elapsedMs: 4000, totalDamage: 350, totalHealing: 80, taken: 15,
        rows: [
          { id: '100', name: 'Hero', guild: 'GuildA', weaponId: 'T5_SWORD', damage: 200, dps: 50, healing: 20, hps: 5, isLocal: true, isParty: false },
          { id: '200', name: 'Ally', weaponId: 'T5_FIRESTAFF', damage: 50, dps: 12.5, healing: 60, hps: 15, isLocal: false, isParty: true }
        ]
      }
    }
  };
  const html = captureLive('dps', data, 'ru', h, { dpsTab: 'self' });
  assert.match(html, /class="dps-tab active" data-action="capture-dps-tab-self"/);
  assert.match(html, /dps-self-card" data-weapon="sword" style="--bar:#FAA307"/);
  assert.match(html, /Ваш урон/);
  assert.match(html, /Ваш DPS/);
  assert.match(html, /Доля урона/);
  assert.match(html, /Ваше исцеление/);
  assert.match(html, /Ваш HPS/);
  assert.match(html, /Получено урона/);
  assert.match(html, /Место в бою/);
  assert.match(html, /#1 \/ 2/);
  assert.match(html, /GuildA/);
  assert.match(html, /dps-weapon-name">Sword</);
  assert.doesNotMatch(html, /data-capture-dps-sort/);

  const unbound = captureLive('dps', {
    dps: { encounter: { active: false, elapsedMs: 1000, totalDamage: 10, totalHealing: 0, taken: 0, rows: [
      { id: '200', name: 'Ally', damage: 10, dps: 10, healing: 0, hps: 0, isLocal: false, isParty: true }
    ] } }
  }, 'ru', h, { dpsTab: 'self' });
  assert.match(unbound, /Ваш персонаж пока не определён/);
  assert.match(unbound, /dps-tabs/);
});

test('capture views do not repeat player stats counters in loot and dps views', () => {
  const data = {
    trackingMs: 125000,
    stats: { pveFame: 15025, fameCredits: 995, might: 6.3, favor: 16.6, lastAt: 1234 },
    loot: { totalEvents: 0, rows: [], totals: [] },
    dps: { encounter: null }
  };
  for (const view of ['loot', 'dps']) {
    const html = captureLive(view, data, 'ru', h);
    assert.doesNotMatch(html, /player-stats-panel/);
    assert.doesNotMatch(html, /Статистика игрока/);
    assert.doesNotMatch(html, /data-tracking-elapsed/);
    assert.doesNotMatch(html, /capture-reset-stats/);
    assert.doesNotMatch(html, /capture-reset-tracking/);
  }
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

test('topStats shows tracking time without repeating stats in capture views', () => {
  assert.equal(formatTracking(0), '00:00:00');
  assert.equal(formatTracking(3723000), '01:02:03');
  assert.equal(formatTracking(90061000), '25:01:01');
  const html = topStats({ pveFame: 10, fameCredits: 0, might: 0, favor: 0 }, 'ru', h.I, x => x, 3723000);
  assert.match(html, /data-top-stat="tracking"/);
  const chip = html.match(/<div class="top-stat" data-top-stat="tracking"[^]*?<\/div>/)[0];
  assert.match(chip, /title="Отслеживание"/);
  assert.match(chip, /<b data-tracking-elapsed>01:02:03<\/b>/);
  assert.match(chip, /<button class="top-stat-reset" type="button" data-action="capture-reset-stats" title="Сбросить статистику и отсчёт" aria-label="Сбросить статистику и отсчёт"><i>refresh<\/i><\/button><\/div>$/);
  assert.equal(chip.includes('<span>'), false);
  const live = captureLive('loot', {
    trackingMs: 125000,
    stats: { pveFame: 0, fameCredits: 0, might: 0, favor: 0 },
    loot: { totalEvents: 0, rows: [], totals: [] }
  }, 'ru', h);
  assert.doesNotMatch(live, /capture-tracking/);
  assert.doesNotMatch(live, /Время отслеживания/);
});

test('captureAdapterBody exposes the WinDivert capture method and its hints', () => {
  const adapters = [
    { name: '\\Device\\NPF_WIFI', description: 'RZ616 "Wi-Fi"', ipv4: ['192.168.1.10'], up: true, running: true, loopback: false },
    { name: '\\Device\\NPF_VPN', description: 'WireGuard Tunnel', ipv4: ['10.8.0.2'], up: true, running: true, loopback: false, defaultRoute: true }
  ];
  const available = captureAdapterBody({ adapters, adapterChoice: '', backendMode: 'npcap', windivert: { ok: true, available: true, backend: 'windivert' } }, h);
  assert.match(available, /<select id="capture-backend" aria-label="Способ захвата">/);
  assert.match(available, /<option value="npcap" selected>Npcap \(по умолчанию\)<\/option>/);
  assert.match(available, /<option value="windivert">WinDivert \(zapret, VPN, WARP\)<\/option>/);
  assert.match(available, /переключите способ захвата на WinDivert/);

  const selected = captureAdapterBody({ adapters, adapterChoice: '', backendMode: 'windivert', windivert: { ok: true, available: true, backend: 'windivert' } }, h);
  assert.match(selected, /<option value="windivert" selected>WinDivert \(zapret, VPN, WARP\)<\/option>/);
  assert.match(selected, /<select id="capture-adapter" aria-label="Сетевой адаптер">/);
  assert.doesNotMatch(selected, /<select id="capture-adapter"[^>]*disabled/);
  assert.match(selected, /на том же уровне, где работает zapret/);
  assert.match(selected, /чтобы переключиться на захват через Npcap/);
  assert.match(selected, /права администратора \(UAC\)/);

  const broken = captureAdapterBody({ adapters, adapterChoice: '', backendMode: 'windivert', windivert: { ok: true, available: false, backend: 'windivert', error: 'windivert_driver_conflict' } }, h);
  assert.match(broken, /несовместимая версия драйвера WinDivert/);
  assert.match(broken, /переключиться на Npcap/);

  const missing = captureAdapterBody({ adapters, adapterChoice: '', windivert: { ok: true, available: false, backend: 'windivert', error: 'windivert_missing' } }, h);
  assert.match(missing, /<option value="windivert" disabled>WinDivert \(zapret, VPN, WARP\)<\/option>/);
  assert.match(missing, /WinDivert не найден\. Установите zapret \(Flowseal\)/);
  assert.match(missing, /Обновить адаптеры/);

  const disabled = captureAdapterBody({ adapters, adapterChoice: '', backendMode: 'windivert', busy: true, windivert: { ok: true, available: true } }, h);
  assert.match(disabled, /<select id="capture-backend" aria-label="Способ захвата" disabled>/);
  assert.match(disabled, /<select id="capture-adapter" aria-label="Сетевой адаптер" disabled>/);

  const legacy = captureAdapterBody({ adapters, adapterChoice: '' }, h);
  assert.match(legacy, /<option value="windivert" disabled>WinDivert \(zapret, VPN, WARP\)<\/option>/);
  assert.doesNotMatch(legacy, /capture-windivert-hint|capture-windivert-missing/);
});

test('GearUP Booster adapters and hints are recognized', () => {
  const adapters = [
    { name: '\\Device\\NPF_WIFI', description: 'RZ616 "Wi-Fi"', ipv4: ['192.168.1.10'], up: true, running: true, loopback: false },
    { name: '\\Device\\NPF_GEARUP', description: 'GearUP Virtual Network Adapter', ipv4: ['10.0.0.2'], up: true, running: true, loopback: false, defaultRoute: true }
  ];
  assert.equal(hasGearUpAdapter(adapters), true);
  assert.equal(hasGearUpAdapter([adapters[0]]), false);
  assert.equal(hasGearUpAdapter(null), false);
  const panel = captureAdapterBody({ adapters, adapterChoice: '' }, h);
  assert.match(panel, /GearUP Virtual Network Adapter · 10\.0\.0\.2 · основной маршрут · GearUP/);
  assert.match(panel, /capture-gearup-hint/);
  assert.match(panel, /выберите адаптер GearUP в списке ниже/);
  assert.match(panel, /Routing Mode/);
  const available = captureAdapterBody({ adapters, adapterChoice: '', windivert: { ok: true, available: true } }, h);
  assert.match(available, /Переключите способ захвата на WinDivert/);
  assert.match(available, /Routing Mode/);
  const windivert = captureAdapterBody({ adapters, adapterChoice: '', backendMode: 'windivert', windivert: { ok: true, available: true } }, h);
  assert.match(windivert, /capture-gearup-hint/);
  assert.match(windivert, /Process Mode/);
  assert.match(windivert, /Routing Mode/);
  const detected = captureAdapterBody({ adapters: [adapters[0]], adapterChoice: '', gearup: true }, h);
  assert.match(detected, /capture-gearup-hint/);
  const shell = captureShell('loot', { status: 'stopped' }, 'ru', h, { adapters, adapterChoice: '', identityDraft: '', busy: false });
  assert.match(shell, /capture-gearup-note/);
  assert.match(shell, /Routing Mode/);
  const byFlag = captureShell('loot', { status: 'stopped' }, 'ru', h, { adapters: [], gearup: true });
  assert.match(byFlag, /capture-gearup-note/);
});

test('captureStatus shows the WinDivert backend and its errors', () => {
  const running = captureStatus({ status: 'running', backend: 'windivert', adapter: { description: 'WinDivert' }, traffic: { datagrams: 2, events: 1 }, lastPacketAt: Date.now() }, 'ru', h);
  assert.match(running, /WinDivert<\/span>/);
  assert.doesNotMatch(running, /WinDivert · WinDivert/);
  const failed = captureStatus({ status: 'error', error: 'windivert_elevation_cancelled' }, 'ru', h);
  assert.match(failed, /Запрос прав администратора \(UAC\) отклонён/);
  const recv = captureStatus({ status: 'error', error: 'windivert_recv_failed' }, 'ru', h);
  assert.match(recv, /Ошибка захвата WinDivert/);
  assert.equal(npcapCaptureErrorMessage('windivert_missing', 'ru'), 'WinDivert не найден. Установите zapret (Flowseal) или положите WinDivert.dll и WinDivert64.sys рядом с capture-host.exe.');
  assert.match(npcapCaptureErrorMessage('windivert_missing', 'en'), /WinDivert was not found/);
});
