AO Liana 2.8.9 for Windows x64
================================

ENGLISH

Unpack the whole archive and double-click AO Liana.exe.
Keep the entire AO Liana folder together.
Node.js is bundled, nothing else needs to be installed.

The app opens in windowed mode; you can maximize the window manually.
Contact: Discord server — https://discord.gg/J4mpNpfyCP (or open it from the sidebar card).

What's new in 2.8.9:
- The Map section finds any Avalon or Outland zone and shows its map with dungeons, chests, resource nodes and POIs, the zone legend and world map POIs (castles, castle outposts, smuggler's dens, statics, faction outposts, resource hotspots, claims); maps are drawn by a deterministic SVG generator with 31 hand-drawn POI icons.
- The Scripts section adds a mouse clicker: record clicks with a hotkey (F8) and play them back at the same places with a set delay using a play hotkey (F9), up to 500 clicks, with repeats (0 — infinite, up to 999) and up to 30 named saved recordings.
- Hover OCR false positives in the overlay are fixed: a detected zone is confirmed by a second OCR pass, portal headers are matched strictly, and cursor proximity and the top-centre zone banner are taken into account.
- The sidebar is grouped into collapsible sections (Overview, Economy, Combat & loot, Tools). Settings now offer a dark or light theme plus one of 12 accent colours, and POI icons are served without browser caching.

Microsoft Edge WebView2 Runtime is required. It is usually preinstalled on
Windows 10/11. If it is missing, download the Evergreen Runtime from Microsoft:
https://developer.microsoft.com/microsoft-edge/webview2/

The app profile is stored in %LOCALAPPDATA%\AvalonAtlas\WebView2.
AvalonAtlas is a legacy folder name from earlier builds (previously Avalon
Atlas), kept so settings and history survive updates. Local data never leaves
your PC. Data and language are stored separately from your regular browser.
Interface languages: Русский, English, Deutsch, Español.
In Settings you can choose language, server region, window theme (dark/light),
window accent color,
window resolution and autostart with Albion Online (tray icon).
Settings also checks GitHub Releases for updates: a new version can be
downloaded and installed right from the app, after which AO Liana restarts.
If an update is available on launch or in Settings, you can read a short list
of changes in the update window and Liana's reminder before downloading it.
Automatic update checks at startup and every 30 minutes can be turned off in
Settings -> Updates; manual checks stay available. Updates require SHA-256
and are verified before extraction and installation. A running download,
checksum check or extraction can be cancelled in Settings -> Updates.
The sidebar Discord card has links to hit0ky.'s Discord profile and the
AO Liana Discord server; the current invite is discovered automatically
through Discord's public server widget, validated via the Discord API and
refreshed on startup and every 30 minutes. The buttons below copy the
nickname and the current invite link. No telemetry is sent.
Release archives are built by GitHub Actions from a v* tag, with SHA256SUMS.txt
attached to workflow-built releases. Verify downloads with
Get-FileHash -Algorithm SHA256; the build is unsigned, see SECURITY.md.
The Settings Npcap section shows whether Npcap is working, lists the features
that are unavailable when Npcap is not working, and can install it
automatically; installation is optional and can also be done manually from
the official npcap.com website. Auto-install starts only after your action.
If Npcap is missing on launch, Liana reminds you about installing it.
Liana, the purple rabbit mascot, greets you on launch and reacts to kills,
deaths, battle balance and crafting: she rejoices over good results and gets
angry about bad ones. In desktop Settings you can uninstall AO Liana: program
files, autostart and all app data, including history, settings and cache in
%LOCALAPPDATA%\AvalonAtlas, are removed.

Roads of Avalon: search a portal to see its chests; the last checked portal
stays on top, and earlier portals are kept in Search history.

Avalon Routes Planner lets you save your own portal routes, start portal
timers with notifications, and keep the history of portals checked today.
A detected Avalon portal is recorded only after you traverse it, and the
ordinary zone you entered Avalon from and exited to is remembered.
The Builds & Meta section searches popular killboard builds by weapon, with
solo / group / ZvZ / Avalon filters and an approximate set cost from AODP
market prices.

Internet access is needed for player statistics, market prices and item icons.

The loot splitter calculates shares from the total amount and the number of
participants.

The loot logger and DPS meter use passive local capture of Albion Online
UDP traffic (Photon protocol) through Npcap only. If Npcap is not installed,
AO Liana shows an "Install Npcap" button: it downloads the official installer
from https://npcap.com/, verifies its Authenticode signature from Nmap Software
LLC, launches it with UAC and automatically selects WinPcap API-compatible
mode. Confirm the UAC prompt and follow the installer steps; capture starts
automatically after installation. You can also download the installer
manually from https://npcap.com/. If capture is not running, select the
network adapter (usually Wi-Fi) and click "Запуск захвата" (Start capture).

Start capture before entering the Albion Online game world so nicknames and
the party roster are detected right away. If capture is started after
logging in, nicknames of characters already nearby appear after changing
location or logging back in (recognized nicknames are cached locally).

The loot logger only counts items and resources: silver and fame are not
added to the log. The DPS meter counts only you and your current party and
keeps the fight until you press "Reset fight"; your own character is set in
the "Your character" field at the top and is marked with the "You" badge.

Capture is passive: it does not read game memory, modify the game client or
automate gameplay. Credentials are never collected or stored.

In the Scripts section you can enable an optional Q spammer and custom
auto-rotations triggered by a hotkey while Albion Online is active. Keys are
sent through Windows input; enabling shows a warning that this may be
considered cheating and lead to an account ban, and you take full responsibility.
Opening the section shows a red warning popup each time unless you check
"Don't show again".

In Player Statistics, expand any kill or death card to see detailed information:
along with the killer and victim builds, the victim's inventory is loaded from
KillBoard#1 (for your own death it is your inventory) with item icons, names,
stacks, tier, enchantment and quality, plus a link to the event page. If the
event has not been indexed on KillBoard#1 yet, the card shows a waiting message
with the number of minutes and a "Check again" button.

Trade history uses the same passive capture (requires capture to be running):
it remembers completed trades with the partner (name, guild or ID), the items
and quantities given and received, and the silver transferred in both
directions. The history is stored locally in
%LOCALAPPDATA%\AvalonAtlas\trade-history.json, keeps up to 20 regular trades,
and lets you star favorites that are never deleted automatically and are
shown in a separate list.

The overlay is a separate compact semi-transparent window on top of other
windows: PvE fame, fame credits, Might, Favor and portal info. The hovered
location is detected automatically: hover the cursor over a zone or portal in
the game and the tooltip is read from the screen with the built-in Windows OCR
(the game must run in windowed or borderless mode). The zone changes only on
hover. If the recognized zone is not in the zone list, the overlay keeps
showing the last found zone; when you move the cursor away from a portal, the
card also keeps the last found portal and does not reset to your
current-location zone.
The overlay window can be resized freely by pulling its corner: click
"Настроить оверлей" ("Set up overlay") in the Overlay section or the dot in
the overlay's top-right corner. Setup mode shows a frame and a corner handle:
drag the mini-window smoothly with the mouse to a convenient place and pull
the bottom-right corner to change its width and height independently (from
50% to 200% of the base size). Click "Готово" ("Done") when finished. During
gameplay mouse clicks pass through the mini-window. The chosen size, position
and collapsed state are remembered. If the mini-window gets in the way,
collapse it into a narrow strip with the arrow button in the overlay's
top-right corner or the "Свернуть в полоску" ("Collapse to strip") button in
the Overlay section; expand it the same way with the button in the strip. In
the Overlay section there is also a "Скрытие" ("Stealth") toggle — when
enabled, the mini-window becomes very transparent and nearly invisible on
screen. The overlay shows data from AO Liana, does not embed into the game
client and does not read game memory. On first enable you choose the blocks;
you can change them later in the Overlay section.

In the Overlay section you can also enable the "Buffs" block (requires
capture to be running): temporary buffs and debuffs of your character appear
as a compact grid of spell icons with stack counts, the remaining time under
each icon and a thin duration bar. Buffs are green, debuffs such as root,
stun or poison are red, timers turn amber in the last 10 seconds, and
expired effects disappear; infinite mount states are ignored. Spell icons
are loaded from Albion Online Render, with a letter fallback if an icon is
unavailable.

The live session stat counters (PvE fame, fame credits, Might, Favor) are
always shown in the app's top bar.

The sidebar Discord card opens hit0ky.'s Discord profile and the AO Liana Discord
server in the browser; the small buttons below copy the hit0ky. nickname and
the current invite link to the clipboard.

--------------------------------

РУССКИЙ

AO Liana 2.8.9 для Windows x64

Распакуйте архив целиком и дважды нажмите AO Liana.exe.
Храните всю папку AO Liana целиком.
Node.js уже входит в комплект.

Программа открывается в оконном режиме; окно можно развернуть вручную.
Связь: Discord-сервер — https://discord.gg/J4mpNpfyCP (или откройте его из карточки в боковой панели).

Что нового в 2.8.9:
- Раздел «Карта» находит любую зону Авалона и Аутерленда и показывает её схему с подземельями, сундуками, ресурсными нодами и POI, легенду зоны и POI мировой карты (замки, заставы, логова контрабандистов, статики, фракционные аванпосты, ресурсные хотспоты, клаймы); карты рисует детерминированный SVG-генератор, иконки POI — собственные, 31 штука.
- В «Скриптах» появился кликер мыши: запись кликов по горячей клавише (F8) и воспроизведение в тех же местах с заданной задержкой по клавише запуска (F9), до 500 кликов, повторы (0 — бесконечно, до 999) и до 30 сохранённых записей с названиями.
- Исправлены ложные срабатывания OCR оверлея при наведении: найденная зона подтверждается вторым проходом OCR, заголовок портала проверяется строго, учитываются близость курсора и баннер зоны в верхней части экрана.
- Боковая панель сгруппирована в сворачиваемые разделы («Обзор», «Экономика», «Бой и лут», «Инструменты»). В настройках теперь тёмная или светлая тема и один из 12 основных цветов, а иконки POI отдаются без кэширования браузером.

Требуется Microsoft Edge WebView2 Runtime. Обычно он установлен в Windows 10/11.
Если он отсутствует, загрузите Evergreen Runtime с сайта Microsoft
https://developer.microsoft.com/microsoft-edge/webview2/

Профиль приложения хранится в %LOCALAPPDATA%\AvalonAtlas\WebView2.
AvalonAtlas — legacy-название папки от ранних версий (раньше приложение
называлось Avalon Atlas), сохранённое для обратной совместимости. Локальные
данные никуда не отправляются. Данные и язык хранятся отдельно от обычного браузера.
Языки интерфейса: Русский, English, Deutsch, Español.
В настройках можно выбрать язык, регион сервера, тему окна (тёмная/светлая),
основной цвет,
разрешение окна и автозапуск с Albion Online (значок в трее).
Там же есть раздел «Обновления»: новая версия с GitHub скачивается и
устанавливается прямо в программе, после чего AO Liana перезапускается.
Если обновление доступно при запуске или в настройках, в окне обновления и
в напоминании Лианы можно прочитать короткий список изменений до загрузки.
Автопроверку обновлений при запуске и раз в 30 минут можно отключить в
разделе «Настройки → Обновления»; ручная проверка остаётся доступной.
Обновления требуют SHA-256 и проверяются до распаковки и установки.
Начавшуюся загрузку, проверку контрольной суммы или распаковку можно
отменить в разделе «Настройки → Обновления».
Карточка Discord в боковой панели содержит ссылки на профиль hit0ky. и на
Discord-сервер AO Liana; актуальное приглашение автоматически находится через
публичный виджет сервера Discord, проверяется через API Discord и обновляется
при запуске и раз в 30 минут. Кнопки под ссылками копируют ник и текущую
ссылку-приглашение. Телеметрия не отправляется.
Релизные архивы собираются через GitHub Actions из тега v*; к сборкам
прикрепляется SHA256SUMS.txt. Проверяйте скачанное через
Get-FileHash -Algorithm SHA256; сборка не подписана, см. SECURITY.md.
В разделе «Настройки» есть проверка Npcap: она показывает, работает ли Npcap,
перечисляет функции, недоступные без него, и помогает установить Npcap
автоматически; установка опциональна, её можно выполнить вручную с
официального сайта npcap.com. Автоустановка запускается только после вашего
действия; если Npcap не установлен, Лиана напоминает об установке при
запуске.
Фиолетовая Лиана — маскот программы: она встречает при запуске и реагирует
на убийства, смерти, баланс боёв и расчёт крафта: радуется хорошим результатам
и злится из-за плохих. В настольных настройках можно удалить AO Liana: файлы
программы, автозапуск и все данные приложения, включая историю, настройки
и кэш в %LOCALAPPDATA%\AvalonAtlas, будут удалены.

Дороги Авалона: найдите портал, чтобы увидеть сундуки; последний проверенный
портал остаётся главным, а предыдущие складываются в «Историю поиска».

Планировщик маршрутов Авалона позволяет сохранять свои маршруты по порталам,
запускать таймеры с уведомлениями и хранить историю проверок за сегодня.
Портал записывается только после реального перехода, а также запоминаются
обычная зона входа в Авалон и зона выхода.
Раздел «Билды и мета» ищет популярные билды из killboard по оружию с фильтрами
«соло / группа / ZvZ / Avalon» и показывает примерную стоимость сета по ценам AODP.

Для статистики игроков, рыночных цен и загрузки иконок нужен интернет.

Лут-сплитер рассчитывает доли по общей сумме и числу участников.

Лут-логер и DPS-метр работают через пассивный локальный захват UDP-трафика
Albion Online (протокол Photon) только через Npcap. Если Npcap не установлен,
AO Liana показывает кнопку «Установить Npcap»: приложение скачивает официальный
установщик с https://npcap.com/, проверяет его цифровую подпись Nmap Software
LLC, запускает с запросом UAC и автоматически включает режим WinPcap
API-compatible. Подтвердите запрос UAC и следуйте шагам установщика — после
установки захват запустится автоматически. Установщик также можно скачать
вручную с https://npcap.com/. Если захват не запущен, выберите сетевой
адаптер (обычно Wi-Fi) и нажмите «Запуск захвата».

Запускайте захват до входа в игровой мир Albion Online — тогда сразу
определятся ники и состав группы. Если включить захват после входа в игру,
ники уже загруженных персонажей появятся после смены локации или перезахода
(распознанные ники сохраняются локально).

Лут-логер учитывает только предметы и ресурсы: серебро и слава в журнал
не попадают. DPS-метр считает только вас и текущую группу и сохраняет бой
до нажатия «Сбросить бой»; свой персонаж задаётся в поле «Ваш персонаж»
сверху и отмечается бейджем «Вы».

Захват пассивен: он не читает память игры, не изменяет игровой клиент
и не автоматизирует игровые действия. Учётные данные не собираются
и не сохраняются.

В разделе «Скрипты» можно включить опциональные Q-спамер и свои
авто-ротации с запуском по горячей клавише, пока активно окно Albion Online.
Клавиши отправляются через системный ввод Windows; при включении
показывается предупреждение, что это может считаться читом и привести
к блокировке аккаунта, ответственность вы берёте на себя.
При открытии раздела каждый раз показывается красное всплывающее предупреждение,
пока не отмечена галочка «Не показывать больше».

В статистике игроков раскройте любую карточку убийства или смерти, чтобы
увидеть подробную информацию: помимо билдов убийцы и убитого загружается
инвентарь жертвы с KillBoard#1 (при вашей смерти это ваш инвентарь) с иконками,
названиями, количеством, тиром, зачарованием и качеством, а также ссылка на
страницу события. Если событие ещё не проиндексировано на KillBoard#1, в карточке
показывается сообщение об ожидании с количеством минут и кнопка «Проверить снова».

История трейдов работает через тот же пассивный захват (нужен запущенный
захват): запоминаются завершённые трейды с партнёром (имя, гильдия или ID),
предметы и их количество, переданные и полученные вами, а также серебро,
переданное в обе стороны. История хранится локально в
%LOCALAPPDATA%\AvalonAtlas\trade-history.json, содержит до 20 обычных
трейдов, а избранные трейды, отмеченные звёздочкой, никогда не удаляются
автоматически и показываются отдельным списком.

Оверлей — это отдельное компактное полупрозрачное окно поверх других
окон: слава, свободка, могущество, благосклонность и информация о
портале. Локация под курсором определяется сама: наведите курсор на зону или
портал в игре — подсказка распознаётся с экрана через встроенный OCR Windows
(игра должна быть в оконном или безрамочном режиме). Зона меняется только
при наведении. Если распознанной зоны нет в списке зон, оверлей продолжает
показывать последнюю найденную зону; когда курсор уходит с портала, карточка
тоже остаётся на последнем найденном портале и не сбрасывается на зону, где вы
находитесь. Оверлей можно свободно менять по размеру, потянув за уголок: нажмите
«Настроить оверлей» в разделе «Оверлей» или точку в правом верхнем углу
самого оверлея. В режиме настройки появляются рамка и уголок для изменения
размера: плавно перетащите окошко мышью в удобное место и потяните за
правый нижний уголок, чтобы независимо изменить ширину и высоту (от 50% до
200% базового размера). По завершении нажмите «Готово». Во время игры клики
проходят сквозь окошко. Выбранный размер, позиция и свёрнутое состояние
запоминаются. Если окошко мешает, сверните его в узкую полоску
кнопкой-стрелкой в правом верхнем углу оверлея или кнопкой «Свернуть в
полоску» в разделе «Оверлей»; разворачивается оно так же — кнопкой в
полоске. В разделе «Оверлей» есть переключатель «Скрытие» — при включении
окошко становится очень прозрачным и почти не видно на экране. Оно
показывает данные из AO Liana, не встраивается в игровой клиент и не читает
память игры. При первом включении выберите блоки, потом их можно изменить
в разделе «Оверлей».

В разделе «Оверлей» также можно включить блок «Баффы» (для него должен
работать захват): временные баффы и дебаффы вашего персонажа показываются
компактной сеткой иконок способностей со стаками, временем до окончания под
каждой иконкой и тонкой полосой длительности. Баффы зелёные, дебаффы вроде
рута, стана или яда — красные, в последние 10 секунд таймер подсвечивается
янтарным, а истёкшие эффекты исчезают; бесконечные состояния маунта не
учитываются. Иконки способностей загружаются с Albion Online Render, а если
иконка недоступна, показывается первая буква названия.

Живые счётчики статистики за сессию (слава PvE, свободка, могущество,
благосклонность) всегда видны в верхней панели приложения.

Карточка Discord в боковой панели открывает профиль hit0ky. и Discord-сервер
AO Liana в браузере, а маленькие кнопки под ними копируют ник hit0ky. и текущую
ссылку-приглашение в буфер обмена.
