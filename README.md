# AO Liana

**by hit0ky & platinum.78**

**English** · [Русский](#russian)

A standalone Windows desktop companion for **Albion Online**: Roads of Avalon map, player statistics, crafting calculator, loot splitter, loot logger, DPS meter, trade history and overlays in one dark-themed app.

**[⬇ Download AO Liana 2.4.0 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v2.4.0/AO-Liana-2.4.0-Windows-x64.zip)** · [All releases](https://github.com/hit0ky/AO-Liana/releases/latest)

## Features

- **Roads of Avalon Map** — search zones, mark gold, blue and green chests, edit portal links, track closing timers, find routes, and import/export data.
- **Player Statistics** — player search and fame, weekly kills/deaths with killer and victim builds and victim inventory, PvP finances for a day or week, weapon winrate and player comparison.
- **Crafting Calculator** — RU/EN item search, tier and enchantment selection, resource return calculation, profitable crafting locations, taxes and saved crafts.
- **Loot Splitter** — split silver between participants with guild tax and bonus weights, copy the result and save splits.
- **Loot Logger & DPS Meter** — passive capture of Albion Online UDP traffic via Npcap: loot log, damage, healing and damage taken, party roster, own character detection, CSV export and session stats.
- **Trade History** — passive capture of completed trades: partner, items and silver in both directions, local history with favorites.
- **Overlay** — a separate click-through always-on-top window with PvE fame, fame credits, Might, Favor, optional buff timers and a portal card with automatic OCR zone detection. Supports stealth mode, opacity, free resizing, collapsing into a strip and remembered state. A second overlay shows picked-up items with its own row count, size, opacity and position settings.
- **Interface** — dark theme, Russian and English localization, and live session counters in the top bar.
- **Discord** — open the `hit0ky.` profile or copy the nickname.

## What AO Liana Does NOT Do

- No game memory reading, client injection or modification, game file changes or gameplay automation. The overlays are separate Windows windows; the portal zone is recognized from the visible tooltip via Windows OCR.
- Traffic capture is passive: only local UDP traffic of the Albion client is read for the loot logger, DPS meter, overlay stats, buff timers and trade history; credentials are never collected or stored.
- Portal links on the Avalon map are edited manually.

## Installation & Launch (Windows)

1. Download [`AO-Liana-2.4.0-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v2.4.0/AO-Liana-2.4.0-Windows-x64.zip) from the [**Releases**](https://github.com/hit0ky/AO-Liana/releases/latest) page.
2. Extract the archive to a folder of your choice.
3. Run **`AO Liana.exe`** — the app opens in windowed mode.
4. For capture-based features, install **Npcap** from [npcap.com](https://npcap.com/) (enable "Install Npcap in WinPcap API-compatible Mode" during setup) and restart AO Liana.

> **DPS meter tip:** start capture before entering the game world so nicknames and the party roster are available right away. Your character is marked automatically; if not, click "This is me".

> **Windows SmartScreen note:** because the build is unsigned, Windows may display a warning on first launch. If downloaded from this repository, click **More info → Run anyway** (you can verify the file using the SHA-256 checksum below).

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

- **KillBoard#1** — detailed kill information and victim inventory.
- **Albion Online Public API** — player statistics and event history.
- **Albion Online Data Project** — market prices.
- **Albion Online Render** — item images and spell icons.
- **Avalon Mapper (xxWiFixx)**, **Albion Online Data Project**, **Albion Online Calculator**, **ao-bin-dumps** — zone data, recipes, localized names and spell metadata.

Data is refreshed on startup and every 10 minutes; without network the last saved local data is used.

### Status & Disclaimer

**AO Liana** is an independent non-commercial fan-made project and is not affiliated with Sandbox Interactive. Albion Online Support confirmed that reading and displaying data from the in-game chat is allowed as long as the tool is not embedded into the game client; AO Liana is a separate application, and its overlays are separate Windows windows that do not read game memory, inject into the client or draw inside the game.

---

<a id="russian"></a>

# AO Liana — Русский

**by hit0ky & platinum.78**

[English version above](#ao-liana)

Настольный помощник для игроков **Albion Online** на Windows: карта Дорог Авалона, статистика игроков, калькулятор крафта, лут-сплитер, лут-логер, DPS-метр, история трейдов и оверлеи в одном тёмном приложении.

**[⬇ Скачать AO Liana 2.4.0 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v2.4.0/AO-Liana-2.4.0-Windows-x64.zip)** · [Все релизы](https://github.com/hit0ky/AO-Liana/releases/latest)

## Возможности

- **Карта Дорог Авалона** — поиск зон, отметки золотых, синих и зелёных сундуков, ручные связи порталов, таймеры закрытия, поиск маршрута и импорт/экспорт данных.
- **Статистика игроков** — поиск игроков и слава, убийства и смерти за неделю с билдами убийцы и жертвы и инвентарём жертвы, финансы PvP за день или неделю, винрейт оружия и сравнение игроков.
- **Калькулятор крафта** — поиск предметов на русском и английском, выбор тира и зачарования, возврат ресурсов, выгодные места крафта, налоги и сохранённые расчёты.
- **Лут-сплитер** — деление серебра между участниками с учётом казны и бонусов, копирование результата и сохранение расчётов.
- **Лут-логер и DPS-метр** — пассивный захват UDP-трафика Albion Online через Npcap: добыча, урон, лечение и полученный урон, состав группы, определение своего персонажа, экспорт в CSV и статистика за сессию.
- **История трейдов** — пассивный захват завершённых сделок: партнёр, предметы и серебро в обе стороны, локальная история с избранным.
- **Оверлей** — отдельное окно поверх других окон с прозрачностью для кликов: слава PvE, свободка, могущество, благосклонность, таймеры баффов и карточка портала с автоматическим распознаванием зоны через OCR. Есть режим «Скрытие», прозрачность, изменение размера, сворачивание в полоску и запоминание состояния. Второй оверлей показывает подбираемые предметы и имеет собственные настройки строк, размера, прозрачности и положения.
- **Интерфейс** — тёмная тема, русский и английский языки и живые счётчики сессии в верхней панели.
- **Discord** — открыть профиль `hit0ky.` или скопировать ник.

## Чего в программе нет

- Нет чтения памяти игры, внедрения или изменения клиента, изменения игровых файлов и автоматизации действий. Оверлеи — отдельные окна Windows; зона портала распознаётся с видимой подсказки через OCR Windows.
- Захват трафика пассивен: считывается только локальный UDP-трафик клиента Albion для лут-логера, DPS-метра, статистики оверлея, таймеров баффов и истории трейдов; учётные данные не собираются и не сохраняются.
- Связи порталов на карте Авалона добавляются вручную.

## Установка и запуск (Windows)

1. Скачайте [`AO-Liana-2.4.0-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v2.4.0/AO-Liana-2.4.0-Windows-x64.zip) со страницы [**Релизы**](https://github.com/hit0ky/AO-Liana/releases/latest).
2. Распакуйте архив в удобную папку.
3. Запустите **`AO Liana.exe`** — программа откроется в оконном режиме.
4. Для функций с захватом установите **Npcap** с [npcap.com](https://npcap.com/) (отметьте «Install Npcap in WinPcap API-compatible Mode» при установке) и перезапустите AO Liana.

> **Совет для DPS-метра:** запускайте захват до входа в игровой мир, чтобы сразу получить ники и состав группы. Свой персонаж отмечается автоматически; если нет — нажмите «Это я».

> **Примечание о Windows SmartScreen:** сборка не подписана, поэтому Windows может показать предупреждение при первом запуске. Если архив скачан из этого репозитория, нажмите **«Подробнее» → «Выполнить в любом случае»** (перед запуском можно сверить SHA-256 ниже).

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

- **KillBoard#1** — подробности убийств и инвентарь жертвы.
- **Albion Online Public API** — статистика игроков и история событий.
- **Albion Online Data Project** — рыночные цены.
- **Albion Online Render** — изображения предметов и иконки способностей.
- **Avalon Mapper (xxWiFixx)**, **Albion Online Data Project**, **Albion Online Calculator**, **ao-bin-dumps** — данные зон, рецептов, локализованных названий и метаданные способностей.

Данные обновляются при запуске и каждые 10 минут; без сети используются последние сохранённые локальные данные.

## Статус и отказ от ответственности

**AO Liana** — независимый некоммерческий фанатский проект, не связанный с Sandbox Interactive. Поддержка Albion Online подтвердила, что чтение и отображение данных из игрового чата допустимо, если инструмент не встраивается в клиент; AO Liana работает как отдельное приложение, а её оверлеи — отдельные окна Windows, которые не читают память игры, не внедряются в клиент и не рисуют внутри игры.

---

## License & Attribution

All game assets, item names, and icons belong to their respective owners (Sandbox Interactive). Third-party data sources retain their respective licenses and attribution notices.
