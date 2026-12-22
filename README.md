# AO Liana

**by hit0ky**

**English** · [Русский](#russian)

A standalone Windows desktop companion for **Albion Online**. Combines a manual Roads of Avalon portal map, player statistics, a crafting profitability calculator, a loot split calculator, a loot logger, a DPS meter and a mini-overlay in a single dark-themed interface.

**[⬇ Download AO Liana 2.0.0 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v2.0.0/AO-Liana-2.0.0-Windows-x64.zip)** · [All releases](https://github.com/hit0ky/AO-Liana/releases/latest)

## Features

- **Roads of Avalon Map** — zone search, color-coded chests (gold, blue, green), manual portal link editing, closing timers, route finding between active links, local save, and JSON import/export.
- **Player Statistics** — player search by nickname and region, fame overview, a week of kills/deaths from public APIs (an expanded event card shows killer and victim builds: average IP and items with icons, tier, enchantment and quality), a "PvP finances" block estimating victim value, losses and balance for a day or a week (period switch and date range), weapon winrate summary with detail view, and side-by-side comparison of two players.
- **Crafting Calculator** — RU/EN search regardless of UI language, item icons, separate tier and enchantment selectors, automatic resource return rate (city, focus, daily bonus, hideout power and zone quality), separate material buying city lookup, expected average sale price by quality (excluding masterpiece), highlight for the most profitable crafting location, taxes/fees, and local saved crafts.
- **Loot Splitter** — manual silver distribution with guild tax and bonus weight for selected participants, exact integer rounding, one-click copy, and saved splits.
- **Loot Logger & DPS Meter** — passive local capture of Albion Online UDP traffic via Npcap (Photon protocol), with no game memory reading and no drawing inside the client: item and resource loot log (silver and fame are not counted), damage, healing and damage taken per participant, nicknames and guilds, party roster, automatic detection of your own character (the "Вы" badge and the "Это я" button), current fight, CSV export, and a live player stats counter for the capture session (PvE fame, fame credits, Might and Favor) with icons on every metric.
- **Overlay** — a separate compact semi-transparent always-on-top window: PvE fame, fame credits, Might, Favor and a portal card (zone name, tier, type and counts of large/small gold, blue and green chests). The portal zone is detected automatically: when you hover the cursor over a portal in the game, the tooltip is read from the screen with the built-in Windows OCR and the portal card is updated; when you move the cursor away, the card keeps showing the last found portal and does not reset to your current-location zone (the small HUD zone label near the minimap is ignored); if the recognized zone is not in the Roads of Avalon zone list, the overlay also keeps showing the last found zone. On first enable you choose what to show; later you can change blocks in the Overlay section, where there is also a "Stealth" toggle — when enabled, the mini-window becomes very transparent and nearly invisible on screen. The overlay can be scaled from 50% to 200% in 5% steps — with the "−" / "+" buttons in the "Overlay scale" row of the Overlay section or right in the overlay's move bar while editing; the chosen size applies to both width and height and is remembered. The mini-window is dragged smoothly with the mouse anywhere on the screen: to avoid touching it accidentally during gameplay, moving is enabled with the "Move overlay" button in the Overlay section or with the dot in the overlay's top-right corner (next to the collapse arrow) and finished with the "Done" button, a second click on the dot or by turning the mode off in the settings; in normal mode mouse clicks pass through the mini-window into the game. If the mini-window gets in the way, collapse it into a single narrow strip with the arrow button in the overlay's top-right corner (or the "Collapse to strip" button in the Overlay section) — the strip keeps the title, capture indicator, the move dot and an expand button; hovering the dot and the arrow temporarily makes them clickable. Its position, scale and collapsed state are remembered.
- **UI** — dark theme with purple accents, Russian and English localization. Live session counters for PvE fame, fame credits, Might and Favor are always shown in the app's top bar between the section name and the data check status (on narrow windows they shrink and wrap onto a second row without hiding text).
- **Contact** — a Discord section in the sidebar: clicking the card opens the `hit0ky.` Discord profile in the browser, and a small button below copies the `hit0ky.` nickname to the clipboard.

## What AO Liana Does NOT Do

- No game memory reading, client injection/modification, or game file changes — the mini-overlay is a separate Windows window on top of other windows, not drawing inside the game. For the portal card only the visible on-screen tooltip text is read with the built-in Windows OCR.
- No gameplay automation.
- Traffic capture is passive: only local UDP traffic of the Albion client is read for the loot logger and DPS meter; credentials are never collected or stored.
- Portal state is not read from the game: portal links on the Avalon map are edited manually, and the portal zone in the overlay card comes from the tooltip recognized on screen while hovering over a portal.

## Installation & Launch (Windows)

1. Download [`AO-Liana-2.0.0-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v2.0.0/AO-Liana-2.0.0-Windows-x64.zip) from the [**Releases**](https://github.com/hit0ky/AO-Liana/releases/latest) page.
2. Extract the archive to a folder of your choice.
3. Run **`AO Liana.exe`** — the app opens in a windowed mode (you can maximize it manually).
4. For the loot logger and DPS meter, install **Npcap** from [npcap.com](https://npcap.com/) (enable "Install Npcap in WinPcap API-compatible Mode" during setup) and restart AO Liana.

> **DPS meter tip:** start capture **before entering the Albion Online game world** so AO Liana receives nicknames and the party roster right away. If capture is started after logging in, nicknames of characters already nearby appear after changing location or logging back in (previously recognized nicknames are cached locally). Your own character is marked in the meter automatically (the "Вы" / "You" badge); if its row is not marked, click "Это я" ("This is me") — the binding is saved locally.

> **Windows SmartScreen note:** because the build is unsigned, Windows may display a warning on first launch. If downloaded from this repository, click **More info → Run anyway** (you can verify the file using the SHA-256 checksum on the release page).

### Checksums (SHA-256)

For the **v2.0.0** release archives:

| File | Size | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-2.0.0-Windows-x64.zip` | 36,327,833 bytes | `C9DB122B361A91C971EF26975911AC0C9FEFA0156239E8E8D285A28FEBFB2BDA` |
| `AO-Liana-2.0.0-Source.zip` | 1,693,463 bytes | `A9969AE8CDCC23B0D9F5E9D2C8E31B5CD23239D4C5E0C192F7A0507EEE721BBD` |

Verify in PowerShell:

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-2.0.0-Windows-x64.zip
```

### Data Sources & Limitations

- **Albion Online Public API** — player statistics and events (event history may be incomplete, and selected abilities may be missing from the data).
- **Albion Online Data Project** — market prices (data may be outdated or missing; any price can be overridden manually).
- **Albion Online Render** — item images.
- **Avalon Mapper (xxWiFixx)**, **Albion Online Data Project**, **Albion Online Calculator**, **ao-bin-dumps** — zone data, recipes and localized names.

The app refreshes available data on startup and every 10 minutes. When there is no network, the last saved local data is used.

### Status & Disclaimer

**AO Liana** is an independent non-commercial fan-made project and is not officially affiliated with Sandbox Interactive. Albion Online Support confirmed that reading and displaying data from the in-game chat is allowed as long as the tool does not embed into the game client; AO Liana runs as a separate application, and its mini-overlay is a separate Windows window on top of other windows that does not read game memory, inject into the client, or draw inside the game; the portal zone for the overlay is recognized from the screen with the built-in Windows OCR.

---

<a id="russian"></a>

# AO Liana — Русский

**by hit0ky**

[English version above](#ao-liana)

Настольный помощник для игроков **Albion Online** на Windows. Объединяет карту Дорог Авалона, статистику игроков, калькулятор крафта, лут-сплитер, лут-логер, DPS-метр и мини-оверлей в одном тёмном интерфейсе — без десятка открытых вкладок в браузере.

**[⬇ Скачать AO Liana 2.0.0 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v2.0.0/AO-Liana-2.0.0-Windows-x64.zip)** · [Все релизы](https://github.com/hit0ky/AO-Liana/releases/latest)

## Возможности

- **Карта Дорог Авалона** — поиск зон, отображение сундуков с цветовой подсветкой (золотые, синие, зелёные), ручное добавление и редактирование связей порталов, таймеры закрытия, поиск маршрута, локальное сохранение и импорт/экспорт в JSON.
- **Статистика игроков** — поиск по никнейму и региону, профиль и слава, история убийств и смертей только за последнюю неделю из публичных API (в раскрытой карточке события — билды убийцы и убитого: средний IP, предметы с иконками, тиром, зачарованием и качеством), блок «Финансы PvP» с оценкой стоимости жертв, потерь и баланса за день или неделю (переключатель периода и диапазон дат), сводка по оружию и винрейту, сравнение двух игроков рядом.
- **Калькулятор крафта** — поиск на русском и английском, иконки предметов, раздельный выбор тира и зачарования (например, `T6` и `.2`), автоматический расчёт возврата ресурсов (город, фокус, дневной бонус, убежище и качество зоны), учёт города закупки материалов, средневзвешенная цена продажи по качеству (без шедевров), подсветка самого выгодного места производства, налоги (премиум, мгновенная продажа / ордер) и локальное сохранение расчётов.
- **Лут-сплитер** — ручной расчёт дележа серебра с учётом казны и повышенного бонуса для выбранных участников, точное округление, копирование результата и сохранение расчётов.
- **Лут-логер и DPS-метр** — пассивный локальный захват UDP-трафика Albion Online (Npcap, протокол Photon) без чтения памяти игры и без рисования внутри клиента: журнал добычи предметов и ресурсов (серебро и слава не учитываются), урон, лечение и полученный урон по участникам боя, ники и гильдии игроков, состав группы, определение своего персонажа (бейдж «Вы», кнопка «Это я»), текущий бой, экспорт добычи в CSV и счётчик статистики игрока за сессию захвата (слава PvE, свободка, могущество и благосклонность) с иконками у всех показателей.
- **Оверлей** — отдельное компактное полупрозрачное окно поверх других окон: слава PvE, свободка, могущество, благосклонность и карточка портала (название зоны, тир, тип и количество больших/малых золотых, синих и зелёных сундуков). Зона портала определяется сама: при наведении курсора на портал в игре программа распознаёт подсказку с экрана через встроенный OCR Windows и обновляет карточку; когда курсор уходит с портала, карточка продолжает показывать последний найденный портал и не сбрасывается на зону, где вы находитесь (мелкая подпись зоны у миникарты игнорируется); если распознанной зоны нет в списке зон Дорог Авалона, оверлей тоже продолжает показывать последнюю найденную зону. При первом включении вы выбираете, что показывать; позже блоки можно изменить в разделе «Оверлей», там же есть переключатель «Скрытие» — при включении окошко становится очень прозрачным и почти не видно на экране. Оверлей можно масштабировать от 50% до 200% с шагом 5% — кнопками «−» / «+» в строке «Масштаб оверлея» раздела «Оверлей» или прямо в панели перемещения оверлея во время редактирования; выбранный размер увеличивает или уменьшает и ширину, и высоту и запоминается. Окошко плавно перетаскивается мышью в любое место экрана: чтобы случайно не задеть его во время игры, перемещение включается кнопкой «Переместить оверлей» в разделе «Оверлей» или точкой в правом верхнем углу самого оверлея (рядом со стрелкой сворачивания) и завершается кнопкой «Готово», повторным нажатием на точку или выключением режима в настройках; в обычном режиме клики мыши проходят сквозь окошко в игру. Если окошко мешает, его можно свернуть в одну узкую полоску кнопкой-стрелкой в правом верхнем углу оверлея (или кнопкой «Свернуть в полоску» в разделе «Оверлей») — в полоске остаются название, индикатор захвата, точка перемещения и кнопка разворачивания; курсор над точкой и стрелкой временно делает их кликабельными. Позиция, масштаб и свёрнутое состояние запоминаются.
- **Интерфейс** — тёмная тема с фиолетовыми акцентами, русский и английский языки. Живые счётчики славы PvE, свободки, могущества и благосклонности за текущую сессию захвата всегда видны в верхней панели приложения между названием раздела и статусом проверки данных (на узких окнах они сжимаются и переносятся на вторую строку, не скрывая текст).
- **Контакты** — раздел Discord в боковой панели: нажатие на карточку открывает профиль `hit0ky.` в Discord в браузере, а маленькая кнопка под ней копирует ник `hit0ky.` в буфер обмена.

## Чего в программе нет

- Нет чтения памяти игры, внедрения в клиент или изменения игровых файлов — мини-оверлей это отдельное окно Windows поверх других окон, а не рисунок внутри игры. Для карточки портала распознаётся только видимый на экране текст подсказки через встроенный OCR Windows.
- Нет автоматизации игровых действий.
- Захват трафика пассивен: считывается только локальный UDP-трафик клиента Albion для лут-логера и DPS-метра; учётные данные не собираются и не сохраняются.
- Программа не определяет состояние порталов внутри игры автоматически — связи на карте Авалона выбираются вручную, а зона в карточке портала оверлея берётся из подсказки, распознанной с экрана при наведении курсора на портал.

## Установка и запуск (Windows)

1. Скачайте [`AO-Liana-2.0.0-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v2.0.0/AO-Liana-2.0.0-Windows-x64.zip) со страницы [**Релизы**](https://github.com/hit0ky/AO-Liana/releases/latest).
2. Распакуйте архив в удобную папку.
3. Запустите **`AO Liana.exe`** — программа открывается в оконном режиме (окно можно развернуть вручную).
4. Для лут-логера и DPS-метра установите **Npcap** с [npcap.com](https://npcap.com/) (при установке отметьте «Install Npcap in WinPcap API-compatible Mode») и перезапустите AO Liana.

> **Совет для DPS-метра:** запускайте захват **до входа в игровой мир** Albion Online. Тогда AO Liana сразу получит ники и состав группы. Если включить захват уже после входа в игру, ники персонажей, которые уже находились рядом, появятся после смены локации или перезахода в игру (ранее распознанные ники сохраняются локально). Свой персонаж отмечается в метре автоматически (бейдж «Вы»); если строка не отмечена, нажмите «Это я» — привязка сохранится локально.

> **Примечание о Windows SmartScreen:** поскольку сборка не подписана платным сертификатом, Windows может показать предупреждение при первом запуске. Если вы скачали архив из официального репозитория, нажмите **«Подробнее» → «Выполнить в любом случае»**. Перед запуском также можно сверить контрольную сумму SHA-256 со страницы релиза.

### Контрольные суммы (SHA-256)

Для архивов релиза **v2.0.0**:

| Файл | Размер | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-2.0.0-Windows-x64.zip` | 36 327 833 байт | `C9DB122B361A91C971EF26975911AC0C9FEFA0156239E8E8D285A28FEBFB2BDA` |
| `AO-Liana-2.0.0-Source.zip` | 1 693 463 байт | `A9969AE8CDCC23B0D9F5E9D2C8E31B5CD23239D4C5E0C192F7A0507EEE721BBD` |

Проверка в PowerShell:

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-2.0.0-Windows-x64.zip
```

## Источники данных и ограничения

- **Albion Online Public API** — статистика игроков и события (история событий может быть неполной, а выбранные способности могут отсутствовать в данных).
- **Albion Online Data Project** — рыночные цены (данные могут быть устаревшими или отсутствовать; любую цену можно изменить вручную).
- **Albion Online Render** — изображения предметов.
- **Avalon Mapper (xxWiFixx)**, **Albion Online Data Project**, **Albion Online Calculator**, **ao-bin-dumps** — данные зон, рецептов и локализованных названий.

Программа обновляет доступные данные при запуске и каждые 10 минут. При отсутствии сети используются последние сохранённые локальные данные.

## Статус и отказ от ответственности

**AO Liana** — независимый некоммерческий фанатский проект и официально не связан с Sandbox Interactive. Поддержка Albion Online подтвердила, что чтение и отображение данных из игрового чата допустимо при условии, что инструмент не встраивается в игровой клиент; AO Liana работает как отдельное приложение, а мини-оверлей — отдельное окно Windows поверх других окон, которое не читает память игры, не внедряется в клиент и не рисует внутри игры; зона портала для оверлея распознаётся с экрана через встроенный OCR Windows.

---

## License & Attribution

All game assets, item names, and icons belong to their respective owners (Sandbox Interactive). Third-party data sources retain their respective licenses and attribution notices.
