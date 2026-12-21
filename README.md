# AO Liana

**by hit0ky**

Настольный помощник для игроков **Albion Online** на Windows. Объединяет карту Дорог Авалона, статистику игроков, калькулятор крафта, лут-сплитер, лут-логер и DPS-метр в одном тёмном интерфейсе — без десятка открытых вкладок в браузере.

**[⬇ Скачать AO Liana 1.4.0 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v1.4.0/AO-Liana-1.4.0-Windows-x64.zip)** · [Все релизы](https://github.com/hit0ky/AO-Liana/releases/latest)

[English version below](#english)

---

## Возможности

- **Карта Дорог Авалона** — поиск зон, отображение сундуков с цветовой подсветкой (золотые, синие, зелёные), ручное добавление и редактирование связей порталов, таймеры закрытия, поиск маршрута, локальное сохранение и импорт/экспорт в JSON.
- **Статистика игроков** — поиск по никнейму и региону, профиль и слава, история убийств и смертей из публичных API, сводка по оружию и винрейту, сравнение двух игроков рядом.
- **Калькулятор крафта** — поиск на русском и английском, иконки предметов, раздельный выбор тира и зачарования (например, `T6` и `.2`), автоматический расчёт возврата ресурсов (город, фокус, дневной бонус, убежище и качество зоны), учёт города закупки материалов, средневзвешенная цена продажи по качеству (без шедевров), подсветка самого выгодного места производства, налоги (премиум, мгновенная продажа / ордер) и локальное сохранение расчётов.
- **Лут-сплитер** — ручной расчёт дележа серебра с учётом казны и повышенного бонуса для выбранных участников, точное округление, копирование результата и сохранение расчётов.
- **Лут-логер и DPS-метр** — пассивный локальный захват UDP-трафика Albion Online (Npcap, протокол Photon) без оверлея: журнал добычи предметов и ресурсов (серебро и слава не учитываются), урон, лечение и полученный урон по участникам боя, ники и гильдии игроков, состав группы, определение своего персонажа (бейдж «Вы», кнопка «Это я»), текущий бой, экспорт добычи в CSV и счётчик статистики игрока за сессию захвата (слава PvE, свободка, могущество и благосклонность) с иконками у всех показателей.
- **Интерфейс** — тёмная тема с фиолетовыми акцентами, русский и английский языки.
- **Контакты** — раздел Discord в боковой панели: ник `hit0ky.` копируется в буфер обмена одним нажатием.

## Чего в программе нет

- Нет оверлея поверх игры.
- Нет чтения памяти игры, внедрения в клиент или изменения игровых файлов.
- Нет автоматизации игровых действий.
- Захват трафика пассивен: считывается только локальный UDP-трафик клиента Albion для лут-логера и DPS-метра; учётные данные не собираются и не сохраняются.
- Программа не определяет состояние порталов внутри игры автоматически — связи на карте Авалона вводятся вручную.

## Установка и запуск (Windows)

1. Download [`AO-Liana-1.4.0-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v1.4.0/AO-Liana-1.4.0-Windows-x64.zip) from the [**Releases**](https://github.com/hit0ky/AO-Liana/releases/latest) page.
2. Распакуйте архив в удобную папку.
3. Запустите **`AO Liana.exe`** — программа открывается в оконном режиме (окно можно развернуть вручную).
4. Для лут-логера и DPS-метра установите **Npcap** с [npcap.com](https://npcap.com/) (при установке отметьте «Install Npcap in WinPcap API-compatible Mode») и перезапустите AO Liana.

> **Совет для DPS-метра:** запускайте захват **до входа в игровой мир** Albion Online. Тогда AO Liana сразу получит ники и состав группы. Если включить захват уже после входа в игру, ники персонажей, которые уже находились рядом, появятся после смены локации или перезахода в игру (ранее распознанные ники сохраняются локально). Свой персонаж отмечается в метре автоматически (бейдж «Вы»); если строка не отмечена, нажмите «Это я» — привязка сохранится локально.

> **Примечание о Windows SmartScreen:** поскольку сборка не подписана платным сертификатом, Windows может показать предупреждение при первом запуске. Если вы скачали архив из официального репозитория, нажмите **«Подробнее» → «Выполнить в любом случае»**. Перед запуском также можно сверить контрольную сумму SHA-256 со страницы релиза.

### Контрольные суммы (SHA-256)

Для архивов релиза **v1.4.0**:

| Файл | Размер | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-1.4.0-Windows-x64.zip` | 36 291 919 байт | `B0B0B5BCA8CD606878FDD4A146EC44B3FD1A6EB6E612B91CBE4DD383785C6826` |
| `AO-Liana-1.4.0-Source.zip` | 1 649 421 байт | `35C6CFB459F222D948AD3762A08D2E8C04B2D30CB635FBCB51D0D964DDC51A1C` |

Проверка в PowerShell:

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-1.4.0-Windows-x64.zip
```

## Источники данных и ограничения

- **Albion Online Public API** — статистика игроков и события. История событий может быть неполной, а выбранные способности могут отсутствовать в данных.
- **Albion Online Data Project** — рыночные цены (данные могут быть устаревшими или отсутствовать; любую цену можно изменить вручную).
- **Albion Online Render** — изображения предметов.
- **Ava Mapper**, **Albion Online Calculator**, **ao-bin-dumps** — данные зон, рецептов и локализованных названий.

Программа обновляет доступные данные при запуске и каждые 10 минут. При отсутствии сети используются последние сохранённые локальные данные.

## Статус и отказ от ответственности

**AO Liana** — независимый некоммерческий фанатский проект и официально не связан с Sandbox Interactive. Поддержка Albion Online подтвердила, что чтение и отображение данных из игрового чата допустимо при условии, что инструмент не является оверлеем; AO Liana работает как отдельное окно и не рисует поверх игры.

---

<a id="english"></a>

## AO Liana (English)

**by hit0ky**

A standalone Windows desktop companion for **Albion Online**. Combines a manual Roads of Avalon portal map, player statistics, a crafting profitability calculator, a loot split calculator, a loot logger and a DPS meter in a single dark-themed interface.

**[⬇ Download AO Liana 1.4.0 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v1.4.0/AO-Liana-1.4.0-Windows-x64.zip)** · [All releases](https://github.com/hit0ky/AO-Liana/releases/latest)

### Features

- **Roads of Avalon Map** — zone search, color-coded chests (gold, blue, green), manual portal link editing, closing timers, route finding between active links, local save, and JSON import/export.
- **Player Statistics** — player search by nickname and region, fame overview, kills/deaths from public APIs, weapon winrate summary with detail view, and side-by-side comparison of two players.
- **Crafting Calculator** — RU/EN search regardless of UI language, item icons, separate tier and enchantment selectors, automatic resource return rate (city, focus, daily bonus, hideout power and zone quality), separate material buying city lookup, expected average sale price by quality (excluding masterpiece), highlight for the most profitable crafting location, taxes/fees, and local saved crafts.
- **Loot Splitter** — manual silver distribution with guild tax and bonus weight for selected participants, exact integer rounding, one-click copy, and saved splits.
- **Loot Logger & DPS Meter** — passive local capture of Albion Online UDP traffic via Npcap (Photon protocol), with no overlay: item and resource loot log (silver and fame are not counted), damage, healing and damage taken per participant, nicknames and guilds, party roster, automatic detection of your own character (the "Вы" badge and the "Это я" button), current fight, CSV export, and a live player stats counter for the capture session (PvE fame, fame credits, Might and Favor) with icons on every metric.
- **UI** — dark theme with purple accents, Russian and English localization.
- **Contact** — a Discord section in the sidebar: click to copy the `hit0ky.` username to the clipboard.

### What AO Liana Does NOT Do

- No game overlay.
- No game memory reading, client injection/modification, or game file changes.
- No gameplay automation.
- Traffic capture is passive: only local UDP traffic of the Albion client is read for the loot logger and DPS meter; credentials are never collected or stored.
- Portal links are maintained manually by the player.

### Installation & Launch (Windows)

1. Download [`AO-Liana-1.4.0-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v1.4.0/AO-Liana-1.4.0-Windows-x64.zip) from the [**Releases**](https://github.com/hit0ky/AO-Liana/releases/latest) page.
2. Extract the archive to a folder of your choice.
3. Run **`AO Liana.exe`** — the app opens in a windowed mode (you can maximize it manually).
4. For the loot logger and DPS meter, install **Npcap** from [npcap.com](https://npcap.com/) (enable "Install Npcap in WinPcap API-compatible Mode" during setup) and restart AO Liana.

> **DPS meter tip:** start capture **before entering the Albion Online game world** so AO Liana receives nicknames and the party roster right away. If capture is started after logging in, nicknames of characters already nearby appear after changing location or logging back in (previously recognized nicknames are cached locally). Your own character is marked in the meter automatically (the "Вы" / "You" badge); if its row is not marked, click "Это я" ("This is me") — the binding is saved locally.

> **Windows SmartScreen note:** because the build is unsigned, Windows may display a warning on first launch. If downloaded from this repository, click **More info → Run anyway** (you can verify the file using the SHA-256 checksum on the release page).

### Checksums (SHA-256)

For the **v1.4.0** release archives:

| File | Size | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-1.4.0-Windows-x64.zip` | 36,291,919 bytes | `B0B0B5BCA8CD606878FDD4A146EC44B3FD1A6EB6E612B91CBE4DD383785C6826` |
| `AO-Liana-1.4.0-Source.zip` | 1,649,421 bytes | `35C6CFB459F222D948AD3762A08D2E8C04B2D30CB635FBCB51D0D964DDC51A1C` |

Verify in PowerShell:

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-1.4.0-Windows-x64.zip
```

### Data Sources & Disclaimers

- **Albion Online Public API** (player statistics and events; event history may be incomplete).
- **Albion Online Data Project** (market prices; may be outdated or missing, manual override supported).
- **Albion Online Render** (item icons).
- **Ava Mapper**, **Albion Online Calculator**, **ao-bin-dumps** (zone data, recipes, localized names).

**AO Liana** is an independent non-commercial fan-made project and is not officially affiliated with Sandbox Interactive. Albion Online Support confirmed that reading and displaying data from the in-game chat is allowed as long as the tool is not an overlay; AO Liana runs as a separate window and does not draw over the game.

## License & Attribution

All game assets, item names, and icons belong to their respective owners (Sandbox Interactive). Third-party data sources retain their respective licenses and attribution notices.