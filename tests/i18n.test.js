import test from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGES, normalizeLanguage, localeOf, translate, cityLabel, notesForLanguage } from '../src/i18n.js';

test('language helpers normalize and map supported locales', () => {
  assert.deepEqual(LANGUAGES, ['ru', 'en', 'de', 'es']);
  assert.equal(normalizeLanguage('de'), 'de');
  assert.equal(normalizeLanguage('es'), 'es');
  assert.equal(normalizeLanguage('en'), 'en');
  assert.equal(normalizeLanguage('', 'ru'), 'ru');
  assert.equal(normalizeLanguage('fr'), 'en');
  assert.equal(normalizeLanguage(null), 'en');
  assert.equal(normalizeLanguage(''), 'en');
  assert.equal(localeOf('ru'), 'ru-RU');
  assert.equal(localeOf('en'), 'en-US');
  assert.equal(localeOf('de'), 'de-DE');
  assert.equal(localeOf('es'), 'es-ES');
  assert.equal(localeOf('xx'), 'en-US');
});

test('German and Spanish dictionaries translate settings and portal history', () => {
  assert.equal(translate('Настройки', 'de'), 'Einstellungen');
  assert.equal(translate('Тема окна', 'de'), 'Fensterthema');
  assert.equal(translate('История поиска', 'de'), 'Suchverlauf');
  assert.equal(translate('Последний проверенный портал', 'de'), 'Zuletzt geprüftes Portal');
  assert.equal(translate('Настройки', 'es'), 'Ajustes');
  assert.equal(translate('Тема окна', 'es'), 'Tema de la ventana');
  assert.equal(translate('История поиска', 'es'), 'Historial de búsqueda');
  assert.equal(translate('Последний проверенный портал', 'es'), 'Último portal comprobado');
  assert.equal(translate('Настройки', 'ru'), 'Настройки');
  assert.equal(translate('Настройки', 'en'), 'Settings');
  assert.equal(translate('Неизвестная строка', 'de'), 'Неизвестная строка');
});

test('mascot and uninstall strings are translated in every language', () => {
  const keys = [
    'Привет! Я — Лиана', 'Начать', 'Богатый фраг!', 'Хороший килл!', 'Слабый килл',
    'Дорогая потеря', 'Не повезло', 'Считаю добычу…', 'Пока тихо', 'Ты в плюсе!',
    'Минус в боях', 'Небольшой минус', 'Ровный баланс', 'Не лучшее место', 'Лучший вариант',
    'Нужны цены', 'Крафт в минусе', 'Отличный расчёт!', 'Всё готово', 'Удаление программы',
    'Удалить AO Liana', 'Удалить AO Liana?', 'Удаление AO Liana', 'Не удалось удалить AO Liana', 'Понятно',
    'Будут удалены файлы программы, автозапуск, история, настройки и кэш в профиле Windows.',
    'Папка программы, автозапуск, история, настройки и кэш в %LOCALAPPDATA%\\AvalonAtlas будут удалены безвозвратно.',
    'Приложение закроется, а все файлы и данные AO Liana будут удалены.',
    'Npcap не установлен. Лут-логер, DPS-метр и оверлей используют пассивный захват трафика: установите Npcap, и захват запустится автоматически.',
    'Библиотека Npcap несовместима с этой версией приложения. Переустановите Npcap и перезапустите AO Liana.',
    'Установить Npcap', 'Скрыть', 'Скачать вручную', 'Установить из файла',
    'Если автоматическая загрузка не работает из-за VPN, прокси или блокировки npcap.com, скачайте установщик npcap-*.exe вручную через браузер и нажмите «Установить из файла». Цифровая подпись установщика проверяется перед запуском.',
    'Выберите установщик Npcap (npcap-*.exe)', 'Файл установщика слишком большой',
    'Некорректный файл установщика Npcap', 'Не удалось запустить установку Npcap из файла',
    'Установка Npcap уже выполняется',
    'Обнаружен VPN/прокси-адаптер. Если Albion Online работает через VPN, выберите его в списке адаптеров: игровые пакеты могут идти мимо физического адаптера. Если пакеты не поступают, переключитесь на другой адаптер.',
    'Обнаружен VPN/прокси-адаптер. Если Albion Online работает через VPN, выберите его в настройках → «Захват трафика» или переключите способ захвата на WinDivert: игровые пакеты могут идти мимо физического адаптера.',
    'Захват трафика',
    'Захват активен. Смените адаптер или способ захвата — захват перезапустится автоматически.',
    'Способ захвата', 'Npcap (по умолчанию)',
    'WinDivert перехватывает игровые пакеты на системном уровне — на том же уровне, где работает zapret, поэтому видит трафик через zapret, VPN и WARP. Сетевой адаптер при этом не используется. При запуске Windows запросит права администратора (UAC).',
    'Если пакеты не поступают через VPN или zapret, переключите способ захвата на WinDivert.',
    'Обнаружен GearUP Booster. Включите в GearUP режим Routing Mode (маршрутизация) и выберите адаптер GearUP в настройках → «Захват трафика» или переключите способ захвата на WinDivert: в Process Mode игровые пакеты скрыты внутри туннеля GearUP.',
    'Обнаружен GearUP Booster. GearUP заворачивает игровые пакеты в свой туннель, поэтому через Npcap захват часто не видит Albion Online. Переключите способ захвата на WinDivert и включите в GearUP режим Routing Mode (маршрутизация). Если WinDivert не используется, в Routing Mode можно выбрать адаптер GearUP в списке ниже. В Process Mode игровые пакеты скрыты внутри туннеля GearUP.',
    'Обнаружен GearUP Booster. Включите в GearUP режим Routing Mode (маршрутизация) и выберите адаптер GearUP в списке ниже: через Npcap на физическом адаптере игровые пакеты не видны, а в Process Mode они скрыты внутри туннеля GearUP. Для захвата без привязки к адаптеру нужен WinDivert.',
    'Обнаружен GearUP Booster. Включите в GearUP режим Routing Mode (маршрутизация): в Process Mode трафик игры упаковывается драйвером GearUP в туннель и может быть не виден пассивному захвату. Если пакеты не поступают, смените режим GearUP и перезапустите захват.',
    'WinDivert не найден. Установите zapret (Flowseal) или положите WinDivert.dll и WinDivert64.sys рядом с capture-host.exe, затем нажмите «Обновить адаптеры».',
    'Захват переключён на WinDivert', 'Захват переключён на Npcap',
    'Способ захвата: WinDivert', 'Способ захвата: Npcap', 'Не удалось сменить способ захвата',
    'WinDivert не найден. Установите zapret (Flowseal) или положите WinDivert.dll и WinDivert64.sys рядом с capture-host.exe.',
    'WinDivert найден, но не удалось загрузить WinDivert.dll.',
    'WinDivert.dll несовместим с этой версией приложения.',
    'Не найден драйвер WinDivert64.sys. Переустановите zapret или положите драйвер рядом с WinDivert.dll.',
    'Windows заблокировал драйвер WinDivert. Проверьте политику драйверов и антивирус.',
    'В системе уже загружена несовместимая версия драйвера WinDivert. Перезагрузите компьютер и повторите.',
    'Для захвата через WinDivert нужны права администратора. Перезапустите AO Liana от имени администратора.',
    'Windows не разрешает открыть WinDivert. Проверьте антивирус и права администратора.',
    'Не удалось открыть WinDivert для захвата трафика.',
    'Ошибка захвата WinDivert. Перезапустите захват.',
    'Запрос прав администратора (UAC) отклонён. Запуск WinDivert отменён.',
    'Не удалось запросить права администратора для WinDivert.',
    'Не удалось подготовить локальный канал для WinDivert.',
    'Модуль захвата WinDivert не смог подключиться к AO Liana.',
    'Захват через WinDivert не запустился.',
    'Захват переключён на выбранный адаптер', 'Захват переключён на авто-выбор адаптера', 'Не удалось сменить адаптер',
    'Показаны все адаптеры Npcap, включая VPN/TUN, виртуальные, неактивные и loopback. Если «Авто» выбирает не тот адаптер, выберите нужный вручную.',
    'основной маршрут', 'не активен', 'виртуальный',
    'Загрузка установщика Npcap…', 'Идёт установка Npcap…',
    'Загрузка установщика Npcap… Подождите, это займёт несколько секунд.',
    'Установите Npcap в открывшемся окне: подтвердите запрос UAC и нажмите «I Agree» → «Install» → «Finish». Параметры уже настроены, захват запустится автоматически.',
    'Установка Npcap', 'Нажмите «Установить Npcap».', 'Подтвердите UAC и нажмите «I Agree» → «Install» → «Finish» — параметры уже настроены.', 'Захват запустится автоматически после проверки Npcap.',
    'Удалить Npcap', 'Удалить Npcap, чтобы установить заново',
    'Удаление Npcap…',
    'Удаление Npcap… Подтвердите запрос UAC. После удаления Npcap можно установить заново одной кнопкой или из файла.',
    'Удаление Npcap… Подтвердите запрос UAC.',
    'Не удалось удалить Npcap. Запустите удаление ещё раз или удалите Npcap через «Установка и удаление программ».',
    'Установщик удаления Npcap не найден. Удалите Npcap через «Установка и удаление программ».',
    'Npcap не удалился. Перезапустите компьютер или удалите Npcap через «Установка и удаление программ».',
    'Удаление Npcap отменено. Npcap остался установлен.',
    'Npcap удалён. Его можно установить снова одной кнопкой или из файла.',
    'Операция с Npcap уже выполняется',
    'Не удалось запустить удаление Npcap',
    'Не удалось скачать установщик Npcap. Проверьте подключение к интернету или скачайте его вручную с npcap.com.',
    'Не удалось проверить цифровую подпись установщика Npcap. Скачайте установщик вручную с npcap.com.',
    'Установка Npcap не завершилась. Запустите установку ещё раз или скачайте установщик вручную с npcap.com.',
    'Npcap установлен, но пока не обнаружен. Перезапустите AO Liana или компьютер; если не поможет, установите Npcap заново.',
    'Установка Npcap отменена. Вы можете повторить установку или скачать установщик вручную.',
    'Npcap установлен. Запускаем захват…',
    'Npcap установлен, но недоступен. Переустановите Npcap и перезапустите AO Liana.',
    'Пакеты Albion Online не поступают. Убедитесь, что игра запущена и вы находитесь в мире, либо выберите другой адаптер в настройках — его можно сменить во время захвата. Если используется VPN, zapret или GearUP, попробуйте по очереди VPN/TUN и физический адаптер (для GearUP включите Routing Mode), а если пакеты всё равно не поступают — переключите способ захвата на WinDivert в настройках → «Захват трафика».',
    'Npcap ограничивает доступ к захвату только администраторами. Переустановите Npcap без ограничения доступа (галочка «Restrict Npcap driver’s access to Administrators only» должна быть снята) и перезапустите AO Liana.',
    'Npcap не установлен. Запустите автоматическую установку или скачайте установщик с npcap.com (режим WinPcap API-compatible).',
    'Библиотека Npcap несовместима с этой версией приложения. Переустановите Npcap.',
    'Ники и состав группы определяются по игровым событиям: запускайте захват до входа в Albion Online, чтобы вся группа распозналась сразу. Пассивный захват пакетов Photon через Npcap или WinDivert: приложение не читает память игры, не изменяет клиент и не рисует поверх игры. Установщик Npcap можно запустить прямо из приложения; WinDivert используется, если установлен zapret или трафик идёт через VPN.',
    'Для захвата нужен Npcap. Запускаю установку…',
    'Не найден модуль захвата. Переустановите приложение.',
    'Не удалось запустить установку Npcap',
    'Лиана напоминает: нужен Npcap',
    'Без рабочего Npcap не смогут работать лут-логер, DPS-метр, история трейдов, эффекты и живая статистика в оверлее. AO Liana сама скачает официальный установщик и откроет его с запросом UAC.',
    'Установить Npcap можно сейчас или позже в разделе «Настройки». Вручную установщик доступен на npcap.com.',
    'Позже', 'Npcap работает', 'Проверяю Npcap…', 'Npcap не найден',
    'Проверяю, работает ли Npcap на этом компьютере…',
    'Npcap работает: пассивный захват готов, лут-логер, DPS-метр, история трейдов и оверлей получают данные из игры.',
    'Для лут-логера, DPS-метра, истории трейдов, эффектов и статистики в оверлее нужен Npcap. Установите его прямо отсюда: откроется установщик с запросом UAC.',
    'Не удалось проверить Npcap',
    'Npcap нужен только для пассивного захвата трафика. AO Liana не читает память игры и не изменяет клиент.',
    'Без Npcap не будут работать:',
    'Лут-логер и DPS-метр',
    'Живая статистика и таймеры эффектов в оверлее',
    'Эффектам нужен Npcap',
    'Пока Npcap не установлен, таймеры эффектов в оверлее недоступны. Установите Npcap прямо отсюда.',
    'Npcap недоступен, поэтому таймеры эффектов в оверлее сейчас не работают.',
    'Лиана напоминает: доступно обновление', 'Лиана напоминает: обновление готово',
    'Лиана ждёт тебя в Discord',
    'Чтобы пользоваться AO Liana, зайди в Discord-сервер AO Liana. Если Discord не запущен, установи или открой его по кнопке ниже.',
    'Окно можно закрыть — Лиана напомнит снова через 30 минут. После подтверждения вход больше не потребуется.',
    'Открыть Discord', 'Я уже вошёл',
    'Открываю Discord…', 'Подтверди вход в браузере…',
    'Аккаунт не состоит в Discord-сервере AO Liana.', 'Авторизация отменена.', 'Не удалось проверить вход. Попробуй ещё раз.',
    'Вход в Discord подтверждён', 'Аккаунт состоит в Discord-сервере AO Liana. Можно вернуться в приложение.',
    'Не удалось подтвердить вход', 'Можно закрыть эту вкладку.',
    'Discord пока не найден. Открой приложение Discord или войди в браузере.',
    'Не удалось проверить Discord', 'Discord обнаружен',
    'Новая версия уже на GitHub. Нажмите «Скачать обновление» — AO Liana загрузит, проверит и установит её автоматически с перезапуском.',
    'Обновление уже скачано. Нажмите «Перезапустить и установить», чтобы обновить AO Liana.',
    'Новая версия уже на GitHub. Скачайте архив на странице релиза и распакуйте его поверх текущей версии.',
    'Обновить можно сейчас или позже в разделе «Настройки».', 'Скачать обновление', 'Что нового',
    'Проверять обновления автоматически',
    'При запуске и раз в 30 минут. Ручная проверка по кнопке всегда доступна.',
    'Автопроверка обновлений выключена. Ручная проверка доступна по кнопке.',
    'Автопроверка обновлений включена', 'Автопроверка обновлений выключена',
    'Отменить обновление', 'Обновление отменено', 'Не удалось отменить обновление',
    'Открыть профиль Discord', 'Открыть профиль',
    'Скопировать ник Discord', 'Скопировать ник',
    'Ник скопирован: hit0ky.', 'Не удалось скопировать ник',
    'Открыть Discord-сервер AO Liana', 'Открыть сервер',
    'Скопировать ссылку на Discord', 'Скопировать ссылку',
    'Ссылка на Discord скопирована', 'Не удалось скопировать ссылку',
    'Скопировать для чата', 'Результаты боя скопированы', 'Не удалось скопировать результаты',
    'Зоны Авалона', 'Рецепты и материалы', 'Названия предметов', 'Бонусы городов и налоги',
    'Каталог предметов и фокус', 'Серверы Albion', 'актуально', 'обновлено', 'недоступно',
    'проверяется…', 'Нажмите, чтобы проверить снова',
    'Проверка данных…', 'Проверить данные сейчас', 'Нет связи', 'Частично',
    'Напоминать об окончании эффектов',
    'Лиана подскажет, когда эффект или еда скоро закончатся.',
    'Напоминания об окончании эффектов включены', 'Напоминания об окончании эффектов выключены',
    'Еда заканчивается!',
    'Лиана напоминает: пора перекусить, чтобы не потерять бонусы еды.',
    'Эффект заканчивается!',
    'Лиана напоминает: обновите эффект, пока он не закончился.',
    'Осталось'
  ];
  for (const key of keys) {
    assert.equal(translate(key, 'ru'), key);
    for (const language of ['en', 'de', 'es']) {
      const value = translate(key, language);
      assert.ok(value && value !== key, language + ' misses translation for ' + key);
    }
  }
  assert.equal(translate('Удаление программы', 'en'), 'Uninstall');
  assert.equal(translate('Удаление программы', 'de'), 'Deinstallation');
  assert.equal(translate('Удаление программы', 'es'), 'Desinstalación');
});

test('translate replaces embedded keys for German and Spanish', () => {
  assert.equal(translate('Партнёр отдал', 'de'), 'Partner gab');
  assert.equal(translate('Партнёр получил', 'es'), 'Socio recibió');
  assert.equal(translate('Общий лут: 1 000', 'de'), 'Gesamtbeute: 1 000');
  assert.equal(translate('Нажмите, чтобы сделать основным', 'es'), 'Haz clic para marcar como principal');
  assert.equal(translate('40 шт.', 'en'), '40 units');
  assert.equal(translate('40 шт.', 'de'), '40 Stk.');
  assert.equal(translate('40 шт.', 'es'), '40 uds.');
  assert.equal(translate('40 шт. / крафт', 'de'), '40 Stück / Herstellung');
  assert.equal(translate('до возврата', 'en'), 'before return');
  assert.equal(translate('до возврата', 'de'), 'vor Rückgabe');
  assert.equal(translate('до возврата', 'es'), 'antes de devolución');
  assert.equal(translate('вернётся', 'en'), 'returned');
  assert.equal(translate('вернётся', 'de'), 'zurückgegeben');
  assert.equal(translate('вернётся', 'es'), 'devuelto');
  assert.equal(translate('не возвращается', 'en'), 'not returned');
  assert.equal(translate('не возвращается', 'de'), 'wird nicht zurückgegeben');
  assert.equal(translate('не возвращается', 'es'), 'no se devuelve');
});

test('craft best parameters label is translated in every language', () => {
  assert.equal(translate('Лучшие параметры', 'ru'), 'Лучшие параметры');
  assert.equal(translate('Лучшие параметры', 'en'), 'Best parameters');
  assert.equal(translate('Лучшие параметры', 'de'), 'Beste Parameter');
  assert.equal(translate('Лучшие параметры', 'es'), 'Mejores parámetros');
});

test('craft purchase summary and city advice are translated in every language', () => {
  for (const key of ['Купить', 'Нужно купить материалов', 'С учётом возврата ресурсов', 'Лиана советует', 'Лучший город для крафта', 'Город крафта']) {
    assert.equal(translate(key, 'ru'), key);
    for (const language of ['en', 'de', 'es']) {
      const value = translate(key, language);
      assert.ok(value && value !== key, language + ' misses translation for ' + key);
    }
  }
  assert.equal(translate('Купить: 10 шт.', 'en'), 'Buy: 10 units');
  assert.equal(translate('Лиана советует: Brecilien', 'de'), 'Liana empfiehlt: Brecilien');
});

test('Black Market city label is translated in every language', () => {
  assert.equal(cityLabel('Black Market', 'ru'), 'Чёрный рынок');
  assert.equal(cityLabel('Black Market', 'en'), 'Black Market');
  assert.equal(cityLabel('Black Market', 'de'), 'Schwarzmarkt');
  assert.equal(cityLabel('Black Market', 'es'), 'Mercado Negro');
  assert.equal(cityLabel('Caerleon', 'ru'), 'Caerleon');
});

test('release notes show only the selected interface language', () => {
  const mixed = [
    'Счётчик сообщества суммирует все версии.',
    'Оверлей показывается только поверх Albion Online.',
    'The community counter sums all versions.',
    'The overlay is shown only over Albion Online.'
  ];
  assert.deepEqual(notesForLanguage(mixed, 'ru'), [
    'Счётчик сообщества суммирует все версии.',
    'Оверлей показывается только поверх Albion Online.'
  ]);
  for (const language of ['en', 'de', 'es']) {
    assert.deepEqual(notesForLanguage(mixed, language), [
      'The community counter sums all versions.',
      'The overlay is shown only over Albion Online.'
    ]);
  }
  assert.deepEqual(notesForLanguage(['English only'], 'ru'), ['English only']);
  assert.deepEqual(notesForLanguage(['Только русский'], 'en'), ['Только русский']);
  assert.deepEqual(notesForLanguage([], 'ru'), []);
  assert.deepEqual(notesForLanguage(null, 'en'), []);
});

test('translate caches repeated strings and keeps surrounding whitespace', () => {
  assert.equal(translate('  Настройки  ', 'de'), '  Einstellungen  ');
  assert.equal(translate('Общий лут: 1 000', 'de'), 'Gesamtbeute: 1 000');
  assert.equal(translate('Общий лут: 1 000', 'de'), 'Gesamtbeute: 1 000');
  assert.equal(translate('12 345 678', 'de'), '12 345 678');
  assert.equal(translate('Общий лут: 2 500', 'es'), 'Botín total: 2 500');
});

test('Npcap functional diagnostics are translated in every language', () => {
  const keys = [
    'Возможные проблемы', 'Как исправить', 'Npcap не работает', 'Проверено: адаптер',
    'открыт, фильтр захвата применён.',
    'Npcap установлен, но не нашёл ни одного активного сетевого адаптера для проверки захвата.',
    'Npcap установлен, но Windows не разрешает открыть драйвер захвата.',
    'Драйвер Npcap установлен, но служба захвата не запущена.',
    'Npcap установлен, но не удалось открыть сетевой адаптер для захвата.',
    'Npcap установлен, но не удалось применить фильтр захвата.',
    'Npcap установлен, но активный сетевой адаптер не поддерживается для захвата.',
    'Npcap не установлен или установлен без режима совместимости с WinPcap.',
    'Установлена несовместимая разрядность или устаревшая версия Npcap.',
    'Файлы Npcap повреждены или установлены не полностью (wpcap.dll, Packet.dll).',
    'Служба драйвера Npcap (NPF) остановлена или отключена.',
    'Драйвер Npcap отключён в системе или не запустился после установки.',
    'После установки Npcap требуется перезагрузка Windows.',
    'Антивирус, Defender или EDR блокирует драйвер Npcap.',
    'Конфликт со старым WinPcap или другим драйвером захвата.',
    'В Npcap включено ограничение доступа к драйверу только для администраторов.',
    'Недостаточно прав Windows для открытия драйвера захвата.',
    'Политика безопасности или антивирус запрещает драйверу Npcap доступ к сети.',
    'Нет активного сетевого подключения или все сетевые адаптеры отключены.',
    'Выбранный или основной сетевой адаптер отключён.',
    'Трафик идёт через VPN/прокси, и физический адаптер не видит игровые пакеты.',
    'Npcap не смог скомпилировать или применить фильтр захвата.',
    'Этот сетевой адаптер не поддерживается Npcap для захвата.',
    'Переустановите Npcap из AO Liana или вручную с npcap.com, затем перезапустите AO Liana.',
    'Перезапустите AO Liana после установки или переустановки Npcap.',
    'Удалите старый WinPcap и установите свежий Npcap.',
    'Установите 64-битную версию Npcap для Windows x64.',
    'Перезапустите компьютер и проверьте Npcap снова.',
    'Проверьте службу «Npcap Packet Driver (NPF)» в services.msc и запустите её.',
    'Добавьте AO Liana и папку Npcap в исключения антивируса или защитника Windows.',
    'Переустановите Npcap и снимите галочку «Restrict Npcap driver’s access to Administrators only».',
    'Запустите AO Liana от имени администратора и нажмите «Проверить снова».',
    'Подключитесь к сети или включите сетевой адаптер.',
    'Включите отключённый сетевой адаптер в параметрах Windows.',
    'Нажмите «Обновить адаптеры» в разделе «Захват трафика».',
    'Выберите другой активный адаптер в разделе «Настройки» → «Захват трафика».',
    'Обновите драйвер сетевого адаптера и Npcap.',
    'Если используется VPN или zapret, попробуйте по очереди VPN/TUN-адаптер и физический адаптер.'
  ];
  for (const key of keys) {
    assert.equal(translate(key, 'ru'), key);
    for (const language of ['en', 'de', 'es']) {
      const value = translate(key, language);
      assert.ok(value && value !== key, language + ' misses translation for ' + key);
    }
  }
});

test('sidebar group labels are translated in every language', () => {
  const expected = {
    'Обзор': { en: 'Overview', de: 'Übersicht', es: 'Resumen' },
    'Экономика': { en: 'Economy', de: 'Wirtschaft', es: 'Economía' },
    'Бой и лут': { en: 'Combat & loot', de: 'Kampf & Beute', es: 'Combate y botín' },
    'Инструменты': { en: 'Tools', de: 'Werkzeuge', es: 'Herramientas' },
    'Свернуть или развернуть раздел': {
      en: 'Collapse or expand section',
      de: 'Bereich ein- oder ausklappen',
      es: 'Contraer o expandir sección'
    }
  };
  for (const [key, values] of Object.entries(expected)) {
    assert.equal(translate(key, 'ru'), key);
    for (const language of ['en', 'de', 'es']) assert.equal(translate(key, language), values[language]);
  }
});
