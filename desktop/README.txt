AO Liana 2.0.0 for Windows x64
================================

ENGLISH

Unpack the whole archive and double-click AO Liana.exe.
Keep the entire AO Liana folder together.
Node.js is bundled, nothing else needs to be installed.

The app opens in windowed mode; you can maximize the window manually.
Contact: Discord — hit0ky (or copy the nickname from the sidebar card).

Microsoft Edge WebView2 Runtime is required. It is usually preinstalled on
Windows 10/11. If it is missing, download the Evergreen Runtime from Microsoft:
https://developer.microsoft.com/microsoft-edge/webview2/

The app profile is stored in %LOCALAPPDATA%\AvalonAtlas\WebView2.
Maps and language are stored separately from your regular browser.
Use JSON export and import to move your map.

Internet access is needed for player statistics, market prices and item icons.

The loot splitter calculates shares from the total amount and the number of
participants.

The loot logger and DPS meter use passive local capture of Albion Online
UDP traffic (Photon protocol). They require Npcap: https://npcap.com/ —
enable "Install Npcap in WinPcap API-compatible Mode" during setup.
After installing Npcap, restart AO Liana, select the network adapter
(usually Wi-Fi) and click "Запуск захвата" (Start capture).

Start capture before entering the Albion Online game world so nicknames and
the party roster are detected right away. If capture is started after
logging in, nicknames of characters already nearby appear after changing
location or logging back in (recognized nicknames are cached locally).

The loot logger only counts items and resources: silver and fame are not
added to the log. Your own character is marked in the DPS meter with the
"Вы" ("You") badge; if the row is not marked, click "Это я" ("This is me") —
the binding is saved locally.

Capture is passive: it does not read game memory, modify the game client or
automate gameplay. Credentials are never collected or stored.

The overlay is a separate compact semi-transparent window on top of other
windows: PvE fame, fame credits, Might, Favor and portal info. The portal
zone is detected automatically: hover the cursor over a portal in the game
and the tooltip is read from the screen with the built-in Windows OCR (the
game must run in windowed or borderless mode). If the recognized zone is not
in the Roads of Avalon zone list, the overlay keeps showing the last found
zone; when you move the cursor away from a portal, the card also keeps the
last found portal and does not reset to your current-location zone.
The overlay can be scaled from 50% to 200% in 5% steps: use the "−" / "+"
buttons in the "Overlay scale" row of the Overlay section or right in the
overlay's move bar while editing; the size changes both width and height
and is remembered. During gameplay mouse clicks pass through the mini-window;
to move it,
click "Переместить оверлей" ("Move overlay") in the Overlay section, drag it
smoothly with the mouse to a convenient place and click "Готово" ("Done").
If the mini-window gets in the way, collapse it into a narrow strip with the
arrow button in the overlay's top-right corner or the "Свернуть в полоску"
("Collapse to strip") button in the Overlay section; expand it the same way
with the button in the strip. Its position and collapsed state are
remembered. In the Overlay section there is also a "Скрытие" ("Stealth")
toggle — when enabled, the mini-window becomes very transparent and nearly
invisible on screen. The overlay shows data from AO Liana, does not embed
into the game client and does not read game memory. On first enable you
choose the blocks; you can change them later in the Overlay section.

The live session stat counters (PvE fame, fame credits, Might, Favor) are
always shown in the app's top bar.

The sidebar Discord card opens the hit0ky. profile in the browser; the small
button below it copies the hit0ky. nickname to the clipboard.

--------------------------------

РУССКИЙ

AO Liana 2.0.0 для Windows x64

Распакуйте архив целиком и дважды нажмите AO Liana.exe.
Храните всю папку AO Liana целиком.
Node.js уже входит в комплект.

Программа открывается в оконном режиме; окно можно развернуть вручную.
Связь: Discord — hit0ky (или скопируйте ник из карточки в боковой панели).

Требуется Microsoft Edge WebView2 Runtime. Обычно он установлен в Windows 10/11.
Если он отсутствует, загрузите Evergreen Runtime с сайта Microsoft
https://developer.microsoft.com/microsoft-edge/webview2/

Профиль приложения хранится в %LOCALAPPDATA%\AvalonAtlas\WebView2.
Карты и язык хранятся отдельно от обычного браузера.
Для переноса карты используйте экспорт и импорт JSON.

Для статистики игроков, рыночных цен и загрузки иконок нужен интернет.

Лут-сплитер рассчитывает доли по общей сумме и числу участников.

Лут-логер и DPS-метр работают через пассивный локальный захват UDP-трафика
Albion Online (протокол Photon). Для них требуется установленный Npcap:
https://npcap.com/ — при установке отметьте "Install Npcap in WinPcap API-compatible Mode".
После установки Npcap перезапустите AO Liana, выберите сетевой адаптер
(обычно Wi-Fi) и нажмите «Запуск захвата».

Запускайте захват до входа в игровой мир Albion Online — тогда сразу
определятся ники и состав группы. Если включить захват после входа в игру,
ники уже загруженных персонажей появятся после смены локации или перезахода
(распознанные ники сохраняются локально).

Лут-логер учитывает только предметы и ресурсы: серебро и слава в журнал
не попадают. Свой персонаж в DPS-метре отмечается бейджем «Вы»; если строка
не отмечена, нажмите «Это я» — привязка сохранится локально.

Захват пассивен: он не читает память игры, не изменяет игровой клиент
и не автоматизирует игровые действия. Учётные данные не собираются
и не сохраняются.

Оверлей — это отдельное компактное полупрозрачное окно поверх других
окон: слава, свободка, могущество, благосклонность и информация о
портале. Зона портала определяется сама: наведите курсор на портал
в игре — подсказка распознаётся с экрана через встроенный OCR Windows
(игра должна быть в оконном или безрамочном режиме). Если распознанной
зоны нет в списке зон Дорог Авалона, оверлей продолжает показывать
последнюю найденную зону; когда курсор уходит с портала, карточка тоже
остаётся на последнем найденном портале и не сбрасывается на зону, где вы
находитесь. Оверлей можно масштабировать от 50% до 200% с шагом 5%:
кнопками «−» / «+» в строке «Масштаб оверлея» раздела «Оверлей» или прямо
в панели перемещения оверлея во время редактирования; размер меняет и
ширину, и высоту и запоминается. Во время игры клики проходят сквозь окошко;
чтобы его переместить, нажмите «Переместить оверлей» в разделе «Оверлей»,
плавно перетащите мышью в удобное место и нажмите «Готово». Если окошко
мешает, сверните его в узкую полоску кнопкой-стрелкой в правом верхнем
углу оверлея или кнопкой «Свернуть в полоску» в разделе «Оверлей»;
разворачивается оно так же — кнопкой в полоске. Позиция и свёрнутое
состояние запоминаются. В разделе «Оверлей» есть переключатель «Скрытие» —
при включении окошко становится очень прозрачным и почти не видно на
экране. Оно показывает данные из AO Liana, не встраивается в игровой
клиент и не читает память игры. При первом включении выберите блоки, потом
их можно изменить в разделе «Оверлей».

Живые счётчики статистики за сессию (слава PvE, свободка, могущество,
благосклонность) всегда видны в верхней панели приложения.

Карточка Discord в боковой панели открывает профиль hit0ky. в браузере,
а маленькая кнопка под ней копирует ник hit0ky. в буфер обмена.
