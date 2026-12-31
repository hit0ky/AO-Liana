import { productionBonus, marketFees, averageQualityPrice, recommendedHideout, cheapestMarketRow, bestCraftCity, bestCraftSetup, bestSaleMarket, estimatedSalePrice, setProductionReference, dailyRates, requiredMaterialCount, effectiveMaterialCount, materialPurchaseSummary, isReturnableMaterial, materialCost, focusAccounting } from './production.js';
import { translate, localize, cityLabel, normalizeLanguage, localeOf } from './i18n.js';
import { marketId, itemNames, tierLabel, searchItems, makeSearchIndex, tierChoices, enchantableRefinement, craftOutputId, isSelectableCraft, enchantedMaterialId, isEnchantableMaterial, focusCostFor } from './item-search.js';
import { craftSnapshot, readCraftSaves, writeCraftSaves } from './craft-saves.js';
import { statisticGroups, statisticDetailRows, recentEventEntries, eventEntries, comparisonRows, eventAssists, assistSummary } from './player-stats.js';
import { valuationEvents, valuationEntries, summarizeValuation, mergeHistory, averageMarketPrices, marketCityPrices } from './valuation.js';
import { calculateSplit, validateSplit, defaultSplit, readSplit, saveSplit, splitText, readSplitSaves, saveSplitSaves } from './loot-split.js';
import { splitBody, splitResult } from './split-view.js';
import { captureShell, captureLive, captureStatus, captureAdapterBody, lootCsv, dpsChatText, topStats, formatTracking, npcapBanner, NPCAP_ERROR_CODES, NPCAP_FUNCTIONAL_CODES, NPCAP_INSTALL_CODES, NPCAP_INSTALL_URL, npcapCaptureErrorMessage, npcapInstallErrorMessage } from './capture-view.js';
import { tradeHistoryBody } from './trade-view.js';
import { killDetailHtml } from './kill-view.js';
import { settingsBody, npcapPanelBody, updatePanelBody, uninstallModalBody, THEMES, ACCENTS, WINDOW_RESOLUTIONS, DEFAULT_THEME, DEFAULT_ACCENT, normalizeTheme, normalizeAccent } from './settings-view.js';
import { welcomeMascotBody, npcapReminderBody, updateReminderBody, eventFameAverages, killReaction, killPillHtml, statsMascotHtml, craftReaction, craftMascotHtml, mascotImg } from './mascot.js';
import { collectBuffAlerts, buffAlertHtml, buffAlertDisplayMs } from './buff-alert.js';
import { metaBody, metaResultsHtml, metaAutocompleteHtml, weaponIndex, searchWeapons, weaponLabel, META_SLOTS, favoriteBuildKey, readMetaFavorites, writeMetaFavorites, createMetaFavorite, MAX_META_FAVORITES } from './meta-view.js';
import { routePlannerBody, routeNotificationsHtml, activeRouteTimers, routeTimerView, historyRoutes, historyDetailHtml, ROUTE_TIMER_WARN_MS } from './route-view.js';
import { marketBody, marketAutocompleteHtml, marketResultsHtml, marketSearchIndex, searchMarketItems, marketItemLabel, marketTierChoices } from './market-view.js';
import { normalizeMacros, normalizeMacroKey, rotationEditorBody, clickerSaveModalBody, macroWarningBody, macroEntryNoticeBody, macrosViewBody, nextMacroTrigger, macroStepRowHtml, MACRO_ROTATION_MODES, MAX_MACRO_ROTATIONS, MAX_MACRO_STEPS, MAX_CLICK_PRESETS, nextClickPresetId, DEFAULT_CLICKER_REPEATS, MAX_CLICKER_REPEATS } from './macro-view.js';
import { readPerfPrefs, writePerfPrefs, PERF_PREFS_KEY, PERF_RATES, perfDelay } from './perf.js';
import { zoneColor, zoneMapSvg, zoneMapItems, zoneMapIconSvg } from './zone-map.js';
import { replayViewBody, replayStatusBody, replaySettingsBody, replayClipsBody, replayPlayerModalBody, replayTrimModalBody, replayDeleteModalBody, replayTrimCutsHtml, replayTrimCutStatusText, replayBufferText, replayActive, replayClipDuration, normalizeReplaySettings, normalizeReplayHotkey, replayHotkeyFromEvent, replayHotkeyErrorText, formatReplayClock, formatReplaySeconds } from './replay-view.js';
const $ = (s, root = document) => root.querySelector(s);
const app = $('#app');
const hosted = !!(window.chrome && window.chrome.webview);
const icons = {
  map:'<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15"/>',
  castle:'<path d="M4 20V9h3v2h2V7h2v4h2V7h2v4h2V9h3v11z M10 20v-4a2 2 0 0 1 4 0v4"/>',
  flag:'<path d="M6 21V4 M6 4h11l-2 4 2 4H6"/>',
  chart:'<path d="M4 20h17 M7 16v-5 M12 16V6 M17 16V9"/>',
  craft:'<rect x="4" y="2" width="16" height="20" rx="3"/><path d="M8 6h8 M8 10.5h.01 M12 10.5h.01 M16 10.5h.01 M8 14.5h.01 M12 14.5h.01 M16 14.5h.01 M8 18.5h.01 M12 18.5h.01 M16 18.5h.01"/>',
  portal:'<path d="M12 2 21 7v10l-9 5-9-5V7z M12 6l5 3v6l-5 3-5-3V9z M12 9v6"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18 M12 3c-5 5-5 13 0 18 M12 3c5 5 5 13 0 18"/>',
  plus:'<path d="M12 5v14 M5 12h14"/>', minus:'<path d="M5 12h14"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  link:'<path d="m10 14 4-4 M8 16l-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0 M16 8l2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0" transform="translate(2 0) scale(.85 1)"/>',
  chest:'<path d="M3 10V7l3-3h12l3 3v3 M3 10h18v10H3z M3 13h18 M10 11h4v5h-4z"/>',
  diamond:'<path d="m12 2 8 10-8 10L4 12z M4 12h16 M12 2l-3 10 3 10 3-10z"/>',
  chevron:'<path d="m9 6 6 6-6 6"/>', close:'<path d="m6 6 12 12 M18 6 6 18"/>',
  target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v3 M12 20v3 M1 12h3 M20 12h3"/>',
  route:'<circle cx="5" cy="18" r="2"/><circle cx="19" cy="5" r="2"/><path d="M7 18h8a4 4 0 0 0 0-8H9a4 4 0 0 1 0-8h8"/>',
  download:'<path d="M12 3v12 m-5-5 5 5 5-5 M4 17v4h16v-4"/>',
  upload:'<path d="M12 16V4 m-5 5 5-5 5 5 M4 17v4h16v-4"/>',
  edit:'<path d="m4 20 4-1L20 7l-4-4L4 15z M13 6l4 4"/>',
  trash:'<path d="M4 7h16 M9 7V4h6v3 M6 7l1 14h10l1-14 M10 11v6 M14 11v6"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3-8 8-8s8 3 8 8"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5"/>',
  play:'<path d="m8 5 12 7-12 7z"/>',
  sword:'<path d="M21 3 10 14 M21 3l-1 5-7 7-3-3 7-7z M6 13l5 5 M4 20l4-4"/>',
  script:'<path d="M5 3h14v18H5z M9.5 9 7 12l2.5 3 M14.5 9 17 12l-2.5 3 M13 8l-2 8"/>',
  swords:'<path d="M4 4l11 11 M20 4 9 15 M15 15l5 5 M9 15l-5 5 M17 13l-4 4 M7 13l4 4"/>',
  skull:'<path d="M12 3a8 8 0 0 0-8 8c0 2.8 1.5 4.8 4 5.9V20h8v-3.1c2.5-1.1 4-3.1 4-5.9a8 8 0 0 0-8-8z M9.5 11.5h.01 M14.5 11.5h.01 M10 16v4 M14 16v4 M12 14v2"/>',
  scale:'<path d="M12 4v16 M7 20h10 M4 6h16 M4 6l-2.5 6h5z M20 6l-2.5 6h5z"/>',
  coins:'<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6 M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
  pickaxe:'<path d="M4 20 16 8 M5 4c6 0 12 5 15 11 M16 8l-4 4 M15 10l-2-2"/>',
  fish:'<path d="M3 12c4-5.5 10-5.5 14 0-4 5.5-10 5.5-14 0z M17 12l4-4v8z M7.5 10.5h.01"/>',
  sprout:'<path d="M12 21v-7 M12 14c0-4 3-6.5 8-6.5 0 5-3 6.5-8 6.5z M12 16c0-3-2.5-5-7-5 0 4 2.5 5 7 5z"/>',
  gem:'<path d="M7 3h10l4 6-9 12L3 9z M3 9h18 M9 3l3 18 M15 3l-3 18"/>',
  spark:'<path d="M11 2c.8 4.7 3.3 7.2 8 8-4.7.8-7.2 3.3-8 8-.8-4.7-3.3-7.2-8-8 4.7-.8 7.2-3.3 8-8z M19 15c.4 2 1 2.6 3 3-2 .4-2.6 1-3 3-.4-2-1-2.6-3-3 2-.4 2.6-1 3-3z"/>',
  might:'<path d="M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M12 8l1.3 2.7 3 .4-2.2 2.1.5 3-2.6-1.4-2.6 1.4.5-3-2.2-2.1 3-.4z"/>',
  favor:'<path d="M12 20s-7-4.3-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.7-7 10-7 10z"/>',
  buffs:'<circle cx="12" cy="13" r="7"/><path d="M12 9.5V13l2.4 1.8 M9 3h6"/>',
  heart:'<path d="M12 20s-7-4.3-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.7-7 10-7 10z"/>',
  overlay:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18 M14 13h4v4h-4z"/>',
  trade:'<path d="M4 8h14l-3-3 M20 16H6l3 3"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  star:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"/>',
  stealth:'<path d="M3 3l18 18 M10.6 5.2A9.6 9.6 0 0 1 12 5c5 0 9 4 9 7 0 1.2-.5 2.4-1.3 3.5 M6.4 7.4C4.3 8.8 3 10.7 3 12c0 3 4 7 9 7 1.5 0 2.9-.4 4.1-1 M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  move:'<path d="M12 3v18 M3 12h18 M12 3 9 6 M12 3l3 3 M12 21l-3-3 M12 21l3-3 M3 12l3-3 M3 12l3 3 M21 12l-3-3 M21 12l-3 3"/>',
  resize:'<path d="M4 20h16 M4 20V4 M8 16l8-8 M12 16h4v-4"/>',
  check:'<path d="m5 12 5 5 9-10"/>',
  copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4"/>',
  up:'<path d="m6 15 6-6 6 6"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  refresh:'<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8 M4 4v4h4 M4 13a8 8 0 0 0 14.6 4.5L20 16 M20 20v-4h-4"/>',
  collapse:'<path d="m6 15 6-6 6 6"/>',
  expand:'<path d="m6 9 6 6 6-6"/>',
  film:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14 M17 5v14 M3 9.5h4 M17 9.5h4 M3 14.5h4 M17 14.5h4"/>',
  pause:'<path d="M8 5v14 M16 5v14"/>',
  volume:'<path d="M4 9h4l5-4v14l-5-4H4z M16.5 8.5a5 5 0 0 1 0 7 M19 6a8.5 8.5 0 0 1 0 12"/>',
  mute:'<path d="M4 9h4l5-4v14l-5-4H4z M16 9l5 6 M21 9l-5 6"/>',
  scissors:'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.2 8.2 20 20 M8.2 15.8 20 4"/>',
  save:'<path d="M5 3h11l3 3v15H5z M8 3v6h7V3 M8 21v-7h8v7"/>',
  folder:'<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  discord:'<path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 0 0-5.487 0c-.164-.393-.406-.875-.618-1.25a.077.077 0 0 0-.078-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.028C.533 9.046-.32 13.58.099 18.058a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.292a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/>'
};
const I = (name, cls='icon') => '<svg class="'+cls+'" viewBox="0 0 24 24" aria-hidden="true">'+(icons[name]||'')+'</svg>';
function sigil(cls='') {
  return '<svg class="'+cls+'" viewBox="0 0 100 100" fill="none" aria-hidden="true"><g stroke="currentColor"><circle cx="50" cy="50" r="40" stroke-width="1.2"/><circle cx="50" cy="50" r="34" stroke-width="2"/><path d="M50 4 91 27 91 73 50 96 9 73 9 27Z" stroke-width="1.5"/><path d="M50 13 82 32 82 68 50 87 18 68 18 32Z M50 22 70 50 50 78 30 50Z M50 22v56 M30 50h40" stroke-width="2"/><path d="m50 31 12 19-12 19-12-19z" fill="currentColor" fill-opacity=".16" stroke-width="1.5"/><path d="M50 2v10 M50 88v10 M2 50h10 M88 50h10" stroke-width="2"/></g></svg>';
}
const esc = v => String(v ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let language='en';
try{language=normalizeLanguage(localStorage.getItem('avalon-language'));}catch{}
document.documentElement.lang=language;
syncClientLanguage();
syncClientState();
let theme=DEFAULT_THEME;
try{theme=normalizeTheme(localStorage.getItem('avalon-window-theme'));}catch{}
function applyTheme(next,save=true){
  theme=normalizeTheme(next);
  document.documentElement.dataset.theme=theme;
  if(save){try{localStorage.setItem('avalon-window-theme',theme);}catch{}}
}
applyTheme(theme,true);
let accent=DEFAULT_ACCENT;
try{accent=normalizeAccent(localStorage.getItem('avalon-accent'));}catch{}
function applyAccent(next,save=true){
  accent=normalizeAccent(next);
  document.documentElement.dataset.accent=accent;
  if(save){try{localStorage.setItem('avalon-accent',accent);}catch{}}
}
applyAccent(accent,true);
let simplifiedUi=false;
try{simplifiedUi=localStorage.getItem('avalon-simplified-ui')==='1';}catch{}
let perfPrefs=readPerfPrefs();
const routePoll={},overlayViewPoll={},clickerPoll={},replayPoll={};
function syncPerfMeta(){
  const el=$('#settings-performance-panel .settings-static-meta');if(!el)return;
  const meta=[simplifiedUi?translate('Упрощённый интерфейс',language):'',translate((PERF_RATES[perfPrefs.rate]||PERF_RATES.normal).label,language)].filter(Boolean).join(' · ');
  if(el.textContent!==meta)el.textContent=meta;
}
function syncPerfUi(){
  document.documentElement.classList.toggle('simple-ui',simplifiedUi);
  document.documentElement.classList.toggle('no-anim',perfPrefs.animations===false);
  const s=$('[data-setting-simplified]');if(s)s.checked=simplifiedUi;
  const sel=$('[data-setting-live-rate]');if(sel&&sel.value!==perfPrefs.rate)sel.value=perfPrefs.rate;
  const a=$('[data-setting-animations]');if(a)a.checked=perfPrefs.animations!==false;
  syncPerfMeta();
}
function syncSimplifiedUi(){syncPerfUi();}
syncPerfUi();
function startAdaptivePolling(holder,task,delayFn){
  if(holder.adaptiveActive)return;
  holder.adaptiveActive=true;
  const seq=(holder.adaptiveSeq=(holder.adaptiveSeq||0)+1);
  const run=async()=>{
    if(holder.adaptiveSeq!==seq)return;
    holder.timer=null;
    try{await task();}catch{}
    if(holder.adaptiveSeq!==seq)return;
    holder.timer=setTimeout(run,Math.max(100,Number(delayFn())||1000));
  };
  holder.timer=setTimeout(run,Math.max(100,Number(delayFn())||1000));
}
function stopAdaptivePolling(holder){
  holder.adaptiveSeq=(holder.adaptiveSeq||0)+1;
  holder.adaptiveActive=false;
  if(holder.timer){clearTimeout(holder.timer);holder.timer=null;}
}
function rescheduleAdaptivePolling(holder,task,delayFn){
  if(!holder.adaptiveActive)return;
  stopAdaptivePolling(holder);
  startAdaptivePolling(holder,task,delayFn);
}
function reschedulePerfPolling(){
  if(capture.adaptiveActive)rescheduleAdaptivePolling(capture,()=>pollCapture(),()=>perfDelay(perfPrefs,'capture'));
  if(tradesState.adaptiveActive)rescheduleAdaptivePolling(tradesState,()=>refreshTrades(),()=>perfDelay(perfPrefs,'trades'));
  if(routePoll.adaptiveActive)rescheduleAdaptivePolling(routePoll,()=>pollRouteLive(),()=>perfDelay(perfPrefs,'route'));
  if(overlayViewPoll.adaptiveActive)rescheduleAdaptivePolling(overlayViewPoll,()=>pollOverlayView(),()=>perfDelay(perfPrefs,'ui'));
}
let expandedSettings=new Set();
try{const saved=JSON.parse(localStorage.getItem('avalon-settings-open')||'[]');if(Array.isArray(saved))expandedSettings=new Set(saved.filter(id=>typeof id==='string'));}catch{}
function syncSettingsOpen(){try{localStorage.setItem('avalon-settings-open',JSON.stringify([...expandedSettings]));}catch{}}
function captureSettingsOpen(){
  const panels=document.querySelectorAll('details.settings-accordion');
  if(!panels.length)return;
  expandedSettings=new Set([...panels].filter(panel=>panel.open).map(panel=>panel.id));
  syncSettingsOpen();
}
function syncAppTransparency(){
  const active=hosted&&desktopSettings.data?.transparent===true;
  document.documentElement.classList.toggle('app-transparent',active);
}
const fmt = n => Number(n||0).toLocaleString(localeOf(language), {maximumFractionDigits:1});
const uid = () => Math.random().toString(36).slice(2,10);
const reduceMotion = () => simplifiedUi || perfPrefs.animations===false || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
const types = {black:'Чёрная зона',royal:'Королевская зона',tunnel:'Туннель',ho:'Укрытие',
  breci:'Brecilien','gold port':'Золотой портал','gold portal':'Золотой портал'};
const typeName = t => String(t||'').split(',').map(p=>types[p.trim().toLowerCase()]||p.trim()).filter(Boolean).join(' · ')||'Другая зона';
const chestNames = {'Big Gold Chest':'Большой золотой','Small Gold Chest':'Малый золотой','Blue Chest':'Синий','Green Chest':'Зелёный'};
const localIcons=new Set(['T4_BAG','T4_CLOTH','T4_LEATHER','T4_METALBAR','T4_WOOD','T4_MAIN_SWORD','T4_MAIN_FIRESTAFF','T4_2H_BOW','T4_MAIN_HOLYSTAFF','T4_2H_INFERNOSTAFF','T4_2H_CLEAVER_HELL','T4_2H_CLAYMORE']);
function itemImage(id){
  id=marketId(id);
  if(!/^[A-Z0-9_@.-]{2,100}$/.test(id||''))return '<span class="item-fallback">'+I('diamond')+'</span>';
  const src=localIcons.has(id)?'/assets/'+id+'.png':'/item-image/'+id;
  return '<span class="item-frame"><img src="'+esc(src)+'" alt="" loading="lazy"><span class="item-fallback">'+I('diamond')+'</span></span>';
}
let zones={}, worldZones={}, recipes=[], names={}, localized={}, focusCosts={}, searchIndex=[], searchMatches=[], searchActive=0, view='map', region='eu', statsState={}, craft={id:'T4_BAG',city:'Caerleon',focus:false,daily:0,tax:6.5,fee:0,qty:1,prices:{},sale:0}, toastTimer;
let metaWeapons=[], metaState={query:'',weapon:null,matches:[],active:0,open:false,filter:'all',favoritesOnly:false,favorites:readMetaFavorites(window.localStorage),loading:false,error:'',data:null,priceMap:{},pricesLoading:false,request:0,priceRequest:0,region:''};
let marketIndex=[], marketState={query:'',item:null,matches:[],active:0,open:false,quality:1,region:'',loading:false,error:'',rows:[],request:0};
let routeState={data:null,loading:false,error:'',selected:'',live:'',lastLiveAt:0,lastRouteRev:0,busy:false,request:0,notified:new Set(),notifications:[],notificationsEnabled:false,livePolling:false};
const ROUTE_ERRORS={'invalid-name':'Введите название маршрута','invalid-zone':'Зона не найдена в базе Авалона','duplicate-zone':'Этот портал уже есть в маршруте','routes-limit':'Достигнут лимит маршрутов','stops-limit':'В маршруте уже 20 порталов','route-not-found':'Маршрут не найден','stop-not-found':'Портал не найден'};
let craftSaves=[], activeCraftSave='';
let syncState={},loadedRevision=0,lastSyncCheck=0,syncPolling=false,pendingDataRender=false,craftOpened=false;
const syncSourceRows=[['zones','Зоны Авалона'],['recipes','Рецепты и материалы'],['names','Названия предметов'],['bonuses','Бонусы городов и налоги'],['catalog','Каталог предметов и фокус'],['servers','Серверы Albion']];
let lastAutoPriceKey='',priceRequest=0,craftBestSalePending=false,bestSaleToken=0,craftHighlightKeys=new Set(),craftHighlightTimer=0;
let eventFilter='all';
let killDetails=new Map(),killDetailRequests=new Map();
let valuationPeriod='day';
try{const p=localStorage.getItem('avalon-valuation-period');if(p==='day'||p==='week')valuationPeriod=p;}catch{}
let valuationRequest=0;
let comparison={queries:['',''],matches:null,ids:['',''],profiles:null,loading:false,error:''};
let comparisonRequest=0;
let splitState=readSplit(localStorage);
let splitSaves=readSplitSaves(localStorage),splitLimit=200,pendingSplitDelete='';
let capture={data:null,fullData:false,waitFull:false,adapters:null,adaptersError:'',adaptersMessage:'',adaptersProbe:null,adaptersLoading:false,adapterChoice:'',backendMode:'',windivert:null,gearup:false,preferenceReady:false,identityDraft:'',identityDirty:false,busy:false,installBusy:false,npcap:null,npcapInstallAvailable:null,timer:null,polling:false,needsFullRender:false,dpsTab:'meter',dpsSort:'damage',lootPlayer:''};
let overlayState={config:null,loading:false,error:'',move:false,capture:null,captureShape:'',selectedWindowId:'main'};
let tradesState={data:null,error:'',busy:false,polling:false,timer:null,raw:'',seq:0,pendingRender:false};
let desktopSettings={data:null,error:'',loading:false};
let replayState={data:null,loaded:false,loading:false,error:'',draft:null,clips:[],selected:new Set(),settingsDirty:false,busy:'',polling:false,player:null,trim:null,pendingDelete:'',hotkeyCapture:{active:false,error:''}};
let replayStatusSig='',replayGallerySig='',replaySettingsSig='';
let macroState={data:normalizeMacros(null),loaded:false,loading:false,error:''};
let clickerRecording={recording:false,count:0},clickerSyncedCount=0,clickerLastRepeats=DEFAULT_CLICKER_REPEATS;
let pendingMacroEnable=null,pendingMacroDelete='',pendingClickerPresetDelete='';
const MACROS_NOTICE_HIDDEN_KEY='avalon-macros-notice-hidden';
let updateState={data:null,error:'',polling:false,timer:null,busy:false,autoApply:false};
let discordState={url:'https://discord.gg/J4mpNpfyCP',loading:false};
let npcapDismissed=false;
let npcapReminderPending=false,npcapReminderShown=false,npcapLaunchChecked=false,appReady=false;
let updateReminderPending=false,updateReminderShown=false,updateLaunchChecked=false;
let uninstallState={busy:false,error:'',timer:null};
const overlayWidgets=[['pveFame','sword','Слава PvE'],['fameCredits','spark','Свободка'],['might','might','Могущество'],['favor','favor','Благосклонность'],['buffs','buffs','Эффекты'],['portal','portal','Портал']];
try{capture.identityDraft=localStorage.getItem('avalon-identity-name')||'';capture.adapterChoice=localStorage.getItem('avalon-capture-adapter')||'';}catch{}
try{const ui=JSON.parse(localStorage.getItem('avalon-dps-ui')||'{}');if(['meter','top','self'].includes(ui.tab))capture.dpsTab=ui.tab;if(['damage','dps','healing','hps'].includes(ui.sort))capture.dpsSort=ui.sort;}catch{}
try{routeState.notificationsEnabled=localStorage.getItem('avalon-route-notifications')==='1'&&typeof Notification!=='undefined'&&Notification.permission==='granted';}catch{}
try { craftSaves=readCraftSaves(localStorage); } catch {}
const regions = {eu:'Европа',west:'Америка',east:'Азия'};
const cities = ['Caerleon','Bridgewatch','Fort Sterling','Lymhurst','Martlock','Thetford','Brecilien'];
const saleCities = [...cities,'Black Market'];
function toast(s){const el=$('#toast');el.textContent=translate(s,language);el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2800);}
let buffAlertSetting=true,buffAlertTimer=null,buffAlertQueue=[],buffAlertCurrent=null,buffAlertDesktop=false;
const buffAlertSeen=new Set();
function hideBuffAlert(){
  const el=$('#buff-alert');if(!el)return;
  clearTimeout(buffAlertTimer);buffAlertTimer=null;buffAlertCurrent=null;
  el.classList.remove('show');el.hidden=true;el.innerHTML='';
}
function setBuffAlertSetting(config){
  buffAlertSetting=!config||config.buffAlerts!==false;
  if(!buffAlertSetting){buffAlertQueue=[];hideBuffAlert();}
}
async function refreshBuffAlertSetting(){try{setBuffAlertSetting(await json('/api/overlay/config'));}catch{}}
function showNextBuffAlert(){
  const el=$('#buff-alert');if(!el)return;
  const alert=buffAlertQueue.shift();
  if(!alert){hideBuffAlert();return;}
  buffAlertCurrent=alert;
  el.innerHTML=buffAlertHtml(alert,language);
  el.hidden=false;
  requestAnimationFrame(()=>{if(buffAlertCurrent===alert)el.classList.add('show');});
  clearTimeout(buffAlertTimer);
  buffAlertTimer=setTimeout(()=>{
    if(buffAlertCurrent!==alert)return;
    el.classList.remove('show');
    buffAlertTimer=setTimeout(()=>{if(buffAlertCurrent===alert)showNextBuffAlert();},220);
  },buffAlertDisplayMs(alert));
}
function checkBuffAlerts(buffs){
  if(!buffAlertSetting||buffAlertDesktop)return;
  const alerts=collectBuffAlerts(buffs,Date.now(),buffAlertSeen);
  if(!alerts.length)return;
  for(const alert of alerts){
    if(buffAlertCurrent&&alert.key===buffAlertCurrent.key)continue;
    if(buffAlertQueue.some(item=>item.key===alert.key))continue;
    buffAlertQueue.push(alert);
  }
  if(!buffAlertCurrent)showNextBuffAlert();
}
function copyToClipboard(text){
  const fallback=()=>{try{const ta=document.createElement('textarea');ta.value=text;ta.setAttribute('readonly','');ta.style.cssText='position:fixed;left:-9999px;top:0;opacity:0';document.body.appendChild(ta);ta.select();const ok=document.execCommand('copy');ta.remove();return ok;}catch{return false;}};
  if(navigator.clipboard?.writeText)return navigator.clipboard.writeText(text).then(()=>true,()=>fallback());
  return Promise.resolve(fallback());
}
async function json(url){const r=await fetch(url);const d=await r.json();if(!r.ok)throw Error(d.error||'Ошибка загрузки');return d;}
function button(text,icon,action,classes=''){return '<button class="btn '+classes+'" data-action="'+action+'">'+(icon?I(icon):'')+esc(text)+'</button>';}
function iconButton(icon,action,label){return '<button class="btn icon-btn" data-action="'+action+'" title="'+esc(label)+'" aria-label="'+esc(label)+'">'+I(icon)+'</button>';}
let pendingViewEnter=false,viewEnterView='',viewEnterUntil=0;
function markViewEnter(){
  if(reduceMotion())return;
  pendingViewEnter=true;viewEnterView=view;viewEnterUntil=performance.now()+320;
}
function macrosAvailable(){return hosted||updateState.data?.desktop===true;}
function revealActiveTab(){
  const navEl=$('.app-nav'),tab=navEl?.querySelector('.app-tab.active');
  if(!navEl||!tab)return;
  const n=navEl.getBoundingClientRect(),r=tab.getBoundingClientRect(),pad=8;
  if(navEl.scrollWidth>navEl.clientWidth+1){
    if(r.left<n.left)navEl.scrollLeft-=(n.left-r.left+pad);
    else if(r.right>n.right)navEl.scrollLeft+=(r.right-n.right+pad);
  }
  if(navEl.scrollHeight>navEl.clientHeight+1){
    if(r.top<n.top)navEl.scrollTop-=(n.top-r.top+pad);
    else if(r.bottom>n.bottom)navEl.scrollTop+=(r.bottom-n.bottom+pad);
  }
}
const NAV_GROUPS_KEY='avalon-nav-groups';
function readNavCollapsed(){try{const raw=JSON.parse(localStorage.getItem(NAV_GROUPS_KEY)||'[]');return new Set(Array.isArray(raw)?raw.filter(id=>typeof id==='string'):[]);}catch{return new Set();}}
function writeNavCollapsed(set){try{localStorage.setItem(NAV_GROUPS_KEY,JSON.stringify([...set]));}catch{}}
function navGroups(){
  const groups=[
    {id:'overview',label:'Обзор',items:[['map','map','Карта дорог','Карта'],['routes','route','Маршруты','Маршруты']]},
    {id:'economy',label:'Экономика',items:[['craft','craft','Калькулятор','Крафт'],['market','coins','Цены на рынке','Рынок'],['split','chest','Лут-сплитер','Сплит'],['trades','trade','История трейдов','Трейды']]},
    {id:'combat',label:'Бой и лут',items:[['loot','diamond','Лут-логер','Лут-логер'],['dps','target','DPS-метр','DPS'],['builds','swords','Билды и мета','Билды'],['stats','chart','Статистика игроков','Игроки']]},
    {id:'tools',label:'Инструменты',items:[['macros','script','Скрипты','Скрипты'],['overlay','overlay','Оверлей','Оверлей'],['replay','film','Откаты','Откаты']]}
  ];
  if(!macrosAvailable())groups[3].items.shift();
  return groups;
}
function navMarkup(navView){
  const groups=navGroups(),collapsed=readNavCollapsed();
  let changed=false;
  for(const group of groups){
    if(collapsed.has(group.id)&&group.items.some(item=>item[0]===navView)){collapsed.delete(group.id);changed=true;}
  }
  if(changed)writeNavCollapsed(collapsed);
  return groups.map(group=>{
    const isCollapsed=collapsed.has(group.id);
    return '<section class="nav-group'+(isCollapsed?' collapsed':'')+'" data-nav-group="'+group.id+'">'+
      '<button type="button" class="nav-group-toggle" data-nav-group-toggle="'+group.id+'" aria-expanded="'+(!isCollapsed)+'" aria-controls="nav-group-'+group.id+'" title="'+group.label+'" aria-label="'+group.label+'">'+
        '<span class="nav-group-label">'+group.label+'</span>'+
        '<span class="nav-group-chevron" aria-hidden="true">'+I('chevron')+'</span>'+
      '</button>'+
      '<div class="nav-group-items" id="nav-group-'+group.id+'">'+
        group.items.map(n=>'<button type="button" title="'+n[2]+'" aria-label="'+n[2]+'" class="app-tab'+(navView===n[0]?' active':'')+'" data-view="'+n[0]+'"'+(navView===n[0]?' aria-current="page"':'')+'><span class="nav-icon" aria-hidden="true">'+I(n[1])+'</span><span>'+n[3]+'</span></button>').join('')+
      '</div></section>';
  }).join('');
}
function toggleNavGroup(button){
  const group=button.closest('.nav-group');if(!group)return;
  const isCollapsed=group.classList.toggle('collapsed');
  button.setAttribute('aria-expanded',String(!isCollapsed));
  const state=new Set([...document.querySelectorAll('.nav-group.collapsed')].map(el=>el.dataset.navGroup).filter(Boolean));
  writeNavCollapsed(state);
  revealActiveTab();
}
function shell(body){
  const navView=view==='compare'?'stats':view;
  const viewEnter=pendingViewEnter||(view===viewEnterView&&performance.now()<viewEnterUntil);
  app.innerHTML='<div class="shell'+(viewEnter?' view-enter':'')+'">'+
    '<aside class="app-sidebar" aria-label="Навигация">'+
      '<div class="sidebar-brand"><div class="brand-card"><div class="brand">'+sigil('brand-mark')+'<div class="brand-copy"><div class="brand-name">AO Liana</div><div class="brand-sub"><span class="brand-sub-dot"></span><span>v2.9.2</span><span class="brand-sub-sep">·</span><span>Albion Online</span></div></div></div></div></div>'+
      '<nav class="app-nav" aria-label="Разделы">'+navMarkup(navView)+'</nav>'+
      '<div class="sidebar-foot">'+
        '<div class="side-card discord-card">'+
          '<div class="discord-row">'+
            '<a class="discord-id" id="discord-account-link" href="https://discord.com/users/1468189663075373130" target="_blank" rel="noopener noreferrer" title="Открыть профиль Discord" aria-label="Открыть профиль Discord">'+I('discord','icon discord-mark')+'<span><strong>hit0ky.</strong></span></a>'+
            '<button class="discord-copy" type="button" data-action="copy-discord-nick" title="Скопировать ник Discord" aria-label="Скопировать ник Discord">'+I('copy')+'</button>'+
          '</div>'+
          '<div class="discord-row">'+
            '<a class="discord-id" id="discord-link" href="'+esc(discordState.url)+'" target="_blank" rel="noopener noreferrer" title="Открыть Discord-сервер AO Liana" aria-label="Открыть Discord-сервер AO Liana">'+I('discord','icon discord-mark')+'<span><strong>AO Liana</strong></span></a>'+
            '<button class="discord-copy" type="button" data-action="copy-discord" title="Скопировать ссылку на Discord" aria-label="Скопировать ссылку на Discord">'+I('copy')+'</button>'+
          '</div>'+
        '</div>'+
        '<div class="side-foot">AO Liana · v2.9.2 <span class="side-author">by hit0ky &amp; platinum</span></div>'+
      '</div>'+
    '</aside>'+
    '<div class="app-main">'+
      '<header class="app-header"><div class="app-header-inner">'+
        '<div class="top-stats" id="top-stats"></div>'+
        '<div class="top-actions"><span class="topbar-region" id="topbar-region" title="Регион сервера">'+I('globe')+'<span>'+esc(regions[region]||regions.eu)+'</span></span><button class="topbar-settings'+(view==='settings'?' active':'')+'" id="settings-button" type="button" data-view="settings" title="Настройки" aria-label="Настройки">'+I('settings')+'<span>Настройки</span></button><button class="update-pill" id="update-pill" data-action="update-open" hidden></button></div>'+
      '</div></header>'+
      '<div id="npcap-banner-slot"></div>'+
      '<main class="workspace"><div class="content">'+body+'</div></main>'+
    '</div></div>'+
    '<input type="file" id="npcap-file-global" accept=".exe,application/x-msdownload,application/octet-stream" hidden>';
  pendingViewEnter=false;
  localize(app,language);
  updateNpcapNotice();
  updateSyncIndicator();
  updateUpdateIndicator();
  applyDiscordLink();
  updateTopStats();
  revealActiveTab();
}
function currentNpcap(){return capture.data?.npcap||capture.npcap||null;}
function npcapErrorCode(){
  if(capture.data?.status==='error'&&NPCAP_ERROR_CODES.includes(capture.data.error))return capture.data.error;
  if(NPCAP_ERROR_CODES.includes(capture.adaptersError))return capture.adaptersError;
  return '';
}
function updateNpcapNotice(){
  const slot=$('#npcap-banner-slot');if(!slot)return;
  const html=npcapDismissed?'':npcapBanner(npcapErrorCode(),currentNpcap());
  slot.innerHTML=html;
  if(html)localize(slot,language);
}
function npcapUiState(){
  const installer=currentNpcap();
  const installStatus=installer?.status||'';
  const canInstall=capture.npcapInstallAvailable!==false;
  const code=npcapErrorCode();
  const busy=capture.installBusy||['downloading','installing','uninstalling'].includes(installStatus);
  const probe=capture.adaptersProbe||null;
  const base={installer,code,canInstall,probe,message:capture.adaptersMessage||''};
  if(busy)return {...base,state:'installing'};
  if(capture.adaptersLoading)return {...base,state:'checking'};
  if(capture.data?.status==='running'||capture.data?.status==='starting')return {...base,state:'working',code:''};
  if(code)return {...base,state:'missing'};
  if(capture.adaptersError)return {...base,state:'error',code:capture.adaptersError};
  if(capture.adapters)return {...base,state:'working',code:''};
  return {...base,state:'checking'};
}
function updateNpcapPanel(){
  const panel=$('#npcap-panel');if(!panel)return;
  panel.innerHTML=npcapPanelBody(npcapUiState(),{language,region,theme},{heading,button,esc,I});
  localize(panel,language);
}
function captureAdapterUi(){
  const status=capture.data?.status;
  return {adapters:capture.adapters||[],adaptersError:capture.adaptersError,adaptersMessage:capture.adaptersMessage,adaptersProbe:capture.adaptersProbe,adapterChoice:capture.adapterChoice,busy:capture.busy,running:status==='running'||status==='starting',activeAdapterName:(capture.data?.adapter?.name&&capture.data.adapter.name!=='windivert')?capture.data.adapter.name:'',backendMode:capture.backendMode||capture.data?.backendMode||'',windivert:capture.windivert||null,gearup:capture.gearup===true,npcap:currentNpcap()};
}
function updateCaptureAdapterPanel(){
  const panel=$('#capture-adapter-panel');if(!panel)return;
  capture.adapterPanelStale=false;
  panel.innerHTML=captureAdapterBody(captureAdapterUi(),{button,I});
  localize(panel,language);
}
function captureAdapterPanelFocused(){
  const panel=$('#capture-adapter-panel');if(!panel)return false;
  const active=document.activeElement;
  if(!active||!panel.contains(active))return false;
  return active.tagName==='SELECT'||active.tagName==='INPUT'||active.tagName==='TEXTAREA';
}
function refreshCaptureAdapterPanel(){
  if(capture.busy||captureAdapterPanelFocused()){capture.adapterPanelStale=true;return;}
  updateCaptureAdapterPanel();
}
function overlayNpcapWarning(widgets=[]){
  if(!Array.isArray(widgets)||!widgets.includes('buffs'))return '';
  const ui=npcapUiState();
  if(ui.state!=='missing')return '';
  const canInstall=ui.canInstall!==false;
  const missing=ui.code==='npcap_missing';
  const functional=NPCAP_FUNCTIONAL_CODES.includes(ui.code);
  const detail=translate(missing
    ?'Пока Npcap не установлен, таймеры эффектов в оверлее недоступны. Установите Npcap прямо отсюда.'
    :functional?npcapCaptureErrorMessage(ui.code,'ru'):'Npcap недоступен, поэтому таймеры эффектов в оверлее сейчас не работают.',language);
  return '<div class="overlay-npcap-warning" role="status">'+
    '<div class="overlay-npcap-copy"><span class="npcap-banner-mascot" aria-hidden="true">'+mascotImg('think')+'</span>'+
    '<div><b>'+esc(translate('Эффектам нужен Npcap',language))+'</b><span>'+esc(detail)+'</span></div></div>'+
    '<div class="overlay-npcap-actions">'+
    (canInstall?button('Установить Npcap','download','npcap-install','primary small'):'')+
    '<a class="btn small" href="'+NPCAP_INSTALL_URL+'" target="_blank" rel="noopener noreferrer">'+esc(translate('Скачать вручную',language))+'</a>'+
    button('Проверить снова','refresh','npcap-check','small')+
    '</div></div>';
}
function updateOverlayNpcapNotice(){
  const slot=$('#overlay-npcap-slot');if(!slot||view!=='overlay')return;
  slot.innerHTML=overlayNpcapWarning(overlayState.config?.widgets||[]);
  localize(slot,language);
}
async function npcapCheckNow(){
  if(capture.adaptersLoading)return;
  capture.adaptersError='';capture.adaptersMessage='';capture.adaptersProbe=null;
  updateNpcapNotice();updateNpcapPanel();updateOverlayNpcapNotice();
  await refreshCaptureAdapters(true,true);
}
async function checkNpcapOnLaunch(){
  if(npcapLaunchChecked)return;
  npcapLaunchChecked=true;
  await refreshCaptureAdapters(true,false);
  npcapReminderPending=NPCAP_ERROR_CODES.includes(capture.adaptersError);
  maybeShowReminders();
}
function reminderBlocked(){
  return !appReady||welcomeOpen||!welcomeSeen()||Boolean($('#modal-root')?.children.length);
}
function maybeShowUpdateReminder(){
  if(reminderBlocked()||!updateReminderPending||updateReminderShown)return false;
  const data=updateState.data;
  if(!data||!(data.status==='ready'||(data.status==='available'&&data.updateAvailable)))return false;
  updateReminderShown=true;updateReminderPending=false;
  modal('Обновления',updateReminderBody(data,language),'','update-reminder-modal',true,true);
  setTimeout(()=>$('#modal-root .update-reminder-actions .btn.primary')?.focus(),0);
  return true;
}
function maybeShowNpcapReminder(){
  if(reminderBlocked()||!npcapReminderPending||npcapReminderShown)return false;
  npcapReminderShown=true;npcapReminderPending=false;
  modal('Npcap',npcapReminderBody(language),'','npcap-reminder-modal',true,true);
  setTimeout(()=>$('#modal-root [data-action="npcap-remind-install"]')?.focus(),0);
  return true;
}
function maybeShowReminders(){
  if(maybeShowUpdateReminder())return true;
  return maybeShowNpcapReminder();
}
let lastTopStats='',lastTopStatsEl=null,lastTopStatsKey='';
function topStatsMarkup(stats,trackingMs){return topStats(stats,language,I,label=>translate(label,language),trackingMs);}
function updateTrackingElapsed(){
  const text=formatTracking(capture.data?.trackingMs);
  for(const el of document.querySelectorAll('[data-tracking-elapsed]')){
    if(el.textContent!==text)el.textContent=text;
  }
}
function updateTopStats(){
  const el=$('#top-stats');if(!el)return;
  const stats=capture.data?.stats||{};
  const trackingMs=Number(capture.data?.trackingMs)||0;
  const key=language+'|'+(stats.pveFame||0)+'|'+(stats.fameCredits||0)+'|'+(stats.might||0)+'|'+(stats.favor||0);
  if(el===lastTopStatsEl&&key===lastTopStatsKey){updateTrackingElapsed();return;}
  const html=topStatsMarkup(stats,trackingMs);
  if(el===lastTopStatsEl&&html===lastTopStats){updateTrackingElapsed();return;}
  lastTopStatsEl=el;lastTopStats=html;lastTopStatsKey=key;el.innerHTML=html;
  updateTrackingElapsed();
}
function syncSourceState(key,sources,busy){
  const unavailable=()=>({kind:'bad',label:'недоступно'});
  if(sources.local==='unavailable')return unavailable();
  if(key==='servers'){
    const values=['eu','west','east'].map(k=>sources[k]),bad=values.filter(v=>v==='unavailable').length;
    if(bad===values.length)return unavailable();
    if(bad)return {kind:'warn',label:'Частично'};
    if(values.every(v=>v==='current'||v==='updated'))return values.includes('updated')?{kind:'updated',label:'обновлено'}:{kind:'ok',label:'актуально'};
    return busy?{kind:'busy',label:'проверяется…'}:{kind:'muted',label:'—'};
  }
  const value=sources[key];
  if(value==='updated')return {kind:'updated',label:'обновлено'};
  if(value==='current')return {kind:'ok',label:'актуально'};
  if(value==='unavailable')return unavailable();
  return busy?{kind:'busy',label:'проверяется…'}:{kind:'muted',label:'—'};
}
function updateSyncIndicator(){
  const el=$('#sync-status');if(!el)return;
  const sources=syncState.sources||{};
  const values=Object.values(sources),failed=values.filter(v=>v==='unavailable').length;
  const busy=syncState.running||!syncState.lastCheck;
  const time=syncState.lastCheck?new Date(syncState.lastCheck).toLocaleTimeString(localeOf(language),{hour:'2-digit',minute:'2-digit'}):'';
  const label=busy?'Проверка данных…':failed===values.length&&failed?'Нет связи':failed?'Частично · '+time:'Проверено · '+time;
  const rows=syncSourceRows.map(([key,name])=>{
    const state=syncSourceState(key,sources,busy);
    return '<span class="sync-tip-row '+state.kind+'"><i></i><span>'+esc(translate(name,language))+'</span><b>'+esc(translate(state.label,language))+'</b></span>';
  }).join('');
  el.className='sync-status '+(busy?'busy':failed?'partial':'ok');
  el.innerHTML='<i></i><span class="sync-label">'+esc(translate(label,language))+'</span>'+
    '<span class="sync-tip" role="tooltip"><span class="sync-tip-head">'+esc(translate(label,language))+'</span>'+
    '<span class="sync-tip-list">'+rows+'</span>'+
    '<span class="sync-tip-foot">'+esc(translate('Нажмите, чтобы проверить снова',language))+'</span></span>';
  el.removeAttribute('title');
  el.setAttribute('aria-label',translate('Проверить данные сейчас',language));
}
function canRefreshView(){
  return !$('#modal-root')?.children.length&&!document.activeElement?.matches('input,select,textarea');
}
function canRefreshTrades(){return !$('#modal-root')?.children.length;}
function heading(k,title,sub,actions=''){
  const eyebrow=k&&/[А-Яа-я]/.test(k)?'<span class="eyebrow">'+k+'</span>':'';
  return '<div class="page-head"><div class="page-head-copy">'+eyebrow+'<h1>'+title+'</h1>'+(sub?'<p>'+sub+'</p>':'')+'</div>'+(actions?'<div class="panel-tools">'+actions+'</div>':'')+'</div>';
}
function pvpTabs(active) {
  return '<div class="stats-tabs" role="tablist">' +
    '<button class="btn small ' + (active === 'stats' ? 'selected-tab' : '') + '" role="tab" aria-selected="' + (active === 'stats') + '" data-view="stats">' + I('user') + 'Профиль</button>' +
    '<button class="btn small ' + (active === 'compare' ? 'selected-tab' : '') + '" role="tab" aria-selected="' + (active === 'compare') + '" data-view="compare">' + I('chart') + 'Сравнение игроков</button></div>';
}
function statBox(icon,value,label,valueClass=''){return '<div class="stat-box stat-icon-box"><span class="stat-icon">'+I(icon)+'</span><div><b'+(valueClass?' class="'+valueClass+'"':'')+'>'+value+'</b><span>'+label+'</span></div></div>';}
const statGroupIcons={PvE:'sword',Gathering:'pickaxe',Crafting:'craft',FishingFame:'fish',FarmingFame:'sprout',CrystalLeague:'gem'};
const statGroupIcon=key=>statGroupIcons[key]||'spark';
function renderMap(){
  const body=heading('Навигация / Карта зон','Карта зон','Найдите зону Авалона или Опен Ворлд и смотрите её схему и POI.')+
    '<div class="map-search"><label for="map-zone-query">'+I('search')+'<span>Зона Авалона или Опен Ворлд</span></label>'+
    '<input id="map-zone-query" type="search" placeholder="Название зоны, например Runnelvein Sink или Cases-Ugumlos" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="map-zone-results">'+
    '<div id="map-zone-results" class="map-search-results hidden" role="listbox"></div></div>'+
    '<div id="map-previews" class="map-previews"></div>';
  shell(body);renderMapPreviews();
}
const chestIconTypes={'Big Gold Chest':'goldBig','Small Gold Chest':'goldSmall','Blue Chest':'blueBig','Green Chest':'green'};
function chestRows(z){
  return Object.entries(chestNames).map(([k,label])=>{
    const color=k==='Blue Chest'?'blue':k==='Green Chest'?'green':'gold';
    return '<div class="loot-row chest-'+color+'"><span>'+zoneMapIconSvg({kind:'chest',type:chestIconTypes[k]})+label+'</span><b>'+fmt(z?.chests?.[k]||0)+'</b></div>';
  }).join('');
}
const isWorldZone=z=>Array.isArray(z?.pois);
function resolveMapZone(name){return name?(zones[name]||worldZones[name]||null):null;}
const worldZoneTypeKeys={black:'Чёрная зона',red:'Красная зона',yellow:'Жёлтая зона',blue:'Синяя зона',city:'Город','city-black':'Город чёрной зоны'};
function worldZoneTypeKey(z){const c=String(z?.color||'').toLowerCase();return worldZoneTypeKeys[c]||worldZoneTypeKeys[zoneColor(z)]||'Другая зона';}
const poiResourceNames={ore:'Руда',wood:'Древесина',fiber:'Волокно',hide:'Шкуры',rock:'Камень'};
const poiStaticEntrance=p=>p?.entrance==='main'?'main':'side';
const poiStaticTier=p=>{const t=Number(p?.tier);return Number.isFinite(t)?Math.max(3,Math.min(8,Math.round(t))):5;};
const legendDungeonLabels={solo:'Соло-подземелье',group:'Групповое подземелье',elite:'Элитное подземелье'};
const legendChestNames={green:'Зелёный сундук',blueBig:'Синий сундук',goldSmall:'Малый золотой сундук',goldBig:'Большой золотой сундук'};
const legendChestColors={green:'green',blueBig:'blue',goldSmall:'gold',goldBig:'gold'};
function legendRows(z){
  const items=zoneMapItems(z);
  return items.map(item=>{
    const chip=zoneMapIconSvg(item);
    if(item.kind==='resource'){
      const name=translate(poiResourceNames[item.main]||item.main,language)+' T'+item.tier;
      const big=item.big?' · '+translate('большая нода',language):'';
      const extra=item.sub?'+ '+translate(poiResourceNames[item.sub]||item.sub,language):'';
      return '<div class="loot-row zone-legend-row zone-legend-res zone-res-'+item.main+'"><span>'+chip+'<span>'+esc(name+big)+'</span></span>'+(extra?'<b class="zone-legend-extra">'+esc(extra)+'</b>':'')+'</div>';
    }
    if(item.kind==='dungeon')return '<div class="loot-row zone-legend-row zone-legend-dungeon zone-dungeon-'+item.type+'"><span>'+chip+'<span>'+esc(translate(legendDungeonLabels[item.type],language))+'</span></span><b>'+fmt(item.count)+'</b></div>';
    if(item.kind==='chest')return '<div class="loot-row zone-legend-row zone-legend-chest chest-'+legendChestColors[item.type]+'"><span>'+chip+'<span>'+esc(translate(legendChestNames[item.type],language))+'</span></span><b>'+fmt(item.count)+'</b></div>';
    return '';
  }).join('');
}
function poiRows(z){
  const pois=Array.isArray(z?.pois)?z.pois.filter(p=>p&&typeof p==='object'):[];
  const rows=[];
  const zoneTier=Math.max(2,Math.min(8,Math.round(Number(z?.tier)||6)));
  const add=(cls,label,count,item)=>{if(count>0)rows.push('<div class="loot-row poi-row '+cls+'"><span>'+zoneMapIconSvg(item)+esc(label)+'</span><b>'+fmt(count)+'</b></div>');};
  const count=test=>pois.filter(test).length;
  add('poi-castle',translate('Замок',language),count(p=>p.kind==='castle'),{kind:'castle'});
  add('poi-castleOutpost',translate('Застава',language),count(p=>p.kind==='castleOutpost'),{kind:'castleOutpost'});
  add('poi-smuggler',translate('Логово контрабандистов',language),count(p=>p.kind==='smuggler'),{kind:'smuggler'});
  for(const entrance of ['main','side']){
    for(let tier=3;tier<=8;tier++){
      add('poi-static poi-static-'+entrance,translate('Статик',language)+' T'+tier+' · '+translate(entrance==='main'?'главный вход':'боковой вход',language),count(p=>p.kind==='static'&&poiStaticEntrance(p)===entrance&&poiStaticTier(p)===tier),{kind:'static',entrance,tier});
    }
  }
  add('poi-factionOutpost',translate('Фракционный аванпост',language),count(p=>p.kind==='factionOutpost'),{kind:'factionOutpost',biome:z?.biome});
  for(const res of ['ore','wood','fiber','hide','rock']){
    add('poi-hotspot',translate('Ресурсный хотспот',language)+': '+translate(poiResourceNames[res],language),count(p=>p.kind==='resourceHotspot'&&p.resource===res),{kind:'resourceHotspot',resource:res,tier:zoneTier});
  }
  add('poi-territory poi-territory-resource',translate('Клайм',language)+' · '+translate('ресурсы',language),count(p=>p.kind==='territory'&&p.res!=='farm'),{kind:'territory',res:'resource'});
  add('poi-territory poi-territory-farm',translate('Клайм',language)+' · '+translate('ферма',language),count(p=>p.kind==='territory'&&p.res==='farm'),{kind:'territory',res:'farm'});
  return rows.join('');
}
function mapZonePill(z){
  const tier='T'+esc(z.tier||'—');
  if(isWorldZone(z))return tier+' · '+esc(translate(worldZoneTypeKey(z),language));
  return tier+' · '+esc(translate(typeName(z.type),language));
}
function mapZoneSummary(z,showTitle=true){
  const world=isWorldZone(z);
  if(!world&&!showTitle)return {cls:'zone-preview-chests',html:chestRows(z)};
  const rows=world?poiRows(z):legendRows(z);
  const title=showTitle?'<span class="section-label poi-summary-title">'+esc(translate(world?'POI зоны':'Легенда зоны',language))+'</span>':'';
  const empty=translate(world?'Нет данных о POI':'Нет данных',language);
  return {cls:'zone-preview-chests zone-poi-summary',html:title+(rows||'<div class="poi-empty">'+esc(empty)+'</div>')};
}
let modalCloseTimer=null;
function clearModalRoot(){
  replayPlayerDestroy();
  if(modalCloseTimer){clearTimeout(modalCloseTimer);modalCloseTimer=null;}
  $('#modal-root').innerHTML='';
}
function dismissModal(back){
  if(!back?.isConnected||back.classList.contains('closing'))return;
  if(reduceMotion()){clearModalRoot();return;}
  back.classList.add('closing');
  modalCloseTimer=setTimeout(()=>{
    modalCloseTimer=null;
    if(back.isConnected)back.remove();
    if(view==='trades'&&tradesState.pendingRender&&canRefreshTrades())renderTrades();
  },170);
}
function modal(title, body, form='', className='', showClose=true, animate=true){
  replayPlayerDestroy();
  stopReplayHotkeyCapture();
  const closeBtn=showClose?iconButton('close','close','Закрыть'):'';
  const backClass='modal-back'+(className==='welcome-modal'?' welcome-back':'')+(animate?'':' modal-static');
  if(modalCloseTimer){clearTimeout(modalCloseTimer);modalCloseTimer=null;}
  $('#modal-root').innerHTML='<div class="'+backClass+'"><section class="modal'+(className?' '+className:'')+'" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><div class="panel-head"><h2>'+esc(title)+'</h2>'+closeBtn+'</div>'+
    (form?'<form class="pad" data-form="'+form+'" novalidate>'+body+'</form>':'<div class="pad">'+body+'</div>')+'</section></div>';
  localize($('#modal-root'),language);
  setTimeout(()=>{
    const root=$('#modal-root');
    (root.querySelector('[autofocus]:not([type=hidden])')||root.querySelector('input:not([type=hidden]), select, textarea')||root.querySelector('button[data-action="close"]'))?.focus();
  },0);
}
const WELCOME_SEEN_KEY='avalon-welcome-seen';
let welcomeOpen=false;
function welcomeSeen(){
  try{return localStorage.getItem(WELCOME_SEEN_KEY)==='1';}catch{return false;}
}
function showWelcomeModal(animate=true){
  welcomeOpen=true;
  modal('AO Liana',welcomeMascotBody(language),'','welcome-modal',false,animate);
  setTimeout(()=>$('#modal-root [data-welcome-language].active')?.focus(),0);
}
function syncClientLanguage(){
  fetch('/api/client/language',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({language})}).catch(()=>{});
}
function syncClientState(){
  fetch('/api/client/state').then(r=>r.ok?r.json():null).then(d=>{if(d&&d.desktop===true)buffAlertDesktop=true;}).catch(()=>{});
}
function setLanguage(next){
  language=normalizeLanguage(next);
  document.documentElement.lang=language;
  try{localStorage.setItem('avalon-language',language);}catch{}
  syncClientLanguage();
}
function closeModal(){
  if(uninstallState.busy||welcomeOpen)return;
  replayPlayerDestroy();
  if($('#modal-root [data-macro-notice-hide]')?.checked){try{localStorage.setItem(MACROS_NOTICE_HIDDEN_KEY,'1');}catch{}}
  const restoreMacro=Boolean(pendingMacroEnable);
  pendingMacroEnable=null;pendingMacroDelete='';pendingClickerPresetDelete='';
  if(restoreMacro){if(view==='settings')renderSettings();else if(view==='macros')renderMacros();}
  const back=$('#modal-root .modal-back');
  if(back){dismissModal(back);setTimeout(()=>maybeShowReminders(),220);return;}
  clearModalRoot();
  if(view==='trades'&&tradesState.pendingRender&&canRefreshTrades())renderTrades();
  maybeShowReminders();
}
const actions = label => '<div class="modal-actions">'+button('Отмена',null,'close')+'<button class="btn primary" type="submit">'+esc(label)+'</button></div>';
let mapSearchMatches=[],mapSearchActive=0;
let mapPreviews=[];
try{const saved=JSON.parse(localStorage.getItem('avalon-zone-previews')||'[]');if(Array.isArray(saved))mapPreviews=saved.filter(n=>typeof n==='string');}catch{}
function saveMapPreviews(){try{localStorage.setItem('avalon-zone-previews',JSON.stringify(mapPreviews));}catch{}}
function renderMapPreviews(){
  const el=$('#map-previews');if(!el)return;
  const entries=mapPreviews.map(n=>({name:n,zone:resolveMapZone(n)})).filter(e=>e.zone);
  if(!entries.length){
    el.innerHTML='<div class="empty">'+esc(translate('Порталы появятся здесь после поиска.',language))+'</div>';
    return;
  }
  const main=entries[0].name,z=entries[0].zone,mainIndex=mapPreviews.indexOf(main);
  const mainColor=zoneColor(z);
  const world=isWorldZone(z);
  let mapSvg='';
  try{mapSvg=zoneMapSvg(z,{name:main,language});}catch{mapSvg='';}
  const removeLabel=esc(translate('Убрать из истории',language));
  const mainSummary=mapZoneSummary(z);
  let html='<article class="zone-preview zone-preview-main">'+
    '<div class="zone-preview-head"><div><span class="section-label zone-preview-kicker">'+esc(translate(world?'Проверенная зона':'Последний проверенный портал',language))+'</span><b>'+esc(main)+'</b>'+
    '<span class="pill">'+I('diamond','icon')+' '+mapZonePill(z)+'</span></div>'+
    '<button class="btn icon-btn" data-close-preview="'+mainIndex+'" title="'+removeLabel+'" aria-label="'+removeLabel+'">'+I('close')+'</button></div>'+
    '<div class="zone-preview-main-body"><div class="zone-emblem zone-img zone-img-'+mainColor+'">'+(mapSvg||sigil())+'</div><div class="'+mainSummary.cls+'">'+mainSummary.html+'</div></div></article>';
  const rest=entries.slice(1);
  if(rest.length){
    html+='<div class="portal-history-head"><span class="section-label">'+esc(translate('История поиска',language))+'</span></div><div class="portal-history">'+
      rest.map(({name,zone})=>{
        const index=mapPreviews.indexOf(name);
        const summary=mapZoneSummary(zone,false);
        return '<article class="zone-preview zone-preview-history" data-history-zone="'+esc(name)+'" role="button" tabindex="0" title="'+esc(translate('Нажмите, чтобы сделать основным',language))+'">'+
          '<div class="zone-preview-head"><div><b>'+esc(name)+'</b><span class="pill">'+mapZonePill(zone)+'</span></div>'+
          '<button class="btn icon-btn" data-close-preview="'+index+'" title="'+removeLabel+'" aria-label="'+removeLabel+'">'+I('close')+'</button></div>'+
          '<div class="'+summary.cls+'">'+summary.html+'</div></article>';
      }).join('')+'</div>';
  }
  el.innerHTML=html;
  localize(el,language);
}
function hideMapSearch(){
  const box=$('#map-zone-results'),input=$('#map-zone-query');
  if(box)box.classList.add('hidden');
  if(input){input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');}
}
function updateMapSearch(value){
  const box=$('#map-zone-results'),input=$('#map-zone-query');if(!box||!input)return;
  const q=value.trim().toLowerCase();if(!q){hideMapSearch();return;}
  mapSearchMatches=[...Object.keys(zones),...Object.keys(worldZones)].filter(n=>n.toLowerCase().includes(q))
    .sort((a,b)=>Number(b.toLowerCase()===q)-Number(a.toLowerCase()===q)||Number(b.toLowerCase().startsWith(q))-Number(a.toLowerCase().startsWith(q))||a.localeCompare(b)).slice(0,10);
  mapSearchActive=0;
  box.innerHTML=mapSearchMatches.length?mapSearchMatches.map((n,i)=>'<button type="button" role="option" id="map-zone-option-'+i+'" aria-selected="'+(i===0)+'" class="map-search-option '+(i===0?'selected':'')+'" data-map-zone="'+esc(n)+'"><b>'+esc(n)+'</b><span>'+mapZonePill(resolveMapZone(n))+'</span></button>').join(''):'<div class="empty">'+esc(translate('Зона не найдена в базе.',language))+'</div>';
  box.classList.remove('hidden');input.setAttribute('aria-expanded','true');
  if(mapSearchMatches.length)input.setAttribute('aria-activedescendant','map-zone-option-0');
  localize(box,language);
}
function openMapZone(name){
  if(!name||!resolveMapZone(name))return;
  const existing=mapPreviews.indexOf(name);
  if(existing>=0)mapPreviews.splice(existing,1);
  mapPreviews.unshift(name);
  saveMapPreviews();
  hideMapSearch();
  const input=$('#map-zone-query');if(input){input.value='';input.focus();}
  renderMapPreviews();
}
function promoteMapZone(name){
  if(!name||!resolveMapZone(name))return;
  const existing=mapPreviews.indexOf(name);
  if(existing===0)return;
  if(existing>0)mapPreviews.splice(existing,1);
  mapPreviews.unshift(name);
  saveMapPreviews();
  renderMapPreviews();
}
function moveMapSearch(delta){
  if(!mapSearchMatches.length)return;
  mapSearchActive=(mapSearchActive+delta+mapSearchMatches.length)%mapSearchMatches.length;
  document.querySelectorAll('.map-search-option').forEach((el,i)=>{
    el.classList.toggle('selected',i===mapSearchActive);el.setAttribute('aria-selected',String(i===mapSearchActive));
  });
  $('#map-zone-query')?.setAttribute('aria-activedescendant','map-zone-option-'+mapSearchActive);
  $('#map-zone-option-'+mapSearchActive)?.scrollIntoView({block:'nearest'});
}
function renderStats(){
  const s=statsState;
  let result='';
  if(s.loading)result='<div class="empty">Загрузка игровых данных…</div>';
  else if(s.error)result='<div class="notice">'+esc(s.error)+'</div>';
  else if(s.profile){
    const p=s.profile, kills=s.kills||[],deaths=s.deaths||[];
    const k=Number(p.KillFame||0),d=Number(p.DeathFame||0);
    const assists=assistSummary([...(s.history?.kills||[]),...kills]).assists;
    result='<section class="panel"><div class="panel-head"><div class="panel-title">'+I('user')+esc(p.Name)+'</div><span class="pill">'+esc(p.GuildName||'Без гильдии')+'</span></div><div class="pad stack">'+
      (p.AllianceName?'<div class="muted">Альянс · '+esc(p.AllianceName)+'</div>':'')+
      '<div class="stat-grid stat-profile">'+statBox('swords',fmt(k),'Слава за убийства')+statBox('skull',fmt(d),'Слава за смерти')+
      statBox('scale',d?Number(p.FameRatio??k/d).toLocaleString(localeOf(language),{maximumFractionDigits:2}):'—','Соотношение славы')+
      statBox('target',fmt(assists),'Ассисты в килах')+'</div></div></section>'+
      valuationPanel(s)+lifetimePanel(p.LifetimeStatistics)+eventPanel(s);
  } else if(s.results)result='<section class="panel pad"><div class="panel-title">'+I('search')+'Результаты поиска</div>'+
    (s.results.length?s.results.slice(0,30).map(p=>'<button class="result-btn" data-action="player-'+esc(p.Id)+'"><span><b>'+esc(p.Name)+'</b><br><span class="muted">'+esc(p.GuildName||'Без гильдии')+'</span></span>'+I('chevron')+'</button>').join(''):'<div class="empty">Игроки не найдены.</div>')+'</section>';
  else result='';
  shell(heading('Профили / PvP','Статистика игроков','Поиск профиля и последних событий на выбранном сервере.',pvpTabs('stats'))+
    '<div class="stack"><section class="panel pad"><form class="search-row" data-form="stats"><input name="query" placeholder="Никнейм игрока" minlength="2" maxlength="40" value="'+esc(s.query||'')+'" required><button class="btn primary" type="submit">'+I('search')+'Найти</button></form></section>'+result+
    '</div>');
}
function valuationPanel(s){
  const v=s.valuation;
  const periods=[['day','За день'],['week','За неделю']];
  const switchHtml='<div class="period-switch">'+periods.map(([id,label])=>'<button class="btn small '+(id===valuationPeriod?'primary':'')+'" data-valuation-period="'+id+'">'+label+'</button>').join('')+'</div>';
  let content='<div class="muted">Загрузка цен…</div>';
  let mood=statsMascotHtml({loading:true},language);
  if(v?.error){
    content='<div class="notice">Не удалось загрузить цены.</div>';
    mood=statsMascotHtml({error:true},language);
  }else if(v&&!v.loading){
    const sum=summarizeValuation(v.entries,valuationPeriod);
    const net=sum.gained-sum.lost;
    const range=sum.from===null?'':sum.from===sum.to?' · '+dateTime(sum.from):' · '+dateTime(sum.from)+' — '+dateTime(sum.to);
    content='<div class="stat-grid">'+statBox('coins',sum.killItems?fmt(sum.gained):'—','Стоимость жертв','win')+
      statBox('coins',sum.deathItems?fmt(sum.lost):'—','Общая сумма потерь','loss')+
      statBox('scale',sum.killItems||sum.deathItems?fmt(net):'—','Баланс',net<0?'loss':net>0?'win':'neutral')+'</div>'+
      '<div class="muted">Убийств · '+fmt(sum.kills)+' · Ассистов · '+fmt(sum.assists||0)+' · Смертей · '+fmt(sum.deaths)+
      (sum.missing?' · <span class="warning">Без цены: '+fmt(sum.missing)+'</span>':'')+'</div>'+
      '<div class="muted">'+(valuationPeriod==='week'?'За последние 7 дней':'За последние 24 часа')+(sum.from===null?' · событий нет':range)+'</div>';
    mood=statsMascotHtml({sum},language);
  }
  return '<section class="panel"><div class="panel-head"><div class="panel-title">'+I('chart')+'Финансы PvP</div>'+switchHtml+'</div><div class="pad stack">'+content+mood+
    '<small class="muted">Средние цены по городам · Оценка до дележа</small></div></section>';
}
function setValuationPeriod(period){
  if(period!=='day'&&period!=='week')return;
  valuationPeriod=period;
  try{localStorage.setItem('avalon-valuation-period',period);}catch{}
  renderStats();
}
function rememberHistory(s){
  if(!s?.profile?.Id)return;
  const key='avalon-kill-history:'+(s.region||region)+':'+s.profile.Id;
  let previous={};
  try{previous=JSON.parse(localStorage.getItem(key)||'{}')||{};}catch{}
  const history=mergeHistory(previous,s.kills||[],s.deaths||[]);
  try{localStorage.setItem(key,JSON.stringify(history));}catch{}
  s.history=history;
}
async function loadValuation(s){
  const request=++valuationRequest,server=s.region||region;
  const events=valuationEvents(s.history?.kills||s.kills||[],s.history?.deaths||s.deaths||[]);
  s.valuation={loading:true};
  const ids=[...new Set(events.flatMap(e=>e.items.map(i=>i.id)))],marketRows=[];
  try{
    for(let i=0;i<ids.length;i+=30){
      const rows=await json('/api/prices?region='+server+'&all=1&ids='+encodeURIComponent(ids.slice(i,i+30).join(',')));
      if(request!==valuationRequest||statsState!==s)return;
      marketRows.push(...rows);
    }
    if(request!==valuationRequest||statsState!==s)return;
    const prices=averageMarketPrices(marketRows,cities);
    const entries=valuationEntries(events,prices);
    s.valuation={loading:false,entries,events:Object.fromEntries(entries.map(e=>[e.kind+':'+e.id,{value:e.value,missing:e.missing}]))};
  }catch{if(request!==valuationRequest||statsState!==s)return;s.valuation={error:true};if(view==='stats'&&canRefreshView())renderStats();return;}
  if(view==='stats'&&canRefreshView())renderStats();
}
function dateTime(value){
  if(!value)return '—';
  const d=new Date(value);
  return Number.isNaN(d.getTime())?String(value):d.toLocaleString(localeOf(language),{dateStyle:'medium',timeStyle:'short'});
}
function lifetimePanel(lifetime){
  const groups=statisticGroups(lifetime,language);
  if(!groups.length)return '<div class="notice">Пожизненная статистика недоступна.</div>';
  const details=groups.map(group=>({group,rows:statisticDetailRows(group,language)})).filter(x=>x.rows.some(r=>r.path.length));
  return '<section class="panel"><div class="panel-head"><div class="panel-title">'+I('chart')+'Пожизненная статистика</div></div><div class="pad stack">'+
    '<div class="stat-grid">'+groups.filter(g=>g.total!==undefined).map(g=>statBox(statGroupIcon(g.key),fmt(g.total),esc(g.label))).join('')+'</div>'+
    '<div class="stat-details">'+details.map(({group:g,rows})=>'<details><summary><span class="stat-summary">'+I(statGroupIcon(g.key))+esc(g.label)+'</span></summary>'+
      '<div class="stat-lines">'+rows.map(r=>'<div class="detail-row"><span>'+esc(r.path.join(' / ')||g.label)+'</span><b>'+esc(typeof r.value==='number'?fmt(r.value):r.value)+'</b></div>').join('')+'</div></details>').join('')+'</div>'+
    (lifetime?.Timestamp?'<div class="muted">Обновлено · '+esc(dateTime(lifetime.Timestamp))+'</div>':'')+'</div></section>';
}
function qualityName(quality){
  const names={1:'Обычное',2:'Хорошее',3:'Выдающееся',4:'Отличное',5:'Шедевр'};
  return names[Number(quality)]||'';
}
const killKey=(server,eventId)=>server+':'+String(eventId);
const killHelpers=()=>({I,itemImage,itemLabel,tierLabel,qualityLabel:qualityName});
function killStateFor(server,eventId){return killDetails.get(killKey(server,eventId))||{status:'idle'};}
function refreshKillDetailCards(server,eventId){
  const state=killStateFor(server,eventId);
  document.querySelectorAll('.event-card[data-kill-event]').forEach(card=>{
    if(card.dataset.killRegion!==server||String(card.dataset.killEvent)!==String(eventId))return;
    const box=card.querySelector('[data-kill-detail]');if(!box)return;
    box.innerHTML=killDetailHtml(state,language,killHelpers());
    localize(box,language);
  });
}
async function loadKillDetails(server,eventId,force=false){
  if(!server||eventId==null)return;
  const key=killKey(server,eventId),existing=killDetails.get(key);
  if(killDetailRequests.has(key))return killDetailRequests.get(key);
  if(!force){
    if(existing?.status==='ready'||existing?.status==='loading')return;
    if(existing?.status==='pending'&&Number(existing.retryAt)>Date.now())return;
    if(existing?.status==='error'&&Date.now()-Number(existing.failedAt||0)<8000)return;
  }
  killDetails.set(key,{status:'loading'});
  refreshKillDetailCards(server,eventId);
  const task=(async()=>{
    try{
      const data=await json('/api/event/'+encodeURIComponent(eventId)+'?region='+encodeURIComponent(server));
      if(data?.status==='pending'){
        const minutes=Math.max(1,Math.round(Number(data.retryMinutes)||5));
        killDetails.set(key,{status:'pending',retryMinutes:minutes,retryAt:Date.now()+minutes*60000,killboardUrl:data.killboardUrl||''});
      }else if(data?.status==='ready'){
        killDetails.set(key,{status:'ready',victim:data.victim||{name:'',inventory:[]},killboardUrl:data.killboardUrl||''});
      }else{
        killDetails.set(key,{status:'error',failedAt:Date.now()});
      }
    }catch(e){
      killDetails.set(key,{status:'error',failedAt:Date.now(),message:e?.message||''});
    }finally{
      killDetailRequests.delete(key);
      refreshKillDetailCards(server,eventId);
    }
  })();
  killDetailRequests.set(key,task);
  return task;
}
function buildCard(title,player){
  if(!player)return '';
  const items=Object.values(player.Equipment||{}).filter(item=>item&&typeof item.Type==='string');
  if(!items.length)return '';
  const power=Number(player.AverageItemPower);
  return '<div class="loadout-card event-build"><div class="loadout-head"><span>'+esc(title)+(player.Name?' · <b>'+esc(player.Name)+'</b>':'')+'</span>'+
    (power>0?'<strong>'+esc(fmt(Math.round(power))+' IP')+'</strong>':'')+'</div><div class="loadout-items">'+
    items.map(item=>{
      const quality=Number(item.Quality);
      const meta=[tierLabel(item.Type),quality>1?qualityName(quality):''].filter(Boolean).join(' · ');
      return '<div class="loadout-item">'+itemImage(item.Type)+'<div><b>'+esc(itemLabel(item.Type))+'</b>'+(meta?'<small>'+esc(meta)+'</small>':'')+'</div></div>';
    }).join('')+'</div></div>';
}
function eventPanel(s){
  const rawKills=[...(s.history?.kills||[]),...(s.kills||[])],rawDeaths=[...(s.history?.deaths||[]),...(s.deaths||[])];
  const allRecent=recentEventEntries(eventEntries(rawKills,rawDeaths,s.topKills||[],'all'));
  const entries=eventFilter==='all'?allRecent:recentEventEntries(eventEntries(rawKills,rawDeaths,s.topKills||[],eventFilter));
  const averages=eventFameAverages(allRecent);
  const serverRegion=s.region||region;
  const filters=[['all','Все'],['kills','Убийства'],['deaths','Смерти'],['top','Лучшие убийства']];
  return '<section class="panel"><div class="panel-head"><div class="panel-title">'+I('clock')+'История событий</div><span class="muted">За последнюю неделю</span></div><div class="event-filters">'+
    filters.map(([id,label])=>'<button class="btn small '+(id===eventFilter?'primary':'')+'" data-event-filter="'+id+'">'+label+'</button>').join('')+'</div>'+
    (eventFilter==='top'&&s.topKills===null?'<div class="empty">Список лучших убийств недоступен.</div>':
      entries.length?'<div class="event-list">'+entries.map(({e,kind})=>{
        const opponent=kind==='kill'?e.Victim:e.Killer;
        const count=e.numberOfParticipants??e.NumberOfParticipants;
        const assists=kind==='kill'?eventAssists(e):null;
        return '<details class="event-card" data-kill-region="'+esc(serverRegion)+'" data-kill-event="'+esc(e.EventId)+'"><summary><span class="event-kind '+(kind==='kill'?'win':'loss')+'">'+(kind==='kill'?I('swords'):I('skull'))+(kind==='kill'?'Убийство':'Смерть')+'</span>'+
          '<b>'+esc(opponent?.Name||'—')+'</b>'+killPillHtml(killReaction(kind,e.TotalVictimKillFame,averages[kind],language,e.Victim))+'<span class="event-fame">'+I('spark')+fmt(e.TotalVictimKillFame)+'</span><small>'+esc(dateTime(e.TimeStamp))+'</small></summary>'+
          '<div class="stat-lines">'+(opponent?.GuildName?'<div class="detail-row"><span>Гильдия</span><b>'+esc(opponent.GuildName)+'</b></div>':'')+
          (opponent?.AllianceName?'<div class="detail-row"><span>Альянс</span><b>'+esc(opponent.AllianceName)+'</b></div>':'')+
          '<div class="detail-row"><span>Слава за событие</span><b>'+fmt(e.TotalVictimKillFame)+'</b></div>'+
          (s.valuation?.events?.[kind+':'+e.EventId]?'<div class="detail-row"><span>Оценка стоимости</span><b>'+
            (s.valuation.events[kind+':'+e.EventId].value?fmt(s.valuation.events[kind+':'+e.EventId].value):'—')+'</b></div>':'')+
          (count!=null?'<div class="detail-row"><span>Участники</span><b>'+fmt(count)+'</b></div>':'')+
          (assists!=null?'<div class="detail-row"><span>Ассисты</span><b>'+fmt(assists)+'</b></div>':'')+
          (e.EventId!=null?'<div class="detail-row"><span>ID события</span><b>'+esc(e.EventId)+'</b></div>':'')+
          buildCard('Билд убийцы',e.Killer)+buildCard('Билд убитого',e.Victim)+
          (e.EventId!=null?'<div data-kill-detail>'+killDetailHtml(killStateFor(serverRegion,e.EventId),language,killHelpers())+'</div>':'')+
          '</div></details>';
      }).join('')+'</div>':'<div class="empty">За последнюю неделю событий нет.</div>')+'</section>';
}
async function searchPlayers(q){
  statsState={query:q,loading:true};renderStats();
  try{const results=await json('/api/search?region='+region+'&q='+encodeURIComponent(q));statsState={query:q,results};}
  catch(e){statsState={query:q,error:e.message};}
  if(view==='stats')renderStats();
}
async function playerProfile(id){
  const q=statsState.query,server=region;eventFilter='all';statsState={query:q,server,loading:true};statsRefreshAt=Date.now();renderStats();
  try{const d=await json('/api/player/'+encodeURIComponent(id)+'?region='+server);if(region!==server)return;statsState={query:q,server,...d};}
  catch(e){if(region!==server)return;statsState={query:q,server,error:e.message};}
  if(statsState.profile)rememberHistory(statsState);
  if(view==='stats')renderStats();
  if(statsState.profile)loadValuation(statsState);
}
function recipe(){return recipes.find(r=>r.uniquename===craft.id);}
function variant(){return recipe()?.enchantments?.[craft.enchant]||recipe()?.variants?.[Number(craft.variant)||0]||recipe()?.variants?.[0];}
function enchantedId(id,e){return craftOutputId(id,e,recipes.find(r=>r.uniquename===id));}
function materials(){
  const r=recipe();if(!r)return [];
  return (variant()?.resources||[]).map(m=>{
    const id=enchantedMaterialId(m.item,craft.enchant);
    return {id,count:m.count,returnable:isReturnableMaterial(id,m.noReturn)};
  });
}
function canEnchant(){return enchantableRefinement(recipe())||(Number(recipe()?.tier)>=4&&/_(MAIN_|2H_|HEAD_|ARMOR_|SHOES_|OFF_|BAG|CAPE)/.test('_'+craft.id)&&materialsBaseRegular());}
function materialsBaseRegular(){return (recipe()?.variants?.[Number(craft.variant)||0]?.resources||[]).some(m=>isEnchantableMaterial(m.item));}
function materialQuantityHtml(base, returnable, id){
  const qty=Math.max(1,Math.ceil(Number(craft.qty)||1));
  const returns=returnable&&craft.returns?.[id]!==false;
  const rate=returns?currentBonus().rate:0;
  const summary=materialPurchaseSummary(base,qty,rate,returns);
  const parts=[];
  if(qty>1)parts.push(fmt(requiredMaterialCount(base,1))+' '+translate('шт. / крафт',language));
  if(!returnable)parts.push(translate('не возвращается',language));
  else if(summary.returned>0)parts.push(translate('до возврата',language)+' '+fmt(summary.gross)+' '+translate('шт.',language));
  if(returnable&&summary.returned>0)parts.push(translate('вернётся',language)+' ≈ '+fmt(summary.returned)+' '+translate('шт.',language));
  return '<b class="material-total">'+translate('Купить',language)+': '+fmt(summary.total)+' '+translate('шт.',language)+'</b>'+
    (parts.length?'<span class="material-per-craft"> · '+parts.join(' · ')+'</span>':'');
}
function updateMaterialQuantities(){
  document.querySelectorAll('[data-material-base]').forEach(el=>{
    const requirement=el.querySelector('.material-requirement');
    if(!requirement)return;
    requirement.innerHTML=materialQuantityHtml(Number(el.dataset.materialBase)||0,el.dataset.materialReturnable==='1',el.dataset.materialId||'');
  });
}
function itemLabel(id){const pair=itemNames(id,localized,names);return pair[language==='ru'?1:0];}
function itemChoice(id){return itemLabel(enchantedId(id,craft.enchant));}
function currentBonus(){return productionBonus(recipe(),craft.craftCity||craft.city,craft.focus,craft.daily,craft);}
function recommendedCraftCity(){const r=recipe();return r?bestCraftCity(r,craft.focus,craft.daily):null;}
function applyRecommendedCraftCity(notify=false){
  const best=recommendedCraftCity();if(!best)return null;
  craft.craftCity=best.city;craft.location='city';
  if(notify)toast('Лиана советует: '+cityLabel(best.city,language));
  return best;
}
function focusCostPerCraft(){return focusCostFor(recipe(),craft.enchant,focusCosts,variant());}
function hideoutRecommendationSelected(r){
  return craft.location==='hideout'&&(craft.hideoutType||'outlands')===r.hideoutType&&
    Number(craft.power||1)===r.power&&Number(craft.zoneQuality||1)===r.zoneQuality&&
    (craft.biome||'none')===r.biome&&(r.hideoutType!=='roads'||(craft.resource||'none')===r.resource);
}
function flashCraftFields(keys){
  craftHighlightKeys=new Set(keys);
  clearTimeout(craftHighlightTimer);
  document.querySelectorAll('.craft-field-highlight').forEach(el=>el.classList.remove('craft-field-highlight'));
  craftHighlightTimer=setTimeout(()=>{
    craftHighlightKeys.clear();
    document.querySelectorAll('.craft-field-highlight').forEach(el=>el.classList.remove('craft-field-highlight'));
  },1050);
}
function cancelBestSalePending(){craftBestSalePending=false;bestSaleToken++;}
function applyBestCraftParameters(){
  const r=recipe();if(!r)return;
  const setup=bestCraftSetup(r,true,craft.daily);
  craft.location=setup.location;
  craft.craftCity=setup.craftCity;
  craft.hideoutType=setup.hideoutType;
  craft.power=setup.power;
  craft.zoneQuality=setup.zoneQuality;
  craft.biome=setup.biome;
  craft.resource=setup.resource;
  craft.focus=true;
  craft.premium=true;
  craft.qty=Math.max(1,Math.ceil(Number(craft.qty)||1));
  if(!r.variants?.[Number(craft.variant)])craft.variant=0;
  craft.returns={};
  if(!saleCities.includes(craft.city))craft.city=setup.craftCity;
  if(!['order','instant'].includes(craft.saleMode))craft.saleMode='order';
  craftBestSalePending=true;bestSaleToken++;
  lastAutoPriceKey='';priceRequest++;
  flashCraftFields(['daily','fee']);
  renderCraft();
}
function hasQuality(){return Number(recipe()?.itempower)>0||['armor','accessories','gatherergear','tools'].includes(recipe()?.shopcategory);}
function saleFees(){return marketFees(craft.premium!==false,craft.saleMode||'order');}
function priceKey(){return JSON.stringify([region,craft.id,craft.enchant||0,craft.variant||0,craft.city,craft.saleMode||'order']);}
function clearPriceTracking(){craft.manualPrices={};craft.priceTimes={};craft.priceCities={};craft.estimatedPrices={};lastAutoPriceKey='';priceRequest++;}
function priceSource(key){
  if(craft.manualPrices?.[key])return translate('Вручную',language);
  if(craft.estimatedPrices?.[key])return translate('Расчётная цена',language);
  const city=craft.priceCities?.[key];
  return city?cityLabel(city,language):'';
}
function sourceLabel(key){return '<small class="price-source" data-price-source="'+esc(key)+'">'+esc(priceSource(key))+'</small>';}
function syncPriceInputs(){
  document.querySelectorAll('[data-price], [data-craft="sale"]').forEach(el=>{
    const key=el.dataset.price||'sale';
    const value=el.dataset.price?craft.prices?.[key]:craft.sale;
    if(!craft.manualPrices?.[key])el.value=value||'';
  });
  document.querySelectorAll('[data-price-source]').forEach(el=>{el.textContent=priceSource(el.dataset.priceSource);});
  updateTotals();
}
function scheduleAutoPrices(){
  const key=priceKey();if(lastAutoPriceKey===key)return;
  lastAutoPriceKey=key;
  setTimeout(()=>{if(view==='craft'&&key===priceKey())loadPrices(true);},0);
}
function markManualPrice(key){
  craft.manualPrices||={};craft.manualPrices[key]=true;
  if(craft.priceTimes)delete craft.priceTimes[key];
  if(craft.priceCities)delete craft.priceCities[key];
  if(craft.estimatedPrices)delete craft.estimatedPrices[key];
  document.querySelectorAll('[data-price-source]').forEach(el=>{if(el.dataset.priceSource===key)el.textContent=priceSource(key);});
}
function craftTotals(){
  const amount=Number(variant()?.amountCrafted||1),qty=Math.max(1,Math.ceil(Number(craft.qty)||1)),bonus=currentBonus();
  const mats=materials(),city=craft.craftCity||craft.city;
  const cost=materialCost(mats,craft.prices,qty,bonus.rate,craft.returns);
  const rateWithout=productionBonus(recipe(),city,false,craft.daily,craft).rate;
  const rateWith=productionBonus(recipe(),city,true,craft.daily,craft).rate;
  const focus=focusAccounting({perCraft:focusCostPerCraft(),qty,
    costWithFocus:materialCost(mats,craft.prices,qty,rateWith,craft.returns),
    costWithoutFocus:materialCost(mats,craft.prices,qty,rateWithout,craft.returns)});
  const sale=hasQuality()?(Number(craft.sale)>0?Number(craft.sale):null):Number(craft.sale)||0;
  const gross=(sale||0)*amount*qty, marketFee=gross*saleFees().total/100;
  const revenue=gross-marketFee;
  const fee=(Math.max(0,Number(craft.fee)||0)+Number(variant()?.silver||0))*qty;
  return {cost,revenue,fee,marketFee,sale,profit:revenue-cost-fee,amount:amount*qty,focus};
}
const fmt2 = n => Number(n||0).toLocaleString(localeOf(language), {maximumFractionDigits:2});
function updateTotals(){
  const el=$('#craft-totals');if(!el)return;
  const t=craftTotals();
  const avg=$('#quality-average');if(avg)avg.textContent=t.sale===null?'—':fmt(t.sale);
  const focus=t.focus.perCraft>0?'<div class="section-label">Фокус</div>'+
    '<div class="detail-row"><span>Фокус за крафт</span><b>'+fmt(t.focus.perCraft)+'</b></div>'+
    '<div class="detail-row"><span>Фокус всего</span><b>'+fmt(t.focus.total)+'</b></div>'+
    '<div class="detail-row"><span>Экономия от фокуса</span><b>'+fmt(t.focus.savings)+' серебра</b></div>'+
    (t.focus.perPoint!=null?'<div class="detail-row"><span>Серебра за фокус</span><b>'+fmt2(t.focus.perPoint)+'</b></div>':''):'';
  el.innerHTML='<div class="section-label">Ожидаемая прибыль</div><div class="profit '+(t.profit<0?'negative':'')+'">'+(t.sale===null?'—':fmt(t.profit)+' серебра')+'</div>'+
    '<div class="purchase-summary"><span class="eyebrow">Нужно купить материалов</span><strong>'+fmt(t.cost)+' серебра</strong><small>С учётом возврата ресурсов</small></div>'+
    '<div class="detail-row"><span>Плата за производство</span><b>'+fmt(t.fee)+'</b></div>'+
    '<div class="detail-row"><span>Комиссии рынка</span><b>'+(t.sale===null?'—':fmt(t.marketFee))+'</b></div>'+
    '<div class="detail-row"><span>Выручка после налога</span><b>'+(t.sale===null?'—':fmt(t.revenue))+'</b></div><div class="detail-row"><span>Предметов</span><b>'+fmt(t.amount)+'</b></div>'+focus;
  localize(el,language);
  updateCraftMascot(t);
}
function updateCraftMascot(t=craftTotals()){
  const box=$('#craft-mascot');if(!box)return;
  const r=recipe();if(!r){box.innerHTML='';return;}
  const bonus=currentBonus();
  const bestCity=bestCraftCity(r,craft.focus,craft.daily);
  const recommendation=recommendedHideout(r,craft.focus,craft.daily,{
    power:craft.power||6,zoneQuality:craft.zoneQuality||1,
    hideoutType:craft.location==='hideout'?craft.hideoutType:'outlands'
  });
  const candidates=[{rate:bestCity.rate,place:cityLabel(bestCity.city,language)}];
  if(recommendation){
    const hideout=translate('Убежище',language)+' · '+translate(recommendation.hideoutType==='roads'?'Дороги Авалона':'Запределье',language)+' · Q'+recommendation.zoneQuality+' · '+recommendation.power;
    candidates.push({rate:recommendation.rate,place:hideout});
  }
  const best=candidates.sort((a,b)=>b.rate-a.rate)[0];
  const mats=materials();
  const needsPrices=mats.some(m=>!(Number(craft.prices[m.id])>0))||!(Number(t.sale)>0);
  const reaction=craftReaction({rate:bonus.rate,bestRate:best.rate,bestPlace:best.place,needsPrices,profit:needsPrices?null:t.profit},language,fmt);
  box.innerHTML=craftMascotHtml(reaction);
}
function savedCraftPanel(){
  return '<section class="panel"><div class="panel-head"><div class="panel-title">'+I('download')+'Сохранённые расчёты</div></div><div class="pad stack">'+
    (craftSaves.length ? craftSaves.map(s=>'<div class="saved-craft"><div><b>'+esc(s.name)+'</b><small>'+esc(itemLabel(s.craft.id))+' · '+esc(s.craft.city)+'</small></div>'+
      '<div class="panel-tools">'+button('Открыть',null,'load-craft-'+esc(s.id))+iconButton('trash','delete-craft-'+esc(s.id),'Удалить')+'</div></div>').join('') :
      '<p class="muted">Пока нет сохранённых расчётов.</p>')+'</div></section>';
}
function saveCraftModal(copy=false){
  const active=craftSaves.find(s=>s.id===activeCraftSave);
  const update=!!active&&!copy;
  modal(update?'Обновить расчёт':'Сохранить расчёт',
    '<label class="field">Название расчёта<input name="name" maxlength="80" required value="'+esc(update?active.name:itemLabel(craft.id))+'"></label>'+
    actions('Сохранить'),update?'update-craft':'save-craft');
}
function persistCraft(next){
  try{writeCraftSaves(localStorage,next);craftSaves=next;return true;}
  catch{toast('Не удалось сохранить расчёт');return false;}
}
function renderCraft(){
  craftOpened=true;
  if(!recipe())craft.id=recipes.find(isSelectableCraft)?.uniquename;
  if(!craft.craftCity||!cities.includes(craft.craftCity))craft.craftCity=recommendedCraftCity()?.city||'Caerleon';
  if(hasQuality()&&!craft.manualPrices?.sale&&!Number(craft.sale)){
    const previous=averageQualityPrice(craft.qualityPrices,true);
    if(previous!==null)craft.sale=Math.round(previous);
  }
  const mats=materials(),item=enchantedId(craft.id,craft.enchant);
  const bonus=currentBonus();
  const recommendation=recommendedHideout(recipe(),craft.focus,craft.daily,{
    power:craft.power||6,zoneQuality:craft.zoneQuality||1,
    hideoutType:craft.location==='hideout'?craft.hideoutType:'outlands'
  });
  const biomeNames={forest:'Лес',highland:'Нагорье',steppe:'Степь',mountain:'Горы',swamp:'Болото',none:''};
  const recommendationHtml=recommendation?
    '<button class="recommended-hideout" aria-pressed="'+hideoutRecommendationSelected(recommendation)+'" data-action="use-hideout"><span>'+I('layers')+'<b>Убежище</b></span><span>'+
    esc((recommendation.hideoutType==='roads'?'Дороги Авалона':'Запределье')+' · '+(biomeNames[recommendation.biome]||'')+
    ' · Q'+recommendation.zoneQuality+' · '+recommendation.power)+'</span><strong>'+
    fmt(recommendation.rate)+'%</strong></button>':'';
  const flash=key=>craftHighlightKeys.has(key)?' craft-field-highlight':'';
  const field=(label,key,value,min,max,step='1')=>'<label class="field'+flash(key)+'">'+label+'<input type="number" data-craft="'+key+'" min="'+min+'" '+(max===null?'':'max="'+max+'"')+' step="'+step+'" value="'+esc(value)+'"></label>';
  const choice=(label,key,options,value)=>'<label class="field'+flash(key)+'">'+label+'<select data-craft="'+key+'">'+options.map(([id,text])=>'<option value="'+esc(id)+'" '+(String(id)===String(value)?'selected':'')+'>'+esc(text)+'</option>').join('')+'</select></label>';
  const hideout=craft.location==='hideout';
  const bestCity=bestCraftCity(recipe(),craft.focus,craft.daily);
  const cityRecommendation='<button class="recommended-hideout city-recommendation" data-action="use-best-city" title="Лучший город для крафта" aria-pressed="'+
    (!hideout&&(craft.craftCity||craft.city)===bestCity.city)+'"><span>'+I('map')+'</span><span class="recommendation-copy"><small>Лиана советует</small><b>'+
    esc(cityLabel(bestCity.city,language))+'</b></span><strong>'+fmt(bestCity.rate)+'%</strong></button>';
  const hideoutFields=hideout?choice('Тип убежища','hideoutType',[['outlands','Запределье'],['roads','Дороги Авалона']],craft.hideoutType||'outlands')+
    choice('Уровень силы убежища','power',Array.from({length:9},(_,i)=>[i+1,String(i+1)]),craft.power||1)+
    (craft.hideoutType!=='roads'?choice('Качество зоны','zoneQuality',Array.from({length:6},(_,i)=>[i+1,'Q'+(i+1)]),craft.zoneQuality||1):'')+
    choice('Специализация зоны','biome',[['none','Без специализации'],['forest','Лес'],['highland','Нагорье'],['steppe','Степь'],['mountain','Горы'],['swamp','Болото']],craft.biome||'none')+
    (craft.hideoutType==='roads'?choice('Бонус ресурса зоны','resource',[['none','Без бонуса'],['wood','Древесина'],['rock','Камень'],['ore','Руда'],['hide','Шкуры'],['fiber','Волокно']],craft.resource||'none'):''):'';
  const fees=saleFees();
  shell(heading('Производство / Экономика','Калькулятор крафта','Рассчитайте стоимость материалов, возврат ресурсов и прибыль.',
    button(activeCraftSave?'Обновить расчёт':'Сохранить расчёт','download','save-craft','primary')+
    (activeCraftSave?button('Сохранить копию','plus','copy-craft'):'') )+
    '<div class="board-layout"><div class="stack"><section class="panel item-search-panel"><div class="panel-head"><div class="panel-title">'+I('craft')+'Параметры крафта</div></div><div class="pad stack">'+
    '<div class="item-search"><label class="field" for="craft-item">Предмет</label><input id="craft-item" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="craft-results" value="'+esc(itemChoice(craft.id))+'" placeholder="Поиск на русском или английском" autocomplete="off"><div id="craft-results" class="item-results hidden" role="listbox"></div></div>'+
    (recipe()?.variants?.length>1?'<label class="field">Рецепт<select data-craft="variant">'+recipe().variants.map((v,i)=>'<option value="'+i+'" '+(i===(Number(craft.variant)||0)?'selected':'')+'>Вариант '+(i+1)+' · '+esc((v.resources||[]).map(m=>itemLabel(m.item)+' × '+Math.ceil(Number(m.count)||0)).join(' + '))+'</option>').join('')+'</select></label>':'')+
    '<div class="form-grid"><label class="field">Тир<select id="craft-tier">'+tierChoices(craft.id,recipes).map(t=>'<option value="'+esc(t.id)+'" '+(t.id===craft.id?'selected':'')+'>T'+t.tier+'</option>').join('')+'</select></label>'+
    '<label class="field">Зачарование<select data-craft="enchant" '+(canEnchant()?'':'disabled')+'>'+(!canEnchant()?[0]:recipe()?.enchantments?[0,...Object.keys(recipe().enchantments).map(Number)]:[0,1,2,3]).map(e=>'<option value="'+e+'" '+(e===Number(craft.enchant||0)?'selected':'')+'>.'+e+'</option>').join('')+'</select></label>'+
    choice('Место крафта','location',[['city','Город'],['hideout','Убежище']],craft.location||'city')+
    (!hideout?'<label class="field">Город крафта<select data-craft="craftCity" class="'+((craft.craftCity||craft.city)===bestCity.city?'best-city-selected':'')+'">'+
      cities.map(c=>'<option class="'+(c===bestCity.city?'best-city-option':'')+'" value="'+c+'" '+(c===(craft.craftCity||craft.city)?'selected':'')+'>'+
      (c===bestCity.city?'★ ':'')+cityLabel(c,language)+'</option>').join('')+'</select></label>':'')+
    '<label class="field">Город продажи<select data-craft="city">'+saleCities.map(c=>'<option value="'+esc(c)+'" '+(c===craft.city?'selected':'')+'>'+esc(cityLabel(c,language))+'</option>').join('')+'</select></label>'+hideoutFields+
    field('Число крафтов','qty',Math.max(1,Math.ceil(Number(craft.qty)||1)),1,10000)+
    '<label class="field'+flash('daily')+'">Дневной бонус<select data-craft="daily"><option value="0" '+(Number(craft.daily)===0?'selected':'')+'>Без бонуса</option>'+
    dailyRates().map((rate,i)=>'<option value="'+(i===0?10:20)+'" '+(Number(craft.daily)===(i===0?10:20)?'selected':'')+'>+'+fmt(rate)+' к производству</option>').join('')+'</select></label>'+
    choice('Способ продажи','saleMode',[['order','Ордер на продажу'],['instant','Мгновенная продажа']],craft.saleMode||'order')+
    field('Плата за станок / крафт','fee',craft.fee,0,null,'0.1')+'</div>'+
    '<button class="best-params-button" type="button" data-action="best-params">'+I('spark')+'<b>Лучшие параметры</b></button>'+
    cityRecommendation+recommendationHtml+
    '<label class="focus-toggle"><input type="checkbox" id="craft-premium" '+(craft.premium!==false?'checked':'')+'> Премиум</label>'+
    '<div class="muted">Налог продажи '+fmt(fees.tax)+'% · Комиссия выставления '+fmt(fees.setup)+'% · Всего '+fmt(fees.total)+'%</div>'+
    '<label class="focus-toggle"><input type="checkbox" id="craft-focus" '+(craft.focus?'checked':'')+'> Использовать фокус</label>'+
    '<div class="return-summary"><div><span class="eyebrow">Возврат ресурсов</span><strong>'+fmt(bonus.rate)+'%</strong></div>'+
    (focusCostPerCraft()>0?'<p>Фокус за крафт: '+fmt(focusCostPerCraft())+'</p>':'')+
    '</div>'+
    '</div></section><section class="panel"><div class="panel-head"><div class="panel-title">'+I('layers')+'Материалы и цены</div><div class="panel-tools">'+button('Обновить цены','download','prices','small')+button('Сбросить ручные цены',null,'reset-prices','small')+'</div></div>'+
    '<div class="pad stack">'+mats.map(m=>'<div class="material-row"><div class="material-identity">'+itemImage(m.id)+'<div><b>'+esc(itemLabel(m.id))+'</b><div class="muted" data-material-base="'+esc(m.count)+'" data-material-id="'+esc(m.id)+'" data-material-returnable="'+(m.returnable?1:0)+'">'+esc(tierLabel(m.id))+' · <span class="material-requirement">'+materialQuantityHtml(m.count,m.returnable,m.id)+'</span></div>'+
      '<label class="return-check"><input type="checkbox" data-return="'+esc(m.id)+'" '+(m.returnable&&craft.returns?.[m.id]!==false?'checked':'')+' '+(m.returnable?'':'disabled')+'> Возвращается</label></div></div>'+
      '<div class="price-field"><label class="field">Цена / шт.<input type="number" min="0" step="1" data-price="'+esc(m.id)+'" value="'+esc(craft.prices[m.id]||'')+'" placeholder="0"></label>'+sourceLabel(m.id)+'</div></div>').join('')+
    '<div class="price-field"><label class="field">'+(hasQuality()?'Средняя цена продажи':'Цена продажи предмета')+'<input type="number" min="0" step="1" data-craft="sale" value="'+esc(craft.sale?Math.round(craft.sale):'')+'" placeholder="0"></label>'+sourceLabel('sale')+
      '</div><span id="price-status" class="muted"></span></div></section></div>'+
    '<div class="stack"><section class="panel"><div class="panel-head"><div class="panel-title">'+I('chart')+'Итог расчёта</div></div><div class="inspector"><div class="zone-emblem">'+itemImage(item)+'</div><h2 class="zone-name">'+esc(itemLabel(item))+'</h2><span class="pill">'+esc(tierLabel(item))+'</span><div id="craft-mascot" class="craft-mascot"></div><div id="craft-totals"></div></div></section>'+savedCraftPanel()+'</div></div>');
  updateTotals();
  scheduleAutoPrices();
}
function hideItemSearch(){
  const box=$('#craft-results'),input=$('#craft-item');
  if(box)box.classList.add('hidden');
  if(input){input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');}
}
function showItemSearch(query){
  const box=$('#craft-results'),input=$('#craft-item');if(!box||!input)return;
  searchMatches=searchItems(query,searchIndex);searchActive=0;
  if(!query.trim()){hideItemSearch();return;}
  box.innerHTML=searchMatches.length?searchMatches.map((r,i)=>{
    const pair=itemNames(r.id,localized,names),primary=pair[language==='ru'?1:0],secondary=pair[language==='ru'?0:1];
    return '<button type="button" class="item-result '+(i===0?'selected':'')+'" id="item-option-'+i+'" role="option" aria-selected="'+(i===0)+'" data-pick-item="'+esc(r.id)+'">'+
      itemImage(r.id)+'<span><b>'+esc(primary)+'</b><small>'+esc(secondary)+'</small></span><em>'+esc(tierLabel(r.id))+'</em></button>';
  }).join(''):'<div class="empty">'+esc(translate('Ничего не найдено',language))+'</div>';
  box.classList.remove('hidden');input.setAttribute('aria-expanded','true');
  if(searchMatches.length)input.setAttribute('aria-activedescendant','item-option-0');
}
function selectCraftItem(id){
  if(!recipes.some(r=>r.uniquename===id&&isSelectableCraft(r)))return;
  craft.id=id;craft.enchant=0;craft.variant=0;craft.qualityPrices={};craft.sale=0;craft.prices={};craft.returns={};clearPriceTracking();
  applyRecommendedCraftCity(true);
  hideItemSearch();renderCraft();
}
function moveItemSearch(delta){
  if(!searchMatches.length)return;
  searchActive=(searchActive+delta+searchMatches.length)%searchMatches.length;
  document.querySelectorAll('.item-result').forEach((el,i)=>{
    el.classList.toggle('selected',i===searchActive);el.setAttribute('aria-selected',String(i===searchActive));
  });
  const input=$('#craft-item'),option=$('#item-option-'+searchActive);
  input?.setAttribute('aria-activedescendant','item-option-'+searchActive);option?.scrollIntoView({block:'nearest'});
}
async function loadPrices(automatic=false){
  const ids=[...new Set([...materials().map(m=>m.id),enchantedId(craft.id,craft.enchant)])];
  if(ids.length>30){toast('Слишком много материалов');return;}
  const key=priceKey(),request=++priceRequest,item=enchantedId(craft.id,craft.enchant),qualityItem=hasQuality(),mode=craft.saleMode||'order';
  const saleAuto=automatic&&craftBestSalePending,saleToken=bestSaleToken;
  const status=text=>{const el=$('#price-status');if(el)el.textContent=text?translate(text,language):'';};
  status('Загружаем цены…');
  try{
    const data=await json('/api/prices?region='+region+'&city='+encodeURIComponent(craft.city)+'&all=1&ids='+encodeURIComponent(ids.join(',')));
    if(request!==priceRequest||key!==priceKey())return;
    if(saleAuto&&saleToken===bestSaleToken&&craftBestSalePending){
      craftBestSalePending=false;
      if(!craft.manualPrices?.sale){
        const best=bestSaleMarket(data,item,saleCities,{quality:qualityItem,premium:craft.premium!==false});
        if(best&&(best.city!==craft.city||best.mode!==craft.saleMode)){
          craft.city=best.city;craft.saleMode=best.mode;craft.sale=0;craft.qualityPrices={};craft.estimatedPrices={};
          for(const k of ['sale','quality:1','quality:2','quality:3','quality:4']){delete craft.manualPrices?.[k];delete craft.priceTimes?.[k];delete craft.priceCities?.[k];}
          lastAutoPriceKey='';priceRequest++;
          if(view==='craft')renderCraft();
          return;
        }
      }
    }
    let found=0;
    craft.priceTimes||={};craft.priceCities||={};craft.qualityPrices||={};craft.manualPrices||={};
    function apply(key,price,date,set){
      if(!(price>0)||craft.manualPrices[key])return;
      set(price);
      if(date&&Number.isFinite(Date.parse(date)))craft.priceTimes[key]=date;
      else delete craft.priceTimes[key];
      found++;
    }
    const referenceCities=mode==='order'&&craft.city!=='Black Market'?cities:saleCities;
    function estimateSale(){
      const estimateCities=referenceCities;
      let estimate=estimatedSalePrice(data,item,estimateCities,{quality:qualityItem,mode});
      if(!(estimate>0))estimate=estimatedSalePrice(data,item,saleCities,{quality:qualityItem,mode:mode==='order'?'instant':'order'});
      if(!(estimate>0)){
        const bonus=currentBonus(),amount=Number(variant()?.amountCrafted||1),qty=Math.max(1,Math.ceil(Number(craft.qty)||1));
        const cost=materialCost(materials(),craft.prices,qty,bonus.rate,craft.returns);
        const fee=(Math.max(0,Number(craft.fee)||0)+Number(variant()?.silver||0))*qty;
        const keep=1-saleFees().total/100;
        if(cost+fee>0&&amount*qty>0&&keep>0)estimate=(cost+fee)/(amount*qty)/keep;
      }
      if(!(estimate>0)){
        craft.sale=0;delete craft.priceCities.sale;delete craft.priceTimes.sale;
        if(craft.estimatedPrices)delete craft.estimatedPrices.sale;
        return false;
      }
      craft.sale=Math.round(estimate);
      craft.estimatedPrices||={};craft.estimatedPrices.sale=true;
      delete craft.priceCities.sale;delete craft.priceTimes.sale;
      found++;
      return true;
    }
    for(const id of ids){
      if(id===item&&qualityItem){
        if(craft.manualPrices.sale)continue;
        craft.qualityPrices={};
        const times=[],instant=mode==='instant';
        for(let q=1;q<=4;q++){
          const row=data.find(x=>x.item_id===id&&x.quality===q&&x.city===craft.city);
          const price=marketCityPrices(data,id,q,{mode,cities:referenceCities})[craft.city];
          const date=instant?row?.buy_price_max_date:row?.sell_price_min_date;
          if(price>0){craft.qualityPrices[q]=price;found++;if(date&&Number.isFinite(Date.parse(date)))times.push(date);}
        }
        const average=averageQualityPrice(craft.qualityPrices,true);
        if(average===null)estimateSale();
        else{
          craft.sale=Math.round(average);
          craft.priceCities.sale=craft.city;
          if(craft.estimatedPrices)delete craft.estimatedPrices.sale;
          if(times.length)craft.priceTimes.sale=times.sort((a,b)=>Date.parse(a)-Date.parse(b))[0];
          else delete craft.priceTimes.sale;
        }
        continue;
      }
      const row=id===item?data.find(x=>x.item_id===id&&x.quality===1&&x.city===craft.city):cheapestMarketRow(data,id,cities);
      if(id===item){
        const instant=mode==='instant',price=marketCityPrices(data,id,1,{mode,cities:referenceCities})[craft.city];
        if(price>0)apply('sale',price,instant?row?.buy_price_max_date:row?.sell_price_min_date,v=>{craft.sale=v;craft.priceCities.sale=craft.city;if(craft.estimatedPrices)delete craft.estimatedPrices.sale;});
        else if(!craft.manualPrices.sale)estimateSale();
      }else if(row){
        apply(id,row.sell_price_min,row.sell_price_min_date,v=>{craft.prices[id]=v;craft.priceCities[id]=row.city;});
      }else if(!craft.manualPrices[id]){
        delete craft.prices[id];delete craft.priceCities[id];delete craft.priceTimes[id];
      }
    }
    const hasSale=Number(craft.sale)>0||!!craft.manualPrices?.sale;
    if(view==='craft'){syncPriceInputs();status(found&&hasSale?'':'Нет рыночных цен.');}
    if(!automatic&&!found)toast('Свежие цены не найдены');
  }catch(e){if(request!==priceRequest||key!==priceKey())return;if(saleAuto&&saleToken===bestSaleToken)craftBestSalePending=false;if(view==='craft')status('Не удалось загрузить цены.');if(!automatic)toast(e.message);}
}
function compareNumber(n){
  return Number.isFinite(n)?n.toLocaleString(localeOf(language),{maximumFractionDigits:2}):'—';
}
function renderCompare(){
  const c=comparison;
  let result='';
  if(c.error)result='<div class="notice">'+esc(c.error)+'</div>';
  if(c.loading)result='<div class="empty">Загрузка игровых данных…</div>';
  if(c.matches&&!c.loading&&!c.profiles){
    result='<section class="panel pad stack"><div class="panel-title">Выберите игроков</div><form data-form="compare-select" class="stack">'+
      c.matches.map((list,i)=>'<label class="field">'+(i===0?'Первый игрок':'Второй игрок')+
        '<select name="player'+i+'" data-compare-choice="'+i+'" required><option value="">Выберите игрока</option>'+
        list.map(p=>'<option value="'+esc(p.Id)+'" '+(p.Id===c.ids[i]?'selected':'')+'>'+esc(p.Name)+' · '+esc(p.GuildName||'Без гильдии')+'</option>').join('')+'</select></label>').join('')+
      '<button class="btn primary" type="submit">Сравнить</button></form></section>';
  }
  if(c.profiles){
    const [a,b]=c.profiles;
    const rows=comparisonRows(a.profile,b.profile,language);
    rows.push({label:translate('Убийства в загруженных событиях',language),left:a.kills?.length,right:b.kills?.length},
      {label:translate('Ассисты в загруженных убийствах',language),left:assistSummary(a.kills).assists,right:assistSummary(b.kills).assists},
      {label:translate('Смерти в загруженных событиях',language),left:a.deaths?.length,right:b.deaths?.length});
    result='<section class="panel"><div class="panel-head"><div class="panel-title">'+I('chart')+'Сравнение статистики</div></div>'+
      '<div style="overflow:auto"><table class="table comparison-table"><thead><tr><th>Показатель</th><th>'+esc(a.profile.Name)+'</th><th>'+esc(b.profile.Name)+'</th><th>Разница</th></tr></thead><tbody>'+
      rows.map(r=>{
        const diff=Number.isFinite(r.left)&&Number.isFinite(r.right)?r.left-r.right:null;
        return '<tr><td>'+esc(r.label)+'</td><td class="'+(diff>0?'win':'')+'">'+compareNumber(r.left)+'</td><td class="'+(diff<0?'win':'')+'">'+compareNumber(r.right)+'</td><td>'+
          (diff===null?'—':(diff>0?'+':'')+compareNumber(diff))+'</td></tr>';
      }).join('')+'</tbody></table></div></section>';
  }
  shell(heading('Профили / PvP','Сравнение игроков','Введите два никнейма на одном сервере.',pvpTabs('compare'))+
    '<div class="stack"><section class="panel pad"><form class="stack" data-form="compare-search"><div class="form-grid">'+
      c.queries.map((q,i)=>'<label class="field">'+(i===0?'Первый игрок':'Второй игрок')+'<input name="query'+i+'" data-compare-query="'+i+'" value="'+esc(q)+'" minlength="2" maxlength="40" required></label>').join('')+
      '</div><button class="btn primary" type="submit">'+I('search')+'Найти и сравнить</button></form></section>'+result+
      '<div class="notice">Разница считается как первый игрок минус второй. Число событий ограничено ответом игрового API.</div></div>');
}
async function findComparison(queries){
  const request=++comparisonRequest, selectedRegion=region;
  comparison={queries,matches:null,ids:['',''],profiles:null,loading:true,error:''};renderCompare();
  try{
    const matches=await Promise.all(queries.map(q=>json('/api/search?region='+selectedRegion+'&q='+encodeURIComponent(q))));
    if(request!==comparisonRequest)return;
    comparison.matches=matches;
    comparison.ids=matches.map((list,i)=>{
      const exact=list.filter(p=>p.Name?.toLowerCase()===queries[i].toLowerCase());
      return exact.length===1?exact[0].Id:list.length===1?list[0].Id:'';
    });
    comparison.loading=false;
    if(matches.some(list=>!list.length))comparison.error='Игроки не найдены.';
    else if(comparison.ids.every(Boolean)){await loadComparison(comparison.ids,request);return;}
  }catch(e){if(request!==comparisonRequest)return;comparison.loading=false;comparison.error=e.message;}
  if(view==='compare')renderCompare();
}
async function loadComparison(ids,request=++comparisonRequest){
  const selectedRegion=region;
  comparison.loading=true;comparison.error='';comparison.ids=ids;comparison.profiles=null;
  if(view==='compare')renderCompare();
  try{
    const profiles=await Promise.all(ids.map(id=>json('/api/player/'+encodeURIComponent(id)+'?region='+selectedRegion)));
    if(request!==comparisonRequest)return;
    comparison.profiles=profiles;
  }catch(e){if(request!==comparisonRequest)return;comparison.error=e.message;}
  comparison.loading=false;if(view==='compare')renderCompare();
}
function renderSplit(){shell(splitBody(splitState,language,{heading,button,esc,I},splitSaves,splitLimit));}
function captureHelpers(){return {heading,button,esc,I,itemImage,itemLabel};}
function captureUi(){return {adapters:capture.adapters||[],adaptersError:capture.adaptersError,adapterChoice:capture.adapterChoice,identityDraft:capture.identityDraft,busy:capture.busy,backendMode:capture.backendMode||capture.data?.backendMode||'',windivert:capture.windivert||null,gearup:capture.gearup===true,npcap:currentNpcap(),dpsTab:capture.dpsTab,dpsSort:capture.dpsSort,lootPlayer:capture.lootPlayer};}
function persistCaptureDps(){try{localStorage.setItem('avalon-dps-ui',JSON.stringify({tab:capture.dpsTab,sort:capture.dpsSort}));}catch{}}
function renderCapture(){shell(captureShell(view,capture.data,language,captureHelpers(),captureUi()));}
let captureStatusCache={el:null,html:''};
let captureLiveCache={el:null,key:'',html:''};
function captureLiveKey(data){
  const stats=data.stats||{};
  const statKey=(stats.pveFame||0)+'|'+(stats.fameCredits||0)+'|'+(stats.might||0)+'|'+(stats.favor||0);
  const identity=data.identity?.name||'';
  const party=(data.party||[]).join('\u0001');
  if(view==='loot'){
    const loot=data.loot||{},rows=loot.rows||[],last=rows[0]||{},totals=loot.totals||[],first=totals[0]||{};
    return language+'|'+(loot.totalEvents||0)+'|'+rows.length+'|'+(last.ts||'')+'|'+(last.looter||'')+'|'+(last.lootedFrom||'')+'|'+(last.itemId||'')+'|'+(last.itemIndex??'')+'|'+(last.quantity||'')+'|'+totals.length+'|'+(first.itemId||'')+'|'+(first.itemIndex??'')+'|'+(first.quantity||'')+'|'+statKey+'|'+identity+'|'+party+'|'+capture.lootPlayer;
  }
  const enc=data.dps?.encounter;
  if(enc?.active)return '';
  return language+'|'+(enc?[enc.startedAt||0,enc.lastAt||0,enc.elapsedMs||0,enc.totalDamage||0,enc.totalHealing||0,enc.taken||0].join(','):'')+'|'+JSON.stringify(enc?.rows||[])+'|'+statKey+'|'+identity+'|'+party+'|'+(data.partyKnown?1:0)+'|'+capture.dpsTab+','+capture.dpsSort;
}
function updateCaptureLive(force=false){
  if(!(view==='loot'||view==='dps')||!capture.data)return;
  const helpers=captureHelpers();
  const wrap=$('#capture-status-wrap');
  if(wrap){
    const html=captureStatus(capture.data,language,helpers);
    if(captureStatusCache.el!==wrap||captureStatusCache.html!==html){
      wrap.innerHTML=html;localize(wrap,language);
      captureStatusCache={el:wrap,html};
    }
  }
  const el=$('#capture-live');
  if(!el)return;
  if(!force&&el.querySelector('select:focus'))return;
  const key=captureLiveKey(capture.data);
  if(key&&captureLiveCache.el===el&&captureLiveCache.key===key)return;
  const html=captureLive(view,capture.data,language,helpers,captureUi());
  if(captureLiveCache.el!==el||captureLiveCache.html!==html){
    el.innerHTML=html;localize(el,language);
  }
  captureLiveCache={el,key,html};
}
async function apiPost(url,body){
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(d.message||d.error||'Ошибка запроса');
  return d;
}
async function apiDelete(url){
  const r=await fetch(url,{method:'DELETE'});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(d.message||d.error||'Ошибка запроса');
  return d;
}
async function refreshCaptureAdapters(force=false,rerender=true){
  if(capture.adaptersLoading&&!force)return;
  capture.adaptersLoading=true;
  updateNpcapPanel();updateOverlayNpcapNotice();
  try{const res=await json('/api/capture/adapters');capture.adapters=res.adapters||[];if(res.npcap)capture.npcap=res.npcap;if(typeof res.npcapInstallAvailable==='boolean')capture.npcapInstallAvailable=res.npcapInstallAvailable;if(res.windivert&&typeof res.windivert==='object')capture.windivert=res.windivert;if(typeof res.backendMode==='string')capture.backendMode=res.backendMode;capture.gearup=res.gearup===true;capture.adaptersError=res.ok?'':(res.error||'helper_failed');capture.adaptersMessage=typeof res.message==='string'?res.message:'';capture.adaptersProbe=res.probe&&typeof res.probe==='object'?res.probe:null;}
  catch{capture.adapters=[];capture.gearup=false;capture.adaptersError='helper_failed';capture.adaptersMessage='';capture.adaptersProbe=null;}
  capture.adaptersLoading=false;
  updateNpcapNotice();updateNpcapPanel();updateOverlayNpcapNotice();updateCaptureAdapterPanel();
  if(rerender&&(view==='loot'||view==='dps')&&canRefreshView())renderCapture();
}
async function pollCapture(forceFull=false){
  if(capture.polling){if(forceFull)capture.waitFull=true;return;}
  if(document.hidden)return;
  capture.polling=true;
  const needFull=forceFull||capture.waitFull===true||view==='loot'||view==='dps';
  capture.waitFull=false;
  try{
    const next=await json(needFull?'/api/capture/state':'/api/capture/summary');
    const prev=capture.data;
    capture.data=needFull?next:{...(prev||{}),...next};
    capture.fullData=needFull;
    if(next.npcap)capture.npcap=next.npcap;
    if(typeof next.npcapInstallAvailable==='boolean')capture.npcapInstallAvailable=next.npcapInstallAvailable;
    if(typeof next.backendMode==='string')capture.backendMode=next.backendMode;
    updateTopStats();
    checkBuffAlerts(next.buffs);
    const prevNpcap=prev?.npcap,nextNpcap=next.npcap;
    const npcapChanged=(prevNpcap?.status||'')!==(nextNpcap?.status||'')||(prevNpcap?.error||'')!==(nextNpcap?.error||'');
    const npcapBusy=nextNpcap&&['downloading','installing','uninstalling'].includes(nextNpcap.status);
    if(npcapBusy)npcapDismissed=false;
    if(npcapChanged&&prevNpcap&&nextNpcap?.status==='installed'&&prevNpcap.status&&prevNpcap.status!=='installed'){
      capture.adaptersError='';capture.needsFullRender=true;void refreshCaptureAdapters(true,false);
    }
    if(npcapChanged&&prevNpcap&&nextNpcap?.status==='uninstalled'&&prevNpcap.status!=='uninstalled'){
      capture.adapters=null;capture.adaptersError='';capture.adaptersMessage='';capture.adaptersProbe=null;capture.needsFullRender=true;
      toast('Npcap удалён. Его можно установить снова одной кнопкой или из файла.');
      void refreshCaptureAdapters(true,false);
    }
    if(npcapChanged&&prevNpcap&&nextNpcap?.status==='cancelled'&&nextNpcap.error==='uninstall_cancelled'&&prevNpcap.error!=='uninstall_cancelled')toast(npcapInstallErrorMessage('uninstall_cancelled','ru'));
    if(npcapChanged&&prevNpcap&&nextNpcap?.status==='error'&&['uninstall_failed','uninstaller_missing','not_removed'].includes(nextNpcap.error)&&prevNpcap.error!==nextNpcap.error)toast(npcapInstallErrorMessage(nextNpcap.error,'ru'));
    if(npcapChanged){updateNpcapNotice();updateNpcapPanel();updateOverlayNpcapNotice();}
    if(!capture.preferenceReady&&typeof next.preferredAdapter==='string'){
      capture.preferenceReady=true;
      if(next.preferredAdapter){
        if(capture.adapterChoice!==next.preferredAdapter){
          capture.adapterChoice=next.preferredAdapter;
          try{localStorage.setItem('avalon-capture-adapter',capture.adapterChoice);}catch{}
          if(view==='settings')refreshCaptureAdapterPanel();
        }
      }else if(capture.adapterChoice){
        void apiPost('/api/capture/adapter',{adapter:capture.adapterChoice}).catch(()=>{});
      }
    }
    if(!capture.identityDirty&&next.identity?.auto&&next.identity.name&&capture.identityDraft!==next.identity.name)capture.identityDraft=next.identity.name;
    const changed=!prev||prev.status!==next.status||(prev.adapter?.name||'')!==(next.adapter?.name||'')||(prev.backend||'')!==(next.backend||'')||(prev.backendMode||'')!==(next.backendMode||'')||npcapChanged;
    if(view==='settings'){if(changed)refreshCaptureAdapterPanel();return;}
    if(!(view==='loot'||view==='dps'))return;
    if((changed||capture.needsFullRender)&&canRefreshView()){capture.needsFullRender=false;renderCapture();}
    else{if(changed||capture.needsFullRender)capture.needsFullRender=true;updateCaptureLive();}
  }catch{capture.data={...(capture.data||{}),status:'error',error:'server_unreachable',errorDetail:''};if((view==='loot'||view==='dps')&&canRefreshView())renderCapture();}
  finally{
    capture.polling=false;
    if(!needFull&&(view==='loot'||view==='dps')&&!document.hidden)setTimeout(()=>{if((view==='loot'||view==='dps')&&!document.hidden)void pollCapture();},0);
  }
}
function startCapturePolling(){startAdaptivePolling(capture,()=>pollCapture(),()=>perfDelay(perfPrefs,'capture'));}
async function ensureCapture(){
  if(!capture.adapters&&!capture.adaptersLoading&&!capture.adaptersError)await refreshCaptureAdapters(false,false);
  startCapturePolling();
  await pollCapture();
}
async function captureStart(){
  if(capture.busy)return;
  capture.busy=true;capture.needsFullRender=false;
  if(view==='loot'||view==='dps')renderCapture();
  let launchNpcap=false;
  try{
    const name=(capture.identityDraft||'').trim();
    if(name){try{localStorage.setItem('avalon-identity-name',name);}catch{} await apiPost('/api/capture/identity',{name});}
    const body={};if(capture.adapterChoice)body.adapter=capture.adapterChoice;
    const res=await apiPost('/api/capture/start',body);
    capture.data=res;
    if(res.npcap)capture.npcap=res.npcap;
    if(typeof res.backendMode==='string')capture.backendMode=res.backendMode;
    updateTopStats();
    if(res.status==='error'){
      if(String(res.error||'').startsWith('windivert_')||res.error==='start_timeout'){toast(npcapCaptureErrorMessage(res.error,'ru'));}
      else if(NPCAP_INSTALL_CODES.includes(res.error)){npcapDismissed=false;toast('Для захвата нужен Npcap. Запускаю установку…');launchNpcap=true;}
      else if(NPCAP_ERROR_CODES.includes(res.error)){npcapDismissed=false;toast(npcapCaptureErrorMessage(res.error,'ru'));}
      else toast('Захват не запущен');
    }
  }catch{toast('Не удалось запустить захват');}
  capture.busy=false;
  updateNpcapNotice();
  if(view==='loot'||view==='dps'){
    if(canRefreshView())renderCapture();else capture.needsFullRender=true;
    startCapturePolling();
  }
  if(launchNpcap)void npcapInstall();
}
async function npcapInstall(){
  if(capture.installBusy)return;
  const previousError=capture.adaptersError;
  capture.installBusy=true;npcapDismissed=false;
  updateNpcapNotice();updateNpcapPanel();updateOverlayNpcapNotice();
  if(view==='loot'||view==='dps')renderCapture();
  try{
    const res=await apiPost('/api/capture/install-npcap',{});
    if(res.npcap)capture.npcap=res.npcap;
    if(typeof res.npcapInstallAvailable==='boolean')capture.npcapInstallAvailable=res.npcapInstallAvailable;
  }catch(e){
    if(String(e?.message)==='helper_missing'){
      capture.npcapInstallAvailable=false;capture.adaptersError='helper_missing';
      toast('Не найден модуль захвата. Переустановите приложение.');
    }else{
      capture.adaptersError=previousError;
      toast('Не удалось запустить установку Npcap');
    }
  }
  capture.installBusy=false;
  updateNpcapNotice();updateNpcapPanel();updateOverlayNpcapNotice();
  if(view==='loot'||view==='dps')renderCapture();
}
async function npcapInstallFromFile(file){
  if(capture.installBusy||!file)return;
  if(!/\.exe$/i.test(String(file.name||''))){toast('Выберите установщик Npcap (npcap-*.exe)');return;}
  if(file.size>32*1024*1024){toast('Файл установщика слишком большой');return;}
  const previousError=capture.adaptersError;
  capture.installBusy=true;npcapDismissed=false;
  updateNpcapNotice();updateNpcapPanel();updateOverlayNpcapNotice();
  if(view==='loot'||view==='dps')renderCapture();
  try{
    const r=await fetch('/api/capture/install-npcap-file',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
    const d=await r.json().catch(()=>({}));
    if(!r.ok)throw Error(d.error||'upload_failed');
    if(d.npcap)capture.npcap=d.npcap;
    if(typeof d.npcapInstallAvailable==='boolean')capture.npcapInstallAvailable=d.npcapInstallAvailable;
  }catch(e){
    const code=String(e?.message||'');
    if(code==='helper_missing'){capture.npcapInstallAvailable=false;capture.adaptersError='helper_missing';toast('Не найден модуль захвата. Переустановите приложение.');}
    else if(code==='busy'){toast('Установка Npcap уже выполняется');}
    else if(code==='installer_too_large'||code==='installer_too_small'){capture.adaptersError=previousError;toast('Некорректный файл установщика Npcap');}
    else{capture.adaptersError=previousError;toast('Не удалось запустить установку Npcap из файла');}
  }
  capture.installBusy=false;
  updateNpcapNotice();updateNpcapPanel();updateOverlayNpcapNotice();
  if(view==='loot'||view==='dps')renderCapture();
}
async function npcapUninstall(){
  if(capture.installBusy)return;
  capture.installBusy=true;npcapDismissed=false;
  updateNpcapNotice();updateNpcapPanel();updateOverlayNpcapNotice();
  if(view==='loot'||view==='dps')renderCapture();
  let launched=false;
  try{
    const res=await apiPost('/api/capture/uninstall-npcap',{});
    if(res.npcap)capture.npcap=res.npcap;
    if(typeof res.npcapInstallAvailable==='boolean')capture.npcapInstallAvailable=res.npcapInstallAvailable;
    if(res.npcap?.status==='uninstalling'){launched=true;toast('Удаление Npcap… Подтвердите запрос UAC.');}
  }catch(e){
    const code=String(e?.message||'');
    if(code==='helper_missing'){capture.npcapInstallAvailable=false;capture.adaptersError='helper_missing';toast('Не найден модуль захвата. Переустановите приложение.');}
    else if(code==='busy'){toast('Операция с Npcap уже выполняется');}
    else toast('Не удалось запустить удаление Npcap');
  }
  capture.installBusy=false;
  updateNpcapNotice();updateNpcapPanel();updateOverlayNpcapNotice();
  if(view==='loot'||view==='dps')renderCapture();
  if(launched)void pollCapture();
}
async function captureStop(){
  if(capture.busy)return;
  capture.busy=true;
  if(view==='loot'||view==='dps')renderCapture();
  try{capture.data=await apiPost('/api/capture/stop',{});updateTopStats();}catch{toast('Не удалось остановить захват');}
  capture.busy=false;
  if(view==='loot'||view==='dps')renderCapture();
}
async function changeCaptureAdapter(value){
  if(capture.busy)return;
  const name=typeof value==='string'?value:'';
  capture.adapterChoice=name;
  try{localStorage.setItem('avalon-capture-adapter',name);}catch{}
  const active=capture.data?.status==='running'||capture.data?.status==='starting';
  capture.busy=true;
  updateNpcapNotice();updateNpcapPanel();updateOverlayNpcapNotice();
  if(view==='settings')updateCaptureAdapterPanel();
  else if(view==='loot'||view==='dps'){if(canRefreshView())renderCapture();}
  let launchNpcap=false;
  try{
    const res=await apiPost('/api/capture/adapter',{adapter:name});
    capture.data=res;
    if(typeof res.backendMode==='string')capture.backendMode=res.backendMode;
    if(res.windivert&&typeof res.windivert==='object')capture.windivert=res.windivert;
    if(typeof res.preferredAdapter==='string'&&res.preferredAdapter!==name){
      capture.adapterChoice=res.preferredAdapter;
      try{localStorage.setItem('avalon-capture-adapter',capture.adapterChoice);}catch{}
    }
    if(res.npcap)capture.npcap=res.npcap;
    if(typeof res.npcapInstallAvailable==='boolean')capture.npcapInstallAvailable=res.npcapInstallAvailable;
    updateTopStats();
    if(res.status==='error'){
      if(String(res.error||'').startsWith('windivert_')||res.error==='start_timeout'){toast(npcapCaptureErrorMessage(res.error,'ru'));}
      else if(NPCAP_INSTALL_CODES.includes(res.error)){npcapDismissed=false;toast('Для захвата нужен Npcap. Запускаю установку…');launchNpcap=true;}
      else if(res.error==='adapter_not_found')toast('Выбранный сетевой адаптер не найден. Обновите список адаптеров.');
      else if(NPCAP_ERROR_CODES.includes(res.error)){npcapDismissed=false;toast(npcapCaptureErrorMessage(res.error,'ru'));}
      else if(active)toast('Не удалось сменить адаптер');
    }else if(active||res.status==='running'||res.status==='starting'){
      toast(name?'Захват переключён на выбранный адаптер':'Захват переключён на авто-выбор адаптера');
    }
  }catch{toast('Не удалось сменить адаптер');}
  capture.busy=false;
  updateNpcapNotice();updateNpcapPanel();updateOverlayNpcapNotice();
  if(view==='settings')updateCaptureAdapterPanel();
  else if(view==='loot'||view==='dps'){if(canRefreshView())renderCapture();}
  if(launchNpcap)void npcapInstall();
}
async function changeCaptureBackend(value){
  if(capture.busy)return;
  const mode=value==='windivert'?'windivert':'npcap';
  const current=capture.backendMode||capture.data?.backendMode||'npcap';
  if(mode===current)return;
  const active=capture.data?.status==='running'||capture.data?.status==='starting';
  capture.busy=true;
  if(view==='settings')updateCaptureAdapterPanel();
  else if(view==='loot'||view==='dps'){if(canRefreshView())renderCapture();}
  try{
    const res=await apiPost('/api/capture/backend',{backend:mode});
    capture.data=res;
    if(typeof res.backendMode==='string')capture.backendMode=res.backendMode;
    if(res.npcap)capture.npcap=res.npcap;
    if(typeof res.npcapInstallAvailable==='boolean')capture.npcapInstallAvailable=res.npcapInstallAvailable;
    updateTopStats();
    if(res.status==='error'){
      toast(npcapCaptureErrorMessage(res.error,'ru'));
    }else if(active||res.status==='running'||res.status==='starting'){
      toast(mode==='windivert'?'Захват переключён на WinDivert':'Захват переключён на Npcap');
    }else{
      toast(mode==='windivert'?'Способ захвата: WinDivert':'Способ захвата: Npcap');
    }
  }catch{toast('Не удалось сменить способ захвата');}
  capture.busy=false;
  updateNpcapNotice();updateNpcapPanel();updateOverlayNpcapNotice();
  if(view==='settings')updateCaptureAdapterPanel();
  else if(view==='loot'||view==='dps'){if(canRefreshView())renderCapture();}
}
async function captureReset(scope){
  try{
    capture.data=await apiPost('/api/capture/reset',{scope});
    updateTopStats();
    if(view==='loot'||view==='dps')renderCapture();
    toast(scope==='loot'?'Лог очищен':scope==='stats'?'Статистика сброшена':scope==='tracking'?'Отсчёт сброшен':'Бой сброшен');
  }catch{toast('Не удалось очистить данные');}
}
async function saveCaptureIdentity(name){
  const clean=String(name||'').replace(/[\u0000-\u001f]/g,'').trim().slice(0,40);
  capture.identityDraft=clean;capture.identityDirty=false;
  try{if(clean)localStorage.setItem('avalon-identity-name',clean);else localStorage.removeItem('avalon-identity-name');}catch{}
  try{capture.data=await apiPost('/api/capture/identity',{name:clean});toast(clean?'Персонаж сохранён':'Имя персонажа очищено');}
  catch{toast('Не удалось сохранить персонажа');}
  if(view==='loot'||view==='dps')renderCapture();
}
async function assignCaptureRow(id,name){
  const clean=String(name||'').replace(/[\u0000-\u001f]/g,'').trim();if(!clean)return;
  try{
    capture.data=await apiPost('/api/capture/assign',{objectId:String(id),name:clean});
    if(view==='loot'||view==='dps')renderCapture();
    toast('Имя из группы назначено');
  }catch{toast('Не удалось назначить имя');}
}
function exportCaptureLoot(){
  if(!capture.data){toast('Нет данных для экспорта');return;}
  const csv=lootCsv(capture.data,language,captureHelpers());
  const blob=new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  const d=new Date(),p=n=>String(n).padStart(2,'0');
  a.href=url;a.download='loot-log-'+d.getFullYear()+p(d.getMonth()+1)+p(d.getDate())+'-'+p(d.getHours())+p(d.getMinutes())+p(d.getSeconds())+'.csv';
  a.click();URL.revokeObjectURL(url);toast('Лог экспортирован');
}
function overlayCaptureShape(cs){return cs?'#'+(cs.status||'')+'|'+(cs.error||'')+'|'+(cs.npcap?.status||''):'';}
const OVERLAY_MAX_WINDOWS=4;
function overlayWindows(c){
  const list=Array.isArray(c?.windows)?c.windows:[];
  if(list.length)return list;
  if(!c)return [];
  return [{id:'main',widgets:Array.isArray(c.widgets)?c.widgets:[],corner:c.corner||'tr',x:c.x??null,y:c.y??null,opacity:typeof c.opacity==='number'?c.opacity:0.85,scaleX:typeof c.scaleX==='number'?c.scaleX:1,scaleY:typeof c.scaleY==='number'?c.scaleY:1,collapsed:c.collapsed===true,hidden:c.hidden===true}];
}
function selectedOverlayWindow(c){
  const list=overlayWindows(c);
  if(!list.length)return null;
  let w=list.find(item=>item.id===overlayState.selectedWindowId);
  if(!w){w=list.find(item=>item.id==='main')||list[0];overlayState.selectedWindowId=w.id;}
  return w;
}
function resolveOverlayWindowSelection(c){
  const list=overlayWindows(c);
  if(!list.length){overlayState.selectedWindowId='main';return;}
  if(!list.some(item=>item.id===overlayState.selectedWindowId))overlayState.selectedWindowId=(list.find(item=>item.id==='main')||list[0]).id;
}
function applyOverlayConfig(next){
  overlayState.config=next||null;
  overlayState.error='';
  const c=overlayState.config;
  if(!c)return c;
  resolveOverlayWindowSelection(c);
  const w=selectedOverlayWindow(c);
  if(w&&Array.isArray(c.windows)){
    overlayState.config={...c,windowId:w.id,corner:w.corner,widgets:[...w.widgets],x:w.x,y:w.y,opacity:w.opacity,scaleX:w.scaleX,scaleY:w.scaleY,collapsed:w.collapsed,hidden:w.hidden};
  }
  return overlayState.config;
}
function overlayWindowLabel(id){
  const list=overlayWindows(overlayState.config);
  const index=list.findIndex(item=>item.id===id);
  return 'Окно '+(index>=0?index+1:1);
}
async function ensureOverlay(){
  if(overlayState.config||overlayState.loading)return;
  overlayState.loading=true;
  try{
    const snapshot=await json('/api/overlay/snapshot?window='+encodeURIComponent(overlayState.selectedWindowId||'main'));
    const cfg=snapshot?.config,cs=snapshot?.capture||null;
    applyOverlayConfig(cfg);
    overlayState.move=overlayState.config?snapshot?.move?.active===true:false;
    overlayState.capture=cs;overlayState.captureShape=overlayCaptureShape(cs);
    if(overlayState.config)setBuffAlertSetting(overlayState.config);
  }
  catch{overlayState.error='Не удалось загрузить настройки оверлея';}
  overlayState.loading=false;
}
async function selectOverlayWindow(id){
  const c=overlayState.config;if(!c)return;
  if(!overlayWindows(c).some(w=>w.id===id)||overlayState.selectedWindowId===id)return;
  overlayState.selectedWindowId=id;
  overlayState.move=false;
  if(view==='overlay')renderOverlay();
  void pollOverlayView();
}
async function setOverlayMove(active){
  const c=overlayState.config;if(!c)return false;
  const w=selectedOverlayWindow(c);if(!w)return false;
  try{
    const res=await apiPost('/api/overlay/move',{active,windowId:w.id});
    overlayState.move=res?.active===true;
    if(view==='overlay')renderOverlay();
    if(active&&overlayState.move)toast('Перетащите окошко мышью, а за уголок измените размер');
    else if(!active&&!overlayState.move)toast('Настройка оверлея завершена');
    return overlayState.move;
  }catch{toast('Не удалось изменить режим перемещения');return false;}
}
async function toggleOverlayCollapsed(){
  const c=overlayState.config;if(!c)return false;
  const w=selectedOverlayWindow(c);if(!w)return false;
  try{
    applyOverlayConfig(await apiPost('/api/overlay/config',{windowId:w.id,collapsed:!w.collapsed}));
    if(view==='overlay')renderOverlay();
    const next=selectedOverlayWindow(overlayState.config);
    toast(next?.collapsed?'Оверлей свёрнут в полоску':'Оверлей развёрнут');
    return true;
  }catch{toast('Не удалось сохранить настройки оверлея');return false;}
}
async function saveOverlay(patch,silent=false,noRender=false){
  try{
    applyOverlayConfig(await apiPost('/api/overlay/config',patch));
    setBuffAlertSetting(overlayState.config);
    if(!overlayState.config.enabled)overlayState.move=false;
    if(view==='overlay'&&!noRender)renderOverlay();
    if(!silent)toast(overlayState.config.enabled?'Оверлей включён':'Оверлей выключен');
    return true;
  }catch{toast('Не удалось сохранить настройки оверлея');if(noRender&&view==='overlay')renderOverlay();return false;}
}
async function addOverlayWindow(){
  const c=overlayState.config;if(!c)return;
  const before=overlayWindows(c).map(w=>w.id);
  if(before.length>=OVERLAY_MAX_WINDOWS)return;
  try{
    const next=await apiPost('/api/overlay/config',{addWindow:true});
    const list=overlayWindows(next);
    const added=list.find(w=>!before.includes(w.id));
    if(added){overlayState.selectedWindowId=added.id;overlayState.move=false;}
    applyOverlayConfig(next);
    if(view==='overlay')renderOverlay();
    if(added){toast('Окно добавлено');void pollOverlayView();}
    else toast('Не удалось добавить окно');
  }catch{toast('Не удалось добавить окно');}
}
async function removeOverlayWindow(id){
  const c=overlayState.config;if(!c||!id||id==='main')return;
  if(overlayWindows(c).length<=1)return;
  try{
    applyOverlayConfig(await apiPost('/api/overlay/config',{removeWindow:id}));
    overlayState.move=false;
    if(view==='overlay')renderOverlay();
    toast('Окно удалено');
    void pollOverlayView();
  }catch{toast('Не удалось удалить окно');}
}
function moveOverlayWidget(id,direction){
  const c=overlayState.config;if(!c)return;
  const w=selectedOverlayWindow(c);if(!w)return;
  const current=Array.isArray(w.widgets)?w.widgets:[];
  const index=current.indexOf(id),target=index+direction;
  if(index<0||target<0||target>=current.length)return;
  const widgets=[...current];
  [widgets[index],widgets[target]]=[widgets[target],widgets[index]];
  void saveOverlay({windowId:w.id,widgets},true);
}
function overlayWidgetChecks(selected){
  return overlayWidgets.map(([id,icon,label])=>'<label class="focus-toggle overlay-check"><input type="checkbox" data-overlay-widget="'+id+'" '+(selected.includes(id)?'checked':'')+'>'+I(icon)+'<span>'+label+'</span></label>').join('');
}
function overlayOpacityControl(attr,value){
  const pct=Math.round(Math.min(100,Math.max(20,Number(value)*100||85)));
  return '<label class="overlay-opacity"><span class="overlay-opacity-head"><span>Прозрачность</span><b data-'+attr+'-value>'+pct+'%</b></span><input type="range" data-'+attr+' min="20" max="100" step="1" value="'+pct+'"></label>';
}
function overlayWindowTabs(c,selected){
  const list=overlayWindows(c);
  const chips=list.map(w=>{
    const active=w.id===selected.id;
    return '<button type="button" class="overlay-window-chip'+(active?' active':'')+'" data-overlay-window="'+esc(w.id)+'" role="tab" aria-selected="'+(active?'true':'false')+'">'+esc(overlayWindowLabel(w.id))+'</button>';
  }).join('');
  const add=list.length<OVERLAY_MAX_WINDOWS?'<button type="button" class="overlay-window-add" data-overlay-window-add>'+I('plus')+'<span>Добавить окно</span></button>':'';
  const remove=list.length>1&&selected.id!=='main'?'<button type="button" class="overlay-window-remove" data-overlay-window-remove title="Удалить окно" aria-label="Удалить окно">'+I('trash')+'<span>Удалить окно</span></button>':'';
  return '<div class="overlay-windows" role="tablist" aria-label="Окна оверлея">'+chips+add+remove+'</div>';
}
function overlayWidgetOrder(widgets){
  const known=new Map(overlayWidgets.map(item=>[item[0],item]));
  const list=[];
  for(const id of widgets){
    const item=known.get(id);
    if(item&&!list.includes(item))list.push(item);
  }
  if(!list.length)return '<p class="muted overlay-order-empty">Выберите, что показывать в настройках оверлея.</p>';
  return '<ol class="overlay-order-list">'+list.map(([id,icon,label],index)=>{
    const up=index===0?' disabled':'';
    const down=index===list.length-1?' disabled':'';
    return '<li class="overlay-order-item" data-overlay-order="'+id+'">'+
      '<span class="overlay-order-num">'+(index+1)+'</span>'+I(icon)+
      '<span class="overlay-order-name">'+label+'</span>'+
      '<span class="overlay-order-actions">'+
        '<button type="button" class="overlay-order-btn" data-overlay-widget-up="'+id+'" title="Выше" aria-label="Выше"'+up+'>'+I('up')+'</button>'+
        '<button type="button" class="overlay-order-btn" data-overlay-widget-down="'+id+'" title="Ниже" aria-label="Ниже"'+down+'>'+I('down')+'</button>'+
      '</span></li>';
  }).join('')+'</ol>';
}
function renderOverlay(){
  const c=overlayState.config;
  const head=heading('Оверлей','Оверлей','Компактное полупрозрачное окно поверх игры: статистика, эффекты и портал без альт-таба.');
  if(!c){
    shell(head+(overlayState.error?'<div class="notice">'+esc(overlayState.error)+'</div>':'<div class="empty">Загрузка…</div>'));
    return;
  }
  const w=selectedOverlayWindow(c)||{id:'main',widgets:[],opacity:0.85,hidden:false,collapsed:false};
  const widgets=Array.isArray(w.widgets)?w.widgets:[];
  const windowTitle=esc(overlayWindowLabel(w.id));
  shell(head+'<div class="board-layout"><div class="stack">'+
    '<section class="panel"><div class="panel-head"><div class="panel-title">'+I('overlay')+'Окна оверлея</div></div><div class="pad stack">'+
      overlayWindowTabs(c,w)+
      '<p class="muted overlay-window-hint">Каждое окно настраивается отдельно и показывается поверх игры.</p>'+
    '</div></section>'+
    '<section class="panel"><div class="panel-head"><div class="panel-title">'+I('overlay')+'Что показывать в этом окне</div></div>'+
    '<div class="pad stack" id="overlay-settings">'+
    '<div class="overlay-checks">'+overlayWidgetChecks(widgets)+'</div>'+
    '<div class="overlay-order"><div class="overlay-order-title">Порядок в окне</div>'+overlayWidgetOrder(widgets)+'</div>'+
    '<div id="overlay-npcap-slot">'+overlayNpcapWarning(widgets)+'</div>'+
    '</div></section></div><div class="stack"><section class="panel"><div class="panel-head"><div class="panel-title">'+I('overlay')+'Мини-панель · '+windowTitle+'</div></div><div class="pad stack">'+
    (c.enabled
      ?(overlayState.move
        ?'<div class="notice overlay-move">Перетащите окошко, размер — за уголок.</div>'+button('Готово','check','overlay-move','full')
        :'<div class="notice overlay-on">Оверлей включён.</div>'+button('Настроить окно','move','overlay-move','full'))
      :'<p class="muted">Оверлей выключен.</p>')+
    overlayOpacityControl('overlay-opacity',w.opacity)+
    '<div class="overlay-checks"><label class="focus-toggle overlay-check"><input type="checkbox" data-overlay-stealth '+(w.hidden?'checked':'')+'>'+I('stealth')+'<span>Скрытие</span></label><label class="focus-toggle overlay-check"><input type="checkbox" data-overlay-buff-alerts '+(c.buffAlerts!==false?'checked':'')+'>'+I('buffs')+'<span>Напоминать об окончании эффектов</span></label></div>'+
    (c.enabled?button(w.collapsed?'Развернуть оверлей':'Свернуть в полоску',w.collapsed?'expand':'collapse','overlay-collapse','full'):'')+
    button(c.enabled?'Выключить оверлей':'Включить оверлей',c.enabled?'close':'play','overlay-toggle',c.enabled?'danger full':'primary full')+
    '</div></section></div></div>');
}
function overlaySetupModal(){
  const c=overlayState.config||{};
  const main=overlayWindows(c).find(w=>w.id==='main')||{};
  const selected=Array.isArray(main.widgets)?main.widgets:['pveFame','fameCredits','might','favor','portal'];
  const checks=overlayWidgets.map(([id,icon,label])=>'<label class="focus-toggle overlay-check"><input type="checkbox" name="widget" value="'+id+'" '+(selected.includes(id)?'checked':'')+'>'+I(icon)+'<span>'+label+'</span></label>').join('');
  modal('Что показывать в окошке?',
    '<div class="overlay-checks">'+checks+'</div>'+
    actions('Показать окошко'),'overlay-setup');
}
function tradeHelpers(){return {heading,button,esc,I,itemImage,itemLabel};}
function renderTrades(){
  tradesState.pendingRender=false;
  if(tradesState.data){shell(tradeHistoryBody(tradesState.data,language,tradeHelpers()));return;}
  const body=heading('trades','История трейдов','')+(tradesState.error?'<div class="notice">'+esc(translate(tradesState.error,language))+'</div>':'<div class="empty">Загрузка…</div>');
  shell(body);
}
async function refreshTrades(){
  if(tradesState.polling||tradesState.busy)return;
  const seq=++tradesState.seq;
  tradesState.polling=true;
  try{
    const next=await json('/api/trades');
    if(seq!==tradesState.seq)return;
    const raw=JSON.stringify(next);
    const changed=raw!==tradesState.raw;
    tradesState.data=next;tradesState.raw=raw;tradesState.error='';
    if(changed)tradesState.pendingRender=true;
    if(view==='trades'&&tradesState.pendingRender&&canRefreshTrades())renderTrades();
  }catch(e){
    if(seq!==tradesState.seq)return;
    tradesState.error=e.message||'Не удалось загрузить историю трейдов';
    if(view==='trades'&&!tradesState.data){tradesState.pendingRender=true;if(canRefreshTrades())renderTrades();}
  }finally{tradesState.polling=false;}
}
function flushTradesRender(){
  if(view!=='trades'||!tradesState.pendingRender||!canRefreshTrades())return;
  renderTrades();
}
function refreshTradesNow(){
  if(view!=='trades'||document.hidden)return;
  startTradesPolling();
  flushTradesRender();
  void refreshTrades();
}
function startTradesPolling(){startAdaptivePolling(tradesState,()=>{if(view==='trades'&&!document.hidden)return refreshTrades();},()=>perfDelay(perfPrefs,'trades'));}
async function toggleTradeFavorite(id,favorite){
  if(tradesState.busy||!id)return;
  const seq=++tradesState.seq;
  tradesState.busy=true;
  try{
    const data=await apiPost('/api/trades/favorite',{id,favorite});
    if(seq!==tradesState.seq)return;
    tradesState.data=data;tradesState.raw=JSON.stringify(data);tradesState.error='';tradesState.pendingRender=false;
    if(view==='trades')renderTrades();
    toast(favorite?'Трейд добавлен в избранное':'Трейд убран из избранного');
  }catch{if(seq===tradesState.seq)toast('Не удалось изменить избранное');}
  finally{tradesState.busy=false;}
}
function metaHelpers(){return {I,esc,itemImage,itemLabel,tierLabel,button,heading};}
function renderMeta(){shell(metaBody(metaState,language,metaHelpers()));}
function marketHelpers(){return {I,esc,itemImage,itemLabel,tierLabel,button,heading,dateTime};}
function hideMarketResults(){
  if(!marketState.open)return;
  marketState.open=false;updateMarketDropdown();
}
function updateMarketDropdown(){
  const el=$('#market-results');if(!el)return;
  el.innerHTML=marketAutocompleteHtml(marketState.matches,marketState.active,language,marketHelpers());
  el.classList.toggle('hidden',!marketState.open);
  $('#market-item')?.setAttribute('aria-expanded',String(marketState.open));
}
function updateMarketOutput(){
  if(view!=='market')return;
  const el=$('#market-output');if(!el)return;
  el.innerHTML=marketResultsHtml(marketState,language,marketHelpers());
  localize(el,language);
}
function renderMarket(){
  shell(marketBody(marketState,language,marketHelpers()));
  if(marketState.item&&marketState.region!==region&&!marketState.loading)void loadMarketPrices(false);
}
async function loadMarketPrices(force=false){
  const item=marketState.item;if(!item)return;
  if(!force&&marketState.region===region&&(marketState.loading||(!marketState.error&&marketState.rows.length)))return;
  const request=++marketState.request,server=region;
  marketState.region=server;marketState.loading=true;marketState.error='';marketState.rows=[];
  if(view==='market')updateMarketOutput();
  try{
    const rows=await json('/api/prices?region='+encodeURIComponent(server)+'&all=1&ids='+encodeURIComponent(item.id));
    if(request!==marketState.request||marketState.item?.id!==item.id||marketState.region!==server)return;
    marketState.rows=Array.isArray(rows)?rows:[];marketState.loading=false;
  }catch(e){
    if(request!==marketState.request||marketState.item?.id!==item.id||marketState.region!==server)return;
    marketState.loading=false;marketState.error=e.message||'Не удалось загрузить цены';marketState.rows=[];
  }
  if(view==='market')updateMarketOutput();
}
function selectMarketItem(id){
  const item=marketIndex.find(entry=>entry.id===id);if(!item)return;
  marketState.item=item;marketState.query=marketItemLabel(item,language);
  marketState.tiers=marketTierChoices(marketIndex,item.id);
  marketState.matches=[];marketState.active=0;marketState.open=false;marketState.error='';marketState.rows=[];
  void loadMarketPrices(true);
  renderMarket();
}
function selectMarketTier(value){
  const tier=Number(value);
  const target=(marketState.tiers||[]).find(option=>Number(option.tier)===tier);
  if(!target||marketState.item?.id===target.id)return;
  selectMarketItem(target.id);
}
function setMarketQuality(value){
  const quality=Number(value);
  if(!Number.isInteger(quality)||quality<1||quality>5||marketState.quality===quality)return;
  marketState.quality=quality;updateMarketOutput();
}
function moveMarketSearch(delta){
  if(!marketState.matches.length)return;
  const len=marketState.matches.length;
  marketState.active=(marketState.active+delta+len)%len;
  marketState.open=true;updateMarketDropdown();
  $('#market-option-'+marketState.active)?.scrollIntoView({block:'nearest'});
}
function routeHelpers(){
  const zoneDetails=name=>{const z=zones[name];if(!z)return null;return {tier:z.tier,type:translate(typeName(z.type),language),chests:z.chests||{}};};
  const zoneNames=()=>Object.keys(zones).sort((a,b)=>a.localeCompare(b));
  return {I,esc,heading,button,zoneDetails,zoneNames,zones,now:Date.now()};
}
function renderRoutes(){
  if(!routeState.data&&!routeState.loading&&!routeState.error){routeState.loading=true;void loadRoutePlanner(true);}
  shell(routePlannerBody(routeState,language,routeHelpers()));
  localize(app,language);
  renderRouteNotifications();
}
function applyRouteData(data,focus=''){
  const routes=Array.isArray(data?.routes)?data.routes:[];
  const trailEntry=value=>({zone:typeof value?.zone==='string'?value.zone:'',at:Number(value?.at)||0});
  const trail={entrance:trailEntry(data?.trail?.entrance),exit:trailEntry(data?.trail?.exit)};
  routeState.data={version:data?.version||1,routes,checks:Array.isArray(data?.checks)?data.checks:[],trail};
  const focusId=focus||(typeof data?.focus==='string'?data.focus:'');
  if(focusId&&routes.some(r=>r.id===focusId))routeState.selected=focusId;
  else if(!routes.some(r=>r.id===routeState.selected))routeState.selected=routes[0]?.id||'';
}
async function loadRoutePlanner(silent=false){
  const seq=++routeState.request;
  if(!silent){routeState.loading=true;routeState.error='';}
  try{
    const data=await json('/api/routes');
    if(seq!==routeState.request)return;
    applyRouteData(data);routeState.loading=false;routeState.error='';
  }catch(e){
    if(seq!==routeState.request)return;
    routeState.loading=false;routeState.error=e.message||'Не удалось загрузить маршруты';
  }
  if(view==='routes')renderRoutes();
}
function routeErrorText(code){return ROUTE_ERRORS[code]||'Не удалось сохранить маршрут';}
async function routeMutate(url,body,{ok=''}={}){
  if(routeState.busy)return false;
  routeState.busy=true;
  try{
    const data=await apiPost(url,body);
    applyRouteData(data);
    if(view==='routes')renderRoutes();
    if(ok)toast(ok);
    return true;
  }catch(e){toast(routeErrorText(e.message));return false;}
  finally{routeState.busy=false;}
}
function historyJourneyById(id){
  return historyRoutes(routeState.data?.checks,routeState.data?.trail,Date.now()).find(item=>item.id===id)||null;
}
async function saveHistoryJourney(journey){
  if(!journey||!Array.isArray(journey.stops)||!journey.stops.length){toast('Нет данных истории для сохранения');return false;}
  const stops=journey.stops.map(stop=>({zone:stop.zone,closesAt:Number(stop.closesAt)||0}));
  return routeMutate('/api/routes/history/save',{from:journey.from||'',to:journey.to||'',stops},{ok:'Маршрут из истории сохранён'});
}
function resolveAvalonZone(value){
  const text=String(value||'').trim();
  if(!text)return '';
  if(zones[text])return text;
  const lower=text.toLowerCase();
  return Object.keys(zones).find(name=>name.toLowerCase()===lower)||'';
}
function pruneRouteNotified(){
  if(!routeState.data)return;
  const cutoff=Date.now()-24*60*60*1000;
  const keys=new Set();
  for(const route of routeState.data.routes)for(const stop of route.stops){
    const endsAt=Number(stop.timer?.endsAt)||0;
    if(endsAt>cutoff){keys.add(route.id+':'+stop.id+':'+endsAt+':warn');keys.add(route.id+':'+stop.id+':'+endsAt+':done');}
  }
  for(const key of routeState.notified)if(!keys.has(key))routeState.notified.delete(key);
}
function renderRouteNotifications(){
  const host=$('#route-notifications');if(!host)return;
  host.innerHTML=routeNotificationsHtml(routeState.notifications,language,{esc,I});
  localize(host,language);
}
function dismissRouteNote(id){routeState.notifications=routeState.notifications.filter(item=>item.id!==id);renderRouteNotifications();}
function sendSystemRouteNotification(kind,zone,routeName){
  if(!routeState.notificationsEnabled||typeof Notification==='undefined'||Notification.permission!=='granted')return;
  try{
    new Notification(translate(kind==='expired'?'Таймер портала истёк':'Скоро истекает таймер портала',language),{body:zone+' · '+routeName,tag:'ao-liana-route:'+zone});
  }catch{}
}
function pushRouteNotification(kind,route,stop){
  const id=kind+':'+route.id+':'+stop.id+':'+stop.timer.endsAt;
  if(routeState.notifications.some(item=>item.id===id))return;
  routeState.notifications=[{id,kind,zone:stop.zone,routeName:route.name},...routeState.notifications].slice(0,4);
  renderRouteNotifications();
  sendSystemRouteNotification(kind,stop.zone,route.name);
}
function tickRouteTimers(){
  const data=routeState.data;
  if(!data)return;
  const now=Date.now();
  const nodes=view==='routes'?document.querySelectorAll('[data-route-timer]'):[];
  const historyTimers=view==='routes'?document.querySelectorAll('[data-route-history-timer]'):[];
  const timers=activeRouteTimers(data,now);
  const byStop=new Map(timers.map(item=>[item.routeId+':'+item.stopId,item]));
  for(const node of historyTimers){
    const endsAt=Number(node.dataset.endsAt)||0;
    const timer=routeTimerView({minutes:1,startedAt:endsAt-60000,endsAt},now);
    if(!timer.active)continue;
    if(node.textContent!==timer.text)node.textContent=timer.text;
    node.classList.toggle('overdue',timer.overdue);
    node.classList.toggle('warning',timer.warning);
  }
  for(const node of nodes){
    const item=byStop.get(node.dataset.timerRoute+':'+node.dataset.timerStop);
    const clock=item?item.text:'00:00';
    if(node.textContent!==clock)node.textContent=clock;
    node.classList.toggle('overdue',Boolean(item&&item.overdue));
    node.classList.toggle('warning',Boolean(item&&item.warning));
    const card=node.closest('.route-stop');
    if(card){card.classList.toggle('timer-overdue',Boolean(item&&item.overdue));card.classList.toggle('timer-warning',Boolean(item&&item.warning));}
  }
  for(const route of data.routes)for(const stop of route.stops){
    const timer=stop.timer;
    if(!timer?.endsAt)continue;
    const view=routeTimerView(timer,now);
    if(!view.active)continue;
    if(view.remaining<=0){
      if(now-timer.endsAt>24*60*60*1000)continue;
      const key=route.id+':'+stop.id+':'+timer.endsAt+':done';
      if(!routeState.notified.has(key)){routeState.notified.add(key);pushRouteNotification('expired',route,stop);}
    }else if(view.duration>ROUTE_TIMER_WARN_MS&&view.remaining<=ROUTE_TIMER_WARN_MS){
      const key=route.id+':'+stop.id+':'+timer.endsAt+':warn';
      if(!routeState.notified.has(key)){routeState.notified.add(key);pushRouteNotification('warning',route,stop);}
    }
  }
  pruneRouteNotified();
}
async function pollRouteLive(){
  if(document.hidden||view!=='routes'||routeState.livePolling)return;
  routeState.livePolling=true;
  try{
    const live=await json('/api/overlay/live');
    const zone=typeof live?.zone==='string'?live.zone:'';
    const at=Number(live?.at)||0;
    const zoneChanged=zone!==routeState.live;
    routeState.live=zone;
    const routeRev=Number(live?.routeRev)||0;
    if(routeRev!==routeState.lastRouteRev){
      routeState.lastRouteRev=routeRev;
      await loadRoutePlanner(true);return;
    }
    if(at&&at!==routeState.lastLiveAt){
      routeState.lastLiveAt=at;
      if(zone){await loadRoutePlanner(true);return;}
      if(zoneChanged&&view==='routes')renderRoutes();
    }else if(zoneChanged&&view==='routes')renderRoutes();
  }catch{}
  finally{routeState.livePolling=false;}
}
async function toggleRouteNotifications(){
  if(routeState.notificationsEnabled){
    routeState.notificationsEnabled=false;
    try{localStorage.setItem('avalon-route-notifications','0');}catch{}
    if(view==='routes')renderRoutes();
    toast('Системные уведомления выключены');
    return;
  }
  if(typeof Notification==='undefined'){toast('Уведомления недоступны');return;}
  let permission=Notification.permission;
  if(permission==='default'){try{permission=await Notification.requestPermission();}catch{}}
  if(permission!=='granted'){toast('Разрешите уведомления в браузере');return;}
  routeState.notificationsEnabled=true;
  try{localStorage.setItem('avalon-route-notifications','1');}catch{}
  if(view==='routes')renderRoutes();
  toast('Системные уведомления включены');
}
function addLiveRouteStop(){
  const zone=routeState.live;
  if(!zone)return;
  const route=routeState.data?.routes.find(item=>item.id===routeState.selected);
  if(route?.stops.some(stop=>stop.zone===zone)){toast('Этот портал уже есть в маршруте');return;}
  void routeMutate('/api/routes/stops/add',{routeId:routeState.selected,zone},{ok:'Портал добавлен'});
}
async function submitRouteNew(name){
  if(!name){toast('Введите название маршрута');return;}
  if(await routeMutate('/api/routes/create',{name},{ok:'Маршрут создан'}))closeModal();
}
async function submitRouteRename(name){
  if(!name){toast('Введите название маршрута');return;}
  if(await routeMutate('/api/routes/rename',{id:routeState.selected,name},{ok:'Маршрут переименован'}))closeModal();
}
async function submitRouteDelete(){
  if(await routeMutate('/api/routes/delete',{id:routeState.selected},{ok:'Маршрут удалён'}))closeModal();
}
async function submitRouteHistoryClear(){
  if(!await routeMutate('/api/routes/history/clear',{},{ok:'История очищена'}))return;
  routeState.notified.clear();routeState.notifications=[];renderRouteNotifications();closeModal();
}
function updateMetaOutput(){
  if(view!=='builds')return;
  const el=$('#meta-output');if(!el)return;
  el.innerHTML=metaResultsHtml(metaState,language,metaHelpers());
  localize(el,language);
}
function updateMetaDropdown(){
  const el=$('#meta-results');if(!el)return;
  el.innerHTML=metaAutocompleteHtml(metaState.matches,metaState.active,language,metaHelpers());
  el.classList.toggle('hidden',!metaState.open);
  $('#meta-weapon')?.setAttribute('aria-expanded',String(metaState.open));
}
function hideMetaResults(){
  if(!metaState.open)return;
  metaState.open=false;updateMetaDropdown();
}
function moveMetaSearch(delta){
  if(!metaState.matches.length)return;
  const len=metaState.matches.length;
  metaState.active=(metaState.active+delta+len)%len;
  metaState.open=true;updateMetaDropdown();
  $('#meta-option-'+metaState.active)?.scrollIntoView({block:'nearest'});
}
async function loadMetaPrices(data,token,server){
  const priceToken=++metaState.priceRequest;
  const ids=[...new Set((data.builds||[]).flatMap(build=>META_SLOTS.map(slot=>build.items?.[slot]).filter(Boolean)))];
  if(!ids.length){
    metaState.pricesLoading=false;metaState.priceMap={};updateMetaOutput();return;
  }
  metaState.pricesLoading=true;metaState.priceMap={};updateMetaOutput();
  const rows=[];
  try{
    for(let i=0;i<ids.length;i+=30){
      const part=await json('/api/prices?region='+encodeURIComponent(server)+'&all=1&ids='+encodeURIComponent(ids.slice(i,i+30).join(',')));
      if(priceToken!==metaState.priceRequest||token!==metaState.request||metaState.region!==server)return;
      rows.push(...part);
    }
    if(priceToken!==metaState.priceRequest||token!==metaState.request||metaState.region!==server)return;
    metaState.priceMap=averageMarketPrices(rows,cities);metaState.pricesLoading=false;
  }catch{
    if(priceToken!==metaState.priceRequest||token!==metaState.request||metaState.region!==server)return;
    metaState.priceMap={};metaState.pricesLoading=false;
  }
  updateMetaOutput();
}
async function loadMetaBuilds(force=false){
  if(!metaState.weapon)return;
  const token=++metaState.request,server=region;
  metaState.priceRequest++;
  metaState.region=server;metaState.loading=true;metaState.error='';metaState.data=null;metaState.favoritesOnly=false;
  metaState.priceMap={};metaState.pricesLoading=false;metaState.open=false;
  updateMetaOutput();
  try{
    const url='/api/builds?region='+encodeURIComponent(server)+'&weapon='+encodeURIComponent(metaState.weapon.id)+'&filter='+encodeURIComponent(metaState.filter)+(force?'&t='+Date.now():'');
    const data=await json(url);
    if(token!==metaState.request||metaState.region!==server)return;
    metaState.loading=false;metaState.data=data;
    updateMetaOutput();
    if(data.builds?.length)void loadMetaPrices(data,token,server);
  }catch(e){
    if(token!==metaState.request||metaState.region!==server)return;
    metaState.loading=false;metaState.error=e.message||'Не удалось загрузить сборки';updateMetaOutput();
  }
}
function selectMetaWeapon(family){
  const entry=metaWeapons.find(item=>item.id===family);
  if(!entry)return;
  metaState.weapon=entry;metaState.query=weaponLabel(entry,language);
  metaState.matches=[];metaState.active=0;metaState.open=false;metaState.filter=metaState.filter||'all';metaState.favoritesOnly=false;
  void loadMetaBuilds(false);
  if(view==='builds')renderMeta();
}
function setMetaFilter(filter){
  if(!['all','solo','group','zvz','avalon'].includes(filter))return;
  if(metaState.filter===filter&&!metaState.favoritesOnly)return;
  metaState.filter=filter;metaState.favoritesOnly=false;
  if(metaState.weapon){void loadMetaBuilds(false);if(view==='builds')renderMeta();}
  else if(view==='builds')renderMeta();
}
function toggleMetaFavoritesView(){
  metaState.favoritesOnly=!metaState.favoritesOnly;metaState.open=false;
  if(view==='builds')renderMeta();
  if(metaState.favoritesOnly&&metaState.favorites.length)void loadMetaPrices({builds:metaState.favorites},metaState.request,region);
  else if(!metaState.favoritesOnly&&metaState.data?.builds?.length)void loadMetaPrices(metaState.data,metaState.request,region);
}
function toggleMetaFavorite(key){
  if(!key)return;
  const existing=metaState.favorites.some(item=>item.key===key);
  let next;
  if(existing){
    next=metaState.favorites.filter(item=>item.key!==key);
  }else{
    const data=metaState.data;
    const build=(data?.builds||[]).find(item=>favoriteBuildKey(data?.weapon||metaState.weapon?.id,item)===key);
    if(!build)return;
    const favorite=createMetaFavorite({weapon:data?.weapon||metaState.weapon?.id,weaponNames:metaState.weapon?.name,filter:data?.filter||metaState.filter,build});
    if(!favorite)return;
    next=[favorite,...metaState.favorites].slice(0,MAX_META_FAVORITES);
  }
  if(!writeMetaFavorites(window.localStorage,next)){toast('Не удалось изменить избранное');return;}
  metaState.favorites=next;
  toast(existing?'Сборка убрана из избранного':'Сборка добавлена в избранное');
  if(view==='builds')renderMeta();
  if(metaState.favoritesOnly&&next.length)void loadMetaPrices({builds:next},metaState.request,region);
}
function renderSettings(){
  captureSettingsOpen();
  shell(settingsBody(desktopSettings.data,{language,region,theme,accent,error:desktopSettings.error,update:updateState.data,desktop:updateState.data?.desktop===true,npcap:npcapUiState(),capture:captureAdapterUi(),autoCheckUpdates:desktopSettings.data?.autoCheckUpdates!==false,simplified:simplifiedUi,performance:{rate:perfPrefs.rate,animations:perfPrefs.animations!==false},openSections:[...expandedSettings],windowTransparency:hosted,macros:macroState.data},{heading,button,esc,I}));
  syncAppTransparency();
}
function renderMacros(){
  if(!macrosAvailable()){view='map';render();return;}
  shell(heading('macros','Скрипты')+macrosViewBody(macroState.data,language,{esc,I,recording:clickerRecording}));
  syncAppTransparency();
}
function updateInProgress(u=updateState.data){return ['downloading','verifying','extracting','installing'].includes(u?.status);}
function updatePillMarkup(){
  const u=updateState.data;if(!u)return '';
  const v=u.latestVersion?' v'+esc(u.latestVersion):'';
  if(u.status==='checking')return '<span class="update-pill-spin" aria-hidden="true"></span><span>'+esc(translate('Проверяем обновления…',language))+'</span>';
  if(u.status==='available'&&u.updateAvailable)return I('download')+'<span>'+esc(translate('Доступно обновление',language))+v+'</span>';
  if(u.status==='ready')return I('download')+'<span>'+esc(translate('Обновление готово',language))+v+'</span>';
  if(['downloading','verifying','extracting'].includes(u.status))return '<span class="update-pill-spin" aria-hidden="true"></span><span>'+esc(translate('Обновление',language))+' '+Math.round(Number(u.progress)||0)+'%</span>';
  if(u.status==='installing')return '<span class="update-pill-spin" aria-hidden="true"></span><span>'+esc(translate('Установка…',language))+'</span>';
  return '';
}
function updateUpdateIndicator(){
  const el=$('#update-pill');if(!el)return;
  const html=updatePillMarkup();
  if(!html){el.hidden=true;el.innerHTML='';return;}
  const ready=updateState.data?.status==='ready';
  el.hidden=false;el.className='update-pill'+(ready?' ready':'')+(updateInProgress()?' busy':'');
  el.innerHTML=html;
  el.title=translate('Обновления',language);
  el.setAttribute('aria-label',el.title);
}
function renderUpdatePanel(){
  const panel=$('#update-panel');if(!panel)return;
  panel.innerHTML=updatePanelBody(updateState.data,{language,region,theme,update:updateState.data,autoCheckUpdates:autoUpdateCheckEnabled()},{heading,button,esc,I});
  localize(panel,language);
  updateUpdateIndicator();
}
function ensureUpdatePolling(){
  const active=updateInProgress()||(updateState.data?.status==='checking'&&!updateState.busy);
  if(active){if(!updateState.timer)updateState.timer=setInterval(()=>void pollUpdate(),800);}
  else if(updateState.timer){clearInterval(updateState.timer);updateState.timer=null;}
}
async function refreshUpdateState(){
  if(updateState.polling)return updateState.data;
  const hadMacros=macrosAvailable();
  updateState.polling=true;
  try{updateState.data=await json('/api/update/state');updateState.error='';}catch{updateState.error='Не удалось проверить обновления';}
  finally{updateState.polling=false;}
  updateUpdateIndicator();
  if(view==='settings'){
    const desktop=updateState.data?.desktop===true;
    if(desktop!==Boolean($('#uninstall-panel')))renderSettings();else renderUpdatePanel();
  }else if(macrosAvailable()!==hadMacros)render();
  ensureUpdatePolling();
  return updateState.data;
}
async function pollUpdate(){
  const data=await refreshUpdateState();
  if(data?.status==='ready'&&updateState.autoApply){updateState.autoApply=false;void applyUpdate();}
  else if(['error','available','up-to-date'].includes(data?.status))updateState.autoApply=false;
}
function autoUpdateCheckEnabled(){return desktopSettings.data?.autoCheckUpdates!==false;}
async function checkUpdatesOnLaunch(){
  if(updateLaunchChecked)return;
  updateLaunchChecked=true;
  await refreshDesktopSettings();
  if(!autoUpdateCheckEnabled())return;
  await refreshUpdateState();
  await checkUpdates(true);
  const data=updateState.data;
  updateReminderPending=Boolean(data&&(data.status==='ready'||(data.status==='available'&&data.updateAvailable)));
  maybeShowReminders();
}
async function checkUpdates(force=false){
  if(updateState.busy)return;
  updateState.busy=true;
  if(force){
    updateState.data={...(updateState.data||{}),status:'checking',error:'',errorDetail:''};
    updateUpdateIndicator();
    if(view==='settings')renderUpdatePanel();
  }
  try{updateState.data=await apiPost('/api/update/check',{force});}
  catch{updateState.data={...(updateState.data||{}),status:'error',error:'update-check-failed',errorDetail:''};}
  finally{updateState.busy=false;}
  updateUpdateIndicator();
  if(view==='settings')renderUpdatePanel();
  ensureUpdatePolling();
}
async function installUpdate(){
  if(updateState.busy||updateInProgress())return;
  updateReminderPending=false;
  updateState.busy=true;updateState.autoApply=true;
  updateState.data={...(updateState.data||{}),status:'downloading',progress:0,downloaded:0,error:'',errorDetail:''};
  updateUpdateIndicator();
  if(view==='settings')renderUpdatePanel();
  ensureUpdatePolling();
  try{updateState.data=await apiPost('/api/update/prepare',{});}
  catch{updateState.autoApply=false;updateState.data={...(updateState.data||{}),status:'error',error:'update-prepare-failed',errorDetail:''};}
  finally{updateState.busy=false;}
  if(updateState.data?.status==='error'){updateState.autoApply=false;toast('Не удалось скачать обновление');}
  updateUpdateIndicator();
  if(view==='settings')renderUpdatePanel();
  ensureUpdatePolling();
  if(updateState.data?.status==='ready'&&updateState.autoApply){updateState.autoApply=false;void applyUpdate();}
}
async function applyUpdate(){
  if(updateState.busy)return;
  updateReminderPending=false;
  updateState.busy=true;
  try{updateState.data=await apiPost('/api/update/apply',{});}
  catch{updateState.data={...(updateState.data||{}),status:'error',error:'update-apply-failed',errorDetail:''};}
  finally{updateState.busy=false;}
  updateUpdateIndicator();
  if(view==='settings')renderUpdatePanel();
  ensureUpdatePolling();
  if(updateState.data?.status==='error')toast('Не удалось установить обновление');
}
async function cancelUpdate(){
  if(updateState.busy)return;
  updateState.autoApply=false;
  updateState.busy=true;
  try{updateState.data=await apiPost('/api/update/cancel',{});}
  catch{toast('Не удалось отменить обновление');}
  finally{updateState.busy=false;}
  updateUpdateIndicator();
  if(view==='settings')renderUpdatePanel();
  ensureUpdatePolling();
  if(updateState.data?.status==='available')toast('Обновление отменено');
}
function applyDiscordLink(){
  const el=$('#discord-link');if(!el)return;
  if(/^https:\/\/(discord\.gg|discord\.com|www\.discord\.com|discordapp\.com)\//i.test(discordState.url))el.href=discordState.url;
  el.title=translate('Открыть Discord-сервер AO Liana',language);
  el.setAttribute('aria-label',translate('Открыть Discord-сервер AO Liana',language));
}
async function refreshDiscordLink(){
  if(discordState.loading)return;
  discordState.loading=true;
  try{
    const next=await json('/api/discord');
    if(typeof next?.url==='string'&&/^https:\/\/(discord\.gg|discord\.com|www\.discord\.com|discordapp\.com)\//i.test(next.url))discordState.url=next.url;
  }catch{}
  finally{discordState.loading=false;}
  applyDiscordLink();
}
function showUninstallModal(state, animate=true){
  const title=translate(state==='error'?'Не удалось удалить AO Liana':'Удаление AO Liana',language);
  if(modalCloseTimer){clearTimeout(modalCloseTimer);modalCloseTimer=null;}
  $('#modal-root').innerHTML='<div class="modal-back uninstall-back'+(animate?'':' modal-static')+'"><section class="modal uninstall-modal" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><div class="panel-head"><h2>'+esc(title)+'</h2>'+
    (state==='error'?iconButton('close','close','Закрыть'):'')+'</div><div class="pad">'+
    uninstallModalBody({state,error:uninstallState.error},{language,desktop:true},{esc,I})+'</div></section></div>';
  localize($('#modal-root'),language);
  if(state==='error')setTimeout(()=>$('#modal-root [data-action="close"]')?.focus(),0);
}
function openUninstallModal(){
  if(updateState.data?.desktop!==true){toast('Удаление доступно только в настольной версии AO Liana.');return;}
  uninstallState.busy=false;uninstallState.error='';
  if(modalCloseTimer){clearTimeout(modalCloseTimer);modalCloseTimer=null;}
  const title=translate('Удалить AO Liana?',language);
  $('#modal-root').innerHTML='<div class="modal-back uninstall-back"><section class="modal uninstall-modal" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><div class="panel-head"><h2>'+esc(title)+'</h2>'+
    iconButton('close','close','Закрыть')+'</div><div class="pad">'+
    uninstallModalBody({state:'confirm'},{language,desktop:true},{esc,I})+'</div></section></div>';
  localize($('#modal-root'),language);
  setTimeout(()=>$('#modal-root [data-action="close"]')?.focus(),0);
}
async function runUninstall(){
  if(uninstallState.busy)return;
  uninstallState.busy=true;uninstallState.error='';
  showUninstallModal('uninstalling',false);
  if(uninstallState.timer){clearTimeout(uninstallState.timer);uninstallState.timer=null;}
  try{
    await apiPost('/api/desktop/uninstall',{confirm:true});
    uninstallState.timer=setTimeout(()=>{
      if(!uninstallState.busy)return;
      uninstallState.busy=false;uninstallState.error='uninstall-start-failed';showUninstallModal('error',false);
    },12000);
  }catch(e){
    uninstallState.busy=false;uninstallState.error=String(e?.message||'uninstall-start-failed');
    showUninstallModal('error',false);
  }
}
async function refreshDesktopSettings(force=false){
  if(desktopSettings.loading)return;
  if(desktopSettings.data&&!force)return;
  desktopSettings.loading=true;
  try{
    desktopSettings.data=await json('/api/desktop/settings');desktopSettings.error='';
  }catch{
    desktopSettings.error='Не удалось загрузить настройки';
  }finally{desktopSettings.loading=false;}
  syncAppTransparency();
  if(view==='settings')renderSettings();
}
async function refreshMacros(force=false){
  if(macroState.loading)return;
  if(macroState.loaded&&!force)return;
  macroState.loading=true;
  try{
    macroState.data=normalizeMacros(await json('/api/desktop/macros'));
    if(macroState.data.clicker.repeats>0)clickerLastRepeats=macroState.data.clicker.repeats;
    macroState.loaded=true;macroState.error='';
  }catch{
    macroState.error='Не удалось загрузить макросы';
  }finally{macroState.loading=false;}
  if(view==='macros')renderMacros();
}
async function persistMacros(next,successToast='',forceClicks=false){
  const prev=macroState.data;
  const prevClicks=JSON.stringify(normalizeMacros(prev).clicker.clicks);
  const normalized=normalizeMacros(next);
  macroState.data=normalized;
  if(macroState.data.clicker.repeats>0)clickerLastRepeats=macroState.data.clicker.repeats;
  if(view==='macros')renderMacros();
  try{
    const clicksUnchanged=!forceClicks&&JSON.stringify(normalized.clicker.clicks)===prevClicks;
    const payload=clicksUnchanged?{...normalized,clicker:{...normalized.clicker,clicks:undefined}}:normalized;
    macroState.data=normalizeMacros(await apiPost('/api/desktop/macros',payload));
    if(macroState.data.clicker.repeats>0)clickerLastRepeats=macroState.data.clicker.repeats;
    macroState.loaded=true;macroState.error='';
    if(view==='macros')renderMacros();
    if(successToast)toast(successToast);
    return true;
  }catch{
    macroState.data=prev;
    if(view==='macros')renderMacros();
    toast('Не удалось сохранить макросы');
    return false;
  }
}
function macroTriggerUsed(macros,trigger,rotationId='',excludeClicker=''){
  const safe=normalizeMacros(macros);
  if(safe.spammer.trigger===trigger)return true;
  if(safe.rotations.some(rotation=>rotation.id!==rotationId&&rotation.trigger===trigger))return true;
  if(excludeClicker!=='record'&&safe.clicker.recordKey===trigger)return true;
  if(excludeClicker!=='play'&&safe.clicker.playKey===trigger)return true;
  return false;
}
let clickerSaving=false;
function nextClickerPresetName(macros){
  const names=new Set(macros.clicker.presets.map(preset=>preset.name.trim().toLowerCase()));
  const base=translate('Запись',language);
  for(let n=1;n<=MAX_CLICK_PRESETS+1;n++){
    const candidate=base+' '+n;
    if(!names.has(candidate.toLowerCase()))return candidate;
  }
  return base+' '+Date.now();
}
function openClickerSaveModal(){
  if(clickerSaving||clickerRecording.recording)return;
  const macros=normalizeMacros(macroState.data);
  if(!macros.clicker.clicks.length){toast('Кликов пока нет');return;}
  const active=macros.clicker.presets.find(preset=>preset.id===macros.clicker.activePresetId);
  const name=active?active.name:nextClickerPresetName(macros);
  modal('Сохранить запись кликов',clickerSaveModalBody(name||nextClickerPresetName(macros),language,{esc,I}),'clicker-save','macro-modal');
}
function openClickerRenameModal(presetId){
  if(clickerSaving)return;
  const preset=normalizeMacros(macroState.data).clicker.presets.find(item=>item.id===presetId);
  if(!preset)return;
  modal('Переименовать запись',clickerSaveModalBody(preset.name,language,{esc,I},{rename:true,presetId:preset.id}),'clicker-save','macro-modal');
}
async function submitClickerSave(form,values){
  if(clickerSaving)return;
  const name=String(values.name||'').trim().slice(0,40);
  const errorEl=form.querySelector('[data-clicker-save-error]');
  const input=form.querySelector('[data-clicker-preset-name]');
  const fail=key=>{
    if(errorEl){errorEl.textContent=translate(key,language);errorEl.hidden=false;}
    toast(key);
    if(input){input.classList.add('is-invalid');input.focus();}
  };
  if(!name){fail('Введите название записи');return;}
  if(clickerRecording.recording){toast('Сначала остановите запись');return;}
  const presetId=String(values.presetId||'');
  clickerSaving=true;
  const submit=form.querySelector('button[type="submit"]');
  if(submit)submit.disabled=true;
  try{
    const fresh=normalizeMacros(await json('/api/desktop/macros'));
    const local=normalizeMacros(macroState.data);
    const presets=fresh.clicker.presets.map(preset=>({...preset,clicks:preset.clicks.map(click=>({...click}))}));
    const key=name.toLowerCase();
    if(presetId){
      const target=presets.find(preset=>preset.id===presetId);
      if(!target){
        macroState.data=fresh;macroState.loaded=true;
        if(view==='macros')renderMacros();
        closeModal();
        toast('Не удалось сохранить запись');
        return;
      }
      if(presets.some(preset=>preset.id!==presetId&&preset.name.trim().toLowerCase()===key)){
        fail('Запись с таким названием уже есть');
        return;
      }
      target.name=name;
      const merged={...fresh,clicker:{...local.clicker,clicks:fresh.clicker.clicks,presets,activePresetId:fresh.clicker.activePresetId}};
      if(await persistMacros(merged,'Запись переименована',true))closeModal();
      return;
    }
    if(!fresh.clicker.clicks.length){
      macroState.data=fresh;macroState.loaded=true;
      if(view==='macros')renderMacros();
      closeModal();
      toast('Кликов пока нет');
      return;
    }
    let preset=presets.find(item=>item.name.trim().toLowerCase()===key);
    if(preset){
      preset.clicks=fresh.clicker.clicks.map(click=>({...click}));
    }else{
      if(presets.length>=MAX_CLICK_PRESETS){fail('Достигнут лимит сохранённых записей (30)');return;}
      preset={id:nextClickPresetId(presets),name,clicks:fresh.clicker.clicks.map(click=>({...click}))};
      presets.push(preset);
    }
    const merged={...fresh,clicker:{...local.clicker,clicks:fresh.clicker.clicks,presets,activePresetId:preset.id}};
    if(await persistMacros(merged,'Запись сохранена: '+(preset.name||name),true))closeModal();
  }catch{
    fail('Не удалось сохранить запись');
  }finally{
    clickerSaving=false;
    if(submit&&submit.isConnected)submit.disabled=false;
  }
}
async function selectClickerPreset(id){
  if(clickerSaving)return;
  if(clickerRecording.recording){toast('Сначала остановите запись');return;}
  clickerSaving=true;
  try{
    const fresh=normalizeMacros(await json('/api/desktop/macros'));
    const preset=fresh.clicker.presets.find(item=>item.id===id);
    if(!preset){
      macroState.data=fresh;macroState.loaded=true;
      if(view==='macros')renderMacros();
      toast('Не удалось сохранить запись');
      return;
    }
    const local=normalizeMacros(macroState.data);
    const merged={...fresh,clicker:{...local.clicker,clicks:preset.clicks.map(click=>({...click})),presets:fresh.clicker.presets,activePresetId:preset.id}};
    await persistMacros(merged,'Выбрана запись: '+(preset.name||translate('Без названия',language)),true);
  }catch{
    toast('Не удалось сохранить запись');
  }finally{
    clickerSaving=false;
  }
}
async function deleteClickerPreset(id){
  if(clickerSaving)return;
  clickerSaving=true;
  try{
    const fresh=normalizeMacros(await json('/api/desktop/macros'));
    const local=normalizeMacros(macroState.data);
    const presets=fresh.clicker.presets.filter(preset=>preset.id!==id);
    const activePresetId=fresh.clicker.activePresetId===id?'':fresh.clicker.activePresetId;
    const merged={...fresh,clicker:{...local.clicker,clicks:fresh.clicker.clicks,presets,activePresetId}};
    await persistMacros(merged,'Запись удалена',true);
  }catch{
    toast('Не удалось сохранить запись');
  }finally{
    clickerSaving=false;
  }
}
async function selectMacroRotation(id){
  const macros=normalizeMacros(macroState.data);
  const rotation=macros.rotations.find(item=>item.id===id);
  if(!rotation)return;
  const scroll=()=>{
    const card=document.querySelector('[data-macro-rotation="'+id+'"]');
    if(card)card.scrollIntoView({behavior:reduceMotion()?'auto':'smooth',block:'nearest'});
  };
  if(rotation.enabled&&macros.rotations.every(item=>!item.enabled||item.id===id)){scroll();return;}
  const rotations=macros.rotations.map(item=>({...item,enabled:item.id===id}));
  if(await persistMacros({...macros,rotations},'Выбрана ротация: '+(rotation.name||translate('Без названия',language))))scroll();
}
async function pollClickerRecording(){
  if(document.hidden||view!=='macros'||!macrosAvailable())return;
  try{
    const res=await json('/api/desktop/macros/recording');
    if(view!=='macros')return;
    const next={recording:res?.recording===true,count:Math.max(0,Math.trunc(Number(res?.count)||0))};
    const prev=clickerRecording;
    const savedCount=normalizeMacros(macroState.data).clicker.clicks.length;
    if(next.recording===prev.recording&&next.count===prev.count){
      if(!next.recording&&next.count!==savedCount&&next.count!==clickerSyncedCount&&!macroState.loading){
        clickerSyncedCount=next.count;
        void refreshMacros(true);
      }
      return;
    }
    clickerRecording=next;
    renderMacros();
    if(!next.recording){
      clickerSyncedCount=next.count;
      void refreshMacros(true);
      toast(next.count?'Запись сохранена: '+next.count+' кликов':'Запись остановлена: кликов нет');
    }
  }catch{}
}
async function toggleClickerRecording(cmd){
  const prev={...clickerRecording};
  clickerRecording=cmd==='start-record'?{recording:true,count:0}:{recording:false,count:clickerRecording.count};
  if(view==='macros')renderMacros();
  try{
    const res=await apiPost('/api/desktop/macros/command',{cmd});
    if(res&&typeof res.recording==='boolean')clickerRecording={recording:res.recording,count:Math.max(0,Math.trunc(Number(res.count)||0))};
    if(view==='macros')renderMacros();
    if(cmd==='stop-record'){
      const count=clickerRecording.count;
      clickerSyncedCount=count;
      void refreshMacros(true);
      toast(count?'Запись сохранена: '+count+' кликов':'Запись остановлена: кликов нет');
    }
  }catch{
    clickerRecording=prev;
    if(view==='macros')renderMacros();
    toast('Не удалось выполнить команду записи');
  }
}
function openMacroWarning(pending){
  pendingMacroEnable=pending;
  modal('Предупреждение',macroWarningBody(language,{esc})+
    '<div class="modal-actions"><button class="btn" type="button" data-action="close">'+esc(translate('Отмена',language))+'</button>'+
    '<button class="btn danger" type="submit">'+esc(translate('Я понимаю, включить',language))+'</button></div>','macro-confirm','macro-modal');
}
function macrosNoticeHidden(){try{return localStorage.getItem(MACROS_NOTICE_HIDDEN_KEY)==='1';}catch{return false;}}
function showMacrosNotice(){
  if(!macrosAvailable()||macrosNoticeHidden())return;
  modal(translate('Предупреждение',language),macroEntryNoticeBody(language,{esc})+
    '<div class="modal-actions"><button class="btn primary" type="submit">'+esc(translate('Понятно',language))+'</button></div>','macro-entry-notice','macro-modal macro-entry-modal');
}
function openRotationEditor(rotation,isNew=false){
  modal(isNew?'Новая ротация':'Изменить ротацию',rotationEditorBody(rotation,language,{esc,I}),'macro-rotation','macro-modal');
}
async function saveDesktopSettings(patch){
  try{
    desktopSettings.data=await apiPost('/api/desktop/settings',patch);
    desktopSettings.error='';
    syncAppTransparency();
    if(view==='settings')renderSettings();
    return true;
  }catch{
    toast('Не удалось сохранить настройки');
    if(view==='settings')renderSettings();
    return false;
  }
}
function setSimplifiedUi(enabled){
  simplifiedUi=enabled===true;
  try{localStorage.setItem('avalon-simplified-ui',simplifiedUi?'1':'0');}catch{}
  syncPerfUi();
  toast(simplifiedUi?'Упрощённый интерфейс включён':'Упрощённый интерфейс выключен');
}
function setLiveRate(value){
  if(!Object.prototype.hasOwnProperty.call(PERF_RATES,value))return;
  perfPrefs=writePerfPrefs({rate:value});
  syncPerfUi();reschedulePerfPolling();
  toast('Частота обновления изменена');
}
function setAnimationsEnabled(enabled){
  perfPrefs=writePerfPrefs({animations:enabled===true});
  syncPerfUi();
  toast(perfPrefs.animations?'Плавные анимации включены':'Плавные анимации выключены');
}
function resetPerfPrefs(){
  simplifiedUi=false;
  try{localStorage.setItem('avalon-simplified-ui','0');}catch{}
  perfPrefs=writePerfPrefs({rate:'normal',animations:true});
  syncPerfUi();reschedulePerfPolling();
  toast('Настройки производительности сброшены');
}
function changeTheme(next){
  if(!THEMES.some(item=>item.id===next))return;
  const update=()=>{applyTheme(next);if(view==='settings')renderSettings();};
  if(document.startViewTransition&&!reduceMotion()){
    try{document.startViewTransition(update);}catch{update();}
  }else{
    document.documentElement.classList.add('theme-fade');
    update();
    setTimeout(()=>document.documentElement.classList.remove('theme-fade'),340);
  }
  toast('Тема окна изменена');
}
function changeAccent(next){
  if(!ACCENTS.some(item=>item.id===next))return;
  applyAccent(next);
  if(view==='settings')renderSettings();
  toast('Основной цвет изменён');
}
async function changeWindowResolution(id){
  const preset=WINDOW_RESOLUTIONS.find(item=>item.id===id);
  if(!preset)return;
  if(await saveDesktopSettings({resolution:preset.id}))toast('Разрешение окна сохранено');
}
async function changeAutostart(enabled){
  const next=enabled===true;
  if(await saveDesktopSettings({autostart:next}))toast(next?'Автозапуск с Albion включён':'Автозапуск с Albion выключен');
}
async function changeWindowTransparency(enabled){
  const next=enabled===true;
  if(await saveDesktopSettings({transparent:next}))toast(next?'Прозрачный интерфейс включён':'Прозрачный интерфейс выключен');
}
async function changeAutoUpdateCheck(enabled){
  const next=enabled===true;
  if(await saveDesktopSettings({autoCheckUpdates:next})){
    if(!next)updateReminderPending=false;
    toast(next?'Автопроверка обновлений включена':'Автопроверка обновлений выключена');
  }
}
function updateSplit(){const el=$('#split-result');if(el){el.innerHTML=splitResult(splitState,language,splitLimit);localize(el,language);}}
function persistSplit(){try{saveSplit(localStorage,splitState);}catch{}}
function persistSplitSaves(next){
  try{saveSplitSaves(localStorage,next);splitSaves=next;return true;}catch{toast('Не удалось сохранить расчёт');return false;}
}
function render(){if(view!=='replay'&&replayHotkeyCaptureActive())stopReplayHotkeyCapture();if(view==='map')renderMap();else if(view==='routes')renderRoutes();else if(view==='stats')renderStats();else if(view==='compare')renderCompare();else if(view==='split')renderSplit();else if(view==='loot'||view==='dps')renderCapture();else if(view==='trades')renderTrades();else if(view==='builds')renderMeta();else if(view==='market')renderMarket();else if(view==='overlay')renderOverlay();else if(view==='macros')renderMacros();else if(view==='settings')renderSettings();else if(view==='replay')renderReplay();else renderCraft();}
function go(action){
  if(action==='welcome-start'){
    if(!welcomeOpen)return;
    welcomeOpen=false;
    try{localStorage.setItem(WELCOME_SEEN_KEY,'1');}catch{}
    const back=$('#modal-root .modal-back');
    if(back)dismissModal(back);else clearModalRoot();
    setTimeout(()=>maybeShowReminders(),220);
    return;
  }
  if(action==='close'){closeModal();return;}
  if(action==='replay-toggle'){void replayToggle();return;}
  if(action==='replay-save-clip'){void replaySaveClip();return;}
  if(action==='replay-refresh'){void ensureReplay(true);return;}
  if(action==='replay-save-settings'){void replaySaveSettings();return;}
  if(action==='replay-choose-folder'){void replayChooseFolder();return;}
  if(action==='replay-open-folder'){void replayOpenFolder();return;}
  if(action==='replay-merge'){void replayMerge();return;}
  if(action==='replay-capture-hotkey'){startReplayHotkeyCapture();return;}
  if(action==='capture-start'){void captureStart();return;}
  if(action==='capture-stop'){void captureStop();return;}
  if(action==='capture-reset-loot'){void captureReset('loot');return;}
  if(action==='capture-reset-dps'){void captureReset('dps');return;}
  if(action==='capture-reset-tracking'){void captureReset('tracking');return;}
  if(action==='capture-reset-stats'){void captureReset('stats');return;}
  if(action==='overlay-toggle'){
    const c=overlayState.config;if(!c)return;
    if(c.enabled){void saveOverlay({enabled:false});return;}
    if(!c.configured){overlaySetupModal();return;}
    void saveOverlay({enabled:true});return;
  }
  if(action==='overlay-move'){void setOverlayMove(!overlayState.move);return;}
  if(action==='overlay-collapse'){void toggleOverlayCollapsed();return;}
  if(action==='capture-export-loot'){exportCaptureLoot();return;}
  if(action==='capture-adapters-refresh'){void refreshCaptureAdapters(true);return;}
  if(action==='npcap-dismiss'){npcapDismissed=true;updateNpcapNotice();return;}
  if(action==='npcap-install'){void npcapInstall();return;}
  if(action==='npcap-install-file'){($('#npcap-file')||$('#npcap-file-global'))?.click();return;}
  if(action==='npcap-uninstall'){void npcapUninstall();return;}
  if(action==='npcap-check'){void npcapCheckNow();return;}
  if(action==='npcap-remind-later'){closeModal();return;}
  if(action==='npcap-remind-install'){closeModal();void npcapInstall();return;}
  if(action==='update-remind-later'){closeModal();return;}
  if(action==='update-remind-install'){closeModal();void installUpdate();return;}
  if(action==='update-remind-apply'){closeModal();void applyUpdate();return;}
  if(action.startsWith('capture-dps-tab-')){
    const tab=action.slice(16);
    if(['meter','top','self'].includes(tab)&&capture.dpsTab!==tab){capture.dpsTab=tab;persistCaptureDps();updateCaptureLive(true);}
    return;
  }
  if(action==='capture-copy-dps'){
    const text=dpsChatText(capture.data,language,capture.dpsSort);
    if(!text)return;
    void copyToClipboard(text).then(ok=>toast(ok?'Результаты боя скопированы':'Не удалось скопировать результаты'));
    return;
  }
  if(action==='split-reset'){splitState=defaultSplit();splitLimit=200;persistSplit();renderSplit();return;}
  if(action==='split-calculate'){
    splitLimit=200;updateSplit();$('#split-panel')?.scrollIntoView({behavior:'smooth',block:'nearest'});return;
  }
  if(action==='split-more'){splitLimit+=200;updateSplit();return;}
  if(action==='split-save'){
    if(validateSplit(splitState)){updateSplit();toast('Проверьте параметры дележа');return;}
    if(splitSaves.length>=30){toast('Удалите один из 30 сохранённых расчётов');return;}
    modal('Сохранить расчёт','<label class="field">Название<input name="name" maxlength="80" required value="'+esc(new Date().toLocaleDateString(localeOf(language)))+'"></label>'+actions('Сохранить'),'split-save');return;
  }
  if(action.startsWith('split-load-')){
    const saved=splitSaves.find(s=>s.id===action.slice(11));
    if(saved){splitState={...saved.state};splitLimit=200;persistSplit();renderSplit();toast('Расчёт открыт');}return;
  }
  if(action.startsWith('split-delete-')){
    const saved=splitSaves.find(s=>s.id===action.slice(13));
    if(saved){pendingSplitDelete=saved.id;modal('Удалить расчёт','<p>'+esc(saved.name)+'</p>'+actions('Удалить'),'split-delete');}return;
  }
  if(action==='split-copy'){
    const text=splitText(calculateSplit(splitState),language);
    if(text&&navigator.clipboard)navigator.clipboard.writeText(text).then(()=>toast('Результат скопирован')).catch(()=>toast('Не удалось скопировать результат'));
    else toast('Не удалось скопировать результат');return;
  }
  if(action==='sync-now'){
    void requestSync();return;
  }
  if(action==='settings-retry'){void refreshDesktopSettings(true);return;}
  if(action==='perf-reset'){resetPerfPrefs();return;}
  if(action==='perf-reload'){toast('Интерфейс перезагружается…');setTimeout(()=>location.reload(),120);return;}
  if(action==='settings-expand-all'||action==='settings-collapse-all'){
    const expand=action==='settings-expand-all';
    document.querySelectorAll('details.settings-accordion').forEach(panel=>{panel.open=expand;});
    captureSettingsOpen();
    return;
  }
  if(action==='meta-refresh'||action==='meta-retry'){
    if(metaState.favoritesOnly&&metaState.favorites.length){void loadMetaPrices({builds:metaState.favorites},metaState.request,region);return;}
    void loadMetaBuilds(true);return;
  }
  if(action==='market-refresh'||action==='market-retry'){void loadMarketPrices(true);return;}
  if(action==='route-retry'){routeState.error='';routeState.loading=true;renderRoutes();void loadRoutePlanner(true);return;}
  if(action==='route-new'){modal('Новый маршрут','<label class="field">Название маршрута<input name="name" maxlength="60" required placeholder="Например, Маршрут по чёрным зонам"></label>'+actions('Создать маршрут'),'route-new');return;}
  if(action==='route-rename'){
    const route=routeState.data?.routes.find(item=>item.id===routeState.selected);if(!route)return;
    modal('Переименовать маршрут','<label class="field">Название маршрута<input name="name" maxlength="60" required value="'+esc(route.name)+'"></label>'+actions('Сохранить'),'route-rename');return;
  }
  if(action==='route-delete'){
    const route=routeState.data?.routes.find(item=>item.id===routeState.selected);if(!route)return;
    modal('Удалить маршрут','<p>'+esc(route.name)+'</p><p class="muted">'+esc(translate('Маршрут и его порталы будут удалены. История проверок сохранится.',language))+'</p>'+actions('Удалить'),'route-delete');return;
  }
  if(action==='route-history-clear'){modal('Очистить историю','<p>'+esc(translate('Удалить все проверки порталов за сегодня?',language))+'</p>'+actions('Очистить'),'route-history-clear');return;}
  if(action==='route-notifications-toggle'){void toggleRouteNotifications();return;}
  if(action==='route-add-live'){addLiveRouteStop();return;}
  if(action==='update-open'){
    if(view!=='settings'){view='settings';markViewEnter();closeModal();render();void refreshDesktopSettings(true);}
    const panel=$('#update-panel');if(panel){panel.open=true;captureSettingsOpen();}
    void refreshUpdateState();
    setTimeout(()=>$('#update-panel')?.scrollIntoView({behavior:'smooth',block:'start'}),60);
    return;
  }
  if(action==='update-check'){void checkUpdates(true);return;}
  if(action==='update-install'){void installUpdate();return;}
  if(action==='update-cancel'){void cancelUpdate();return;}
  if(action==='update-apply'){void applyUpdate();return;}
  if(action==='uninstall-open'){openUninstallModal();return;}
  if(action==='uninstall-confirm'){void runUninstall();return;}
  if(action==='best-params'){applyBestCraftParameters();return;}
  if(action==='use-best-city'){
    craft.craftCity=bestCraftCity(recipe(),craft.focus,craft.daily).city;
    craft.location='city';renderCraft();return;
  }
  if(action==='use-hideout'){
    const r=recommendedHideout(recipe(),craft.focus,craft.daily,{power:craft.power||6,zoneQuality:craft.zoneQuality||1,hideoutType:craft.location==='hideout'?craft.hideoutType:'outlands'});
    if(r){Object.assign(craft,{location:r.location,hideoutType:r.hideoutType,power:r.power,zoneQuality:r.zoneQuality,biome:r.biome,resource:r.resource});renderCraft();}
    return;
  }
  if(action==='prices'){loadPrices();return;}
  if(action==='reset-prices'){
    craft.prices={};craft.qualityPrices={};craft.sale=0;clearPriceTracking();renderCraft();return;
  }
  if(action==='save-craft'||action==='copy-craft'){saveCraftModal(action==='copy-craft');return;}
  if(action.startsWith('load-craft-')){
    const saved=craftSaves.find(s=>s.id===action.slice(11));
    if(!saved||!recipes.some(r=>r.uniquename===saved.craft.id&&isSelectableCraft(r))){toast('Предмет недоступен в текущем каталоге');return;}
    craft=craftSnapshot(saved.craft);lastAutoPriceKey='';priceRequest++;cancelBestSalePending();activeCraftSave=saved.id;closeModal();renderCraft();toast('Расчёт открыт');return;
  }
  if(action.startsWith('delete-craft-')){
    const id=action.slice(13),saved=craftSaves.find(s=>s.id===id);
    if(saved){pendingCraftDelete=id;modal('Удалить расчёт','<p>'+esc(saved.name)+'</p>'+actions('Удалить'),'delete-craft');}
    return;
  }
  if(action==='copy-discord-nick'){
    copyToClipboard('hit0ky.').then(ok=>toast(ok?'Ник скопирован: hit0ky.':'Не удалось скопировать ник'));
    return;
  }
  if(action==='copy-discord'){
    const url=discordState.url||'https://discord.gg/J4mpNpfyCP';
    copyToClipboard(url).then(ok=>toast(ok?'Ссылка на Discord скопирована':'Не удалось скопировать ссылку'));
    return;
  }
  if(action.startsWith('player-')){playerProfile(action.slice(7));return;}
}
let pendingCraftDelete='';
document.addEventListener('toggle',e=>{
  const card=e.target;
  if(card?.matches?.('details.settings-accordion')){captureSettingsOpen();return;}
  if(card?.matches?.('.event-card[open]')&&card.dataset.killEvent){
    void loadKillDetails(card.dataset.killRegion,card.dataset.killEvent,false);
  }
},true);
document.addEventListener('click',e=>{
  const overlayWindowChip=e.target.closest('[data-overlay-window]');
  if(overlayWindowChip){void selectOverlayWindow(overlayWindowChip.dataset.overlayWindow);return;}
  if(e.target.closest('[data-overlay-window-add]')){void addOverlayWindow();return;}
  const overlayWindowRemove=e.target.closest('[data-overlay-window-remove]');
  if(overlayWindowRemove){const c=overlayState.config;const w=c?selectedOverlayWindow(c):null;if(w)void removeOverlayWindow(w.id);return;}
  const overlayWidgetUp=e.target.closest('[data-overlay-widget-up]');
  if(overlayWidgetUp){moveOverlayWidget(overlayWidgetUp.dataset.overlayWidgetUp,-1);return;}
  const overlayWidgetDown=e.target.closest('[data-overlay-widget-down]');
  if(overlayWidgetDown){moveOverlayWidget(overlayWidgetDown.dataset.overlayWidgetDown,1);return;}
  const replayPlay=e.target.closest('[data-replay-play]');if(replayPlay){openReplayPlayer(replayPlay.dataset.replayPlay);return;}
  const replayTrim=e.target.closest('[data-replay-trim-open]');if(replayTrim){openReplayTrim(replayTrim.dataset.replayTrimOpen);return;}
  const replayDelete=e.target.closest('[data-replay-delete]');if(replayDelete){openReplayDelete(replayDelete.dataset.replayDelete);return;}
  const replayPick=e.target.closest('[data-replay-trim-pick]');if(replayPick){pickReplayTrimTime(replayPick.dataset.replayTrimPick);return;}
  const replayCutStart=e.target.closest('[data-replay-cut-start]');if(replayCutStart){startReplayCut();return;}
  const replayCutEnd=e.target.closest('[data-replay-cut-end]');if(replayCutEnd){endReplayCut();return;}
  const replayCutRemove=e.target.closest('[data-replay-cut-remove]');if(replayCutRemove){removeReplayCut(Number(replayCutRemove.dataset.replayCutRemove));return;}
  const closePreview=e.target.closest('[data-close-preview]');
  if(closePreview){mapPreviews.splice(Number(closePreview.dataset.closePreview),1);saveMapPreviews();renderMapPreviews();return;}
  const clickerToggle=e.target.closest('[data-clicker-record-toggle]');
  if(clickerToggle){
    const macros=normalizeMacros(macroState.data);
    if(!macros.clicker.enabled){toast('Сначала включите запись кликов');return;}
    void toggleClickerRecording(clickerRecording.recording?'stop-record':'start-record');
    return;
  }
  const clickerUntil=e.target.closest('[data-clicker-until-stopped]');
  if(clickerUntil){
    const macros=normalizeMacros(macroState.data);
    if(macros.clicker.repeats===0){
      void persistMacros({...macros,clicker:{...macros.clicker,repeats:clickerLastRepeats||DEFAULT_CLICKER_REPEATS}});
    }else{
      clickerLastRepeats=macros.clicker.repeats;
      void persistMacros({...macros,clicker:{...macros.clicker,repeats:0}});
    }
    return;
  }
  const clickerSave=e.target.closest('[data-clicker-save]');
  if(clickerSave){
    if(clickerRecording.recording)return;
    openClickerSaveModal();
    return;
  }
  const presetRename=e.target.closest('[data-clicker-preset-rename]');
  if(presetRename){
    openClickerRenameModal(presetRename.dataset.clickerPresetRename);
    return;
  }
  const presetDelete=e.target.closest('[data-clicker-preset-delete]');
  if(presetDelete){
    const preset=normalizeMacros(macroState.data).clicker.presets.find(item=>item.id===presetDelete.dataset.clickerPresetDelete);
    if(preset){
      pendingClickerPresetDelete=preset.id;
      modal('Удалить запись?','<p>'+esc(preset.name||translate('Без названия',language))+'</p><p class="muted">'+esc(translate('Запись будет удалена из сохранённых.',language))+'</p>'+actions('Удалить'),'clicker-preset-delete','macro-modal');
    }
    return;
  }
  const presetPick=e.target.closest('[data-clicker-preset]');
  if(presetPick){
    void selectClickerPreset(presetPick.dataset.clickerPreset);
    return;
  }
  const clickerClear=e.target.closest('[data-clicker-clear]');
  if(clickerClear){
    const macros=normalizeMacros(macroState.data);
    if(!macros.clicker.clicks.length)return;
    void persistMacros({...macros,clicker:{...macros.clicker,clicks:[]}},'Записанные клики очищены');
    return;
  }
  const macroNew=e.target.closest('[data-macro-new]');
  if(macroNew){
    const macros=normalizeMacros(macroState.data);
    if(macros.rotations.length>=MAX_MACRO_ROTATIONS){toast('Достигнут лимит ротаций');return;}
    openRotationEditor({id:'macro-'+uid(),name:'',trigger:nextMacroTrigger(macros),mode:'hold',enabled:false,steps:[{key:'Q',delayMs:150}]},true);
    return;
  }
  const macroEdit=e.target.closest('[data-macro-edit]');
  if(macroEdit){
    const rotation=normalizeMacros(macroState.data).rotations.find(item=>item.id===macroEdit.dataset.macroEdit);
    if(rotation)openRotationEditor(rotation,false);
    return;
  }
  const macroQuick=e.target.closest('[data-macro-rotation-select]');
  if(macroQuick){
    void selectMacroRotation(macroQuick.dataset.macroRotationSelect);
    return;
  }
  const macroDelete=e.target.closest('[data-macro-delete]');
  if(macroDelete){
    const rotation=normalizeMacros(macroState.data).rotations.find(item=>item.id===macroDelete.dataset.macroDelete);
    if(rotation){
      pendingMacroDelete=rotation.id;
      modal('Удалить ротацию','<p>'+esc(rotation.name||translate('Без названия',language))+'</p><p class="muted">'+esc(translate('Ротация и её шаги будут удалены.',language))+'</p>'+actions('Удалить'),'macro-delete','macro-modal');
    }
    return;
  }
  const macroStepAdd=e.target.closest('[data-macro-step-add]');
  if(macroStepAdd){
    const form=macroStepAdd.closest('form');
    const list=form?.querySelector('[data-macro-steps]');
    if(!list)return;
    if(list.querySelectorAll('.macro-step').length>=MAX_MACRO_STEPS){toast('Достигнут лимит шагов');return;}
    list.insertAdjacentHTML('beforeend',macroStepRowHtml({key:'Q',delayMs:150},language,{esc,I}));
    return;
  }
  const macroStepRemove=e.target.closest('[data-macro-step-remove]');
  if(macroStepRemove){
    const row=macroStepRemove.closest('[data-macro-step]');
    const list=row?.parentElement;
    if(!row||!list)return;
    if(list.querySelectorAll('.macro-step').length<=1){toast('Нужен хотя бы один шаг');return;}
    row.remove();
    return;
  }
  const historyCard=e.target.closest('[data-history-zone]');
  if(historyCard){promoteMapZone(historyCard.dataset.historyZone);return;}
  const killRetry=e.target.closest('[data-kill-retry]');
  if(killRetry){const card=killRetry.closest('.event-card');if(card?.dataset.killEvent)void loadKillDetails(card.dataset.killRegion,card.dataset.killEvent,true);return;}
  const filter=e.target.closest('[data-event-filter]');if(filter){eventFilter=filter.dataset.eventFilter;renderStats();return;}
  const period=e.target.closest('[data-valuation-period]');if(period){setValuationPeriod(period.dataset.valuationPeriod);return;}
  const mapPick=e.target.closest('[data-map-zone]');if(mapPick){openMapZone(mapPick.dataset.mapZone);return;}
  if(!e.target.closest('.map-search'))hideMapSearch();
  if(!e.target.closest('.meta-input-wrap'))hideMetaResults();
  if(!e.target.closest('.market-input-wrap'))hideMarketResults();
  const metaPick=e.target.closest('[data-pick-meta]');if(metaPick){selectMetaWeapon(metaPick.dataset.pickMeta);return;}
  const marketPick=e.target.closest('[data-pick-market]');if(marketPick){selectMarketItem(marketPick.dataset.pickMarket);return;}
  const marketTier=e.target.closest('[data-market-tier]');if(marketTier){selectMarketTier(marketTier.dataset.marketTier);return;}
  const marketQuality=e.target.closest('[data-market-quality]');if(marketQuality){setMarketQuality(marketQuality.dataset.marketQuality);return;}
  const metaFavorite=e.target.closest('[data-meta-favorite]');if(metaFavorite){toggleMetaFavorite(metaFavorite.dataset.metaFavorite);return;}
  const metaFavorites=e.target.closest('[data-meta-favorites]');if(metaFavorites){toggleMetaFavoritesView();return;}
  const metaFilter=e.target.closest('[data-meta-filter]');if(metaFilter){setMetaFilter(metaFilter.dataset.metaFilter);return;}
  const historyDetail=e.target.closest('[data-history-detail]');
  if(historyDetail){
    const journey=historyJourneyById(historyDetail.dataset.historyDetail);
    if(journey){routeState.historyDetail=journey;modal('Маршрут из истории',historyDetailHtml(journey,language,routeHelpers()),'','route-history-modal');}
    return;
  }
  const historySave=e.target.closest('[data-history-save]');
  if(historySave){
    const id=historySave.dataset.historySave;
    const journey=(routeState.historyDetail&&routeState.historyDetail.id===id)?routeState.historyDetail:historyJourneyById(id);
    if(journey){
      const fromModal=!!historySave.closest('#modal-root');
      void saveHistoryJourney(journey).then(ok=>{if(ok&&fromModal)closeModal();});
    }
    return;
  }
  const noteClose=e.target.closest('[data-route-note-close]');if(noteClose){dismissRouteNote(noteClose.dataset.routeNoteClose);return;}
  const routeSelect=e.target.closest('[data-route-select]');if(routeSelect){if(routeState.selected!==routeSelect.dataset.routeSelect){routeState.selected=routeSelect.dataset.routeSelect;if(view==='routes')renderRoutes();}return;}
  const routeCheck=e.target.closest('[data-route-check]');if(routeCheck){void routeMutate('/api/routes/check',{routeId:routeState.selected,stopId:routeCheck.dataset.routeCheck,source:'manual'},{ok:'Портал отмечен проверенным'});return;}
  const routeMove=e.target.closest('[data-route-move]');if(routeMove){void routeMutate('/api/routes/stops/move',{routeId:routeState.selected,stopId:routeMove.dataset.routeMove,direction:Number(routeMove.dataset.dir)});return;}
  const routeRemove=e.target.closest('[data-route-remove]');if(routeRemove){void routeMutate('/api/routes/stops/remove',{routeId:routeState.selected,stopId:routeRemove.dataset.routeRemove},{ok:'Портал убран из маршрута'});return;}
  const routeReset=e.target.closest('[data-route-timer-reset]');if(routeReset){void routeMutate('/api/routes/timer/reset',{routeId:routeState.selected,stopId:routeReset.dataset.routeTimerReset},{ok:'Таймер сброшен'});return;}
  const pick=e.target.closest('[data-pick-item]');if(pick){selectCraftItem(pick.dataset.pickItem);return;}
  const fav=e.target.closest('[data-trade-favorite]');if(fav){void toggleTradeFavorite(fav.dataset.tradeFavorite,fav.dataset.favorite!=='true');return;}
  const welcomeLang=e.target.closest('[data-welcome-language]');
  if(welcomeLang){
    if(welcomeOpen){
      setLanguage(welcomeLang.dataset.welcomeLanguage);
      render();showWelcomeModal(false);
    }
    return;
  }
  const groupToggle=e.target.closest('[data-nav-group-toggle]');if(groupToggle){toggleNavGroup(groupToggle);return;}
  const nav=e.target.closest('[data-view]');if(nav){
    const targetView=nav.dataset.view;
    const leavingOverlay=view==='overlay'&&targetView!=='overlay';
    if(leavingOverlay&&overlayState.move){overlayState.move=false;apiPost('/api/overlay/move',{active:false,windowId:overlayState.selectedWindowId||'main'}).catch(()=>{});}
    if(targetView==='craft'&&view!=='craft')lastAutoPriceKey='';
    if(targetView!=='replay'&&replayHotkeyCaptureActive())stopReplayHotkeyCapture();
    if(targetView!==view){view=targetView;markViewEnter();}
    closeModal();render();
    syncViewPolling();
    if(view==='settings'){void refreshDesktopSettings(true);void refreshUpdateState();if(!capture.adapters&&!capture.adaptersLoading&&!capture.adaptersError)void refreshCaptureAdapters(true,false);}
    if(view==='macros'){void refreshMacros(true);}
    if(view==='replay'){void ensureReplay(true);}
    if(targetView==='macros')showMacrosNotice();
    if(view==='loot'||view==='dps'){capture.needsFullRender=false;void ensureCapture();}
    if(view==='builds'&&metaState.weapon&&!metaState.loading&&(metaState.region!==region||(!metaState.data&&!metaState.error)))void loadMetaBuilds(false);
    if(view==='trades')refreshTradesNow();
    if(view==='routes'){void pollRouteLive();if(routeState.data)void loadRoutePlanner(true);}
    if(view==='overlay'){
      if(!overlayState.config)void ensureOverlay().then(()=>{if(view==='overlay')renderOverlay();});
      else void pollOverlayView();
    }
    return;
  }
  const a=e.target.closest('[data-action]');if(a){go(a.dataset.action);return;}
  if(e.target.classList.contains('modal-back'))closeModal();
});
document.addEventListener('keydown',e=>{
  if((e.key==='Enter'||e.key===' ')&&e.target?.matches?.('[data-history-zone]')){e.preventDefault();promoteMapZone(e.target.dataset.historyZone);return;}
  if(e.target.id==='map-zone-query'){
    const open=!$('#map-zone-results')?.classList.contains('hidden');
    if(open&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();moveMapSearch(e.key==='ArrowDown'?1:-1);return;}
    if(open&&e.key==='Enter'&&mapSearchMatches[mapSearchActive]){e.preventDefault();openMapZone(mapSearchMatches[mapSearchActive]);return;}
    if(e.key==='Escape'){hideMapSearch();return;}
  }
  if(e.target.id==='meta-weapon'){
    const open=metaState.open&&!$('#meta-results')?.classList.contains('hidden');
    if(open&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();moveMetaSearch(e.key==='ArrowDown'?1:-1);return;}
    if(open&&e.key==='Enter'&&metaState.matches[metaState.active]){e.preventDefault();selectMetaWeapon(metaState.matches[metaState.active].id);return;}
    if(e.key==='Escape'){hideMetaResults();return;}
  }
  if(e.target.id==='market-item'){
    const open=marketState.open&&!$('#market-results')?.classList.contains('hidden');
    if(open&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();moveMarketSearch(e.key==='ArrowDown'?1:-1);return;}
    if(open&&e.key==='Enter'&&marketState.matches[marketState.active]){e.preventDefault();selectMarketItem(marketState.matches[marketState.active].id);return;}
    if(e.key==='Escape'){hideMarketResults();return;}
  }
  if(e.target.id==='craft-item'){
    const open=!$('#craft-results')?.classList.contains('hidden');
    if(open&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();moveItemSearch(e.key==='ArrowDown'?1:-1);return;}
    if(open&&e.key==='Enter'&&searchMatches[searchActive]){e.preventDefault();selectCraftItem(searchMatches[searchActive].id);return;}
    if(e.key==='Escape'){hideItemSearch();return;}
  }
  if(e.key==='Escape')closeModal();
});
document.addEventListener('input',e=>{
  const t=e.target;
  if(t.classList?.contains('is-invalid'))t.classList.remove('is-invalid');
  if(t.dataset.replaySetting!==undefined&&(t.type==='range'||t.dataset.replaySetting==='outputDir')){updateReplayDraft(t.dataset.replaySetting,t.value);return;}
  if(t.dataset.replayBound!==undefined){updateReplayTrimBound(t.dataset.replayBound,t.value,false);return;}
  if(t.dataset.overlayOpacity!==undefined){const out=t.closest('.overlay-opacity')?.querySelector('.overlay-opacity-head b');if(out)out.textContent=t.value+'%';return;}
  if(t.dataset.split){
    splitState[t.dataset.split]=t.value;splitLimit=200;persistSplit();updateSplit();return;
  }
  if(t.dataset.compareQuery!==undefined){comparison.queries[Number(t.dataset.compareQuery)]=t.value;return;}
  if(t.id==='capture-identity'){capture.identityDraft=t.value;capture.identityDirty=true;return;}
  if(t.id==='map-zone-query'){updateMapSearch(t.value);return;}
  if(t.id==='meta-weapon'){
    metaState.query=t.value;
    if(metaState.weapon&&t.value!==weaponLabel(metaState.weapon,language)){
      metaState.weapon=null;metaState.data=null;metaState.priceMap={};metaState.error='';metaState.loading=false;
      metaState.request++;metaState.priceRequest++;updateMetaOutput();
    }
    metaState.matches=searchWeapons(t.value,metaWeapons,40);metaState.active=0;metaState.open=Boolean(t.value.trim());
    updateMetaDropdown();return;
  }
  if(t.id==='market-item'){
    marketState.query=t.value;
    if(marketState.item&&t.value!==marketItemLabel(marketState.item,language)){
      marketState.item=null;marketState.rows=[];marketState.error='';marketState.loading=false;marketState.region='';
      marketState.request++;updateMarketOutput();
    }
    marketState.matches=searchMarketItems(t.value,marketIndex,40);marketState.active=0;marketState.open=Boolean(t.value.trim());
    updateMarketDropdown();return;
  }
  if(t.id==='craft-item'){showItemSearch(t.value);return;}
  if(t.dataset.craft==='qty'&&t.tagName==='INPUT'){
    craft.qty=Math.max(1,Math.ceil(Number(t.value)||1));updateMaterialQuantities();updateTotals();return;
  }
  if(t.dataset.craft&&t.tagName==='INPUT'){craft[t.dataset.craft]=Number(t.value);if(t.dataset.craft==='sale')markManualPrice('sale');updateTotals();}
  if(t.dataset.price){craft.prices[t.dataset.price]=Math.max(0,Number(t.value)||0);markManualPrice(t.dataset.price);updateTotals();}
});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.dataset.replayClipCheck!==undefined){toggleReplayClip(t.dataset.replayClipCheck,t.checked,t.closest('.replay-clip'));return;}
  if(t.dataset.replaySetting!==undefined){updateReplayDraft(t.dataset.replaySetting,t.type==='checkbox'?t.checked:t.value);return;}
  if(t.dataset.replayMute!==undefined){if(replayState.trim){replayState.trim.muteAudio=t.checked;clearReplayTrimError();}return;}
  if(t.dataset.replayBound!==undefined){updateReplayTrimBound(t.dataset.replayBound,t.value,true);return;}
  if(t.id==='npcap-file'||t.id==='npcap-file-global'){const file=t.files?.[0];t.value='';if(file)void npcapInstallFromFile(file);return;}
  if(t.dataset.captureAssign!==undefined){const name=t.value;t.value='';if(name)void assignCaptureRow(t.dataset.captureAssign,name);return;}
  if(t.dataset.captureDpsSort!==undefined){
    if(['damage','dps','healing','hps'].includes(t.value)&&capture.dpsSort!==t.value){capture.dpsSort=t.value;persistCaptureDps();updateCaptureLive(true);}
    return;
  }
  if(t.dataset.captureLootPlayer!==undefined){
    if(capture.lootPlayer!==t.value){capture.lootPlayer=t.value;updateCaptureLive(true);}
    return;
  }
  if(t.dataset.overlayOpacity!==undefined){const c=overlayState.config;if(!c)return;const w=selectedOverlayWindow(c);if(!w)return;void saveOverlay({windowId:w.id,opacity:Number(t.value)/100},true,true);return;}
  if(t.dataset.overlayStealth!==undefined){
    const c=overlayState.config;if(!c)return;const w=selectedOverlayWindow(c);if(!w)return;
    void saveOverlay({windowId:w.id,hidden:t.checked},true).then(ok=>{if(ok)toast(t.checked?'Скрытие включено':'Скрытие выключено');});
    return;
  }
  if(t.dataset.overlayBuffAlerts!==undefined){
    const c=overlayState.config;if(!c)return;
    void saveOverlay({buffAlerts:t.checked},true).then(ok=>{if(ok)toast(t.checked?'Напоминания об окончании эффектов включены':'Напоминания об окончании эффектов выключены');});
    return;
  }
  if(t.dataset.overlayWidget!==undefined){
    const c=overlayState.config;if(!c)return;
    const w=selectedOverlayWindow(c);if(!w)return;
    const current=Array.isArray(w.widgets)?w.widgets:[];
    const widgets=t.checked?[...current,t.dataset.overlayWidget]:current.filter(id=>id!==t.dataset.overlayWidget);
    if(t.checked&&current.includes(t.dataset.overlayWidget))return;
    if(!widgets.length){t.checked=true;toast('Выберите хотя бы один блок');return;}
    void saveOverlay({windowId:w.id,widgets},true);return;
  }
  if(t.dataset.settingTheme!==undefined){changeTheme(t.value);return;}
  if(t.dataset.settingAccent!==undefined){changeAccent(t.value);return;}
  if(t.dataset.settingSpammer!==undefined){
    if(t.checked)openMacroWarning({kind:'spammer'});
    else void persistMacros({...macroState.data,spammer:{...macroState.data.spammer,enabled:false}},'Q-спамер выключен');
    return;
  }
  if(t.dataset.macroRotationEnabled!==undefined){
    const id=t.dataset.macroRotationEnabled;
    if(t.checked)openMacroWarning({kind:'rotation',id});
    else void persistMacros({...macroState.data,rotations:macroState.data.rotations.map(rotation=>rotation.id===id?{...rotation,enabled:false}:rotation)},'Ротация выключена');
    return;
  }
  if(t.dataset.clickerEnabled!==undefined){
    const macros=normalizeMacros(macroState.data);
    if(t.checked)openMacroWarning({kind:'clicker'});
    else void persistMacros({...macros,clicker:{...macros.clicker,enabled:false}},'Запись кликов выключена');
    return;
  }
  if(t.dataset.clickerRecordKey!==undefined){
    const macros=normalizeMacros(macroState.data);
    const key=normalizeMacroKey(t.value,'F8');
    if(key!==macros.clicker.recordKey&&macroTriggerUsed(macros,key,'','record')){toast('Эта горячая клавиша уже используется');if(view==='macros')renderMacros();return;}
    void persistMacros({...macros,clicker:{...macros.clicker,recordKey:key}});
    return;
  }
  if(t.dataset.clickerPlayKey!==undefined){
    const macros=normalizeMacros(macroState.data);
    const key=normalizeMacroKey(t.value,'F9');
    if(key!==macros.clicker.playKey&&macroTriggerUsed(macros,key,'','play')){toast('Эта горячая клавиша уже используется');if(view==='macros')renderMacros();return;}
    void persistMacros({...macros,clicker:{...macros.clicker,playKey:key}});
    return;
  }
  if(t.dataset.clickerDelay!==undefined){
    const macros=normalizeMacros(macroState.data);
    void persistMacros({...macros,clicker:{...macros.clicker,delayMs:Number(t.value)}});
    return;
  }
  if(t.dataset.clickerRepeats!==undefined){
    const macros=normalizeMacros(macroState.data);
    const repeats=Number(t.value);
    if(Number.isFinite(repeats)&&repeats>0)clickerLastRepeats=Math.min(MAX_CLICKER_REPEATS,Math.max(1,Math.round(repeats)));
    void persistMacros({...macros,clicker:{...macros.clicker,repeats}});
    return;
  }
  if(t.dataset.macroSpammerTrigger!==undefined){
    const trigger=normalizeMacroKey(t.value,'F1');
    if(trigger!==macroState.data.spammer.trigger&&macroTriggerUsed(macroState.data,trigger)){toast('Эта горячая клавиша уже используется');if(view==='macros')renderMacros();return;}
    void persistMacros({...macroState.data,spammer:{...macroState.data.spammer,trigger}});
    return;
  }
  if(t.dataset.macroSpammerMode!==undefined){
    const mode=String(t.value)==='toggle'?'toggle':'hold';
    void persistMacros({...macroState.data,spammer:{...macroState.data.spammer,mode}});
    return;
  }
  if(t.dataset.macroSpammerInterval!==undefined){
    void persistMacros({...macroState.data,spammer:{...macroState.data.spammer,intervalMs:Number(t.value)}});
    return;
  }
  if(t.dataset.settingSimplified!==undefined){setSimplifiedUi(t.checked);return;}
  if(t.dataset.settingLiveRate!==undefined){setLiveRate(t.value);return;}
  if(t.dataset.settingAnimations!==undefined){setAnimationsEnabled(t.checked);return;}
  if(t.dataset.settingResolution!==undefined){void changeWindowResolution(t.value);return;}
  if(t.dataset.settingWindowTransparent!==undefined){void changeWindowTransparency(t.checked);return;}
  if(t.dataset.settingAutostart!==undefined){void changeAutostart(t.checked);return;}
  if(t.dataset.settingAutoUpdateCheck!==undefined){void changeAutoUpdateCheck(t.checked);return;}
  if(t.dataset.split==='total'){
    const r=calculateSplit(splitState);
    if(r){splitState.total=r.total.toLocaleString(localeOf(language));t.value=splitState.total;persistSplit();}return;
  }
  if(t.id==='craft-tier'){
    if(!tierChoices(craft.id,recipes).some(x=>x.id===t.value))return;
    craft.id=t.value;craft.variant=0;craft.sale=0;craft.qualityPrices={};craft.prices={};craft.returns={};clearPriceTracking();
    if(!canEnchant()||!recipe()?.enchantments?.[craft.enchant]&&Number(craft.enchant)>3)craft.enchant=0;
    applyRecommendedCraftCity(true);
    renderCraft();$('#craft-tier')?.focus();return;
  }
  if(t.id==='language'){
    setLanguage(t.value);
    closeModal();markViewEnter();render();return;
  }
  if(t.id==='region'){
    region=t.value;statsState={};comparisonRequest++;
    craft.prices={};craft.qualityPrices={};craft.sale=0;clearPriceTracking();cancelBestSalePending();
    comparison={queries:comparison.queries,matches:null,ids:['',''],profiles:null,loading:false,error:''};
    metaState.request++;metaState.priceRequest++;metaState.region='';metaState.data=null;metaState.priceMap={};metaState.loading=false;metaState.error='';
    marketState.request++;marketState.region='';marketState.rows=[];marketState.error='';marketState.loading=false;marketState.matches=[];marketState.open=false;
    if(view==='craft'){renderCraft();}
    else if(view==='stats')renderStats();else if(view==='compare')renderCompare();else if(view==='settings')renderSettings();
    else if(view==='builds'){if(metaState.weapon)void loadMetaBuilds(false);renderMeta();}
    else if(view==='market')renderMarket();
  }
  if(t.id==='capture-adapter'){void changeCaptureAdapter(t.value);return;}
  if(t.id==='capture-backend'){void changeCaptureBackend(t.value);return;}
  if(t.id==='craft-focus'){craft.focus=t.checked;renderCraft();}
  if(t.id==='craft-premium'){craft.premium=t.checked;renderCraft();}
  if(t.tagName==='SELECT'&&t.dataset.craft){
    const key=t.dataset.craft;
    craft[key]=['enchant','variant','daily','power','zoneQuality','quality'].includes(key)?Number(t.value):t.value;
    if(['enchant','variant'].includes(key)){craft.sale=0;craft.qualityPrices={};craft.prices={};craft.returns={};clearPriceTracking();}
    if(key==='city'){
      craft.sale=0;craft.qualityPrices={};delete craft.manualPrices?.sale;delete craft.priceTimes?.sale;
      if(craft.estimatedPrices)delete craft.estimatedPrices.sale;
      if(craft.city==='Black Market'&&(craft.saleMode||'order')==='order'){
        craft.saleMode='instant';
        for(const k of ['sale','quality:1','quality:2','quality:3','quality:4']){delete craft.manualPrices?.[k];delete craft.priceTimes?.[k];}
      }
      lastAutoPriceKey='';priceRequest++;cancelBestSalePending();
    }
    if(key==='saleMode'){
      craft.sale=0;craft.qualityPrices={};
      if(craft.estimatedPrices)delete craft.estimatedPrices.sale;
      for(const k of ['sale','quality:1','quality:2','quality:3','quality:4']){delete craft.manualPrices?.[k];delete craft.priceTimes?.[k];}
      lastAutoPriceKey='';priceRequest++;cancelBestSalePending();
    }
    renderCraft();
  }
  if(t.dataset.craft==='qty'&&t.tagName==='INPUT'){
    const qty=Math.max(1,Math.ceil(Number(t.value)||1));
    craft.qty=qty;t.value=qty;updateMaterialQuantities();updateTotals();return;
  }
  if(t.dataset.return){craft.returns||={};craft.returns[t.dataset.return]=t.checked;updateMaterialQuantities();updateTotals();}
});
document.addEventListener('focusin',e=>{if(e.target.id==='craft-item'||e.target.id==='market-item')e.target.select();});
document.addEventListener('pointerdown',e=>{if(e.target.closest('[data-pick-item],[data-pick-meta],[data-pick-market]'))e.preventDefault();});
document.addEventListener('focusout',e=>{
  if(capture.adapterPanelStale)setTimeout(()=>{if(capture.adapterPanelStale&&!captureAdapterPanelFocused())refreshCaptureAdapterPanel();},0);
  if(e.target.id==='meta-weapon')setTimeout(()=>{
    if(!document.activeElement?.closest('.meta-input-wrap'))hideMetaResults();
  },0);
  if(e.target.id==='market-item')setTimeout(()=>{
    if(!document.activeElement?.closest('.market-input-wrap'))hideMarketResults();
  },0);
  if(e.target.id==='craft-item')setTimeout(()=>{
    if(!document.activeElement?.closest('.item-search')){
      hideItemSearch();const input=$('#craft-item');if(input)input.value=itemChoice(craft.id);
    }
  },0);
});
document.addEventListener('submit',e=>{
  const f=e.target;if(!f.dataset.form)return;e.preventDefault();const d=Object.fromEntries(new FormData(f));
  if(f.dataset.form==='replay-trim'){void submitReplayTrim();return;}
  if(f.dataset.form==='replay-delete'){void submitReplayDelete();return;}
  if(f.dataset.form==='macro-entry-notice'){closeModal();return;}
  if(f.dataset.form==='macro-confirm'){
    const pending=pendingMacroEnable;pendingMacroEnable=null;
    if(!pending){closeModal();return;}
    const macros=normalizeMacros(macroState.data);
    const next=pending.kind==='spammer'
      ?{...macros,spammer:{...macros.spammer,enabled:true}}
      :pending.kind==='clicker'
        ?{...macros,clicker:{...macros.clicker,enabled:true}}
        :{...macros,rotations:macros.rotations.map(rotation=>rotation.id===pending.id?{...rotation,enabled:true}:rotation)};
    closeModal();
    void persistMacros(next,pending.kind==='spammer'?'Q-спамер включён':pending.kind==='clicker'?'Запись кликов включена':'Ротация включена');
    return;
  }
  if(f.dataset.form==='clicker-save'){void submitClickerSave(f,d);return;}
  if(f.dataset.form==='clicker-preset-delete'){
    const id=pendingClickerPresetDelete;pendingClickerPresetDelete='';
    if(!id){closeModal();return;}
    closeModal();
    void deleteClickerPreset(id);
    return;
  }
  if(f.dataset.form==='macro-rotation'){
    const macros=normalizeMacros(macroState.data);
    const id=String(d.id||'').trim();
    const existing=id?macros.rotations.find(rotation=>rotation.id===id):null;
    const name=String(d.name||'').trim();
    if(!name){
      const input=f.querySelector('input[name="name"]');
      if(input){input.classList.add('is-invalid');input.focus();}
      toast('Введите название ротации');return;
    }
    const trigger=normalizeMacroKey(d.trigger,'F1');
    if(macroTriggerUsed(macros,trigger,id)){toast('Эта горячая клавиша уже используется');return;}
    const steps=[...f.querySelectorAll('.macro-step')].map(row=>({key:normalizeMacroKey(row.querySelector('[data-macro-step-key]')?.value),delayMs:Number(row.querySelector('[data-macro-step-delay]')?.value)}));
    if(!steps.length){toast('Добавьте хотя бы один шаг');return;}
    const rotation=normalizeMacros({rotations:[{id:id||('macro-'+uid()),name,trigger,mode:MACRO_ROTATION_MODES.includes(d.mode)?d.mode:'hold',enabled:existing?existing.enabled:false,steps}]}).rotations[0];
    const rotations=existing?macros.rotations.map(item=>item.id===existing.id?rotation:item):[...macros.rotations,rotation];
    closeModal();
    void persistMacros({...macros,rotations},existing?'Ротация сохранена':'Ротация создана');
    return;
  }
  if(f.dataset.form==='macro-delete'){
    const id=pendingMacroDelete;pendingMacroDelete='';
    if(!id){closeModal();return;}
    const macros=normalizeMacros(macroState.data);
    closeModal();
    void persistMacros({...macros,rotations:macros.rotations.filter(rotation=>rotation.id!==id)},'Ротация удалена');
    return;
  }
  if(f.dataset.form==='capture-identity'){saveCaptureIdentity(d.name);return;}
  if(f.dataset.form==='overlay-setup'){
    const widgets=[...f.querySelectorAll('input[name="widget"]:checked')].map(input=>input.value);
    if(!widgets.length){toast('Выберите хотя бы один блок');return;}
    closeModal();
    void saveOverlay({enabled:true,configured:true,widgets});
    return;
  }
  if(f.dataset.form==='split-save'){
    const name=String(d.name||'').trim();
    if(!name||validateSplit(splitState))return;
    if(persistSplitSaves([{id:uid(),name,state:{...splitState}},...splitSaves])){closeModal();renderSplit();toast('Расчёт сохранён');}
    return;
  }
  if(f.dataset.form==='split-delete'){
    if(persistSplitSaves(splitSaves.filter(s=>s.id!==pendingSplitDelete))){pendingSplitDelete='';closeModal();renderSplit();toast('Расчёт удалён');}
    return;
  }
  if(f.dataset.form==='compare-search'){findComparison([d.query0.trim(),d.query1.trim()]);return;}
  if(f.dataset.form==='compare-select'){if(d.player0&&d.player1)loadComparison([d.player0,d.player1]);return;}
  if(f.dataset.form==='save-craft'||f.dataset.form==='update-craft'){
    const name=String(d.name||'').trim().slice(0,80);if(!name)return;
    const id=f.dataset.form==='update-craft'&&craftSaves.some(s=>s.id===activeCraftSave)?activeCraftSave:uid();
    const saved={id,name,updated:Date.now(),craft:craftSnapshot(craft)};
    const next=[saved,...craftSaves.filter(s=>s.id!==id)];
    if(persistCraft(next)){activeCraftSave=id;closeModal();renderCraft();toast('Расчёт сохранён');}
    return;
  }
  if(f.dataset.form==='delete-craft'){
    if(persistCraft(craftSaves.filter(s=>s.id!==pendingCraftDelete))){
      if(activeCraftSave===pendingCraftDelete)activeCraftSave='';
      pendingCraftDelete='';closeModal();renderCraft();toast('Расчёт удалён');
    }
    return;
  }
  if(f.dataset.form==='stats'){searchPlayers(d.query.trim());return;}
  if(f.dataset.form==='meta-search'){
    const query=String(d.weapon??metaState.query??'').trim();
    const pick=metaState.open&&metaState.matches[metaState.active]?metaState.matches[metaState.active]:searchWeapons(query,metaWeapons,1)[0];
    if(!pick){toast('Оружие не найдено');return;}
    selectMetaWeapon(pick.id);return;
  }
  if(f.dataset.form==='market-search'){
    const query=String(d.item??marketState.query??'').trim();
    const current=marketState.item&&query===marketItemLabel(marketState.item,language)?marketState.item:null;
    const pick=(marketState.open&&marketState.matches[marketState.active])||current||searchMarketItems(query,marketIndex,1)[0];
    if(!pick){toast('Предмет не найден');return;}
    selectMarketItem(pick.id);return;
  }
  if(f.dataset.form==='route-new'){void submitRouteNew(String(d.name||'').trim());return;}
  if(f.dataset.form==='route-rename'){void submitRouteRename(String(d.name||'').trim());return;}
  if(f.dataset.form==='route-delete'){void submitRouteDelete();return;}
  if(f.dataset.form==='route-history-clear'){void submitRouteHistoryClear();return;}
  if(f.dataset.form==='route-add-stop'){
    const raw=String(d.zone||'').trim();
    if(!raw){toast('Введите название портала');return;}
    const zone=resolveAvalonZone(raw);
    if(!zone){toast('Зона не найдена в базе Авалона');return;}
    void routeMutate('/api/routes/stops/add',{routeId:routeState.selected,zone},{ok:'Портал добавлен'});
    return;
  }
  if(f.dataset.form==='route-timer-start'){
    const minutes=Number(d.minutes);
    if(!Number.isFinite(minutes)||minutes<1||minutes>1440){toast('Проверьте параметры таймера');return;}
    void routeMutate('/api/routes/timer/start',{routeId:routeState.selected,stopId:f.dataset.stopId,minutes:Math.round(minutes)},{ok:'Таймер запущен'});
    return;
  }
});
document.addEventListener('error',e=>{
  if(e.target instanceof HTMLImageElement&&e.target.closest('.item-frame'))e.target.parentElement.classList.add('image-missing');
},true);
async function loadStaticData(){
  const [nextZones,nextRecipes,nextNames,nextLocalized,dragon,extraRecipes,bonuses,worldData]=await Promise.all([
    json('/data/zones.json'),json('/data/recipes.json'),json('/data/names.json'),json('/data/item-names.json'),json('/data/dragon.json'),json('/data/extra-recipes.json'),json('/data/city-bonuses.json'),
    json('/data/world-zones.json').catch(()=>({zones:[]}))
  ]);
  setProductionReference(bonuses);
  const extra=new Set([...dragon.recipes,...extraRecipes].map(r=>r.uniquename));
  zones=nextZones;worldZones=Object.fromEntries((Array.isArray(worldData?.zones)?worldData.zones:[]).filter(zone=>zone&&typeof zone.name==='string').map(zone=>[zone.name,zone]));recipes=nextRecipes.filter(r=>!extra.has(r.uniquename)).concat(dragon.recipes,extraRecipes);
  names=nextNames;localized=Object.assign(nextLocalized,dragon.names);focusCosts=dragon.focusCosts||{};
  searchIndex=makeSearchIndex(recipes,localized,names);
  metaWeapons=weaponIndex(recipes,localized,names);
  marketIndex=marketSearchIndex(localized,names);
}
let statsRefreshAt=0,statsRefreshing=false;
function statsEventSignature(s){
  const h=s?.history||{kills:s?.kills||[],deaths:s?.deaths||[]};
  const ids=list=>(list||[]).map(e=>String(e?.EventId??'')+':'+String(e?.TimeStamp||'')).join('|');
  return ids(h.kills)+';'+ids(h.deaths);
}
async function refreshStatsProfile(force=false){
  const s=statsState,server=s?.region||region;
  if(!s?.profile?.Id)return;
  const now=Date.now();
  if(!force&&now-statsRefreshAt<15000)return;
  if(statsRefreshing)return;
  statsRefreshing=true;statsRefreshAt=now;
  try{
    const d=await json('/api/player/'+encodeURIComponent(s.profile.Id)+'?region='+server);
    if(statsState!==s||region!==server)return;
    const before=statsEventSignature(s);
    Object.assign(s,d);rememberHistory(s);
    if(statsEventSignature(s)!==before||!s.valuation||s.valuation.error)void loadValuation(s);
    if(view==='stats'&&canRefreshView())renderStats();
  }catch{}
  finally{statsRefreshing=false;}
}
async function refreshOpenData(){
  if(craftOpened&&recipe())void loadPrices(true);
  await refreshStatsProfile(true);
  const server=region,c=comparison;
  if(c.profiles&&c.ids.every(Boolean)){
    try{
      const profiles=await Promise.all(c.ids.map(id=>json('/api/player/'+encodeURIComponent(id)+'?region='+server)));
      if(comparison===c&&region===server){
        c.profiles=profiles;if(view==='compare'&&canRefreshView())renderCompare();
      }
    }catch{}
  }
}
async function pollSync(){
  if(syncPolling)return;
  syncPolling=true;
  try{
    const next=await json('/api/sync');
    syncState=next;updateSyncIndicator();
    if(!next.running&&next.lastCheck>lastSyncCheck){
      if(next.revision&&next.revision!==loadedRevision){
        await loadStaticData();loadedRevision=next.revision;pendingDataRender=true;
      }
      lastSyncCheck=next.lastCheck;
      void refreshOpenData();
    }
    if(!document.hidden)void refreshStatsProfile();
    if(pendingDataRender&&canRefreshView()&&['map','craft'].includes(view)){
      pendingDataRender=false;render();
    }
  }catch{syncState={lastCheck:Date.now(),sources:{local:'unavailable'}};updateSyncIndicator();}
  finally{syncPolling=false;}
}
async function requestSync(){
  try{syncState=await json('/api/sync/refresh');updateSyncIndicator();}catch{}
  void pollSync();
}
async function init(){
  app.innerHTML='<div class="empty">'+esc(translate('Загрузка AO Liana…',language))+'</div>';
  void checkUpdatesOnLaunch();
  void checkNpcapOnLaunch();
  try{
    await loadStaticData();
    void refreshDiscordLink();
    markViewEnter();
    render();void pollSync();
    appReady=true;
    if(!$('#modal-root')?.children.length&&!welcomeSeen())showWelcomeModal();
    maybeShowReminders();
    syncViewPolling();void pollCapture();
    void refreshBuffAlertSetting();
    if(view==='trades')void refreshTrades();
    void loadRoutePlanner(true);
  }catch(e){app.innerHTML='<div class="empty">'+esc(translate('Не удалось загрузить данные. Перезапустите приложение.',language))+'</div>';}
}
function replayClip(id){
  const key=String(id??'');
  return replayState.clips.find(clip=>String(clip?.id)===key)||null;
}
function replayDraftFromState(settings){return normalizeReplaySettings(settings||{});}
function replayUi(){
  return {draft:replayState.draft||replayDraftFromState(replayState.data?.settings),clips:replayState.clips,selected:replayState.selected,dirty:replayState.settingsDirty,busy:replayState.busy,loading:replayState.loading,error:replayState.error,hotkeyCapture:replayState.hotkeyCapture};
}
function replayHelpers(){return {heading,esc,I};}
function replayStatusSignature(){
  const d=replayState.data||{};
  return JSON.stringify([d.available,d.reason,d.running,d.status,d.bufferReady,d.windowFound,d.windowTitle,d.encoder,d.lastError,d.lastSaved,normalizeReplaySettings(d.settings||{}),Boolean(replayState.busy),Boolean(replayState.loading)]);
}
function replayGallerySignature(){return JSON.stringify([replayState.clips,Boolean(replayState.busy)]);}
function renderReplay(){
  shell(replayViewBody(replayState.data,replayUi(),language,replayHelpers()));
  replayStatusSig=replayStatusSignature();
  replayGallerySig=replayGallerySignature();
  replaySettingsSig=JSON.stringify(replayState.draft||null);
}
function applyReplayState(data,{forceDraft=false}={}){
  if(!data||typeof data!=='object')return;
  replayState.data=data;
  replayState.loaded=true;
  replayState.clips=Array.isArray(data.clips)?data.clips:[];
  if(forceDraft||!replayState.settingsDirty||!replayState.draft)replayState.draft=replayDraftFromState(data.settings);
  const ids=new Set(replayState.clips.map(clip=>String(clip?.id)));
  for(const id of [...replayState.selected])if(!ids.has(id))replayState.selected.delete(id);
}
async function ensureReplay(force=false){
  if(replayState.loading)return;
  if(replayState.loaded&&!force)return;
  replayState.loading=true;replayState.error='';
  if(view==='replay'&&!replayState.data)renderReplay();
  try{
    applyReplayState(await json('/api/replay/state'),{forceDraft:!replayState.settingsDirty});
  }catch(e){
    replayState.error=e?.message||'Не удалось загрузить состояние откатов';
    if(replayState.data)toast(replayState.error);
  }
  replayState.loading=false;
  if(view==='replay')renderReplay();
}
async function pollReplay(){
  if(document.hidden||view!=='replay'||replayState.polling||replayState.busy)return;
  replayState.polling=true;
  try{
    const data=await json('/api/replay/state');
    applyReplayState(data);
    if(view==='replay')syncReplayDom();
  }catch(e){
    if(!replayState.data&&view==='replay'){replayState.error=e?.message||'Не удалось загрузить состояние откатов';renderReplay();}
  }
  replayState.polling=false;
}
function updateReplayStatus(){
  if(view!=='replay'||!replayState.data)return;
  const el=$('#replay-status');if(!el)return;
  replayStatusSig=replayStatusSignature();
  el.innerHTML=replayStatusBody(replayState.data,replayUi(),language,replayHelpers());
  localize(el,language);
}
function updateReplayGallery(){
  if(view!=='replay')return;
  const el=$('#replay-gallery');if(!el)return;
  replayGallerySig=replayGallerySignature();
  el.innerHTML=replayClipsBody(replayState.clips,[...replayState.selected],language,replayHelpers(),{busy:Boolean(replayState.busy)});
  localize(el,language);
}
function renderReplaySettingsPanel(){
  if(view!=='replay')return;
  const el=$('#replay-settings');if(!el)return;
  replaySettingsSig=JSON.stringify(replayState.draft||null);
  el.innerHTML=replaySettingsBody(replayState.data,replayState.draft||replayDraftFromState(replayState.data?.settings),language,replayHelpers(),replayUi());
  localize(el,language);
}
function syncReplayDom(){
  if(view!=='replay'||!replayState.data)return;
  const statusEl=$('#replay-status');
  if(statusEl){
    const sig=replayStatusSignature();
    if(sig!==replayStatusSig){
      replayStatusSig=sig;
      statusEl.innerHTML=replayStatusBody(replayState.data,replayUi(),language,replayHelpers());
      localize(statusEl,language);
    }else{
      const buffer=statusEl.querySelector('[data-replay-buffer]');
      if(buffer){const text=replayBufferText(replayState.data,language);if(buffer.textContent!==text)buffer.textContent=text;}
    }
  }
  const galleryEl=$('#replay-gallery');
  if(galleryEl){
    const sig=replayGallerySignature();
    if(sig!==replayGallerySig){
      replayGallerySig=sig;
      galleryEl.innerHTML=replayClipsBody(replayState.clips,[...replayState.selected],language,replayHelpers(),{busy:Boolean(replayState.busy)});
      localize(galleryEl,language);
    }
  }
  const settingsEl=$('#replay-settings');
  if(settingsEl&&!replayState.settingsDirty&&replayState.draft&&!replayHotkeyCaptureActive()){
    const sig=JSON.stringify(replayState.draft);
    if(sig!==replaySettingsSig&&!settingsEl.contains(document.activeElement)){
      replaySettingsSig=sig;
      settingsEl.innerHTML=replaySettingsBody(replayState.data,replayState.draft,language,replayHelpers(),replayUi());
      localize(settingsEl,language);
    }
  }
}
function replayHotkeyCaptureActive(){return replayState.hotkeyCapture?.active===true;}
function syncReplayHotkeyUi(){
  const panel=$('#replay-settings');if(!panel)return;
  const capturing=replayHotkeyCaptureActive();
  const error=replayState.hotkeyCapture?.error||'';
  const draft=replayState.draft||replayDraftFromState(replayState.data?.settings);
  const value=normalizeReplayHotkey(draft?.hotkey)||'F10';
  const control=panel.querySelector('.replay-hotkey-control');if(control)control.classList.toggle('capturing',capturing);
  const valueEl=panel.querySelector('[data-replay-hotkey-value]');
  if(valueEl){if(valueEl.textContent!==value)valueEl.textContent=value;valueEl.classList.toggle('capturing',capturing);}
  const btn=panel.querySelector('[data-action="replay-capture-hotkey"]');
  if(btn){
    const disabled=Boolean(replayState.busy)||replayState.data?.available===false;
    btn.disabled=disabled&&!capturing;
    btn.classList.toggle('capturing',capturing);
    btn.setAttribute('aria-pressed',capturing?'true':'false');
    const label=translate(capturing?'Нажмите клавишу или комбинацию…':'Выбрать',language);
    if(btn.textContent!==label)btn.textContent=label;
  }
  const hint=panel.querySelector('[data-replay-hotkey-hint]');if(hint)hint.hidden=!capturing;
  const errorEl=panel.querySelector('[data-replay-hotkey-error]');
  if(errorEl){
    const text=capturing?replayHotkeyErrorText(error,language):'';
    if(errorEl.textContent!==text)errorEl.textContent=text;
    errorEl.hidden=!text;
  }
}
function stopReplayHotkeyCapture(){
  document.removeEventListener('keydown',replayHotkeyKeydown,true);
  if(replayHotkeyCaptureActive()||replayState.hotkeyCapture?.error)replayState.hotkeyCapture={active:false,error:''};
  syncReplayHotkeyUi();
}
function startReplayHotkeyCapture(){
  if(view!=='replay')return;
  if(replayState.busy||replayState.data?.available===false)return;
  if(replayHotkeyCaptureActive()){stopReplayHotkeyCapture();return;}
  replayState.hotkeyCapture={active:true,error:''};
  document.addEventListener('keydown',replayHotkeyKeydown,true);
  syncReplayHotkeyUi();
  const btn=$('#replay-settings [data-action="replay-capture-hotkey"]');if(btn)btn.focus();
}
function replayHotkeyKeydown(e){
  if(!replayHotkeyCaptureActive()){document.removeEventListener('keydown',replayHotkeyKeydown,true);return;}
  e.preventDefault();
  e.stopPropagation();
  if(typeof e.stopImmediatePropagation==='function')e.stopImmediatePropagation();
  const result=replayHotkeyFromEvent(e);
  const btn=()=>$('#replay-settings [data-action="replay-capture-hotkey"]');
  if(result.ok){
    replayState.hotkeyCapture={active:false,error:''};
    document.removeEventListener('keydown',replayHotkeyKeydown,true);
    updateReplayDraft('hotkey',result.hotkey);
    syncReplayHotkeyUi();
    btn()?.focus();
    return;
  }
  if(result.error==='repeat'||result.error==='pending')return;
  if(result.error==='cancel'){stopReplayHotkeyCapture();btn()?.focus();return;}
  replayState.hotkeyCapture={active:true,error:result.error||'unsupported'};
  syncReplayHotkeyUi();
}
function syncReplaySettingsState(){
  const panel=$('#replay-settings');if(!panel)return;
  const busy=Boolean(replayState.busy);
  const disabled=busy||replayState.data?.available===false;
  if(disabled&&replayHotkeyCaptureActive())stopReplayHotkeyCapture();
  const save=panel.querySelector('[data-replay-save-settings]');if(save)save.disabled=!replayState.settingsDirty||disabled;
  const mark=panel.querySelector('[data-replay-dirty]');if(mark)mark.hidden=!replayState.settingsDirty;
  panel.querySelectorAll('[data-replay-folder-action]').forEach(btn=>{btn.disabled=disabled;});
  panel.querySelectorAll('[data-replay-setting]').forEach(input=>{input.disabled=disabled;});
  const captureBtn=panel.querySelector('[data-action="replay-capture-hotkey"]');
  if(captureBtn)captureBtn.disabled=disabled&&!replayHotkeyCaptureActive();
  syncReplayHotkeyUi();
}
function updateReplayDraft(key,value){
  if(!replayState.draft)replayState.draft=replayDraftFromState(replayState.data?.settings);
  if(key==='gameVolume'||key==='micVolume'){
    const number=Math.max(0,Math.min(200,Math.round(Number(value)||0)));
    replayState.draft=normalizeReplaySettings({...replayState.draft,[key]:number});
    const out=$('#replay-settings [data-replay-volume-out="'+key+'"]');if(out)out.textContent=number+'%';
  }else if(key==='outputDir'){
    replayState.draft={...replayState.draft,outputDir:String(value??'')};
  }else if(key==='captureMode'){
    replayState.draft=normalizeReplaySettings({...replayState.draft,captureMode:String(value??'')});
  }else if(key==='hotkey'){
    replayState.draft=normalizeReplaySettings({...replayState.draft,hotkey:String(value??'')});
  }else if(key==='autoStart'||key==='recordWithoutAlbion'){
    replayState.draft=normalizeReplaySettings({...replayState.draft,[key]:value===true});
  }else{
    const numeric=['fps','resolution','durationSec'].includes(key);
    replayState.draft=normalizeReplaySettings({...replayState.draft,[key]:numeric?Number(value):String(value??'')});
  }
  replayState.settingsDirty=true;
  syncReplaySettingsState();
}
async function replayToggle(){
  if(replayState.busy||replayState.data?.available===false)return;
  const wasActive=replayActive(replayState.data);
  replayState.busy=wasActive?'stop':'start';
  updateReplayStatus();
  try{
    const data=await apiPost(wasActive?'/api/replay/stop':'/api/replay/start',{});
    applyReplayState(data,{forceDraft:false});
    toast(wasActive?'Откаты остановлены':'Откаты включены');
  }catch(e){toast(e?.message||'Не удалось переключить откаты');}
  replayState.busy='';
  if(view==='replay')syncReplayDom();
}
async function replaySaveClip(){
  if(replayState.busy||!replayActive(replayState.data))return;
  replayState.busy='save';updateReplayStatus();
  try{
    const res=await apiPost('/api/replay/save',{});
    if(res?.state)applyReplayState(res.state,{forceDraft:false});
    if(res?.clip&&!replayState.clips.some(clip=>String(clip?.id)===String(res.clip.id))){
      replayState.clips=[res.clip,...replayState.clips];
      if(replayState.data)replayState.data={...replayState.data,clips:replayState.clips};
    }
    toast('Откат сохранён');
  }catch(e){toast(e?.message||'Не удалось сохранить откат');}
  replayState.busy='';
  if(view==='replay')syncReplayDom();
}
async function replaySaveSettings(){
  if(replayState.busy||!replayState.draft)return;
  stopReplayHotkeyCapture();
  const patch=normalizeReplaySettings(replayState.draft);
  replayState.busy='settings';syncReplaySettingsState();updateReplayStatus();
  try{
    const data=await apiPost('/api/replay/settings',patch);
    replayState.settingsDirty=false;
    if(data&&typeof data==='object'&&('settings' in data||'available' in data))applyReplayState(data,{forceDraft:true});
    else replayState.draft=patch;
    toast('Настройки откатов сохранены');
  }catch(e){toast(e?.message||'Не удалось сохранить настройки откатов');}
  replayState.busy='';
  if(view==='replay'){renderReplaySettingsPanel();updateReplayStatus();updateReplayGallery();}
}
async function replayChooseFolder(){
  if(replayState.busy)return;
  replayState.busy='folder';syncReplaySettingsState();updateReplayStatus();
  try{
    const res=await apiPost('/api/replay/choose-folder',{});
    if(res&&typeof res.path==='string'&&res.path&&!res.cancelled){
      replayState.draft={...normalizeReplaySettings(replayState.draft||replayState.data?.settings),outputDir:res.path};
      const input=$('#replay-settings [data-replay-setting="outputDir"]');if(input)input.value=res.path;
      replayState.settingsDirty=true;
    }
  }catch(e){toast(e?.message||'Не удалось выбрать папку');}
  replayState.busy='';
  syncReplaySettingsState();updateReplayStatus();
}
async function replayOpenFolder(){
  if(replayState.busy)return;
  const path=String(replayState.draft?.outputDir||replayState.data?.settings?.outputDir||'').trim();
  replayState.busy='folder';syncReplaySettingsState();updateReplayStatus();
  try{await apiPost('/api/replay/open-folder',path?{path}:{});}
  catch(e){toast(e?.message||'Не удалось открыть папку');}
  replayState.busy='';
  syncReplaySettingsState();updateReplayStatus();
}
function syncReplayMergeButton(){
  const el=$('#replay-gallery');if(!el)return;
  const btn=el.querySelector('[data-replay-merge]');if(!btn)return;
  let count=0;
  for(const clip of replayState.clips)if(replayState.selected.has(String(clip?.id)))count++;
  btn.disabled=count<2||Boolean(replayState.busy);
  const label=btn.querySelector('[data-replay-merge-label]');
  if(label)label.textContent=translate('Склеить выбранные',language)+' ('+count+')';
}
function toggleReplayClip(id,checked,card){
  const key=String(id);
  if(checked)replayState.selected.add(key);else replayState.selected.delete(key);
  card?.classList.toggle('selected',Boolean(checked));
  syncReplayMergeButton();
}
async function replayMerge(){
  if(replayState.busy)return;
  const ids=[...replayState.selected];
  if(ids.length<2){toast('Выберите минимум два клипа');return;}
  replayState.busy='merge';updateReplayStatus();updateReplayGallery();
  try{
    const res=await apiPost('/api/replay/clips/merge',{ids});
    if(Array.isArray(res?.clips))replayState.clips=res.clips;
    else if(res?.clip)replayState.clips=[res.clip,...replayState.clips.filter(clip=>!ids.includes(String(clip?.id)))];
    replayState.selected.clear();
    if(replayState.data)replayState.data={...replayState.data,clips:replayState.clips};
    toast('Клипы склеены');
  }catch(e){toast(e?.message||'Не удалось склеить клипы');}
  replayState.busy='';
  if(view==='replay'){updateReplayStatus();updateReplayGallery();}
}
function openReplayDelete(id){
  const clip=replayClip(id);if(!clip)return;
  replayState.pendingDelete=String(clip.id);
  modal('Удалить клип',replayDeleteModalBody(clip,language,replayHelpers()),'replay-delete','replay-modal replay-confirm-modal');
}
async function submitReplayDelete(){
  if(replayState.busy)return;
  const id=replayState.pendingDelete;replayState.pendingDelete='';
  if(!id){closeModal();return;}
  replayState.busy='delete';
  const btn=$('#modal-root [type="submit"]');if(btn)btn.disabled=true;
  try{
    const res=await apiDelete('/api/replay/clips/'+encodeURIComponent(id));
    if(Array.isArray(res?.clips))replayState.clips=res.clips;
    else replayState.clips=replayState.clips.filter(clip=>String(clip?.id)!==String(id));
    replayState.selected.delete(String(id));
    if(replayState.data)replayState.data={...replayState.data,clips:replayState.clips};
    replayState.busy='';
    closeModal();
    if(view==='replay')updateReplayGallery();
    toast('Клип удалён');
  }catch(e){
    replayState.busy='';
    if(btn)btn.disabled=false;
    toast(e?.message||'Не удалось удалить клип');
  }
}
function replayPlayerDestroy(){
  const player=replayState.player;
  if(!player)return;
  replayState.player=null;
  try{player.video?.pause();}catch{}
  for(const off of player.cleanup||[]){try{off();}catch{}}
  try{if(player.video){player.video.removeAttribute('src');player.video.load?.();}}catch{}
}
function replayCurrentTime(){
  const video=replayState.player?.video;
  return video&&Number.isFinite(video.currentTime)?video.currentTime:0;
}
function mountReplayPlayer(clip){
  replayPlayerDestroy();
  const root=$('#modal-root [data-replay-player]');
  if(!root)return;
  const video=root.querySelector('video');
  if(!video)return;
  const cleanup=[];
  const on=(el,type,fn,opts)=>{if(!el)return;el.addEventListener(type,fn,opts);cleanup.push(()=>el.removeEventListener(type,fn,opts));};
  const ui={
    timeline:root.querySelector('[data-replay-timeline]'),
    fill:root.querySelector('[data-replay-fill]'),
    buffer:root.querySelector('[data-replay-buffer-bar]'),
    thumb:root.querySelector('[data-replay-thumb]'),
    current:root.querySelector('[data-replay-current]'),
    duration:root.querySelector('[data-replay-duration]'),
    toggle:root.querySelector('[data-replay-toggle]'),
    mute:root.querySelector('[data-replay-mute-btn]'),
    volume:root.querySelector('[data-replay-volume]'),
    rate:root.querySelector('[data-replay-rate]'),
    fullscreen:root.querySelector('[data-replay-fullscreen]'),
    error:root.querySelector('[data-replay-video-error]')
  };
  const duration=()=>{const value=Number(video.duration);return Number.isFinite(value)&&value>0?value:replayClipDuration(clip);};
  const clampTime=value=>Math.max(0,Math.min(Math.max(0,duration()||0),Number(value)||0));
  const paint=()=>{
    const total=duration();
    const current=clampTime(video.currentTime||0);
    const ratio=total>0?current/total:0;
    if(ui.fill)ui.fill.style.width=(ratio*100)+'%';
    if(ui.thumb)ui.thumb.style.left=(ratio*100)+'%';
    if(ui.current)ui.current.textContent=formatReplayClock(current);
    if(ui.duration)ui.duration.textContent=formatReplayClock(total);
    if(ui.timeline)ui.timeline.setAttribute('aria-valuenow',String(Math.round(ratio*100)));
    let buffered=0;
    try{if(video.buffered&&video.buffered.length)buffered=video.buffered.end(video.buffered.length-1);}catch{}
    if(ui.buffer)ui.buffer.style.width=(total>0?Math.min(1,buffered/total)*100:0)+'%';
  };
  const syncPlayState=()=>{
    const playing=!video.paused&&!video.ended;
    root.classList.toggle('playing',playing);
    if(ui.toggle){
      const label=translate(playing?'Поставить на паузу':'Воспроизвести',language);
      ui.toggle.title=label;ui.toggle.setAttribute('aria-label',label);
    }
  };
  const syncMuteState=()=>{root.classList.toggle('muted',video.muted||video.volume===0);};
  const togglePlay=()=>{
    if(video.paused||video.ended){const promise=video.play();if(promise&&typeof promise.catch==='function')promise.catch(()=>{});}
    else video.pause();
  };
  const paintProgress=(value)=>{
    const total=duration();
    const current=clampTime(value);
    const ratio=total>0?current/total:0;
    if(ui.fill)ui.fill.style.width=(ratio*100)+'%';
    if(ui.thumb)ui.thumb.style.left=(ratio*100)+'%';
    if(ui.current)ui.current.textContent=formatReplayClock(current);
    if(ui.timeline)ui.timeline.setAttribute('aria-valuenow',String(Math.round(ratio*100)));
  };
  const seekTo=(value)=>{
    const total=duration();
    if(!(total>0))return;
    const next=clampTime(value);
    try{video.currentTime=next;}catch{}
    paintProgress(next);
  };
  const seekFromPointer=(event)=>{
    if(!ui.timeline)return;
    const rect=ui.timeline.getBoundingClientRect();
    const total=duration();
    if(!(rect.width>0)||!(total>0))return;
    const ratio=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
    const next=ratio*total;
    try{video.currentTime=next;}catch{}
    paintProgress(next);
  };
  let dragging=false;
  on(ui.timeline,'pointerdown',event=>{
    if(event.button!==undefined&&event.button!==0)return;
    dragging=true;
    try{ui.timeline.setPointerCapture?.(event.pointerId);}catch{}
    seekFromPointer(event);
    event.preventDefault();
  });
  on(ui.timeline,'pointermove',event=>{if(dragging)seekFromPointer(event);});
  const endDrag=event=>{if(!dragging)return;dragging=false;try{ui.timeline.releasePointerCapture?.(event.pointerId);}catch{}};
  on(ui.timeline,'pointerup',endDrag);
  on(ui.timeline,'pointercancel',endDrag);
  on(ui.timeline,'keydown',event=>{
    const total=duration();if(!(total>0))return;
    const step=event.shiftKey?1:5;
    let next=null;
    if(event.key==='ArrowLeft'||event.key==='ArrowDown')next=clampTime((video.currentTime||0)-step);
    else if(event.key==='ArrowRight'||event.key==='ArrowUp')next=clampTime((video.currentTime||0)+step);
    else if(event.key==='Home')next=0;
    else if(event.key==='End')next=total;
    else if(event.key===' '||event.key==='Enter'){event.preventDefault();togglePlay();return;}
    if(next===null)return;
    event.preventDefault();seekTo(next);
  });
  on(ui.toggle,'click',event=>{event.preventDefault();togglePlay();});
  on(video,'click',()=>togglePlay());
  on(ui.mute,'click',event=>{
    event.preventDefault();
    video.muted=!video.muted;
    if(!video.muted&&video.volume===0){video.volume=0.5;if(ui.volume)ui.volume.value='50';}
    syncMuteState();
  });
  on(ui.volume,'input',()=>{
    const value=Math.max(0,Math.min(100,Number(ui.volume.value)||0));
    video.volume=value/100;
    video.muted=value===0;
    syncMuteState();
  });
  on(ui.rate,'change',()=>{
    const rate=Number(ui.rate.value);
    if(Number.isFinite(rate)&&rate>0)video.playbackRate=rate;
  });
  on(ui.fullscreen,'click',event=>{
    event.preventDefault();
    if(document.fullscreenElement){void document.exitFullscreen?.();return;}
    if(typeof root.requestFullscreen==='function'){const promise=root.requestFullscreen();if(promise&&typeof promise.catch==='function')promise.catch(()=>{});}
  });
  on(video,'loadedmetadata',paint);
  on(video,'durationchange',paint);
  on(video,'timeupdate',paint);
  on(video,'progress',paint);
  on(video,'play',syncPlayState);
  on(video,'pause',syncPlayState);
  on(video,'ended',syncPlayState);
  on(video,'volumechange',syncMuteState);
  on(video,'error',()=>{
    if(!ui.error)return;
    ui.error.hidden=false;
    ui.error.textContent=translate('Не удалось открыть видео',language);
  });
  video.playbackRate=Number(ui.rate?.value)||1;
  video.volume=1;
  video.muted=false;
  syncPlayState();
  syncMuteState();
  paint();
  replayState.player={video,root,cleanup};
}
function openReplayPlayer(id){
  const clip=replayClip(id);if(!clip)return;
  modal(clip.fileName||translate('Клип',language),replayPlayerModalBody(clip,language,replayHelpers()),'','replay-modal replay-player-modal');
  mountReplayPlayer(clip);
}
function replayTrimDuration(){
  const trim=replayState.trim;if(!trim)return 0;
  const clip=replayClip(trim.clipId);
  return clip?replayClipDuration(clip):0;
}
function replayTrimInput(which){return $('#modal-root [data-replay-bound="'+which+'"]');}
function replayRoundTime(value,digits=3){const factor=10**digits;return Math.round((Number(value)||0)*factor)/factor;}
function showReplayTrimError(message){
  const el=$('#modal-root [data-replay-trim-error]');
  if(el){el.hidden=false;el.textContent=translate(message,language);}
  toast(message);
}
function clearReplayTrimError(){
  const el=$('#modal-root [data-replay-trim-error]');if(el){el.hidden=true;el.textContent='';}
}
function setReplayTrimBusy(busy){
  const btn=$('#modal-root [data-replay-trim-submit]');if(btn)btn.disabled=Boolean(busy);
}
function syncReplayTrimUi(){
  const trim=replayState.trim;if(!trim)return;
  const root=$('#modal-root [data-replay-trim-panel]');if(!root)return;
  const length=Math.max(0,(Number(trim.endSec)||0)-(Number(trim.startSec)||0));
  const lengthEl=root.querySelector('[data-replay-trim-length]');if(lengthEl)lengthEl.textContent=formatReplaySeconds(length,language);
  const endBtn=root.querySelector('[data-replay-cut-end]');if(endBtn)endBtn.disabled=trim.pendingStart===null||trim.pendingStart===undefined;
  const statusEl=root.querySelector('[data-replay-cut-status]');if(statusEl)statusEl.textContent=replayTrimCutStatusText(trim,language);
  const startInput=replayTrimInput('start');if(startInput&&document.activeElement!==startInput)startInput.value=String(Math.round((Number(trim.startSec)||0)*100)/100);
  const endInput=replayTrimInput('end');if(endInput&&document.activeElement!==endInput)endInput.value=String(Math.round((Number(trim.endSec)||0)*100)/100);
}
function renderReplayTrimCuts(){
  const list=$('#modal-root [data-replay-cuts-list]');if(!list||!replayState.trim)return;
  list.innerHTML=replayTrimCutsHtml(replayState.trim,language,replayHelpers());
  localize(list,language);
}
function updateReplayTrimBound(which,value,commit=false){
  const trim=replayState.trim;if(!trim)return;
  const duration=replayTrimDuration();
  const number=Number(String(value??'').replace(',','.'));
  if(!Number.isFinite(number)){
    if(commit){const input=replayTrimInput(which);if(input)input.value=String(Math.round((which==='start'?trim.startSec:trim.endSec)*100)/100);}
    return;
  }
  const clamped=Math.max(0,Math.min(duration,Math.round(number*100)/100));
  if(which==='start')trim.startSec=clamped;else trim.endSec=clamped;
  trim.pendingStart=null;
  if(commit){const input=replayTrimInput(which);if(input)input.value=String(clamped);}
  clearReplayTrimError();
  syncReplayTrimUi();
}
function pickReplayTrimTime(which){
  const trim=replayState.trim;if(!trim)return;
  const duration=replayTrimDuration();
  const current=Math.round(Math.max(0,Math.min(duration,replayCurrentTime()))*100)/100;
  if(which==='start'){
    if(current>=trim.endSec){toast('Начало должно быть меньше конца');return;}
    trim.startSec=current;
  }else{
    if(current<=trim.startSec){toast('Конец должен быть позже начала');return;}
    trim.endSec=current;
  }
  const input=replayTrimInput(which);if(input)input.value=String(current);
  clearReplayTrimError();
  syncReplayTrimUi();
}
function startReplayCut(){
  const trim=replayState.trim;if(!trim)return;
  const from=Math.min(Number(trim.startSec)||0,Number(trim.endSec)||0);
  const to=Math.max(Number(trim.startSec)||0,Number(trim.endSec)||0);
  if(!(to-from>0.1)){toast('Проверьте начало и конец обрезки');return;}
  const current=replayRoundTime(replayCurrentTime(),3);
  if(current<from-0.01||current>to-0.01){toast('Перемотайте видео внутрь выбранного диапазона');return;}
  trim.pendingStart=Math.max(from,Math.min(to,current));
  clearReplayTrimError();
  syncReplayTrimUi();
}
function endReplayCut(){
  const trim=replayState.trim;if(!trim)return;
  if(trim.pendingStart===null||trim.pendingStart===undefined){toast('Сначала нажмите «Начать вырезку с текущего»');return;}
  const from=Math.max(0,Number(trim.startSec)||0);
  const to=Math.max(from,Number(trim.endSec)||0);
  const current=Math.max(from,Math.min(to,replayRoundTime(replayCurrentTime(),3)));
  if(current<=trim.pendingStart+0.05){toast('Конец вырезки должен быть позже начала');return;}
  trim.cuts=[...(Array.isArray(trim.cuts)?trim.cuts:[]),{startSec:replayRoundTime(trim.pendingStart,3),endSec:replayRoundTime(current,3)}];
  trim.pendingStart=null;
  clearReplayTrimError();
  renderReplayTrimCuts();
  syncReplayTrimUi();
}
function removeReplayCut(index){
  const trim=replayState.trim;if(!trim||!Array.isArray(trim.cuts))return;
  trim.cuts=trim.cuts.filter((_,position)=>position!==index);
  clearReplayTrimError();
  renderReplayTrimCuts();
}
function openReplayTrim(id){
  const clip=replayClip(id);if(!clip)return;
  const duration=replayClipDuration(clip);
  if(!(duration>0)){toast('Не удалось прочитать длительность клипа');return;}
  replayState.trim={clipId:String(clip.id),startSec:0,endSec:duration,muteAudio:false,cuts:[],pendingStart:null,applying:false};
  modal('Монтаж клипа',replayTrimModalBody(clip,{...replayState.trim},language,replayHelpers()),'replay-trim','replay-modal replay-trim-modal');
  mountReplayPlayer(clip);
}
async function submitReplayTrim(){
  const trim=replayState.trim;if(!trim||trim.applying)return;
  const clip=replayClip(trim.clipId);if(!clip){showReplayTrimError('Клип не найден');return;}
  const duration=replayClipDuration(clip);
  if(!(duration>0)){showReplayTrimError('Не удалось прочитать длительность клипа');return;}
  const start=Math.max(0,Math.min(duration,Math.round((Number(trim.startSec)||0)*1000)/1000));
  const end=Math.max(0,Math.min(duration,Math.round((Number(trim.endSec)||0)*1000)/1000));
  if(!(end-start>=0.1)){showReplayTrimError('Начало должно быть меньше конца');return;}
  const audioCuts=[];
  for(const cut of Array.isArray(trim.cuts)?trim.cuts:[]){
    const from=Math.max(start,Number(cut?.startSec)||0);
    const to=Math.min(end,Number(cut?.endSec)||0);
    if(to-from>0.05)audioCuts.push({startSec:Math.round(from*1000)/1000,endSec:Math.round(to*1000)/1000});
  }
  trim.applying=true;clearReplayTrimError();setReplayTrimBusy(true);
  try{
    const res=await apiPost('/api/replay/clips/'+encodeURIComponent(String(clip.id))+'/trim',{startSec:Math.round(start*1000)/1000,endSec:Math.round(end*1000)/1000,muteAudio:trim.muteAudio===true,audioCuts});
    if(Array.isArray(res?.clips))replayState.clips=res.clips;
    else if(res?.clip)replayState.clips=[res.clip,...replayState.clips];
    if(replayState.data)replayState.data={...replayState.data,clips:replayState.clips};
    replayState.busy='';
    closeModal();
    if(view==='replay'){updateReplayStatus();updateReplayGallery();}
    toast('Копия клипа сохранена');
  }catch(e){
    trim.applying=false;
    setReplayTrimBusy(false);
    showReplayTrimError(e?.message||'Не удалось обрезать клип');
  }
}
async function pollOverlayView(){
  if(document.hidden||view!=='overlay'||!overlayState.config)return;
  const windowId=overlayState.selectedWindowId||'main';
  try{
    const snapshot=await json('/api/overlay/snapshot?window='+encodeURIComponent(windowId));
    if(view!=='overlay'||!overlayState.config||overlayState.selectedWindowId!==windowId)return;
    const cfg=snapshot?.config;if(!cfg)return;
    const active=snapshot?.move?.active===true;
    const shape=x=>JSON.stringify({...x,x:0,y:0,windows:Array.isArray(x?.windows)?x.windows.map(w=>({...w,x:0,y:0})):undefined});
    const nextMove=cfg.enabled?active:false;
    const cs=snapshot?.capture||capture.data;
    const nextCaptureShape=overlayCaptureShape(cs);
    const before=overlayState.selectedWindowId;
    const changed=nextMove!==overlayState.move||shape(cfg)!==shape(overlayState.config)||nextCaptureShape!==overlayState.captureShape;
    applyOverlayConfig(cfg);
    setBuffAlertSetting(overlayState.config);
    overlayState.move=nextMove;
    overlayState.capture=cs;
    overlayState.captureShape=nextCaptureShape;
    if(changed||before!==overlayState.selectedWindowId)renderOverlay();
  }catch{}
}
function startRoutePolling(){startAdaptivePolling(routePoll,()=>{if(!document.hidden&&view==='routes')return pollRouteLive();},()=>perfDelay(perfPrefs,'route'));}
function startOverlayViewPolling(){startAdaptivePolling(overlayViewPoll,()=>pollOverlayView(),()=>perfDelay(perfPrefs,'ui'));}
function startClickerPolling(){startAdaptivePolling(clickerPoll,()=>pollClickerRecording(),()=>600);}
function startReplayPolling(){startAdaptivePolling(replayPoll,()=>{if(!document.hidden&&view==='replay')return pollReplay();},()=>1600);}
function syncViewPolling(){
  const hidden=document.hidden;
  if(hidden)stopAdaptivePolling(capture);else startCapturePolling();
  if(!hidden&&view==='trades')startTradesPolling();else stopAdaptivePolling(tradesState);
  if(!hidden&&view==='routes')startRoutePolling();else stopAdaptivePolling(routePoll);
  if(!hidden&&view==='overlay')startOverlayViewPolling();else stopAdaptivePolling(overlayViewPoll);
  if(!hidden&&view==='macros'&&macrosAvailable())startClickerPolling();else stopAdaptivePolling(clickerPoll);
  if(!hidden&&view==='replay')startReplayPolling();else stopAdaptivePolling(replayPoll);
}
function stopLivePolling(){
  stopAdaptivePolling(capture);stopAdaptivePolling(tradesState);stopAdaptivePolling(routePoll);stopAdaptivePolling(overlayViewPoll);stopAdaptivePolling(clickerPoll);stopAdaptivePolling(replayPoll);
}
let lastResumeAt=0,lastDiscordRefreshAt=0;
function resumeLivePolling(force=false){
  if(document.hidden)return;
  const now=Date.now();
  if(!force&&now-lastResumeAt<15000)return;
  lastResumeAt=now;
  syncViewPolling();
  void pollCapture();
  void refreshStatsProfile(force);
  if(view==='trades')refreshTradesNow();
  else if(view==='routes')void pollRouteLive();
  else if(view==='overlay')void pollOverlayView();
  else if(view==='replay')void pollReplay();
  else if(view==='macros')void pollClickerRecording();
  void refreshBuffAlertSetting();
  if(force||now-lastDiscordRefreshAt>10*60*1000){lastDiscordRefreshAt=now;void refreshDiscordLink();}
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){stopReplayHotkeyCapture();stopLivePolling();return;}
  resumeLivePolling(true);
  void pollSync();
});
window.addEventListener('focus',()=>resumeLivePolling());
window.addEventListener('pageshow',()=>resumeLivePolling(true));
document.addEventListener('focusout',()=>{setTimeout(flushTradesRender,0);});
window.addEventListener('storage',e=>{
  if(e.key==='avalon-simplified-ui'){simplifiedUi=e.newValue==='1';syncPerfUi();return;}
  if(e.key===PERF_PREFS_KEY){perfPrefs=readPerfPrefs();syncPerfUi();reschedulePerfPolling();}
});
init();
setInterval(()=>{if(!document.hidden)void pollSync();},30000);
setInterval(()=>{if(!document.hidden)tickRouteTimers();},1000);
setInterval(()=>{if(!document.hidden)void refreshDiscordLink();},30*60*1000);
setInterval(()=>{if(autoUpdateCheckEnabled()&&!updateState.busy&&!updateInProgress())void checkUpdates(false);},30*60*1000);
