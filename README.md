# AO Liana

**by hit0ky. & platinum.78**

**English** · [Русский](#russian)

A Windows desktop companion for **Albion Online**.

**[⬇ Download AO Liana 2.4.7 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v2.4.7/AO-Liana-2.4.7-Windows-x64.zip)** · [All releases](https://github.com/hit0ky/AO-Liana/releases/latest)

## Features

- **Roads of Avalon** — portal search and chests; the last checked portal stays on top, earlier portals are kept in **Search history**.
- **Player Statistics** — fame, kills and deaths, builds, victim inventory, PvP finances, weapon winrate and player comparison.
- **Crafting Calculator** — item search, tiers, enchantments, resource return, profitable locations, best parameters, Black Market prices and saved crafts.
- **Loot Splitter** — split silver between participants with guild tax, bonuses and saved splits.
- **Loot Logger & DPS Meter** — loot log, passive capture and a damage meter with weapon colors, top and personal stats tabs (Npcap recommended; bundled WinDivert fallback prompts UAC).
- **Trade History** — completed trades with partner, items and silver in both directions; favorites are kept separately.
- **Overlay** — always-on-top portal and stat card with OCR zone detection, buff timers, plus a separate picked-up items overlay; disabled on every launch, settings are kept.
- **Settings** — interface language (Русский, English, Deutsch, Español), server region, dark or light theme, window resolution, autostart with Albion Online and tray.
- **In-app updates** — checks GitHub Releases on startup and in Settings; a new version is downloaded, verified and installed right inside AO Liana with a restart.
- **Liana mascot** — greets you on launch and reacts to kills, deaths, battle balance and crafting calculations.
- **Uninstall** — removes program files, autostart and all app data including history, settings and cache (`%LOCALAPPDATA%\AvalonAtlas`) from desktop Settings.

## Safety

No game memory reading, client injection or modification, game file changes or gameplay automation. Traffic capture is passive (local Albion UDP traffic only). Credentials are never collected or stored.

## Installation

1. Download [`AO-Liana-2.4.7-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v2.4.7/AO-Liana-2.4.7-Windows-x64.zip) from [**Releases**](https://github.com/hit0ky/AO-Liana/releases/latest).
2. Extract the archive and run **`AO Liana.exe`**.
3. For capture features, install **Npcap** from [npcap.com](https://npcap.com/) ("Install Npcap in WinPcap API-compatible Mode") and restart AO Liana — recommended. Without Npcap, capture uses the bundled WinDivert driver and asks for administrator permission (UAC) when started.
4. Unsigned build: if Windows SmartScreen warns, choose **More info → Run anyway**.

### Checksums (SHA-256)

For the **v2.4.7** release archives:

| File | Size | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-2.4.7-Windows-x64.zip` | 37,661,204 bytes | `4CA3E99790563AA2FA9E86512CAD154A9EEEC98AF847E6C5C722CD7169E92660` |
| `AO-Liana-2.4.7-Source.zip` | 3,059,969 bytes | `5AA6B0C951F80BB2610509EE842BD8ECC34A2D8646B264229B71B1BA297C8670` |

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-2.4.7-Windows-x64.zip
```

Data sources: KillBoard#1, Albion Online Public API, Albion Online Data Project, Albion Online Render, Avalon Mapper, ao-bin-dumps. Game assets belong to Sandbox Interactive. AO Liana is an independent fan-made project, not affiliated with Sandbox Interactive.

---

<a id="russian"></a>

# AO Liana — Русский

**by hit0ky. & platinum.78**

[English version above](#ao-liana)

Настольный помощник для **Albion Online** на Windows.

**[⬇ Скачать AO Liana 2.4.7 (Windows x64)](https://github.com/hit0ky/AO-Liana/releases/download/v2.4.7/AO-Liana-2.4.7-Windows-x64.zip)** · [Все релизы](https://github.com/hit0ky/AO-Liana/releases/latest)

## Возможности

- **Дороги Авалона** — поиск порталов и сундуки; последний проверенный портал остаётся главным, предыдущие складываются в **Историю поиска**.
- **Статистика игроков** — слава, убийства и смерти, билды, инвентарь жертвы, финансы PvP, винрейт оружия и сравнение игроков.
- **Калькулятор крафта** — поиск предметов, тиры, зачарования, возврат ресурсов, выгодные места, лучшие параметры, цены Чёрного рынка и сохранённые расчёты.
- **Лут-сплитер** — деление серебра между участниками с казной, бонусами и сохранёнными расчётами.
- **Лут-логер и DPS-метр** — добыча, пассивный захват и метр урона с цветами оружия, вкладками топа и личной статистики (рекомендуется Npcap; встроенный резервный WinDivert запрашивает права администратора).
- **История трейдов** — завершённые сделки с партнёром, предметами и серебром в обе стороны; избранное хранится отдельно.
- **Оверлей** — карточка портала и статистики поверх окон с OCR-распознаванием зоны, таймеры баффов и отдельный оверлей подбираемых предметов; при каждом запуске выключен, настройки сохраняются.
- **Настройки** — язык интерфейса (Русский, English, Deutsch, Español), регион сервера, тёмная или светлая тема, разрешение окна, автозапуск с Albion Online и трей.
- **Обновления** — проверка релизов GitHub при запуске и в настройках; новая версия скачивается, проверяется и устанавливается прямо в AO Liana с перезапуском.
- **Маскот Лиана** — встречает при запуске и реагирует на убийства, смерти, баланс боёв и расчёт крафта.
- **Удаление** — удаляет файлы программы, автозапуск и все данные приложения, включая историю, настройки и кэш (`%LOCALAPPDATA%\AvalonAtlas`), из настольных настроек.

## Безопасность

Нет чтения памяти игры, внедрения или изменения клиента, изменения игровых файлов и автоматизации действий. Захват трафика пассивен (только локальный UDP-трафик Albion). Учётные данные не собираются и не сохраняются.

## Установка

1. Скачайте [`AO-Liana-2.4.7-Windows-x64.zip`](https://github.com/hit0ky/AO-Liana/releases/download/v2.4.7/AO-Liana-2.4.7-Windows-x64.zip) со страницы [**Релизы**](https://github.com/hit0ky/AO-Liana/releases/latest).
2. Распакуйте архив и запустите **`AO Liana.exe`**.
3. Для функций с захватом установите **Npcap** с [npcap.com](https://npcap.com/) («Install Npcap in WinPcap API-compatible Mode») и перезапустите AO Liana — рекомендуется. Без Npcap захват использует встроенный драйвер WinDivert и при запуске запрашивает права администратора (UAC).
4. Сборка не подписана: если Windows SmartScreen предупреждает, нажмите **«Подробнее» → «Выполнить в любом случае»**.

### Контрольные суммы (SHA-256)

Для архивов релиза **v2.4.7**:

| Файл | Размер | SHA-256 |
| --- | ---: | --- |
| `AO-Liana-2.4.7-Windows-x64.zip` | 37 661 204 байт | `4CA3E99790563AA2FA9E86512CAD154A9EEEC98AF847E6C5C722CD7169E92660` |
| `AO-Liana-2.4.7-Source.zip` | 3 059 969 байт | `5AA6B0C951F80BB2610509EE842BD8ECC34A2D8646B264229B71B1BA297C8670` |

```powershell
Get-FileHash -Algorithm SHA256 .\AO-Liana-2.4.7-Windows-x64.zip
```

Источники данных: KillBoard#1, Albion Online Public API, Albion Online Data Project, Albion Online Render, Avalon Mapper, ao-bin-dumps. Игровые материалы принадлежат Sandbox Interactive. AO Liana — независимый фанатский проект, не связанный с Sandbox Interactive.
