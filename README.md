# AO Liana

**by hit0ky. & platinum.78**

**English** · [Русский](#russian)

A Windows desktop companion for **Albion Online**.

**[⬇ Download AO Liana 2.5.2 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v2.5.2/AO-Liana-2.5.2-Windows-x64.zip)** · [All releases](https://github.com/hit0ky/AO-Liana/releases/latest)

## Features

- **Roads of Avalon** — portal search and chests; the last checked portal stays on top, earlier portals are kept in **Search history**.
- **Player Statistics** — fame, kills and deaths, builds, victim inventory, PvP finances, weapon winrate and player comparison.
- **Crafting Calculator** — item search, tiers, enchantments, resource return, focus accounting, profitable locations, best parameters, Black Market prices and saved crafts.
- **Loot Splitter** — split silver between participants with guild tax, bonuses and saved splits.
- **Loot Logger & DPS Meter** — loot log, passive capture and a damage meter with weapon colors, top and personal stats tabs (Npcap only; the app downloads and launches the official installer automatically with UAC).
- **Trade History** — completed trades with partner, items and silver in both directions; favorites are kept separately.
- **Overlay** — always-on-top portal and stat card with OCR zone detection, buff timers, plus a separate picked-up items overlay; disabled on every launch, settings are kept.
- **Settings** — interface language (Русский, English, Deutsch, Español), server region, dark or light theme, window resolution, autostart with Albion Online and tray; the Npcap panel checks capture support and installs Npcap automatically.
- **In-app updates** — checks GitHub Releases on startup and in Settings; when a new version is available, Liana reminds you on launch and offers to download it, then downloads, verifies and installs it right inside AO Liana with a restart.
- **Liana mascot** — greets you on launch, reminds you about Npcap and updates, and reacts to kills, deaths, battle balance and crafting calculations.
- **Uninstall** — removes program files, autostart and all app data including history, settings and cache (`%LOCALAPPDATA%\AvalonAtlas`) from desktop Settings.

## Safety

No game memory reading, client injection or modification, game file changes or gameplay automation. Traffic capture is passive (local Albion UDP traffic only). Credentials are never collected or stored.

## Installation

1. Download [`AO-Liana-2.5.2-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v2.5.2/AO-Liana-2.5.2-Windows-x64.zip) from [**Releases**](https://github.com/hit0ky/AO-Liana/releases/latest).
2. Extract the archive and run **`AO Liana.exe`**.
3. For capture features, AO Liana downloads and launches the official **Npcap** installer automatically from the app: confirm the UAC prompt, follow the installer steps (WinPcap API-compatible mode is selected automatically) and capture will start on its own. You can also install Npcap manually from [npcap.com](https://npcap.com/) ("Install Npcap in WinPcap API-compatible Mode").
4. Unsigned build: if Windows SmartScreen warns, choose **More info → Run anyway**.

### Checksums (SHA-256)

For the **v2.5.2** release archives:

| File | Size | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-2.5.2-Windows-x64.zip` | 37,594,905 bytes | `BF2920AE45519301F0A803A4B4F3760EE9AA5C52489C4AAC95705CABA1BE36BC` |
| `AO-Liana-2.5.2-Source.zip` | 3,005,526 bytes | `9289626BD2EA4A97E791913280FF80B105A058569A172D522007A6851CCB1597` |

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-2.5.2-Windows-x64.zip
```

Data sources: KillBoard#1, Albion Online Public API, Albion Online Data Project, Albion Online Render, Avalon Mapper, ao-bin-dumps. Game assets belong to Sandbox Interactive. AO Liana is an independent fan-made project, not affiliated with Sandbox Interactive.

---

<a id="russian"></a>

# AO Liana — Русский

**by hit0ky. & platinum.78**

[English version above](#ao-liana)

Настольный помощник для **Albion Online** на Windows.

**[⬇ Скачать AO Liana 2.5.2 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v2.5.2/AO-Liana-2.5.2-Windows-x64.zip)** · [Все релизы](https://github.com/hit0ky/AO-Liana/releases/latest)

## Возможности

- **Дороги Авалона** — поиск порталов и сундуки; последний проверенный портал остаётся главным, предыдущие складываются в **Историю поиска**.
- **Статистика игроков** — слава, убийства и смерти, билды, инвентарь жертвы, финансы PvP, винрейт оружия и сравнение игроков.
- **Калькулятор крафта** — поиск предметов, тиры, зачарования, возврат ресурсов, учёт фокуса, выгодные места, лучшие параметры, цены Чёрного рынка и сохранённые расчёты.
- **Лут-сплитер** — деление серебра между участниками с казной, бонусами и сохранёнными расчётами.
- **Лут-логер и DPS-метр** — добыча, пассивный захват и метр урона с цветами оружия, вкладками топа и личной статистики (только Npcap; приложение автоматически скачивает и запускает официальный установщик с запросом UAC).
- **История трейдов** — завершённые сделки с партнёром, предметами и серебром в обе стороны; избранное хранится отдельно.
- **Оверлей** — карточка портала и статистики поверх окон с OCR-распознаванием зоны, таймеры баффов и отдельный оверлей подбираемых предметов; при каждом запуске выключен, настройки сохраняются.
- **Настройки** — язык интерфейса (Русский, English, Deutsch, Español), регион сервера, тёмная или светлая тема, разрешение окна, автозапуск с Albion Online и трей; раздел Npcap проверяет поддержку захвата и автоматически устанавливает Npcap.
- **Обновления** — проверка релизов GitHub при запуске и в настройках; если новая версия доступна, Лиана напоминает о ней при запуске и предлагает скачать, после чего версия скачивается, проверяется и устанавливается прямо в AO Liana с перезапуском.
- **Маскот Лиана** — встречает при запуске, напоминает об Npcap и обновлениях и реагирует на убийства, смерти, баланс боёв и расчёт крафта.
- **Удаление** — удаляет файлы программы, автозапуск и все данные приложения, включая историю, настройки и кэш (`%LOCALAPPDATA%\AvalonAtlas`), из настольных настроек.

## Безопасность

Нет чтения памяти игры, внедрения или изменения клиента, изменения игровых файлов и автоматизации действий. Захват трафика пассивен (только локальный UDP-трафик Albion). Учётные данные не собираются и не сохраняются.

## Установка

1. Скачайте [`AO-Liana-2.5.2-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v2.5.2/AO-Liana-2.5.2-Windows-x64.zip) со страницы [**Релизы**](https://github.com/hit0ky/AO-Liana/releases/latest).
2. Распакуйте архив и запустите **`AO Liana.exe`**.
3. Для функций с захватом AO Liana автоматически скачивает и запускает официальный установщик **Npcap** прямо из приложения: подтвердите запрос UAC, следуйте шагам установщика (режим WinPcap API-compatible включается автоматически), после чего захват запустится сам. Также можно установить Npcap вручную с [npcap.com](https://npcap.com/) («Install Npcap in WinPcap API-compatible Mode»).
4. Сборка не подписана: если Windows SmartScreen предупреждает, нажмите **«Подробнее» → «Выполнить в любом случае»**.

### Контрольные суммы (SHA-256)

Для архивов релиза **v2.5.2**:

| Файл | Размер | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-2.5.2-Windows-x64.zip` | 37 594 905 байт | `BF2920AE45519301F0A803A4B4F3760EE9AA5C52489C4AAC95705CABA1BE36BC` |
| `AO-Liana-2.5.2-Source.zip` | 3 005 526 байт | `9289626BD2EA4A97E791913280FF80B105A058569A172D522007A6851CCB1597` |

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-2.5.2-Windows-x64.zip
```

Источники данных: KillBoard#1, Albion Online Public API, Albion Online Data Project, Albion Online Render, Avalon Mapper, ao-bin-dumps. Игровые материалы принадлежат Sandbox Interactive. AO Liana — независимый фанатский проект, не связанный с Sandbox Interactive.
