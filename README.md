# AO Liana

**by hit0ky. & platinum.78**

**English** · [Русский](#russian)

A Windows desktop companion for **Albion Online**.

**[⬇ Download AO Liana 2.5.25 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v2.5.25/AO-Liana-2.5.25-Windows-x64.zip)** · [All releases](https://github.com/hit0ky/AO-Liana/releases/latest)

**What's new in 2.5.25:** AO Liana now checks whether Npcap actually works by opening an active adapter and applying the capture filter. If Npcap is installed but not working, possible problems and fixes are shown.

## Features

- **Roads of Avalon** — portal search and chests; the last checked portal stays on top, earlier portals are kept in **Search history**.
- **Avalon Routes Planner** — save your own portal routes, run timers with expiry notifications, and keep the history of portals checked today; overlay portal detections are recorded automatically.
- **Builds & Meta** — enter a weapon to see the top 5 popular killboard builds per weapon with solo/group/ZvZ/Avalon filters and an approximate set cost from current AODP prices; the full fight roster is counted.
- **Player Statistics** — fame, kills and deaths, builds, victim inventory, PvP finances, weapon winrate and player comparison.
- **Crafting Calculator** — item search, tiers, enchantments, resource return with a clear quantity and silver amount to buy after return, focus accounting, Liana's best-city recommendation and automatically selected best crafting city, best parameters, Black Market prices and saved crafts.
- **Loot Splitter** — split silver between participants with guild tax, bonuses and saved splits.
- **Loot Logger & DPS Meter** — loot log, passive capture and a party-only damage meter for you and your current group with weapon colors, top and personal stats tabs, and a one-click "Copy for chat" fight summary; the fight persists until manual reset. Npcap is tested for real by opening an active adapter and applying the capture filter; if it is installed but not working, possible problems and fixes are shown. All Npcap adapters, including VPN/TUN, virtual and inactive ones, are listed in **Settings → Traffic capture** for manual selection (Npcap only; installing Npcap is optional and the app can download and launch the official installer with UAC or install from a manually downloaded file).
- **Trade History** — completed trades with partner, items and silver in both directions; favorites are kept separately.
- **Overlay** — portal and stat card shown only over Albion Online, AO Liana windows or while moving/editing it, with OCR zone detection, temporary buff and debuff timers that keep their end time across location changes, plus a separate picked-up items overlay; disabled on every launch, settings are kept.
- **Settings** — available from the top bar in every section; interface language (Русский, English, Deutsch, Español), server region, dark or light theme, window resolution, autostart with Albion Online and tray; **Settings → Traffic capture** lets you choose the network adapter (with refresh button, status labels and VPN hints), the Npcap panel checks capture support, shows which features are unavailable when Npcap is not working, and can optionally install Npcap automatically (manual installation from npcap.com also works).
- **In-app updates** — checks GitHub Releases on startup and every 30 minutes (automatic checks can be disabled in Settings; manual checks are always available); when a new version is available, Liana reminds you on launch, shows what's new and offers to download it, then verifies SHA-256 and installs it right inside AO Liana with a restart. If the GitHub API is rate-limited, Liana switches to the release Atom feed and direct GitHub download links; if a check still fails, Settings → Updates offers manual download. A running download, checksum check or extraction can be cancelled from Settings → Updates.
- **Discord** — the sidebar Discord card links to both hit0ky.'s Discord profile and the AO Liana Discord server; the server invite is discovered automatically through Discord's public server widget, validated via the Discord API and refreshed on startup and every 30 minutes, so it stays current even if the invite changes; copy buttons copy the nickname and the current invite link.
- **Liana mascot** — greets you on launch, reminds you about Npcap and updates, and reacts to kills, deaths, battle balance and crafting calculations.
- **Uninstall** — removes program files, autostart and all app data including history, settings and cache (`%LOCALAPPDATA%\AvalonAtlas`) from desktop Settings.

## Safety

No game memory reading, client injection or modification, game file changes or gameplay automation. Traffic capture is passive (local Albion Online UDP traffic only, fixed filter `udp and (port 4535 or port 5055 or port 5056 or port 5057 or port 5058)`), processed locally, and raw dumps are never uploaded. There are no telemetry, analytics or webhooks. Credentials are never collected or stored. Npcap installation is optional and only starts after a user action; see [SECURITY.md](SECURITY.md) for the full security model, network hosts and integrity checks.

## Installation

1. Download [`AO-Liana-2.5.25-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v2.5.25/AO-Liana-2.5.25-Windows-x64.zip) from [**Releases**](https://github.com/hit0ky/AO-Liana/releases/latest).
2. Extract the archive and run **`AO Liana.exe`**.
3. Capture features need **Npcap**, and installing it is optional. You can install it manually from the official [npcap.com](https://npcap.com/) website ("Install Npcap in WinPcap API-compatible Mode", with "Restrict Npcap driver’s access to Administrators only" unchecked), or click the install button in **Settings → Npcap**: AO Liana downloads the official installer from `npcap.com/dist`, verifies its Authenticode signature from Nmap Software LLC and launches it with UAC (WinPcap API-compatible mode is selected automatically and the administrators-only access restriction is disabled, so capture works without running AO Liana as administrator). If the download is blocked by a VPN, proxy or network filter, download `npcap-*.exe` manually and use **Install from file**. Auto-install runs only after your action; without Npcap the rest of the app still works.
4. Unsigned build: if Windows SmartScreen warns, choose **More info → Run anyway**.

## Data and legacy folder

AO Liana keeps local data in `%LOCALAPPDATA%\AvalonAtlas` and the downloaded data cache in `%LOCALAPPDATA%\.avalon-atlas\data-cache`. `AvalonAtlas` is a **legacy folder name from earlier builds** of the app (previously called Avalon Atlas) and is kept for backward compatibility so settings, trade history and updates survive upgrades. It contains `desktop.json` (settings, including the automatic update check toggle), `overlay.json`, `routes.json` (saved Avalon routes, portal timers and today's check history), `capture-names.json`, `trade-history.json`, `updates/` and the isolated `WebView2/` profile. These files stay on your PC and are never uploaded. Uninstall removes both legacy folders.

### Verification

Release binaries are built automatically by GitHub Actions: [`.github/workflows/release.yml`](.github/workflows/release.yml) runs the tests, builds the Windows x64 package from the tagged commit with `desktop/Build-Desktop.ps1`, creates `AO-Liana-<version>-Windows-x64.zip` and `AO-Liana-<version>-Source.zip`, calculates SHA-256 and attaches `SHA256SUMS.txt` to the GitHub Release. The v2.5.5 release predates this workflow; v2.5.6 is the first release built by it.

1. Download the archive and `SHA256SUMS.txt` from the same GitHub Release.
2. Compare the hash:

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-<version>-Windows-x64.zip
Get-Content .\SHA256SUMS.txt
```

3. Make sure the SHA-256 matches `SHA256SUMS.txt` (and the checksum in the release body / asset digest). The in-app updater refuses an update without a SHA-256 and aborts on mismatch.
4. The build is **unsigned** because the project has no paid code-signing certificate, so SmartScreen may warn. A matching SHA-256 confirms you have the published archive, not that the code is risk-free — you can also audit and build it yourself:

```powershell
git clone https://github.com/hit0ky/AO-Liana.git
cd AO-Liana
node --test
powershell -ExecutionPolicy Bypass -File .\desktop\Build-Desktop.ps1
```

Requirements: Windows x64 with .NET Framework 4.x (`csc.exe`) and Node.js 24 (the release package bundles Node.js). The result is `dist\AO Liana <version>\AO Liana.exe`; pass `-Version <x.y.z>` to build another version. On other systems you can still run `node --test`; GitHub Actions uses `windows-latest` for the official build. See [SECURITY.md](SECURITY.md) for details.

### Checksums (SHA-256)

For the **v2.5.25** release archives:

| File | Size | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-2.5.25-Windows-x64.zip` | 39261578 bytes | `ec73ae51ff68813db39d021f5182e68a95d332a68b8dd89d5d80dd377fab17ae` |
| `AO-Liana-2.5.25-Source.zip` | 3130784 bytes | `8967ff3ebb84582e377417a37ab8254c15ca6c50c1177df737a03cc71ac66019` |

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-2.5.25-Windows-x64.zip
```

Data sources: KillBoard#1, Albion Online Public API, Albion Online Data Project, Albion Online Render, Avalon Mapper, ao-bin-dumps. Game assets belong to Sandbox Interactive. AO Liana is an independent fan-made project, not affiliated with Sandbox Interactive.

## License

AO Liana source code is released under the [MIT License](LICENSE). Third-party components and data keep their own licenses: WebView2 and Node.js notices are in `licenses/` inside the release archive, and map/data terms are described in [`MAP-DATA-LICENSE.txt`](MAP-DATA-LICENSE.txt). Game assets belong to Sandbox Interactive.

---

<a id="russian"></a>

# AO Liana — Русский

**by hit0ky. & platinum.78**

[English version above](#ao-liana)

Настольный помощник для **Albion Online** на Windows.

**[⬇ Скачать AO Liana 2.5.25 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v2.5.25/AO-Liana-2.5.25-Windows-x64.zip)** · [Все релизы](https://github.com/hit0ky/AO-Liana/releases/latest)

**Что нового в 2.5.25:** теперь проверяется, реально ли Npcap работает: AO Liana открывает активный адаптер и применяет фильтр захвата. Если Npcap установлен, но не работает, показываются возможные проблемы и способы исправить.

## Возможности

- **Дороги Авалона** — поиск порталов и сундуки; последний проверенный портал остаётся главным, предыдущие складываются в **Историю поиска**.
- **Планировщик маршрутов Авалона** — сохранение своих маршрутов по порталам, таймеры с уведомлениями и история проверок за сегодня; определения порталов в оверлее записываются автоматически.
- **Билды и мета** — введите оружие и увидите 5 лучших популярных сборок на оружие из killboard с фильтрами «соло / группа / ZvZ / Avalon» и примерной ценой сета по текущим ценам AODP; учитывается полный состав боя.
- **Статистика игроков** — слава, убийства и смерти, билды, инвентарь жертвы, финансы PvP, винрейт оружия и сравнение игроков.
- **Калькулятор крафта** — поиск предметов, тиры, зачарования, возврат ресурсов с понятным количеством и суммой к покупке с учётом возврата, учёт фокуса, подсказка Лианы о лучшем городе и автоматический выбор лучшего города крафта, лучшие параметры, цены Чёрного рынка и сохранённые расчёты.
- **Лут-сплитер** — деление серебра между участниками с казной, бонусами и сохранёнными расчётами.
- **Лут-логер и DPS-метр** — добыча, пассивный захват и партийный метр урона для вас и текущей группы с цветами оружия, вкладками топа и личной статистики и кнопкой «Скопировать для чата» для быстрой сводки боя; бой сохраняется до ручного сброса. Npcap проверяется по-настоящему: открывается активный адаптер и применяется фильтр захвата; если Npcap установлен, но не работает, показываются возможные проблемы и способы исправления. Все адаптеры Npcap, включая VPN/TUN, виртуальные и неактивные, показываются в разделе **«Настройки → Захват трафика»** для ручного выбора (только Npcap; установка Npcap опциональна, приложение может само скачать и запустить официальный установщик с запросом UAC или установить из скачанного вручную файла).
- **История трейдов** — завершённые сделки с партнёром, предметами и серебром в обе стороны; избранное хранится отдельно.
- **Оверлей** — карточка портала и статистики, показываемая только поверх Albion Online, окон AO Liana или во время перемещения и настройки, с OCR-распознаванием зоны, таймерами временных баффов и дебаффов, сохраняющими время окончания при смене локации, и отдельным оверлеем подбираемых предметов; при каждом запуске выключен, настройки сохраняются.
- **Настройки** — доступны в верхней панели из любого раздела; язык интерфейса (Русский, English, Deutsch, Español), регион сервера, тёмная или светлая тема, разрешение окна, автозапуск с Albion Online и трей; в разделе **«Настройки → Захват трафика»** выбирается сетевой адаптер (с кнопкой обновления списка, статусами и подсказками по VPN), раздел Npcap проверяет поддержку захвата, показывает, какие функции недоступны без Npcap, и при желании устанавливает Npcap автоматически (можно установить вручную с npcap.com).
- **Обновления** — проверка релизов GitHub при запуске и раз в 30 минут (автопроверку можно отключить в настройках, ручная проверка доступна всегда); если новая версия доступна, Лиана напоминает о ней при запуске, показывает список изменений и предлагает скачать, после чего версия скачивается, проверяется по SHA-256 и устанавливается прямо в AO Liana с перезапуском. Если API GitHub ограничил запросы, Лиана переключается на Atom-фид релизов и прямые ссылки на скачивание; если проверка всё равно не удалась, в разделе «Настройки → Обновления» есть кнопка «Скачать вручную». Начавшуюся загрузку, проверку контрольной суммы или распаковку можно отменить в разделе «Настройки → Обновления».
- **Discord** — карточка Discord в боковой панели содержит ссылки на профиль hit0ky. и на Discord-сервер AO Liana; актуальное приглашение автоматически находится через публичный виджет сервера Discord, проверяется через API Discord и обновляется при запуске и раз в 30 минут, поэтому ссылка остаётся рабочей, даже если приглашение меняется; кнопки копирования копируют ник и текущую ссылку.
- **Маскот Лиана** — встречает при запуске, напоминает об Npcap и обновлениях и реагирует на убийства, смерти, баланс боёв и расчёт крафта.
- **Удаление** — удаляет файлы программы, автозапуск и все данные приложения, включая историю, настройки и кэш (`%LOCALAPPDATA%\AvalonAtlas`), из настольных настроек.

## Безопасность

Нет чтения памяти игры, внедрения или изменения клиента, изменения игровых файлов и автоматизации действий. Захват трафика пассивен (только локальный UDP-трафик Albion Online, фиксированный фильтр `udp and (port 4535 or port 5055 or port 5056 or port 5057 or port 5058)`), обрабатывается локально, сырые дампы никуда не отправляются. Телеметрии, аналитики и вебхуков нет. Учётные данные не собираются и не сохраняются. Установка Npcap опциональна и начинается только после действия пользователя; полная модель безопасности, список доменов и проверки целостности — в [SECURITY.md](SECURITY.md).

## Установка

1. Скачайте [`AO-Liana-2.5.25-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v2.5.25/AO-Liana-2.5.25-Windows-x64.zip) со страницы [**Релизы**](https://github.com/hit0ky/AO-Liana/releases/latest).
2. Распакуйте архив и запустите **`AO Liana.exe`**.
3. Для функций с захватом нужен **Npcap**, и его установка опциональна. Установите его вручную с официального сайта [npcap.com](https://npcap.com/) («Install Npcap in WinPcap API-compatible Mode», галочка «Restrict Npcap driver’s access to Administrators only» должна быть снята) или нажмите кнопку установки в разделе **Настройки → Npcap**: AO Liana скачает официальный установщик с `npcap.com/dist`, проверит его подпись Authenticode от Nmap Software LLC и запустит с запросом UAC (режим WinPcap API-compatible включается автоматически, а ограничение доступа только для администраторов снимается, чтобы захват работал без запуска AO Liana от имени администратора). Если загрузку блокирует VPN, прокси или сетевой фильтр, скачайте `npcap-*.exe` вручную и нажмите **«Установить из файла»**. Автоустановка запускается только после вашего действия; без Npcap остальные функции приложения работают.
4. Сборка не подписана: если Windows SmartScreen предупреждает, нажмите **«Подробнее» → «Выполнить в любом случае»**.

## Данные и legacy-папка

AO Liana хранит локальные данные в `%LOCALAPPDATA%\AvalonAtlas`, а кэш загруженных данных — в `%LOCALAPPDATA%\.avalon-atlas\data-cache`. `AvalonAtlas` — это **legacy-название папки от ранних версий** приложения (раньше оно называлось Avalon Atlas), сохранённое для обратной совместимости, чтобы настройки, история трейдов и обновления пережили апгрейд. Внутри: `desktop.json` (настройки, включая переключатель автопроверки обновлений), `overlay.json`, `routes.json` (сохранённые маршруты Авалона, таймеры порталов и история проверок за сегодня), `capture-names.json`, `trade-history.json`, `updates/` и изолированный профиль `WebView2/`. Эти файлы остаются на вашем ПК и никуда не отправляются. Удаление программы очищает обе legacy-папки.

### Проверка подлинности

Релизные бинарники собираются автоматически через GitHub Actions: [`.github/workflows/release.yml`](.github/workflows/release.yml) запускает тесты, собирает Windows x64 пакет из коммита с тегом через `desktop/Build-Desktop.ps1`, создаёт `AO-Liana-<version>-Windows-x64.zip` и `AO-Liana-<version>-Source.zip`, считает SHA-256 и прикрепляет `SHA256SUMS.txt` к GitHub Release. Релиз v2.5.5 был собран до появления этого workflow; v2.5.6 — первый релиз, собранный через него.

1. Скачайте архив и `SHA256SUMS.txt` из одного и того же GitHub Release.
2. Сравните хеш:

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-<version>-Windows-x64.zip
Get-Content .\SHA256SUMS.txt
```

3. Убедитесь, что SHA-256 совпадает с `SHA256SUMS.txt` (а также с суммой в описании релиза / поле digest ассета). Встроенный автообновлятор отказывается ставить обновление без SHA-256 и прерывает установку при несовпадении.
4. Сборка **без цифровой подписи**: у проекта нет платного сертификата подписи кода, поэтому SmartScreen может предупреждать. Совпадение SHA-256 подтверждает, что у вас опубликованный архив, но не гарантирует отсутствие рисков — исходники открыты, и вы можете собрать приложение сами:

```powershell
git clone https://github.com/hit0ky/AO-Liana.git
cd AO-Liana
node --test
powershell -ExecutionPolicy Bypass -File .\desktop\Build-Desktop.ps1
```

Требования: Windows x64 с .NET Framework 4.x (`csc.exe`) и Node.js 24 (в релизном архиве Node.js уже входит). Результат — `dist\AO Liana <version>\AO Liana.exe`; для другой версии передайте `-Version <x.y.z>`. На других системах можно запустить хотя бы `node --test`; официальная сборка в GitHub Actions идёт на `windows-latest`. Подробности — в [SECURITY.md](SECURITY.md).

### Контрольные суммы (SHA-256)

Для архивов релиза **v2.5.25**:

| Файл | Размер | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-2.5.25-Windows-x64.zip` | 39261578 bytes | `ec73ae51ff68813db39d021f5182e68a95d332a68b8dd89d5d80dd377fab17ae` |
| `AO-Liana-2.5.25-Source.zip` | 3130784 bytes | `8967ff3ebb84582e377417a37ab8254c15ca6c50c1177df737a03cc71ac66019` |

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-2.5.25-Windows-x64.zip
```

Источники данных: KillBoard#1, Albion Online Public API, Albion Online Data Project, Albion Online Render, Avalon Mapper, ao-bin-dumps. Игровые материалы принадлежат Sandbox Interactive. AO Liana — независимый фанатский проект, не связанный с Sandbox Interactive.

## Лицензия

Исходный код AO Liana распространяется по лицензии [MIT](LICENSE). Сторонние компоненты и данные остаются под их собственными лицензиями: уведомления WebView2 и Node.js лежат в `licenses/` внутри релизного архива, условия использования карт и данных описаны в [`MAP-DATA-LICENSE.txt`](MAP-DATA-LICENSE.txt). Игровые материалы принадлежат Sandbox Interactive.
