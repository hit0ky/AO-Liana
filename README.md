# AO Liana

**by hit0ky & platinum.78**

**English** · [Русский](#russian)

A standalone Windows desktop companion for **Albion Online**. Combines a manual Roads of Avalon portal map, player statistics, a crafting profitability calculator, a loot split calculator, a loot logger, a DPS meter, a trade history and a mini-overlay in a single dark-themed interface.

**[⬇ Download AO Liana 2.4.0 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v2.4.0/AO-Liana-2.4.0-Windows-x64.zip)** · [All releases](https://github.com/hit0ky/AO-Liana/releases/latest)

## Features

- **Roads of Avalon Map** — zone search, color-coded chests (gold, blue, green), manual portal link editing, closing timers, route finding between active links, local save, and JSON import/export.
- **Player Statistics** — player search by nickname and region, fame overview, a week of kills/deaths from public APIs (an expanded event card shows killer and victim builds: average IP and items with icons, tier, enchantment and quality, and loads the victim's inventory on demand from KillBoard#1 with item icons, names, stacks, tier, enchantment and quality; for your own death this is your inventory), a "PvP finances" block estimating victim value, losses and balance for a day or a week (period switch and date range), weapon winrate summary with detail view, and side-by-side comparison of two players. If the event has not been indexed on KillBoard#1 yet, the card shows a waiting message with the number of minutes and a "Check again" button.
- **Crafting Calculator** — RU/EN search regardless of UI language, item icons, separate tier and enchantment selectors, automatic resource return rate (city, focus, daily bonus, hideout power and zone quality), separate material buying city lookup, expected average sale price by quality (excluding masterpiece), highlight for the most profitable crafting location, taxes/fees, and local saved crafts.
- **Loot Splitter** — manual silver distribution with guild tax and bonus weight for selected participants, exact integer rounding, one-click copy, and saved splits.
- **Loot Logger & DPS Meter** — passive local capture of Albion Online UDP traffic via Npcap (Photon protocol), with no game memory reading and no drawing inside the client: item and resource loot log (silver and fame are not counted), damage, healing and damage taken per participant, nicknames and guilds, party roster, automatic detection of your own character (the "Вы" badge and the "Это я" button), current fight, CSV export, and a live player stats counter for the capture session (PvE fame, fame credits, Might and Favor) with icons on every metric.
- **Trade History** — passive capture of completed player trades from the same local Albion Online UDP traffic (requires running capture): remembers the partner (name, guild or ID), the items and quantities you gave and received, and the silver transferred in both directions. The history is stored locally on your PC in `%LOCALAPPDATA%\AvalonAtlas\trade-history.json`, keeps the latest 20 regular trades, and lets you star any trade as a favorite; favorite trades are never deleted automatically and are shown in a separate list.
- **Overlay** — a separate compact semi-transparent always-on-top window: PvE fame, fame credits, Might, Favor, an optional buff timer block and a portal card (zone name, tier, type and counts of large/small gold, blue and green chests). The portal zone is detected automatically: when you hover the cursor over a portal in the game, the tooltip is read from the screen with the built-in Windows OCR and the portal card is updated; when you move the cursor away, the card keeps showing the last found portal and does not reset to your current-location zone (the small HUD zone label near the minimap is ignored); if the recognized zone is not in the Roads of Avalon zone list, the overlay also keeps showing the last found zone. On first enable you choose what to show; later you can change blocks in the Overlay section, where there is also an "Opacity" slider that sets how transparent the mini-window is while it is active, and a "Stealth" toggle — when enabled, the mini-window becomes very transparent and nearly invisible on screen regardless of the opacity slider. The overlay can be resized freely by pulling its corner: enable setup mode with the "Set up overlay" button in the Overlay section or the dot in the overlay's top-right corner (next to the collapse arrow) and finish with the "Done" button, a second click on the dot or by turning the mode off in the settings. Setup mode shows a frame and a corner handle: drag the mini-window smoothly with the mouse anywhere on the screen and pull the bottom-right corner to change its width and height independently (50% to 200% of the base size); in normal mode mouse clicks pass through the mini-window into the game. If the mini-window gets in the way, collapse it into a single narrow strip with the arrow button in the overlay's top-right corner (or the "Collapse to strip" button in the Overlay section) — the strip keeps the title, capture indicator, the setup dot and an expand button; hovering the dot and the arrow temporarily makes them clickable. Its position, size and collapsed state are remembered. In the same Overlay section you can enable a second, separate picked-up items overlay (requires running capture): looted items appear in a compact window with a smooth animation and disappear together with the window 3 seconds after the last pickup. During gameplay this window is fully click-through. The picked-up items overlay has its own compact control panel on the right side of the Overlay section where it can be turned on and off, an opacity slider for its active state (it has no stealth mode), collapsing into a compact strip with the latest item, and setup mode; on the left side of the same section you choose how many item rows to show at once (1 to 5) and the screen corner, while free positioning is also available: enable setup mode with the "Set up overlay" button to drag the window anywhere on the screen and pull its corner to resize it, then press "Done". The chosen corner, row count, size, position, opacity and collapsed state are remembered. In the same section you can enable the **Buffs** block (off by default, requires running capture): active buffs of your character are shown as a compact grid of spell icons with stack counts, the remaining time under each icon and a thin duration bar. Timers count down without hovering, turn amber in the last 10 seconds, and expired buffs disappear. Spell icons are loaded from Albion Online Render with a letter fallback if an icon is unavailable.
- **UI** — dark theme with purple accents, Russian and English localization. Live session counters for PvE fame, fame credits, Might and Favor are always shown in the app's top bar between the section name and the data check status (on narrow windows they shrink and wrap onto a second row without hiding text).
- **Contact** — a Discord section in the sidebar: clicking the card opens the `hit0ky.` Discord profile in the browser, and a small button below copies the `hit0ky.` nickname to the clipboard.

## What AO Liana Does NOT Do

- No game memory reading, client injection/modification, or game file changes — the overlay windows are separate Windows windows on top of other windows, not drawing inside the game. For the portal card only the visible on-screen tooltip text is read with the built-in Windows OCR.
- No gameplay automation.
- Traffic capture is passive: only local UDP traffic of the Albion client is read for the loot logger, DPS meter, overlay stats, buff timers and trade history; credentials are never collected or stored.
- Portal state is not read from the game: portal links on the Avalon map are edited manually, and the portal zone in the overlay card comes from the tooltip recognized on screen while hovering over a portal.

## Installation & Launch (Windows)

1. Download [`AO-Liana-2.4.0-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v2.4.0/AO-Liana-2.4.0-Windows-x64.zip) from the [**Releases**](https://github.com/hit0ky/AO-Liana/releases/latest) page.
2. Extract the archive to a folder of your choice.
3. Run **`AO Liana.exe`** — the app opens in a windowed mode (you can maximize it manually).
4. For the loot logger and DPS meter, install **Npcap** from [npcap.com](https://npcap.com/) (enable "Install Npcap in WinPcap API-compatible Mode" during setup) and restart AO Liana.

> **DPS meter tip:** start capture **before entering the Albion Online game world** so AO Liana receives nicknames and the party roster right away. If capture is started after logging in, nicknames of characters already nearby appear after changing location or logging back in (previously recognized nicknames are cached locally). Your own character is marked in the meter automatically (the "Вы" / "You" badge); if its row is not marked, click "Это я" ("This is me") — the binding is saved locally.

> **Windows SmartScreen note:** because the build is unsigned, Windows may display a warning on first launch. If downloaded from this repository, click **More info → Run anyway** (you can verify the file using the SHA-256 checksum on the release page).

### Checksums (SHA-256)

For the **v2.4.0** release archives:

| File | Size | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-2.4.0-Windows-x64.zip` | 36,379,093 bytes | `11E592356CCA82C0127E5EFC9996383EA9D3E42BA73B1DF314133B2C84708BA6` |
| `AO-Liana-2.4.0-Source.zip` | 1,766,548 bytes | `223DE4848DB722C0C54FDAB157FBA29608A02D9ABABBCC5E0293A59C85429DA0` |

Verify in PowerShell:

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-2.4.0-Windows-x64.zip
```

### Data Sources & Limitations

- **KillBoard#1** — event availability check for detailed kill information and a link to the event page; the victim's inventory is loaded from the Albion Online event data once the event is indexed on KillBoard#1 (the item set matches the KillBoard#1 event page).
- **Albion Online Public API** — player statistics and events (event history may be incomplete, and selected abilities may be missing from the data).
- **Albion Online Data Project** — market prices (data may be outdated or missing; any price can be overridden manually).
- **Albion Online Render** — item images and spell icons.
- **Avalon Mapper (xxWiFixx)**, **Albion Online Data Project**, **Albion Online Calculator**, **ao-bin-dumps** — zone data, recipes, localized names and spell metadata.

The app refreshes available data on startup and every 10 minutes. When there is no network, the last saved local data is used.

### Status & Disclaimer

**AO Liana** is an independent non-commercial fan-made project and is not officially affiliated with Sandbox Interactive. Albion Online Support confirmed that reading and displaying data from the in-game chat is allowed as long as the tool does not embed into the game client; AO Liana runs as a separate application, and its mini-overlay is a separate Windows window on top of other windows that does not read game memory, inject into the client, or draw inside the game; the portal zone for the overlay is recognized from the screen with the built-in Windows OCR.

---

<a id="russian"></a>

# AO Liana — Русский

**by hit0ky & platinum.78**

[English version above](#ao-liana)

Настольный помощник для игроков **Albion Online** на Windows. Объединяет карту Дорог Авалона, статистику игроков, калькулятор крафта, лут-сплитер, лут-логер, DPS-метр, историю трейдов и мини-оверлей в одном тёмном интерфейсе — без десятка открытых вкладок в браузере.

**[⬇ Скачать AO Liana 2.4.0 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v2.4.0/AO-Liana-2.4.0-Windows-x64.zip)** · [Все релизы](https://github.com/hit0ky/AO-Liana/releases/latest)

## Возможности

- **Карта Дорог Авалона** — поиск зон, отображение сундуков с цветовой подсветкой (золотые, синие, зелёные), ручное добавление и редактирование связей порталов, таймеры закрытия, поиск маршрута, локальное сохранение и импорт/экспорт в JSON.
- **Статистика игроков** — поиск по никнейму и региону, профиль и слава, история убийств и смертей только за последнюю неделю из публичных API (в раскрытой карточке события — билды убийцы и убитого: средний IP, предметы с иконками, тиром, зачарованием и качеством, а также инвентарь жертвы, который подгружается с KillBoard#1: иконки, названия, количество, тир, зачарование и качество; при вашей смерти это ваш инвентарь), блок «Финансы PvP» с оценкой стоимости жертв, потерь и баланса за день или неделю (переключатель периода и диапазон дат), сводка по оружию и винрейту, сравнение двух игроков рядом. Если событие ещё не проиндексировано на KillBoard#1, в карточке показывается сообщение об ожидании с количеством минут и кнопка «Проверить снова».
- **Калькулятор крафта** — поиск на русском и английском, иконки предметов, раздельный выбор тира и зачарования (например, `T6` и `.2`), автоматический расчёт возврата ресурсов (город, фокус, дневной бонус, убежище и качество зоны), учёт города закупки материалов, средневзвешенная цена продажи по качеству (без шедевров), подсветка самого выгодного места производства, налоги (премиум, мгновенная продажа / ордер) и локальное сохранение расчётов.
- **Лут-сплитер** — ручной расчёт дележа серебра с учётом казны и повышенного бонуса для выбранных участников, точное округление, копирование результата и сохранение расчётов.
- **Лут-логер и DPS-метр** — пассивный локальный захват UDP-трафика Albion Online (Npcap, протокол Photon) без чтения памяти игры и без рисования внутри клиента: журнал добычи предметов и ресурсов (серебро и слава не учитываются), урон, лечение и полученный урон по участникам боя, ники и гильдии игроков, состав группы, определение своего персонажа (бейдж «Вы», кнопка «Это я»), текущий бой, экспорт добычи в CSV и счётчик статистики игрока за сессию захвата (слава PvE, свободка, могущество и благосклонность) с иконками у всех показателей.
- **История трейдов** — пассивный захват завершённых трейдов игроков из того же локального UDP-трафика Albion Online (нужен запущенный захват): запоминается партнёр (имя, гильдия или ID), предметы и их количество, переданные вами и полученные вами, а также серебро, переданное в обе стороны. История сохраняется локально на компьютере в `%LOCALAPPDATA%\AvalonAtlas\trade-history.json`, хранит последние 20 обычных трейдов, а любой трейд можно отметить звёздочкой как избранный — избранные трейды никогда не удаляются автоматически и показываются отдельным списком.
- **Оверлей** — отдельное компактное полупрозрачное окно поверх других окон: слава PvE, свободка, могущество, благосклонность, включаемый блок таймеров баффов и карточка портала (название зоны, тир, тип и количество больших/малых золотых, синих и зелёных сундуков). Зона портала определяется сама: при наведении курсора на портал в игре программа распознаёт подсказку с экрана через встроенный OCR Windows и обновляет карточку; когда курсор уходит с портала, карточка продолжает показывать последний найденный портал и не сбрасывается на зону, где вы находитесь (мелкая подпись зоны у миникарты игнорируется); если распознанной зоны нет в списке зон Дорог Авалона, оверлей тоже продолжает показывать последнюю найденную зону. При первом включении вы выбираете, что показывать; позже блоки можно изменить в разделе «Оверлей», там же есть ползунок «Прозрачность», задающий прозрачность окошка в активном режиме, и переключатель «Скрытие» — при включении окошко становится очень прозрачным и почти не видно на экране независимо от ползунка прозрачности. Оверлей можно свободно менять по размеру, потянув за уголок: режим настройки включается кнопкой «Настроить оверлей» в разделе «Оверлей» или точкой в правом верхнем углу самого оверлея (рядом со стрелкой сворачивания) и завершается кнопкой «Готово», повторным нажатием на точку или выключением режима в настройках. В режиме настройки появляются рамка и уголок: плавно перетащите окошко мышью в любое место экрана и потяните за правый нижний уголок, чтобы независимо изменить ширину и высоту (от 50% до 200% базового размера); в обычном режиме клики мыши проходят сквозь окошко в игру. Если окошко мешает, его можно свернуть в одну узкую полоску кнопкой-стрелкой в правом верхнем углу оверлея (или кнопкой «Свернуть в полоску» в разделе «Оверлей») — в полоске остаются название, индикатор захвата, точка настройки и кнопка разворачивания; курсор над точкой и стрелкой временно делает их кликабельными. Позиция, размер и свёрнутое состояние запоминаются. В том же разделе «Оверлей» можно включить второй отдельный оверлей подбираемых предметов (для него должен работать захват): подобранные вещи появляются в компактном окошке с плавной анимацией и вместе с окошком полностью исчезают через 3 секунды после последнего подбора. Во время игры это окошко полностью прозрачно для кликов. У оверлея подбираемых предметов есть собственная компактная панель управления справа в разделе «Оверлей», где его можно включить и выключить, ползунок прозрачности для активного режима (режима «Скрытие» у него нет), сворачивание в компактную полоску с последним предметом и режим настройки; слева в том же разделе выбираются количество одновременно показываемых строк предметов (от 1 до 5) и угол экрана, а также доступно свободное положение: включите настройку кнопкой «Настроить оверлей», перетащите окошко в любое место экрана и потяните за уголок для изменения размера, затем нажмите «Готово». Выбранные угол, количество строк, размер, положение, прозрачность и свёрнутое состояние запоминаются. В том же разделе можно включить блок **«Баффы»** (по умолчанию выключен, нужен запущенный захват): активные баффы вашего персонажа показываются компактной сеткой иконок способностей со стаками, временем до окончания под каждой иконкой и тонкой полосой длительности. Таймеры идут сами, без наведения курсора, в последние 10 секунд подсвечиваются янтарным, а истёкшие баффы исчезают. Иконки способностей загружаются с Albion Online Render, а если иконка недоступна, показывается первая буква названия.
- **Интерфейс** — тёмная тема с фиолетовыми акцентами, русский и английский языки. Живые счётчики славы PvE, свободки, могущества и благосклонности за текущую сессию захвата всегда видны в верхней панели приложения между названием раздела и статусом проверки данных (на узких окнах они сжимаются и переносятся на вторую строку, не скрывая текст).
- **Контакты** — раздел Discord в боковой панели: нажатие на карточку открывает профиль `hit0ky.` в Discord в браузере, а маленькая кнопка под ней копирует ник `hit0ky.` в буфер обмена.

## Чего в программе нет

- Нет чтения памяти игры, внедрения в клиент или изменения игровых файлов — оверлеи это отдельные окна Windows поверх других окон, а не рисунок внутри игры. Для карточки портала распознаётся только видимый на экране текст подсказки через встроенный OCR Windows.
- Нет автоматизации игровых действий.
- Захват трафика пассивен: считывается только локальный UDP-трафик клиента Albion для лут-логера, DPS-метра, статистики оверлея, таймеров баффов и истории трейдов; учётные данные не собираются и не сохраняются.
- Программа не определяет состояние порталов внутри игры автоматически — связи на карте Авалона выбираются вручную, а зона в карточке портала оверлея берётся из подсказки, распознанной с экрана при наведении курсора на портал.

## Установка и запуск (Windows)

1. Скачайте [`AO-Liana-2.4.0-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v2.4.0/AO-Liana-2.4.0-Windows-x64.zip) со страницы [**Релизы**](https://github.com/hit0ky/AO-Liana/releases/latest).
2. Распакуйте архив в удобную папку.
3. Запустите **`AO Liana.exe`** — программа открывается в оконном режиме (окно можно развернуть вручную).
4. Для лут-логера и DPS-метра установите **Npcap** с [npcap.com](https://npcap.com/) (при установке отметьте «Install Npcap in WinPcap API-compatible Mode») и перезапустите AO Liana.

> **Совет для DPS-метра:** запускайте захват **до входа в игровой мир** Albion Online. Тогда AO Liana сразу получит ники и состав группы. Если включить захват уже после входа в игру, ники персонажей, которые уже находились рядом, появятся после смены локации или перезахода в игру (ранее распознанные ники сохраняются локально). Свой персонаж отмечается в метре автоматически (бейдж «Вы»); если строка не отмечена, нажмите «Это я» — привязка сохранится локально.

> **Примечание о Windows SmartScreen:** поскольку сборка не подписана платным сертификатом, Windows может показать предупреждение при первом запуске. Если вы скачали архив из официального репозитория, нажмите **«Подробнее» → «Выполнить в любом случае»**. Перед запуском также можно сверить контрольную сумму SHA-256 со страницы релиза.

### Контрольные суммы (SHA-256)

Для архивов релиза **v2.4.0**:

| Файл | Размер | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-2.4.0-Windows-x64.zip` | 36 379 093 байт | `11E592356CCA82C0127E5EFC9996383EA9D3E42BA73B1DF314133B2C84708BA6` |
| `AO-Liana-2.4.0-Source.zip` | 1 766 548 байт | `223DE4848DB722C0C54FDAB157FBA29608A02D9ABABBCC5E0293A59C85429DA0` |

Проверка в PowerShell:

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-2.4.0-Windows-x64.zip
```

## Источники данных и ограничения

- **KillBoard#1** — проверка готовности события для подробной информации о киле и ссылка на страницу события; инвентарь жертвы загружается из данных события Albion Online после того, как событие проиндексировано на KillBoard#1 (состав предметов совпадает со страницей события KillBoard#1).
- **Albion Online Public API** — статистика игроков и события (история событий может быть неполной, а выбранные способности могут отсутствовать в данных).
- **Albion Online Data Project** — рыночные цены (данные могут быть устаревшими или отсутствовать; любую цену можно изменить вручную).
- **Albion Online Render** — изображения предметов и иконки способностей.
- **Avalon Mapper (xxWiFixx)**, **Albion Online Data Project**, **Albion Online Calculator**, **ao-bin-dumps** — данные зон, рецептов, локализованных названий и метаданные способностей.

Программа обновляет доступные данные при запуске и каждые 10 минут. При отсутствии сети используются последние сохранённые локальные данные.

## Статус и отказ от ответственности

**AO Liana** — независимый некоммерческий фанатский проект и официально не связан с Sandbox Interactive. Поддержка Albion Online подтвердила, что чтение и отображение данных из игрового чата допустимо при условии, что инструмент не встраивается в игровой клиент; AO Liana работает как отдельное приложение, а мини-оверлей — отдельное окно Windows поверх других окон, которое не читает память игры, не внедряется в клиент и не рисует внутри игры; зона портала для оверлея распознаётся с экрана через встроенный OCR Windows.

---

## License & Attribution

All game assets, item names, and icons belong to their respective owners (Sandbox Interactive). Third-party data sources retain their respective licenses and attribution notices.
