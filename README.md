# AO Liana

**by hit0ky**

Настольный помощник для игроков **Albion Online** на Windows. Объединяет карту Дорог Авалона, статистику игроков, калькулятор крафта и ручной лут-сплитер в одном тёмном интерфейсе — без десятка открытых вкладок в браузере.

[English version below](#english)

---

## Возможности

- **Карта Дорог Авалона** — поиск зон, отображение сундуков с цветовой подсветкой (золотые, синие, зелёные), ручное добавление и редактирование связей порталов, таймеры закрытия, поиск маршрута, локальное сохранение и импорт/экспорт в JSON.
- **Статистика игроков** — поиск по никнейму и региону, профиль и слава, история убийств и смертей из публичных API, сводка по оружию и винрейту, сравнение двух игроков рядом.
- **Калькулятор крафта** — поиск на русском и английском, иконки предметов, раздельный выбор тира и зачарования (например, `T6` и `.2`), автоматический расчёт возврата ресурсов (город, фокус, дневной бонус, убежище и качество зоны), учёт города закупки материалов, средневзвешенная цена продажи по качеству (без шедевров), подсветка самого выгодного места производства, налоги (премиум, мгновенная продажа / ордер) и локальное сохранение расчётов.
- **Лут-сплитер** — ручной расчёт дележа серебра с учётом казны и повышенного бонуса для выбранных участников, точное округление, копирование результата и сохранение расчётов.
- **Интерфейс** — тёмная тема с фиолетовыми акцентами, русский и английский языки.

## Чего в программе нет

- Нет автоматического лут-логера и DPS-метра.
- Нет чтения памяти, сетевого трафика или чата игры.
- Нет автоматизации игровых действий.
- Программа не определяет состояние порталов внутри игры автоматически — связи на карте Авалона вводятся вручную.

## Установка и запуск (Windows)

1. Перейдите в раздел **Releases** на GitHub и скачайте `AO-Liana-1.2.3-Windows-x64.zip`.
2. Распакуйте архив в удобную папку.
3. Запустите **`AO Liana.exe`**.

> **Примечание о Windows SmartScreen:** поскольку сборка не подписана платным сертификатом, Windows может показать предупреждение при первом запуске. Если вы скачали архив из официального репозитория, нажмите **«Подробнее» → «Выполнить в любом случае»**. Перед запуском также можно сверить контрольную сумму SHA-256 со страницы релиза.

### Контрольные суммы (SHA-256)

Для архивов релиза **v1.2.3**:

| Файл | Размер | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-1.2.3-Windows-x64.zip` | 37 273 257 байт | `FF337CF642C1BD2A175F704B69C645D189E3BA24B795605F95A70F82FBD23846` |
| `AO-Liana-1.2.3-Source.zip` | 1 530 710 байт | `4144CD3C73CA5453B9FAED4898A213C97959F0AF6F4C5A9C509215B060B96FEB` |

Проверка в PowerShell:

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-1.2.3-Windows-x64.zip
```

## Источники данных и ограничения

- **Albion Online Public API** — статистика игроков и события. История событий может быть неполной, а выбранные способности могут отсутствовать в данных.
- **Albion Online Data Project** — рыночные цены (данные могут быть устаревшими или отсутствовать; любую цену можно изменить вручную).
- **Albion Online Render** — изображения предметов.
- **Ava Mapper**, **Albion Online Calculator**, **ao-bin-dumps** — данные зон, рецептов и локализованных названий.

Программа обновляет доступные данные при запуске и каждые 10 минут. При отсутствии сети используются последние сохранённые локальные данные.

## Статус и отказ от ответственности

**AO Liana** — независимый некоммерческий фанатский проект и официально не связан с Sandbox Interactive. Вопрос о соответствии правил использования стороннего ПО находится на рассмотрении у поддержки Albion Online.

---

<a id="english"></a>

## AO Liana (English)

**by hit0ky**

A standalone Windows desktop companion for **Albion Online**. Combines a manual Roads of Avalon portal map, player statistics, a crafting profitability calculator, and a manual loot split calculator in a single dark-themed interface.

### Features

- **Roads of Avalon Map** — zone search, color-coded chests (gold, blue, green), manual portal link editing, closing timers, route finding between active links, local save, and JSON import/export.
- **Player Statistics** — player search by nickname and region, fame overview, kills/deaths from public APIs, weapon winrate summary with detail view, and side-by-side comparison of two players.
- **Crafting Calculator** — RU/EN search regardless of UI language, item icons, separate tier and enchantment selectors, automatic resource return rate (city, focus, daily bonus, hideout power and zone quality), separate material buying city lookup, expected average sale price by quality (excluding masterpiece), highlight for the most profitable crafting location, taxes/fees, and local saved crafts.
- **Loot Splitter** — manual silver distribution with guild tax and bonus weight for selected participants, exact integer rounding, one-click copy, and saved splits.
- **UI** — dark theme with purple accents, Russian and English localization.

### What AO Liana Does NOT Do

- No automatic loot logger or DPS meter.
- No interaction with the game client, memory, network traffic, or chat.
- No gameplay automation.
- Portal links are maintained manually by the player.

### Installation & Launch (Windows)

1. Download `AO-Liana-1.2.3-Windows-x64.zip` from the **Releases** page.
2. Extract the archive to a folder of your choice.
3. Run **`AO Liana.exe`**.

> **Windows SmartScreen note:** because the build is unsigned, Windows may display a warning on first launch. If downloaded from this repository, click **More info → Run anyway** (you can verify the file using the SHA-256 checksum on the release page).

### Checksums (SHA-256)

For the **v1.2.3** release archives:

| File | Size | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-1.2.3-Windows-x64.zip` | 37,273,257 bytes | `FF337CF642C1BD2A175F704B69C645D189E3BA24B795605F95A70F82FBD23846` |
| `AO-Liana-1.2.3-Source.zip` | 1,530,710 bytes | `4144CD3C73CA5453B9FAED4898A213C97959F0AF6F4C5A9C509215B060B96FEB` |

Verify in PowerShell:

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-1.2.3-Windows-x64.zip
```

### Data Sources & Disclaimers

- **Albion Online Public API** (player statistics and events; event history may be incomplete).
- **Albion Online Data Project** (market prices; may be outdated or missing, manual override supported).
- **Albion Online Render** (item icons).
- **Ava Mapper**, **Albion Online Calculator**, **ao-bin-dumps** (zone data, recipes, localized names).

**AO Liana** is an independent fan-made tool and is not officially affiliated with Sandbox Interactive. A policy review request has been submitted to Albion Online Support and is currently pending response.

## License & Attribution

All game assets, item names, and icons belong to their respective owners (Sandbox Interactive). Third-party data sources retain their respective licenses and attribution notices.