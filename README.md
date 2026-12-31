# AO Liana

**by hit0ky. & platinum.78**

**English** · [Русский](#russian)

A Windows desktop companion for **Albion Online**.

**[⬇ Download AO Liana 2.9.3 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v2.9.3/AO-Liana-2.9.3-Windows-x64.zip)** · [All releases](https://github.com/hit0ky/AO-Liana/releases/latest)

**What's new in 2.9.3:** Built-in replays without OBS and with low load: save a clip with a hotkey (including Ctrl, Alt and Shift combinations), FPS 120/60/30/15, resolution 1080/720/480 and length 5/3/1 min or 30 s, a save folder of your choice, game audio output and microphone device selection, Albion window-only or entire screen capture, a fast player with seeking, volume and playback speed, and clip trimming, audio cuts and merging of several clips into one. Replays can work without Albion running (when the Albion window is not found, the entire screen is recorded) and start automatically when AO Liana launches; when a replay is saved, a short sound plays and a short notification with the file name appears in the top-right corner of the screen. The overlay is now multi-window: up to 4 windows, each with its own blocks, position, opacity and scale, and the order of blocks inside a window can be changed. The icon layout in the replay buffer restart notice is fixed.

## Features

- **Roads of Avalon** — portal search and chests; the last checked portal stays on top, earlier portals are kept in **Search history**.
- **Zone map** — find any Avalon or Open World zone to see its map with dungeons, chests, resource nodes and POIs, the zone legend and world map POIs (castles, castle outposts, smuggler's dens, statics, faction outposts, resource hotspots, claims); maps are drawn by a deterministic SVG generator with hand-drawn POI icons; earlier zones are kept in search history.
- **Avalon Routes Planner** — save your own portal routes, run timers up to 24 hours with expiry notifications, and review today's history as complete trips: from the entry zone through Avalon zones to the exit zone. Each trip opens in a detailed view with a stop timeline and portal closing countdown, and can be saved to **My routes** in one click with timers already set; a portal is recorded only after you actually traverse it, and its closing time is read automatically from the in-game tooltip in multiple languages.
- **Builds & Meta** — enter a weapon to see the top 5 popular killboard builds per weapon with solo/group/ZvZ/Avalon filters and an approximate set cost from current AODP prices; the full fight roster is counted; star your favorite builds to keep them in the **Favorites** tab.
- **Player Statistics** — fame, kills, deaths and assists in kills, builds, victim inventory, PvP finances, weapon winrate and player comparison.
- **Crafting Calculator** — item search, tiers, enchantments, resource return with a clear quantity and silver amount to buy after return, focus accounting, Liana's best-city recommendation and automatically selected best crafting city, best parameters, Black Market prices and saved crafts.
- **Market prices** — search any item, pick its tier and see current prices across Caerleon, Bridgewatch, Fort Sterling, Lymhurst, Martlock, Thetford, Brecilien and the Black Market.
- **Scripts** — optional Q spammer and up to 20 custom auto-rotations (up to 12 key steps) triggered by a hotkey in hold, toggle or press mode; keys are sent through Windows input only while Albion Online is in the foreground. A mouse clicker records clicks with a hotkey (F8) and plays them back at the same places with a set delay using a play hotkey (F9), up to 500 clicks, with repeats (0 — infinite, up to 999) and up to 30 named saved recordings. Enabling shows a warning that this may be considered cheating and lead to an account ban — you take full responsibility. Opening the section shows a red warning popup every time unless you check "Don't show again".
- **Loot Splitter** — split silver between participants with guild tax, bonuses and saved splits.
- **Loot Logger & DPS Meter** — loot log, passive capture and a party-only damage meter for you and your current group with weapon colors, top and personal stats tabs, and a one-click "Copy for chat" fight summary; the fight persists until manual reset. All Npcap adapters, including VPN/TUN, virtual and inactive ones, are listed in **Settings → Traffic capture** for manual selection; Npcap installation is optional (official installer with UAC or install from file).
- **Trade History** — completed trades with partner, items and silver in both directions; favorites are kept separately.
- **Overlay** — portal and stat card shown over Albion Online or the AO Liana window (and while moving/editing it), with OCR zone detection, temporary buff and debuff timers that keep their end time across location changes; hidden mode is fully invisible and appears for 3 seconds when a new portal is hovered; disabled on every launch, settings are kept. The Portal block keeps the last location hovered in the game and changes only on hover: blue and yellow zones show tier, name and nearest city in English, red zones show name, tier and biome, black zones show biome, zone quality, name and tier, cities (including black cities and the "Exit to Roads of Avalon" mark) show their type, and portal directions appear as "Avalon Road to …". The zone card uses colour accents matching the zone colour for the dark, light, orange and simple themes. Zone OCR is more reliable: en-US is the primary engine for Latin names, Russian handles Cyrillic headers, Cyrillic look-alike letters are normalized, fuzzy matching under a portal header is wider, and unrecognized text is no longer shown as "Zone not found". The Brecilien label is in English — Brecilien. Hover OCR false positives are fixed: a detected zone is confirmed by a second OCR pass, portal headers are matched strictly, and cursor proximity and the top-centre zone banner are taken into account. The overlay is now multi-window: up to four windows can be added in the Overlay section, each window has its own blocks, position, opacity and scale, and the order of blocks inside a window can be changed.
- **Replays** — built-in replay buffer that does not need OBS: while replays are on, the last seconds of play stay in memory, and the hotkey (F10 by default, or a combination with Ctrl, Alt or Shift) or **Save replay** saves a clip. You can choose FPS 120/60/30/15, resolution 1080/720/480, length 5/3/1 min or 30 s, the save folder, the game audio output device and microphone with separate volumes, **Albion window only** or **Entire screen** capture and the hotkey. Clips open in a built-in player with seeking, volume and playback speed; the clip editor trims a clip, cuts audio on chosen ranges or mutes it completely, and merges several clips into one. Replays can work without Albion running (the entire screen is recorded when the Albion window is not found) and start automatically when AO Liana launches. When a clip is saved, a short sound plays and a short notification with the file name appears in the top-right corner of the screen.
- **Performance** — three refresh profiles (Fast, Standard, Eco) in **Settings → Performance**, a Simplified interface mode that turns off animations, blur, shadows and background effects, and a Transparent interface mode for the app window; background and hidden sections poll less often.
- **Settings** — available from the top bar in every section; interface language (Русский, English, Deutsch, Español), server region, dark or light theme with 12 accent colours (violet, teal, orange, yellow, green, lime, blue, indigo, pink, red, sky blue, terracotta), window resolution, autostart with Albion Online and tray; **Settings → Traffic capture** selects the network adapter (VPN hints, statuses, refresh); the Npcap panel tests real capture operation by opening an active adapter and applying the capture filter, shows the verified adapter, shows unavailable features, and explains possible problems and fixes when Npcap is installed but not working; install with one button, uninstall at any time, or install from file.
- **In-app updates** — checks GitHub Releases on startup and every 30 minutes (automatic checks can be disabled in Settings; manual checks are always available); when a new version is available, Liana reminds you on launch, shows what's new and offers to download it, then verifies SHA-256 and installs it right inside AO Liana with a restart. If the GitHub API is rate-limited, Liana switches to the release Atom feed and direct GitHub download links; if a check still fails, Settings → Updates offers manual download. A running download, checksum check or extraction can be cancelled from Settings → Updates.
- **Discord** — the sidebar Discord card links to both hit0ky.'s Discord profile and the AO Liana Discord server; the server invite is discovered automatically through Discord's public server widget, validated via the Discord API and refreshed on startup and every 30 minutes, so it stays current even if the invite changes; copy buttons copy the nickname and the current invite link. At startup, if Discord is not running, a closeable reminder window invites you to the server and returns every 30 minutes; after you confirm that you joined, it does not appear again.
- **Liana mascot** — greets you on launch, reminds you about Npcap and updates, and reacts to kills, deaths, battle balance and crafting calculations; rich kill and expensive loss reactions require 6.3+ victim gear.
- **Uninstall** — removes program files, autostart and all app data including history, settings and cache (`%LOCALAPPDATA%\AvalonAtlas`) from desktop Settings.

## Safety

No game memory reading, client injection or modification, or game file changes. Traffic capture is passive (local Albion Online UDP traffic only, fixed filter `udp and (port 4535 or port 5055 or port 5056 or port 5057 or port 5058)`), processed locally, and raw dumps are never uploaded. There are no telemetry, analytics or webhooks. Credentials are never collected or stored. Avalon route history and portal closing times stay in the local `routes.json`. Npcap installation is optional and only starts after a user action. Replay clips are recorded and stored locally (by default in `%USERPROFILE%\Videos\AO Liana Replays`) and are never uploaded. The optional Scripts section sends keyboard presses through Windows input only while Albion Online is active; it is disabled by default, may violate the rules of Albion Online, be considered cheating and lead to an account ban — you use it at your own risk and take full responsibility. See [SECURITY.md](SECURITY.md) for the full security model, network hosts and integrity checks.

## Installation

1. Download [`AO-Liana-2.9.3-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v2.9.3/AO-Liana-2.9.3-Windows-x64.zip) from [**Releases**](https://github.com/hit0ky/AO-Liana/releases/latest).
2. Extract the archive and run **`AO Liana.exe`**.
3. Capture features need **Npcap**; installing it is optional. Press **Settings → Npcap → Install Npcap**: AO Liana downloads the official Npcap 1.88 installer from `npcap.com/dist`, verifies the Nmap Software LLC signature and runs it with UAC. In the installer confirm UAC and click **I Agree → Install → Finish** — the capture options are already set, and capture starts automatically after the check. **Uninstall Npcap** in the same panel removes it at any time; afterwards **Install Npcap** and **Install from file** are available again. If the download is blocked by a VPN, proxy or network filter, use **Install from file** or install manually from [npcap.com](https://npcap.com/). Auto-install starts only after your action; without Npcap the rest of the app works.
4. Unsigned build: if Windows SmartScreen warns, choose **More info → Run anyway**.

### Npcap installation

1. **Settings → Npcap → Install Npcap**.
2. Confirm the Windows UAC prompt.
3. In the Npcap installer click **I Agree → Install → Finish** — options are locked to WinPcap compatibility, non-admin capture, without loopback/Wi-Fi extras.
4. AO Liana verifies that capture really works and starts it automatically.

To remove Npcap, press **Uninstall Npcap** in the same panel: capture stops, the official uninstaller runs with UAC, and the install buttons become available again for one-button or file reinstall.

The free Npcap installer cannot be silent (official `/S` is OEM-only), so the installer window always appears. Without internet or a blocked `npcap.com`, download the installer from [npcap.com](https://npcap.com/) and use **Install from file**.

## Data and legacy folder

AO Liana keeps local data in `%LOCALAPPDATA%\AvalonAtlas` and the downloaded data cache in `%LOCALAPPDATA%\.avalon-atlas\data-cache`. `AvalonAtlas` is a **legacy folder name from earlier builds** of the app (previously called Avalon Atlas) and is kept for backward compatibility so settings, trade history and updates survive upgrades. It contains `desktop.json` (settings, including the automatic update check toggle), `overlay.json`, `macros.json` (Scripts settings off by default), `replay.json` (Replays settings), `routes.json` (saved Avalon routes and timers, today's trips with entry/exit zones, portal stops and closing deadlines), `capture-names.json`, `trade-history.json`, `updates/` and the isolated `WebView2/` profile. These files stay on your PC and are never uploaded. Uninstall removes both legacy folders.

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

For the **v2.9.3** release archives:

| File | Size | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-2.9.3-Windows-x64.zip` | 101,137,947 bytes | `965265451067becd5ad646dc19b4a4af8fc83801562085ace5e4d0b7deb89e80` |
| `AO-Liana-2.9.3-Source.zip` | 4,361,178 bytes | `c52eea1436e2fcee1393763d1de3fc98aa614fa1c099b5f9dc3b65ce6792623c` |

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-2.9.3-Windows-x64.zip
```

Data sources: KillBoard#1, Albion Online Public API, Albion Online Data Project, Albion Online Render, Avalon Mapper, Albion Online OpenRadar, ao-bin-dumps. Game assets belong to Sandbox Interactive. AO Liana is an independent fan-made project, not affiliated with Sandbox Interactive.

## License

AO Liana source code is released under the [MIT License](LICENSE). Third-party components and data keep their own licenses: WebView2, Node.js and FFmpeg notices are in `licenses/` inside the release archive, and map/data terms are described in [`MAP-DATA-LICENSE.txt`](MAP-DATA-LICENSE.txt). Game assets belong to Sandbox Interactive.

---

<a id="russian"></a>

# AO Liana — Русский

**by hit0ky. & platinum.78**

[English version above](#ao-liana)

Настольный помощник для **Albion Online** на Windows.

**[⬇ Скачать AO Liana 2.9.3 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v2.9.3/AO-Liana-2.9.3-Windows-x64.zip)** · [Все релизы](https://github.com/hit0ky/AO-Liana/releases/latest)

**Что нового в 2.9.3:** Встроенные откаты (replay) без OBS и с низкой нагрузкой: сохранение клипа по горячей клавише (в том числе комбинациям с Ctrl, Alt и Shift), настройки FPS 120/60/30/15, разрешения 1080/720/480 и длительности 5/3/1 мин или 30 сек, выбор папки сохранения, устройств вывода звука игры и микрофона, захват только окна Albion или всего экрана, быстрый предпросмотр с перемоткой, громкостью и скоростью, а также обрезка клипа, вырезание звука и склейка нескольких клипов в один. Откаты могут работать без открытого Albion (если окно Albion не найдено, записывается весь экран) и автоматически запускаться при запуске AO Liana; при сохранении отката звучит короткий звук, а в правом верхнем углу экрана появляется короткое уведомление с именем файла. Оверлей стал многооконным: до 4 окон, у каждого свои блоки, позиция, прозрачность и масштаб, а порядок блоков внутри окна можно менять. Исправлена вёрстка иконки в уведомлении о перезапуске откатов.

## Возможности

- **Дороги Авалона** — поиск порталов и сундуки; последний проверенный портал остаётся главным, предыдущие складываются в **Историю поиска**.
- **Карта зон** — найдите любую зону Авалона или Опен Ворлда и смотрите её схему с подземельями, сундуками, ресурсными нодами и POI, легенду зоны и POI мировой карты (замки, заставы, логова контрабандистов, статики, фракционные аванпосты, ресурсные хотспоты, клаймы); карты рисует детерминированный SVG-генератор с собственными иконками POI; предыдущие зоны складываются в историю поиска.
- **Планировщик маршрутов Авалона** — сохранение своих маршрутов по порталам, таймеры до 24 часов с уведомлениями и история за сегодня в виде полных поездок: от зоны входа через зоны Авалона до зоны выхода. Каждая поездка открывается в подробном окне с таймлайном остановок и обратным отсчётом до закрытия порталов и сохраняется в **«Мои маршруты»** одной кнопкой с готовыми таймерами; портал записывается только после реального перехода, а время его закрытия автоматически считывается из игровой подсказки на разных языках.
- **Билды и мета** — введите оружие и увидите 5 лучших популярных сборок на оружие из killboard с фильтрами «соло / группа / ZvZ / Avalon» и примерной ценой сета по текущим ценам AODP; учитывается полный состав боя; любимые сборки можно отметить звёздочкой и открывать во вкладке «Избранное».
- **Статистика игроков** — слава, убийства, смерти и ассисты в убийствах, билды, инвентарь жертвы, финансы PvP, винрейт оружия и сравнение игроков.
- **Калькулятор крафта** — поиск предметов, тиры, зачарования, возврат ресурсов с понятным количеством и суммой к покупке с учётом возврата, учёт фокуса, подсказка Лианы о лучшем городе и автоматический выбор лучшего города крафта, лучшие параметры, цены Чёрного рынка и сохранённые расчёты.
- **Цены на рынке** — поиск любого предмета, выбор тира и текущие цены в Керлеоне, Бриджвотче, Форт-Стерлинге, Лимхёрсте, Мартлоке, Тетфорде, Бресилиене и на Чёрном рынке.
- **Скрипты** — опциональные Q-спамер и до 20 своих авто-ротаций (до 12 шагов) с запуском по горячей клавише в режиме удержания, переключателя или нажатия; клавиши отправляются через системный ввод Windows только когда окно Albion Online активно. Кликер мыши записывает клики по горячей клавише (F8) и воспроизводит их в тех же местах с заданной задержкой по клавише запуска (F9): до 500 кликов, повторы (0 — бесконечно, до 999) и до 30 сохранённых записей с названиями. При включении показывается предупреждение, что это может считаться читом и привести к блокировке аккаунта, — ответственность вы берёте на себя. При открытии раздела каждый раз показывается красное всплывающее предупреждение, пока не отмечена галочка «Не показывать больше».
- **Лут-сплитер** — деление серебра между участниками с казной, бонусами и сохранёнными расчётами.
- **Лут-логер и DPS-метр** — добыча, пассивный захват и партийный метр урона для вас и текущей группы с цветами оружия, вкладками топа и личной статистики и кнопкой «Скопировать для чата» для быстрой сводки боя; бой сохраняется до ручного сброса. Все адаптеры Npcap, включая VPN/TUN, виртуальные и неактивные, показываются в разделе **«Настройки → Захват трафика»** для ручного выбора; установка Npcap опциональна (официальный установщик с UAC или установка из файла).
- **История трейдов** — завершённые сделки с партнёром, предметами и серебром в обе стороны; избранное хранится отдельно.
- **Оверлей** — карточка портала и статистики, показываемая поверх Albion Online или окна AO Liana (а также во время перемещения и настройки), с OCR-распознаванием зоны, таймерами временных баффов и дебаффов, сохраняющими время окончания при смене локации; в режиме скрытия полностью невидим и появляется на 3 секунды при наведении на новый портал; при каждом запуске выключен, настройки сохраняются. Блок «Портал» хранит последнюю наведённую в игре локацию и меняется только при наведении: у синих и жёлтых зон показаны тир, название и ближайший город на английском, у красных — название, тир и биом, у чёрных — биом, качество зоны, название и тир, у городов (включая чёрные города и пометку «Выход в Дороги Авалона») — тип, а направления порталов выводятся как «Путь Авалона в …». Карточка зоны использует цветовые акценты по цвету зоны для тёмной, светлой, оранжевой и простой тем. Распознавание зон надёжнее: en-US — основной движок для латинских названий, русский отвечает за кириллические заголовки, кириллические буквы-двойники нормализуются, fuzzy-матч под портальным заголовком шире, а нераспознанный текст больше не выводится как «Зона не найдена». Метка Брецилена — на английском: Brecilien. Ложные срабатывания OCR при наведении исправлены: найденная зона подтверждается вторым проходом OCR, заголовок портала проверяется строго, учитываются близость курсора и баннер зоны в верхней части экрана. Оверлей стал многооконным: в разделе «Оверлей» можно добавить до четырёх окон, у каждого окна свои блоки, позиция, прозрачность и масштаб, а порядок блоков внутри окна меняется кнопками «Выше» и «Ниже».
- **Откаты** — встроенный буфер повтора, которому не нужен OBS: пока откаты включены, последние секунды игры хранятся в памяти, а по горячей клавише (по умолчанию F10 или комбинации с Ctrl, Alt или Shift) или кнопке **«Сохранить откат»** клип сохраняется. Настраиваются FPS 120/60/30/15, разрешение 1080/720/480, длительность отката 5/3/1 мин или 30 сек, папка сохранения, устройство вывода звука игры и микрофон с отдельной громкостью, захват **«Только окно Albion»** или **«Весь экран»** и горячая клавиша. Клипы открываются во встроенном плеере с перемоткой, громкостью и скоростью; в монтаже клип можно обрезать, вырезать звук на выбранных отрезках или отключить его полностью, а несколько клипов — склеить в один. Откаты могут работать без открытого Albion (если окно Albion не найдено, записывается весь экран) и автоматически запускаться при запуске AO Liana. При сохранении клипа звучит короткий звук, а в правом верхнем углу экрана появляется короткое уведомление с именем файла.
- **Производительность** — три профиля частоты обновления («Быстрая», «Стандартная», «Экономная») в разделе **«Настройки → Производительность»**, упрощённый интерфейс без анимаций, размытия, теней и фоновых эффектов, а также прозрачный интерфейс окна программы; фоновые и скрытые разделы опрашиваются реже.
- **Настройки** — доступны в верхней панели из любого раздела; язык интерфейса (Русский, English, Deutsch, Español), регион сервера, тёмная или светлая тема и один из 12 основных цветов (фиолетовый, бирюзовый, оранжевый, жёлтый, зелёный, лаймовый, синий, индиго, розовый, красный, голубой, терракотовый), разрешение окна, автозапуск с Albion Online и трей; в разделе **«Настройки → Захват трафика»** выбирается сетевой адаптер (подсказки по VPN, статусы, обновление списка); панель Npcap проверяет реальную работу захвата — открывает активный адаптер и применяет фильтр, показывает проверенный адаптер и какие функции недоступны, а если Npcap установлен, но не работает — возможные проблемы и способы исправления; установка одной кнопкой, удаление в любой момент или установка из файла.
- **Обновления** — проверка релизов GitHub при запуске и раз в 30 минут (автопроверку можно отключить в настройках, ручная проверка доступна всегда); если новая версия доступна, Лиана напоминает о ней при запуске, показывает список изменений и предлагает скачать, после чего версия скачивается, проверяется по SHA-256 и устанавливается прямо в AO Liana с перезапуском. Если API GitHub ограничил запросы, Лиана переключается на Atom-фид релизов и прямые ссылки на скачивание; если проверка всё равно не удалась, в разделе «Настройки → Обновления» есть кнопка «Скачать вручную». Начавшуюся загрузку, проверку контрольной суммы или распаковку можно отменить в разделе «Настройки → Обновления».
- **Discord** — карточка Discord в боковой панели содержит ссылки на профиль hit0ky. и на Discord-сервер AO Liana; актуальное приглашение автоматически находится через публичный виджет сервера Discord, проверяется через API Discord и обновляется при запуске и раз в 30 минут, поэтому ссылка остаётся рабочей, даже если приглашение меняется; кнопки копирования копируют ник и текущую ссылку. При запуске, если Discord не запущен, появляется окно с приглашением на сервер: его можно закрыть, оно возвращается каждые 30 минут, а после подтверждения входа больше не появляется.
- **Маскот Лиана** — встречает при запуске, напоминает об Npcap и обновлениях и реагирует на убийства, смерти, баланс боёв и расчёт крафта; реакции «Богатый фраг» и «Дорогая потеря» требуют экипировку жертвы 6.3+.
- **Удаление** — удаляет файлы программы, автозапуск и все данные приложения, включая историю, настройки и кэш (`%LOCALAPPDATA%\AvalonAtlas`), из настольных настроек.

## Безопасность

Нет чтения памяти игры, внедрения или изменения клиента и изменения игровых файлов. Захват трафика пассивен (только локальный UDP-трафик Albion Online, фиксированный фильтр `udp and (port 4535 or port 5055 or port 5056 or port 5057 or port 5058)`), обрабатывается локально, сырые дампы никуда не отправляются. Телеметрии, аналитики и вебхуков нет. Учётные данные не собираются и не сохраняются. История маршрутов и время закрытия порталов хранятся только в локальном `routes.json`. Установка Npcap опциональна и начинается только после действия пользователя. Клипы откатов записываются и хранятся локально (по умолчанию в `%USERPROFILE%\Videos\AO Liana Replays`) и никуда не отправляются. Опциональный раздел «Скрипты» отправляет нажатия клавиш через системный ввод Windows только когда Albion Online активен; он выключен по умолчанию, может нарушать правила Albion Online, считаться читом и привести к блокировке аккаунта — вы используете его на свой риск и берёте всю ответственность на себя. Полная модель безопасности, список доменов и проверки целостности — в [SECURITY.md](SECURITY.md).

## Установка

1. Скачайте [`AO-Liana-2.9.3-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v2.9.3/AO-Liana-2.9.3-Windows-x64.zip) со страницы [**Релизы**](https://github.com/hit0ky/AO-Liana/releases/latest).
2. Распакуйте архив и запустите **`AO Liana.exe`**.
3. Для функций с захватом нужен **Npcap**; его установка опциональна. Нажмите **«Настройки → Npcap → Установить Npcap»**: AO Liana скачает официальный установщик Npcap 1.88 с `npcap.com/dist`, проверит подпись Nmap Software LLC и запустит его с UAC. В установщике подтвердите UAC и нажмите **«I Agree» → «Install» → «Finish»** — параметры захвата уже настроены, а после проверки захват запустится автоматически. **«Удалить Npcap»** в той же панели удаляет его в любой момент; после этого снова доступны **«Установить Npcap»** и **«Установить из файла»**. Если загрузку блокирует VPN, прокси или сетевой фильтр, используйте **«Установить из файла»** или установите вручную с [npcap.com](https://npcap.com/). Автоустановка запускается только после вашего действия; без Npcap остальные функции работают.
4. Сборка не подписана: если Windows SmartScreen предупреждает, нажмите **«Подробнее» → «Выполнить в любом случае»**.

### Установка Npcap

1. **«Настройки → Npcap → Установить Npcap»**.
2. Подтвердите запрос Windows UAC.
3. В установщике Npcap нажмите **«I Agree» → «Install» → «Finish»** — параметры уже зафиксированы: совместимость с WinPcap, захват без прав администратора, без лишних компонентов loopback/Wi-Fi.
4. AO Liana проверит, что захват реально работает, и запустит его автоматически.

Чтобы удалить Npcap, нажмите **«Удалить Npcap»** в той же панели: захват остановится, официальный деинсталлятор запустится с UAC, а кнопки установки снова станут доступны для переустановки одной кнопкой или из файла.

Бесплатный установщик Npcap не умеет работать в тихом режиме (официальный `/S` только для OEM), поэтому окно установщика всегда появляется. Без интернета или при блокировке `npcap.com` скачайте установщик с [npcap.com](https://npcap.com/) и используйте **«Установить из файла»**.

## Данные и legacy-папка

AO Liana хранит локальные данные в `%LOCALAPPDATA%\AvalonAtlas`, а кэш загруженных данных — в `%LOCALAPPDATA%\.avalon-atlas\data-cache`. `AvalonAtlas` — это **legacy-название папки от ранних версий** приложения (раньше оно называлось Avalon Atlas), сохранённое для обратной совместимости, чтобы настройки, история трейдов и обновления пережили апгрейд. Внутри: `desktop.json` (настройки, включая переключатель автопроверки обновлений), `overlay.json`, `macros.json` (настройки раздела «Скрипты», выключенные по умолчанию), `replay.json` (настройки откатов), `routes.json` (сохранённые маршруты Авалона и таймеры, поездки за сегодня с зонами входа и выхода, остановками и временем закрытия порталов), `capture-names.json`, `trade-history.json`, `updates/` и изолированный профиль `WebView2/`. Эти файлы остаются на вашем ПК и никуда не отправляются. Удаление программы очищает обе legacy-папки.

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

Для архивов релиза **v2.9.3**:

| Файл | Размер | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-2.9.3-Windows-x64.zip` | 101,137,947 байт | `965265451067becd5ad646dc19b4a4af8fc83801562085ace5e4d0b7deb89e80` |
| `AO-Liana-2.9.3-Source.zip` | 4,361,178 байт | `c52eea1436e2fcee1393763d1de3fc98aa614fa1c099b5f9dc3b65ce6792623c` |

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-2.9.3-Windows-x64.zip
```

Источники данных: KillBoard#1, Albion Online Public API, Albion Online Data Project, Albion Online Render, Avalon Mapper, Albion Online OpenRadar, ao-bin-dumps. Игровые материалы принадлежат Sandbox Interactive. AO Liana — независимый фанатский проект, не связанный с Sandbox Interactive.

## Лицензия

Исходный код AO Liana распространяется по лицензии [MIT](LICENSE). Сторонние компоненты и данные остаются под их собственными лицензиями: уведомления WebView2, Node.js и FFmpeg лежат в `licenses/` внутри релизного архива, условия использования карт и данных описаны в [`MAP-DATA-LICENSE.txt`](MAP-DATA-LICENSE.txt). Игровые материалы принадлежат Sandbox Interactive.
