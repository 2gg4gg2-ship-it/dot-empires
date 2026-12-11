// Точка входа: меню, новый мир, выбор столицы и ОДИН общий экран карты мира:
// стройка в любой точке своей земли, найм и движение отрядов, экономика, боты.
// Мир 8192x8192: плитки рисуются лениво (см. streamTiles), общий вид запекается один раз.
import { generateMap, foundRoads, WORLD_W, WORLD_H, CHUNK_SPAN } from './map.js?v=440';
import { createStrategy, pickCapital, tick, setSpeed, countryAt, ownedBy, COLORS, DAY_LENGTH } from './strategy.js?v=440';
import { TECHS, BRANCHES, startResearch, techState, botResearch, tierRows, reqOf, affordable } from './tech.js?v=440';
import {
  createEconomy, canUpgrade, upgrade, demolish, dailyIncome, stepEconomy, zoneOutput, zoneUpkeep, buildCost, canPay, lacking, armyCap,
  barracksLevel, BUILDINGS, ORDER, TROOPS, TROOP_ORDER, RESOURCES, RES_NAME, RES_GEN, MAX_LV, CITY, cityCost,
  levelOf, hpOf, maxHpFor, maxHpOf, repair, repairInfo, maxManpower, incomeMult, REPAIR_STEP, quickRepair, quickRepairInfo,
} from './economy.js?v=440';
import { troopLock, supplied, armyUpkeep, incomeBreakdown, maxLevelOf, TAX_NAME, INVEST } from './economy.js?v=440';
import { createWorld, placeBuilding, hireSquad, orderMove, stepWorld, refreshHubs, botDay, detachFigure, recallSolo, scatterSquad, gatherSquad, disbandSquad, formGroup, squadCount, TYPES, count, foundCity, cityCheck, restoreSites, CITY_RING, CITY_FOE_GAP, CITY_K } from './world.js?v=440';
import { FORMS, FORM_KEYS, drawTacticsFx } from './tactics.js?v=440';
import { weatherOf, tickWeather, drawWeather, stepWeatherFx, WEATHER_NAME, WEATHER_ICON } from './weather.js?v=440';
import { calendarLabel, seasonOf } from './calendar.js?v=440';
import { drawBuildings, buildingAtScreen } from './worldview.js?v=440';
import { drawSquads, squadAtScreen, figurePositions, slotPositions, figureAt, soldierAt, cancelOrder } from './units.js?v=440';
import { drawCastles, drawCities, castleSizePx } from './city.js?v=440';
import { stepSiege, drawHolds } from './siege.js?v=440';
import { scrollNote } from './ui.js?v=440';
import { drawBuildingState } from './buildings.js?v=440';
import { botCampaign, botRetreat, botTactics, botFinance } from './ai.js?v=440';
import { drawLabels } from './labels.js?v=440';
import { paintOverlay, borderSegments, OVER_SIZE } from './overlay.js?v=440';
import { createRenderer, drawWalls, drawWallPreview, drawFortFx, drawWallReach } from './render.js?v=440';
import { attachForts, placeFort, wallPlan, buildWall, manualWall, removeFortCascade, removeWall, placeGate, GATE_COST, fortPlan, placeFortWall, openGate, FORT, WALL, FORT_LV, fortLv, wallStats, wallUpCost, upgradeWall, wallRepairInfo, repairWall } from './forts.js?v=440';
import { createCamera } from './camera.js?v=440';
import { makeSprites } from './sprites.js?v=440';
import { createWaterFx } from './waterfx.js?v=440';
import { createFpsMeter } from './fps.js?v=440';
import { hostile, dayTick as dipDay, statusOf, STATUS_NAME, createDiplomacy } from './diplomacy.js?v=440';
import { createDipView } from './dipview.js?v=440';

const $ = id => document.getElementById(id);
{ const s3 = document.createElement('style'); s3.textContent = `
#techwin{position:fixed;inset:0;z-index:12;background:rgba(6,6,8,.92);display:flex;flex-direction:column;padding:calc(10px + env(safe-area-inset-top)) 10px 10px;box-sizing:border-box;font-family:Georgia,serif;color:#d9cfb8}
#techwin .tt-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}
#techwin .tt-head b{font-size:16px;color:#e8c970;letter-spacing:.04em}
#techwin .tt-x-btn{background:#2a2a2a;border:1px solid #8c6d3f;color:#e8c970;border-radius:6px;padding:4px 10px;font-size:14px}
#techwin .tt-prog{font-size:11px;margin-bottom:6px;color:#c9b98f}
#techwin .tt-bar,#techcard .tt-bar{height:6px;border-radius:3px;background:#2a2d31;overflow:hidden;margin-top:3px}
#techwin .tt-bar i,#techcard .tt-bar i{display:block;height:100%;background:linear-gradient(#f3dc8c,#b8955a)}
#techwin .tt-tabs{display:flex;gap:6px;overflow-x:auto;margin-bottom:8px}
#techwin .tt-tabs button{flex:none;padding:6px 10px;border-radius:6px;border:1px solid #8c6d3f;background:#1c1f22;color:#c9b98f;font-size:12px;font-family:inherit}
#techwin .tt-tabs button.on{background:linear-gradient(#a8844c,#6e522b);color:#14100a}
#techwin .tt-scroll{flex:1;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;padding:6px 4px 30px}
#techwin .tt-row{display:flex;justify-content:center;align-items:flex-start;gap:14px}
#techwin .tt-link{width:2px;height:22px;margin:0 auto;background:#8c6d3f}
#techwin .tt-sep{align-self:center;font-size:12px;color:#e8c970;border-top:1px dashed #8c6d3f;padding:0 2px;min-width:28px;text-align:center}
#techwin .tt-node{display:flex;flex-direction:column;align-items:center;gap:4px;background:none;border:0;padding:0;width:96px;color:inherit;font-family:inherit}
#techwin .tt-medal{width:62px;height:62px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:3px solid #8c6d3f;background:radial-gradient(#2c2a24,#121210);box-shadow:0 0 0 2px #1b1a16,0 2px 6px rgba(0,0,0,.6)}
#techwin .tt-medal svg{width:30px;height:30px;color:#c9a34a}
#techwin .tt-plate{font-size:10px;line-height:1.1;padding:3px 5px;border-radius:4px;background:#14130f;border:1px solid #8c6d3f;text-align:center;min-height:26px;display:flex;align-items:center;justify-content:center;width:100%;box-sizing:border-box}
#techwin .st-done .tt-medal{border-color:#f3dc8c;box-shadow:0 0 12px rgba(243,220,140,.55),0 0 0 2px #1b1a16}
#techwin .st-done .tt-plate{color:#f3dc8c;border-color:#f3dc8c}
#techwin .st-cur .tt-medal{border-color:#4aa8ff;box-shadow:0 0 10px rgba(74,168,255,.6)}
#techwin .st-open .tt-medal{border-color:#b8955a}
#techwin .st-locked,#techwin .st-excl{opacity:.45;filter:grayscale(1)}
#techwin .st-locked .tt-medal,#techwin .st-excl .tt-medal{border-color:#3a3d3f}
#techcard{position:fixed;inset:0;z-index:13;background:rgba(0,0,0,.66);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;box-sizing:border-box;font-family:Georgia,serif}
#techcard .tc-wrap{perspective:900px;width:min(280px,80vw);height:300px}
#techcard .tc-flip{position:relative;width:100%;height:100%;transform-style:preserve-3d;transition:transform .45s;cursor:pointer}
#techcard .tc-flip.on{transform:rotateY(180deg)}
#techcard .tc-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:10px;border:3px solid #b8955a;background:linear-gradient(#2a2822,#15140f);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:14px;box-sizing:border-box;text-align:center;color:#d9cfb8;gap:8px}
#techcard .tc-back{transform:rotateY(180deg);justify-content:flex-start;font-size:12px;line-height:1.3}
#techcard .tc-medal{width:110px;height:110px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:4px solid #c9a34a;background:radial-gradient(#34312a,#121210);box-shadow:0 0 16px rgba(201,163,74,.45)}
#techcard .tc-medal svg{width:58px;height:58px;color:#e8c970}
#techcard .tc-name{font-size:17px;color:#f3dc8c;font-weight:700}
#techcard .tc-br{font-size:11px;color:#a39a84;letter-spacing:.06em;text-transform:uppercase}
#techcard .tc-desc{color:#e6dcc0}
#techcard .tc-line{font-size:12px;color:#c9b98f}
#techcard .tc-act{width:min(280px,80vw);display:flex;flex-direction:column;gap:6px;align-items:stretch}
#techcard .tc-go{padding:11px;border-radius:6px;border:0;font-family:inherit;font-weight:700;font-size:14px;background:linear-gradient(#a8844c,#6e522b);color:#14100a}
#techcard .tc-go:disabled{background:#3a3d3f;color:#7d7a6e}
#techcard .tc-st{text-align:center;font-size:13px;color:#c9b98f;padding:8px;border:1px solid #8c6d3f;border-radius:6px}
#techcard .tc-prog{font-size:12px;color:#c9b98f;text-align:center}
#techcard .tc-why{font-size:11px;color:#ff9b92;text-align:center}
#techwin .tt-tabs{display:grid;grid-template-columns:1fr 1fr;gap:6px;overflow:visible}
#techwin .tt-tabs button{white-space:normal;text-align:center;font-size:12px;line-height:1.2;padding:7px 6px}
#techwin .tt-node{width:112px}
#techwin .tt-plate{max-width:108px;white-space:normal;word-break:break-word;font-size:10px;line-height:1.15;text-align:center;padding:3px 4px;overflow:visible}
#techwin .tt-sep{display:inline-flex;align-items:center;gap:4px;white-space:nowrap;align-self:center;font-size:12px;color:#e8c970;border-top:none;padding:0;min-width:0}
#techwin .tt-sep::before,#techwin .tt-sep::after{content:'';display:block;width:14px;border-top:1px dashed #8c6d3f}
#tools .tc.tech-open{width:100%;min-width:100%;height:auto;min-height:58px;white-space:normal}
`; document.head.appendChild(s3); }
// двойной тап по бойцу: выделить только его (отдельный отряд из одного бойца)
let lastTapAt = null;
function soloTap(sx, sy) {                                                      // двойной тап: отряд переходит в режим «По одному»
  const f = figureAt(W, cam, sx, sy, 0);
  if (!f || f.s.type === 'battering_ram') return false;
  if (!f.s.scattered) { const k = scatterSquad(W, f.s, slotPositions(f.s)); if (k) toast(`${TYPES[f.s.type].name}: отряд рассыпан`); }
  f.s.selSoldiers = [f.s.soldiers ? Math.min(f.i, f.s.soldiers.length - 1) : 0];
  sel = new Set([f.s.id]); selB = null; renderCard(); renderTools();
  return true;
}
{ const s2 = document.createElement('style'); s2.textContent = `
#bcard{box-sizing:border-box;max-width:calc(100vw - 16px);overflow:hidden}
#bcard .act{flex-wrap:nowrap;gap:6px;align-items:center}
#bcard .act .chips{flex:1 1 auto;min-width:0;font-size:11px;line-height:1.15;white-space:normal;color:#e6dcc0}
#bcard .btns{display:flex;flex-wrap:nowrap;gap:6px;flex:none}
#bcard .btns button{padding:7px 9px;font-size:11px;line-height:1.15;white-space:normal;max-width:none}
#bcard .why{white-space:normal;font-size:10px;line-height:1.15;word-break:break-word}
#tools .rs{white-space:normal;overflow:visible;text-overflow:clip;max-width:none;font-size:10px;line-height:1.15}
#tools .tech-head{flex:0 0 calc(100vw - 24px);max-width:none;min-width:0;flex-direction:row;align-items:center;gap:8px;padding:5px 8px}
#tools .tech-head .tech-title{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:0 1 auto;max-width:45%}
#tools .tech-head .tech-left{font-size:10px;white-space:nowrap;flex:0 0 auto}
#tools .tech-head .tech-bar{flex:1 1 auto;min-width:60px}
#tools .tech-blk{width:100vw;max-width:100vw;flex:none}
#tools .tech-blk .row{display:flex;flex-wrap:nowrap;gap:8px;overflow-x:auto;width:calc(100vw - 16px)}
#tools .tech-blk .row .tc{min-width:145px;flex-shrink:0;width:auto}
#tools .tc.ct{min-width:118px;width:auto;height:auto;min-height:74px;white-space:normal;word-break:break-word;font-size:11px;line-height:1.15}
#bcard .cline{font-size:11px;line-height:1.2;color:#e6dcc0;white-space:normal;word-break:break-word;width:100%}
#bcard .cline.no{color:#ff9b92}
#bcard .act{flex-direction:column;align-items:stretch}
#bcard .btns{width:100%;display:flex;gap:6px;flex-wrap:nowrap}
#bcard .btns button{min-width:0;overflow:hidden;text-overflow:ellipsis;padding:7px 6px}
#bcard .btns .go{flex:1.4}
#bcard .btns .rp{flex:1}
#bcard .btns .rm{flex:0.9}
`; document.head.appendChild(s2); }
const canvas = $('game');
const fx = $('fx');
const fxc = fx.getContext('2d');
const RENDER_PIXEL = 1;                                              // 1 = нативный HD (чёткие линии и надписи); 2–3 = крупная пиксельная сетка как на фото
const dpr = Math.min(window.devicePixelRatio || 1, 3) / RENDER_PIXEL;           // 100% разрешения экрана
const cam = createCamera(WORLD_W, WORLD_H);
cam.setInsets(118, 90);     // под верхней панелью ресурсов и нижней панелью: весь мир помещается между ними
const sprites = makeSprites();
let dipView = null;   // создаётся ниже, когда готовы toast и ctx
const STEP = 0.1;   // шаг мира в секундах игровой даты

// крупные карточки панели «Стройка» и красное уведомление об ошибке
{
  const s = document.createElement('style');
  s.textContent = `#dock{max-height:200px}
#tools .tc{width:122px;height:96px;gap:4px}
#tools .tc svg{width:38px;height:38px}
#tools .tc>span:not(.price){font-size:14px}
#tools .price{font-size:14px;padding:3px 9px;border-radius:8px}
#tools .price svg{width:15px;height:15px}
#tools .pc{gap:3px;margin:0 3px}
#bar button{height:48px}
#toast.bad{background:rgba(196,36,36,.96);color:#fff;font-weight:700}`;
  document.head.appendChild(s);
}

// пикселей плитки на единицу мира: 2 (текстура 1024) или 1 (512) на слабых телефонах; степень двойки обязательна для мипов
const CHUNK_RES = (navigator.deviceMemory || 8) <= 4 ? 1 : 2;
let renderer = null;
try { renderer = createRenderer(canvas, WORLD_W, WORLD_H, CHUNK_SPAN * CHUNK_RES, CHUNK_RES >= 2 ? 2048 : 1024); } catch (err) { $('btnNew').disabled = true; }

let map = null, st = null, W = null;
let econs = [];            // экономика каждой страны: индекс = номер страны, 0 — игрок
let botRand = Math.random;
let overlay = null, overlayKey = '';
let waterFx = null;
const fpsMeter = createFpsMeter();          // счётчик FPS: кнопка в меню или клавиша F
let screen = 'menu';       // menu | newgame | pick | play
let tab = null;            // null | build | army — нижняя панель поверх карты
let placeKind = null;      // выбранное для постройки здание
let selB = null;           // здание (или { kind: 'castle' }) с открытым окошком
let hubId = 0;             // казарма, где нанимаем
let sel = new Set();       // выбранные отряды
let boxMode = false, box = null;
let flash = null;
let selected = null;
let acc = 0, last = performance.now(), lastBake = 0, savedSpeed = 1;
const SAVE_KEY = 'dotEmpires.save.v2';
let fortB = null, fortInfo = null;   // предпросмотр второй крепости: точка, расчёт стены и цены
let wallTap = null;
let gateMode = false;                // режим «Ворота»: тап по своей стене врезает проём
let wallMode = false, wallA = null;     // режим «Стена»: первая башня и выбор второй
let selW = null;                     // выбранная стена: для кнопки «Ворота посередине»
let foundMode = false;     // кнопка «Основать город»: на карте зелёное кольцо допустимой зоны
let techViewKey = '';                    // ключ состояния древа «Наука»: при смене — перерисовка вкладки

// ---------- экраны ----------
function showScreen(name) {
  screen = name;
  const set = (id, on) => $(id).classList.toggle('show', on);
  set('menu', name === 'menu');
  set('newgame', name === 'newgame');
  set('pick', name === 'pick');
  set('hud', name === 'pick' || name === 'play');
  set('speed', name === 'play');
  set('dock', name === 'play');
  set('bar', name === 'play');
  set('tools', name === 'play' && !!tab);
  document.body.classList.toggle('in-game', name === 'pick' || name === 'play');
  $('btnContinue').disabled = !st && !hasSave();
  if (name !== 'play') $('stats').classList.remove('show');
  syncDock();
}

let toastTimer = 0;
function toast(text, bad = false) {
  const el = $('toast');
  el.textContent = text;
  el.classList.toggle('bad', bad);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), bad ? 2800 : 2200);
}
const randomSeed = () => 1 + Math.floor(Math.random() * 999998);

function syncDock() {
  const dk = $('dock');
  document.documentElement.style.setProperty('--dock', ((dk && dk.offsetHeight) || 64) + 'px');
}
function resize() {
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  const pix = 'pixelated';                                              // резкие края без сглаживания: линии, шрифты и бойцы не мылятся
  canvas.style.imageRendering = pix; fx.style.imageRendering = pix;
  fx.width = canvas.width;
  fx.height = canvas.height;
  fxc.imageSmoothingEnabled = false;                             // сброс контекста при смене размера: без сглаживания
  cam.setView(innerWidth, innerHeight);
  syncDock();
}
window.addEventListener('resize', resize);
resize();

// ---------- меню и новый мир ----------
$('btnFps').onclick = () => fpsMeter.toggle();
addEventListener('keydown', e => { if ((e.key === 'f' || e.key === 'F') && !e.target.matches('input, textarea')) fpsMeter.toggle(); });
$('btnNew').onclick = () => { $('seed').value = randomSeed(); showScreen('newgame'); };
$('btnContinue').onclick = () => {
  if (st) { showScreen(st.phase === 'pick' ? 'pick' : 'play'); return; }
  const data = readSave();
  if (!data) return;
  const btn = $('btnContinue'); btn.disabled = true; btn.textContent = 'Загрузка…';
  setTimeout(() => {
    try { loadGame(data); } catch (err) { toast('Не удалось загрузить: ' + err.message, true); }
    btn.disabled = false; btn.textContent = 'Продолжить сохранённую игру';
  }, 40);
};
$('btnBack').onclick = () => showScreen(st ? (st.phase === 'pick' ? 'pick' : 'play') : 'menu');
$('btnRoll').onclick = () => { $('seed').value = randomSeed(); };
$('btnCreate').onclick = () => {
  const btn = $('btnCreate');
  btn.disabled = true;
  btn.textContent = 'Создаём мир…';
  setTimeout(() => {
    const seed = Math.max(1, Math.min(999999, Math.floor(Number($('seed').value)) || randomSeed()));
    try { createWorldMap(seed); } catch (err) { toast('Не удалось создать мир: ' + err.message, true); }
    btn.disabled = false;
    btn.textContent = 'Создать мир';
  }, 40);
};

// общий вид мира: рисуется на временном холсте, запекается видеокартой, холст освобождается
function bakeOverview() {
  const cv = map.paintOverview();
  renderer.bakeOverview(cv);
  cv.width = 0;
  map.ovDirty = false;
}

// запечь одну плитку: холст живёт только пока идёт запекание
function bakeTile(t) {
  const cv = map.paintTile(t);
  renderer.setTrees(t, map.treesFor(t));
  renderer.bake(t, cv, map.treesIn(t.x - 10, t.y - 10, t.x + t.size + 10, t.y + t.size + 10));
  cv.width = 0;
  t.dirty = false;
}

// подгрузка плиток: за кадр одна, сначала ближайшая к центру камеры; затем перезапекание изменённых
function streamTiles(now) {
  let miss = null, bd = Infinity;
  for (const t of renderer.wanted(cam)) {
    if (renderer.has(t)) continue;
    const d = Math.hypot(t.x + t.size / 2 - cam.x, t.y + t.size / 2 - cam.y);
    if (d < bd) { bd = d; miss = t; }
  }
  if (miss) { bakeTile(miss); return; }
  if (now - lastBake < 120) return;
  const c = map.chunks.find(q => q.dirty && renderer.has(q));
  if (c) { bakeTile(c); lastBake = now; } else if (map.ovDirty) { bakeOverview(); lastBake = now; }
}

function createWorldMap(seed) {
  if (!renderer) throw new Error('WebGL недоступен');
  map = generateMap(seed, CHUNK_RES);
  waterFx = createWaterFx(map);
  renderer.reset();
  renderer.setGrid(map.chunks, map.side, map.span);
  renderer.uploadMask(map.mask);
  renderer.uploadSea(map.sea.bytes, map.sea.n);
  renderer.uploadAtlas(map.atlas);
  bakeOverview();
  st = createStrategy(seed, map.provinces, map.canSettle);
  econs = [];
  W = null;
  overlay = document.createElement('canvas'); overlay.width = overlay.height = OVER_SIZE;
  overlayKey = '';
  renderer.uploadFill(overlay);
  selected = null; tab = null; placeKind = null; selB = null; sel = new Set(); boxMode = false; foundMode = false; fortB = fortInfo = null; selW = null; wallMode = false; wallA = null; gateMode = false;
  if (dipView) dipView.close();
  cam.fit();
  $('btnCapital').disabled = true;
  $('pickHint').textContent = 'Выбери на карте зелёную равнину для столицы. Время стоит.';
  renderTools(); renderCard();
  showScreen('pick');
}

// ---------- выбор столицы ----------
$('btnCapital').onclick = () => {
  if (!selected || !pickCapital(st, selected)) return;
  foundRoads(map, st.countries.map(c => [c.x, c.y]));
  econs = st.countries.map((c, i) => createEconomy(i, c.name));
  W = createWorld();
  W.caps = st.countries.map(c => ({ x: c.x, y: c.y }));
  W.hostile = (a, b) => hostile(st.dip, a, b);          // воюют только страны в статусе «война»
  W.onLost = o => { st.dip.lost[o]++; };                // счёт потерь для оценки победы
  attachForts(W, econs, map);
  botRand = makeRand(st.seed * 7919 + 13);
  renderBar(); renderTools();
  showScreen('play');
  cam.focus(st.countries[0].x, st.countries[0].y, 2.5);
  toast('Столица основана. Открой «Стройка» внизу.');
};

// ---------- время ----------
function makeRand(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// пауза сохраняет игру; ▶▶▶ — скорость 3 (игровой день за 1 секунду)
document.querySelectorAll('#speed button').forEach(b => { b.onclick = () => { setSpeed(st, Number(b.dataset.speed)); if (b.dataset.speed === '0') saveGame(); }; });

// доход идёт непрерывно в кадре (stepEconomy); раз в день только решения ботов
function onNewDay(day) {
  if (!econs.length) return;
  const wch = tickWeather(W, 1, seasonOf(day));                                  // погода: смена каждые 8–14 дней
  if (wch) toast(`Погода: ${WEATHER_NAME[wch]}`, wch !== 'clear');
  for (let i = 1; i < econs.length; i++) { if (!econs[i].out) botResearch(econs[i], botRand); botDay(map, st, econs, W, i, botRand, day); if (!econs[i].out) botCampaign(map, st, econs, W, i, botRand, day, st.dip); botFinance(econs, i); }
  if (st.dip) dipDay(st.dip, dctx(), day);
  if (day % 30 === 0) saveGame();                                                // автосохранение каждые 30 игровых дней
}
const dctx = () => ({ st, econs, W, map });

// ---------- иконки (inline SVG) ----------
const ICONS = {
  farm: '<path d="M12 3v18M12 8c-3-1-4-3-4-5 3 0 4 2 4 5zm0 0c3-1 4-3 4-5-3 0-4 2-4 5zm0 6c-3-1-4-3-4-5 3 0 4 2 4 5zm0 0c3-1 4-3 4-5-3 0-4 2-4 5z" fill="currentColor" stroke="currentColor" stroke-width="1.2"/>',
  barracks: '<path d="M3 20V10l9-6 9 6v10zM9 20v-6h6v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  tech: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7.5 15h9" stroke="currentColor" stroke-width="1.5"/>',
  infantry: '<path d="M4 20L19 5M17 4l3 0 0 3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M4 20l3-3" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  sniper: '<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>',
  cavalry: '<path d="M8 21c0-5 2-8 0-11l3-6 1 3c3 0 7 3 7 8l-3 1c0-2-1-3-3-3l-1 8z" fill="currentColor"/>',
  artillery: '<circle cx="12" cy="7" r="4" fill="currentColor"/><circle cx="7" cy="16" r="4" fill="currentColor"/><circle cx="17" cy="16" r="4" fill="currentColor"/>',
  shieldbearer: '<path d="M12 3l7 3v6c0 5-4 8-7 9-3-1-7-4-7-9V6z" fill="currentColor"/>',
  archer: '<path d="M7 3c8 3 8 15 0 18M7 3v18M7 12h12M16 9l3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  crossbowman: '<path d="M3 12h17M8 6c4 2 4 10 0 12M20 12l-3-2.5M20 12l-3 2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  spearman: '<path d="M4 21L17 8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M15 3l6 3-3 6-3-9z" fill="currentColor"/>',
  scout: '<path d="M5 19l8-8M19 19l-8-8M13 11l1.5-5.5M11 11L9.5 5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  battering_ram: '<rect x="3" y="10" width="14" height="5" rx="2" fill="currentColor"/><path d="M17 9l4.5 3.5-4.5 3.5z" fill="currentColor"/><circle cx="8" cy="18.5" r="2.4" fill="currentColor"/><circle cx="14" cy="18.5" r="2.4" fill="currentColor"/>',
  tank: '<rect x="2.5" y="13" width="19" height="6" rx="3" fill="currentColor"/><rect x="6" y="8.5" width="9" height="5" rx="1.5" fill="currentColor"/><path d="M14 11h8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  dip: '<path d="M3 12l4-4 4 2 4-2 6 4M3 12l5 6 3-2M21 12l-5 6-3-2M8 18l2 2M16 18l-2 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  line: '<path d="M3 9h18M3 15h18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="6" cy="5" r="1.6" fill="currentColor"/><circle cx="12" cy="5" r="1.6" fill="currentColor"/><circle cx="18" cy="5" r="1.6" fill="currentColor"/>',
  wedge: '<path d="M12 3l8 17-8-4-8 4z" fill="currentColor"/>',
  square: '<rect x="4" y="4" width="16" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M4 12h16M12 4v16" stroke="currentColor" stroke-width="1.6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  build: '<path d="M14 4l6 6-3 3-6-6zM12 9L4 17l3 3 8-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  army: '<path d="M4 20L18 6M20 20L6 6M17 4h3v3M4 4h3v3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  city: '<path d="M3 20V10h5v10M8 20V5h5v15M13 20v-8h8v8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  wood: '<rect x="3" y="5" width="18" height="4" rx="2" fill="currentColor"/><rect x="3" y="11" width="18" height="4" rx="2" fill="currentColor"/><rect x="3" y="17" width="18" height="4" rx="2" fill="currentColor"/>',
  coin: '<circle cx="12" cy="12" r="8.5" fill="currentColor"/><circle cx="12" cy="12" r="5" fill="none" stroke="#3a2a08" stroke-width="1.4" opacity=".6"/>',
  iron: '<path d="M2.5 18l3.5-8h12l3.5 8z" fill="currentColor"/><path d="M6 10l2-4h8l2 4" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  sawmill: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 4v16M4 12h16" stroke="currentColor" stroke-width="1.8"/>',
  forge: '<path d="M3 9h14c2 0 3 1 3 3H3z" fill="currentColor"/><rect x="8" y="12.5" width="5" height="4" fill="currentColor"/><rect x="5" y="17" width="11" height="3" rx="1" fill="currentColor"/>',
  market: '<path d="M3 10l2-5h14l2 5z" fill="currentColor"/><path d="M5 10v9h14v-9" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  fort: '<path d="M3 20V8h3v3h3V8h2v0h2v0h2v3h3V8h3v12zM10 20v-5a2 2 0 014 0v5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  wall: '<path d="M2 8h20v12H2zM2 14h20M8 8v6M16 8v6M12 14v6M5 4h3v4H5zM16 4h3v4h-3z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 018 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/>',
  select: '<path d="M4 4h5M4 4v5M20 4h-5M20 4v5M4 20h5M4 20v-5M20 20h-5M20 20v-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  all: '<circle cx="8" cy="9" r="3" fill="currentColor"/><circle cx="16" cy="9" r="3" fill="currentColor"/><circle cx="12" cy="16" r="3" fill="currentColor"/>',
  shield: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" fill="currentColor"/>',
  sword: '<path d="M5 19L18 6M15 4h5v5M4 20l3-3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
};
const svg = (name, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" ${extra}>${ICONS[name]}</svg>`;
const RES_ICON = { food: 'farm', wood: 'wood', gold: 'coin', iron: 'iron', manpower: 'all' };
const KIND_ICON = { castle: 'city', city: 'city', farm: 'farm', sawmill: 'sawmill', forge: 'forge', market: 'market', barracks: 'barracks', fort: 'fort' };
const num = v => { const r = Math.round(v * 10) / 10; return Number.isInteger(r) ? String(r) : r.toFixed(1); };
const fmt = n => (n > 0.05 ? '+' : n < -0.05 ? '−' : '+') + num(Math.abs(n));
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
const chips = (cost, econ) => Object.entries(cost).map(([r, v]) => `<span class="pc">${svg(RES_ICON[r])}${v}</span>`).join('');
const me = () => econs[0];
const posOf = b => (b.kind === 'castle' && W ? W.caps[b.owner] : undefined);   // точка столицы: проверка построек на её земле

// ---------- нижняя панель: СТРОЙКА / АРМИЯ / МЕНЮ ----------
const TABS = [['build', 'Стройка'], ['army', 'Армия'], ['dip', 'Дипломатия'], ['tech', 'Наука'], ['city', 'Город'], ['menu', 'Меню']];
function renderBar() {
  $('bar').innerHTML = TABS.map(([k, n]) => `<button data-tab="${k}" class="${tab === k || (k === 'city' && foundMode) ? 'on' : ''}">${svg(k)}<span>${n}</span></button>`).join('');
  $('bar').querySelectorAll('button').forEach(b => { b.onclick = () => onTab(b.dataset.tab); });
}
function onTab(k) {
  if (k === 'menu') { openStats(); return; }
  if (k === 'city') {
    foundMode = false; tab = tab === 'city' ? null : 'city'; placeKind = null; fortB = fortInfo = null; selW = null; boxMode = false; selB = null; wallMode = false; wallA = null; gateMode = false;
    renderBar(); renderTools(); renderCard();
    $('tools').classList.toggle('show', screen === 'play' && !!tab);
    syncDock();
    return;
  }
  foundMode = false; fortB = fortInfo = null; selW = null;
  if (k === 'dip') { dipView.open(0); return; }
  tab = tab === k ? null : k;
  if (tab === 'tech') openTechWin(); else closeTechWin();
  placeKind = null; boxMode = false;
  renderBar(); renderTools(); renderCard();
  $('tools').classList.toggle('show', screen === 'play' && !!tab);
  syncDock();
}

// ---------- вкладка «Город»: основание, налоги, инвестиции, сводка доходов и расходов ----------
const TAX_DESC = { low: '−25% налогов · рост +35%', mid: 'стандартный баланс', high: '+35% налогов · рост −30%' };
const RES_SHORT = { food: 'еда', wood: 'дерево', gold: 'золото', iron: 'железо', manpower: 'люди' };
let ledgerKey = '';
function ledgerHtml(econ) {
  const B = incomeBreakdown(econ);
  const cell = v => Math.abs(v) < 0.05
    ? '<td style="padding:2px 6px;text-align:right;opacity:.5">·</td>'
    : `<td style="padding:2px 6px;text-align:right;color:${v > 0 ? '#9fe39f' : '#ff9b92'}">${v > 0 ? '+' : '−'}${num(Math.abs(v))}</td>`;
  const row = (name, o, bold = false) => `<tr${bold ? ' style="font-weight:800;border-top:1px solid rgba(255,255,255,.25)"' : ''}><td style="padding:2px 4px;text-align:left;white-space:normal;word-break:break-word">${name}</td>${RESOURCES.map(r => cell(o[r] || 0)).join('')}</tr>`;
  const neg = o => Object.fromEntries(RESOURCES.map(r => [r, -(o[r] || 0)]));
  const gold = v => ({ food: 0, wood: 0, gold: v, iron: 0, manpower: 0 });
  return `<table style="width:100%;border-collapse:collapse;font-size:11px;table-layout:fixed"><thead><tr><th style="text-align:left;font-weight:600;opacity:.8;padding:2px 4px">Статья</th>${RESOURCES.map(r => `<th style="padding:2px 6px;text-align:right;font-weight:600;opacity:.8">${RES_SHORT[r]}</th>`).join('')}</tr></thead><tbody>` +
    row('Налоги', B.tax) + row('Производство', B.prod) + row('Торговля и дань', gold(B.trade)) +
    row('Содержание построек', neg(B.upkeep)) + row('Содержание армии', neg(B.army)) + row('Инвестиции', gold(-B.invest)) +
    row('Итого в день', B.net, true) + '</tbody></table>';
}
function renderCityTools(tools, block) {
  const e = me();
  const found = el('button', 'tc ct' + (foundMode ? ' sel' : ''), `${svg('city')}<span>Основать новый город</span><span class="price">${chips(cityCost())}</span>`);
  found.onclick = () => {
    foundMode = !foundMode; placeKind = null; selB = null; renderTools(); renderCard();
    toast(foundMode ? `Основать город: ${cityCost().gold} золота, ${cityCost().wood} дерева, ${cityCost().food} еды. Тапни по зелёному кольцу` : 'Основание города выключено');
  };
  tools.appendChild(block('Город', [found]));
  const taxes = Object.keys(TAX_NAME).map(k => {
    const b = el('button', 'tc ct' + (e.tax === k ? ' sel' : ''), `<span>${TAX_NAME[k]}</span><span class="price">${TAX_DESC[k]}</span>`);
    b.onclick = () => { e.tax = k; toast(`Налоги: ${TAX_NAME[k].toLowerCase()}`); resKey = ''; renderTools(); saveGame(); };
    return b;
  });
  tools.appendChild(block('Налоги', taxes));
  const inv = Object.keys(INVEST).map(k => {
    const b = el('button', 'tc' + ((e.invest || 'none') === k ? ' sel' : ''), `<span>${INVEST[k].name}</span><span class="price">${INVEST[k].cost ? '−' + INVEST[k].cost + ' зол/д' : 'бесплатно'}</span>`);
    b.onclick = () => { e.invest = k; toast(`Инвестиции: ${INVEST[k].name.toLowerCase()}`); resKey = ''; renderTools(); saveGame(); };
    return b;
  });
  tools.appendChild(block('Инвестиции: рост населения и золото', inv));
  const lb = el('div', 'blk');
  lb.appendChild(el('div', 'cap', 'Доходы и расходы · в день'));
  const box = el('div', 'ledger');
  const h = ledgerHtml(e);
  box.innerHTML = h; ledgerKey = h;
  lb.appendChild(box);
  tools.appendChild(lb);
}

let towerBtns = [];
function el(tag, cls, html = '') { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; }
function setFormation(list, k) {
  const live = list.filter(s => s.owner === 0 && s.hp > 0 && s.type !== 'battering_ram');
  if (live.length >= 2) {
    const n = formGroup(W, live, k, figurePositions);
    toast(`Строй: ${FORMS[k].name} · отрядов ${live.length}, бойцов ${n}`);
    renderTools(); return;
  }
  for (const s of list) { if (s.scattered || s.soldiers) gatherSquad(map, W, s, slotPositions(s)); s.formation = k; s.formChange = 2; }
  toast(`Строй: ${FORMS[k].name} · отрядов ${list.length}`);
}
// ---------- вкладка «Наука»: древо технологий, исследование в игровых днях за казну ----------
function renderTechTools(tools, block) {
  const b = el('div', 'blk');
  b.appendChild(el('div', 'cap', 'Древо фокусов'));
  const row = el('div', 'row');
  const cur = me().tech && me().tech.cur;
  const btn = el('button', 'tc sel tech-open', `${svg('tech')}<span>Открыть Древо Фокусов</span><span class="price">${cur ? 'Изучается: ' + Math.ceil(cur.left) + ' д.' : 'Исследований нет'}</span>`);
  btn.onclick = () => openTechWin();
  row.appendChild(btn); b.appendChild(row); tools.appendChild(b);
}
// ---------- древо фокусов в стиле HoI4: ярусы, медальоны, связи, карточка с переворотом ----------
let techWinOn = false, techWinBr = 'economy', techWinT = 0, techCardId = null, techCardKey = '';
const TECH_ICON = { economy: 'coin', military: 'sword', siege: 'city', diplomacy: 'market' };
const TECH_RES = { food: 'еды', wood: 'дерева', gold: 'золота', iron: 'железа', manpower: 'людей' };
const TECH_RES_SHORT = { food: 'ед', wood: 'дер', gold: 'зол', iron: 'жел', manpower: 'люд' };
const techCostTxt = o => Object.entries(o).map(([r, v]) => `${v} ${TECH_RES_SHORT[r] || r}`).join(' · ');
const techBrName = id => (BRANCHES.find(b => b.id === id) || { name: '' }).name;
function openTechWin() { techWinOn = true; techWinT = 0; renderTechWin(); }
function closeTechWin() {
  techWinOn = false; techCardId = null;
  const w = document.getElementById('techwin'), c = document.getElementById('techcard');
  if (w) w.remove();
  if (c) c.remove();
  if (tab === 'tech') { tab = null; renderBar(); renderTools(); }
}
function renderTechWin(keepScroll = false) {
  if (!techWinOn || !econs.length) return;
  let w = document.getElementById('techwin');
  if (!w) {
    w = document.createElement('div'); w.id = 'techwin';
    w.addEventListener('click', ev => {
      const t = ev.target.closest('[data-act]'); if (!t) return;
      const a = t.dataset.act;
      if (a === 'close') closeTechWin();
      else if (a === 'br') { techWinBr = t.dataset.id; renderTechWin(); }
      else if (a === 'node') openTechCard(t.dataset.id);
    });
    document.body.appendChild(w);
  }
  const e = me(), cur = e.tech && e.tech.cur;
  const tabs = BRANCHES.map(b => `<button data-act="br" data-id="${b.id}" class="${b.id === techWinBr ? 'on' : ''}">${b.name}</button>`).join('');
  const tree = tierRows(techWinBr).map(r => {
    let html = '';
    r.forEach((id, j) => {
      const t = TECHS[id], s = techState(e, id);
      if (j > 0 && t.excl === r[j - 1]) html += '<span class="tt-sep">◀|▶</span>';
      html += `<button class="tt-node st-${s}" data-act="node" data-id="${id}"><span class="tt-medal">${svg(TECH_ICON[techWinBr] || 'shield')}</span><span class="tt-plate">${t.name}</span></button>`;
    });
    return `<div class="tt-row">${html}</div>`;
  }).join('<div class="tt-link"></div>');
  const prog = cur
    ? `<div class="tt-prog"><span>Изучается: ${TECHS[cur.id].name} · ${Math.ceil(cur.left)} д. / ${cur.total} д.</span><div class="tt-bar"><i style="width:${((1 - cur.left / cur.total) * 100).toFixed(1)}%"></i></div></div>`
    : '<div class="tt-prog"><span>Исследований нет · тап по узлу откроет карточку</span></div>';
  const sc0 = w.querySelector('.tt-scroll'), top0 = keepScroll && sc0 ? sc0.scrollTop : 0;
  w.innerHTML = `<div class="tt-head"><b>Древо фокусов</b><button data-act="close" class="tt-x-btn">✕</button></div>${prog}<div class="tt-tabs">${tabs}</div><div class="tt-scroll">${tree}</div>`;
  const sc1 = w.querySelector('.tt-scroll'); if (sc1) sc1.scrollTop = top0;
  techWinKey = techKey();
}
let techWinKey = '';
const techKey = () => { const e = me(), cur = e.tech && e.tech.cur; return (cur ? cur.id : '-') + ':' + e.tech.done.length + ':' + techWinBr; };
// древо не перерисовывается каждый кадр: полная сборка только при смене состояния; прогресс обновляется на месте
function updateTechWin() {
  const w = document.getElementById('techwin');
  if (!w) return;
  const cur = me().tech && me().tech.cur;
  if (techKey() !== techWinKey) renderTechWin(true);
  else if (cur) {
    const sp = w.querySelector('.tt-prog span'), bi = w.querySelector('.tt-prog .tt-bar i');
    if (sp) sp.textContent = `Изучается: ${TECHS[cur.id].name} · ${Math.ceil(cur.left)} д. / ${cur.total} д.`;
    if (bi) bi.style.width = `${((1 - cur.left / cur.total) * 100).toFixed(1)}%`;
  }
  renderTechCard();
}
function openTechCard(id) {
  techCardId = id; techCardKey = ''; renderTechCard(true);
  setTimeout(() => { const f = document.querySelector('#techcard .tc-flip'); if (f) f.classList.add('on'); }, 260);
}
function renderTechCard(force) {
  if (!techCardId) return;
  const e = me(), id = techCardId, t = TECHS[id], s = techState(e, id), cur = e.tech && e.tech.cur;
  const isCur = !!cur && cur.id === id;
  const key = [id, s, isCur ? Math.ceil(cur.left) : '', affordable(e, id)].join('|');
  let c = document.getElementById('techcard');
  if (c && !force && key === techCardKey) return;
  techCardKey = key;
  if (!c) {
    c = document.createElement('div'); c.id = 'techcard';
    c.innerHTML = '<div class="tc-wrap"><div class="tc-flip"><div class="tc-face tc-front"></div><div class="tc-face tc-back"></div></div></div><div class="tc-act"></div>';
    c.addEventListener('click', ev => {
      if (ev.target === c) { techCardId = null; c.remove(); return; }
      const fl = ev.target.closest('.tc-flip');
      if (fl) { fl.classList.toggle('on'); return; }
      if (ev.target.closest('[data-act="go"]')) {
        const r = startResearch(me(), techCardId);
        if (!r.ok) { toast(`${TECHS[techCardId].name}: ${r.reason}`, true); return; }
        toast(`${TECHS[techCardId].name}: ${TECHS[techCardId].days} д.`);
        resKey = ''; techCardKey = ''; renderTools(); saveGame(); renderTechWin(true); renderTechCard(true);
      }
    });
    document.body.appendChild(c);
  }
  const front = c.querySelector('.tc-front'), back = c.querySelector('.tc-back'), act = c.querySelector('.tc-act');
  front.innerHTML = `<div class="tc-medal">${svg(TECH_ICON[t.branch] || 'shield')}</div><div class="tc-name">${t.name}</div><div class="tc-br">${techBrName(t.branch)}</div>`;
  const reqs = reqOf(id).map(p => TECHS[p].name).join(', ');
  back.innerHTML = `<div class="tc-desc">${t.desc}</div><div class="tc-line">Стоимость: ${techCostTxt(t.cost)}</div><div class="tc-line">Срок: ${t.days} игровых дней</div>` +
    (reqs ? `<div class="tc-line">Требуется: ${reqs}</div>` : '') + (t.excl ? `<div class="tc-line">Альтернатива: ${TECHS[t.excl].name}</div>` : '');
  const lack = Object.keys(t.cost).find(r => e.res[r] < t.cost[r]);
  if (s === 'done') act.innerHTML = '<div class="tc-st">Изучено</div>';
  else if (isCur) act.innerHTML = `<div class="tc-prog"><span>Изучается: ${Math.ceil(cur.left)} д. / ${t.days} д.</span><div class="tt-bar"><i style="width:${((1 - cur.left / cur.total) * 100).toFixed(1)}%"></i></div></div>`;
  else if (s === 'excl') act.innerHTML = '<div class="tc-st">Альтернатива уже выбрана</div>';
  else if (s === 'locked') act.innerHTML = `<div class="tc-st">Сначала: ${reqs}</div>`;
  else {
    const busy = !!cur;
    act.innerHTML = `<button class="tc-go" data-act="go" ${affordable(e, id) && !busy ? '' : 'disabled'}>Исследовать</button>` +
      (busy ? `<div class="tc-why">Сейчас изучается: ${TECHS[cur.id].name}</div>` : lack ? `<div class="tc-why">Не хватает: ${TECH_RES[lack]}</div>` : '');
  }
}
// каждый кадр: сообщение о завершении, живой прогресс; перерисовка панели только при смене состояния древа
function techFrame() {
  if (techWinOn && performance.now() - techWinT > 200) { techWinT = performance.now(); updateTechWin(); }
  const T = me() && me().tech;
  if (!T) return;
  if (T.fresh) { toast(`Изучено: ${TECHS[T.fresh].name}`); T.fresh = null; }
  const key = T.done.join() + '|' + (T.cur ? T.cur.id : '');
  if (key !== techViewKey) { techViewKey = key; if (tab === 'tech') renderTools(); }
  if (tab === 'tech' && T.cur) {
    const bar = document.querySelector('#tools .tech-bar i'), left = document.querySelector('#tools .tech-left');
    if (bar) bar.style.width = ((1 - T.cur.left / T.cur.total) * 100).toFixed(1) + '%';
    if (left) left.textContent = `ещё ${Math.ceil(T.cur.left)} д. из ${T.cur.total}`;
  }
}
function renderTools() {
  const tools = $('tools');
  tools.innerHTML = '';
  towerBtns = [];
  if (!tab || !econs.length) { tools.classList.remove('show'); syncDock(); return; }
  const block = (title, cards) => {
    const b = el('div', 'blk');
    b.appendChild(el('div', 'cap', title));
    const row = el('div', 'row');
    cards.forEach(c => row.appendChild(c));
    b.appendChild(row);
    return b;
  };
  if (tab === 'build') {
    const cards = ORDER.map(k => {
      const c = el('button', 'tc' + (placeKind === k ? ' sel' : ''), `${svg(KIND_ICON[k])}<span>${BUILDINGS[k].short}</span><span class="price">${chips(buildCost(me(), k))}</span>`);
      c.onclick = () => { placeKind = placeKind === k ? null : k; selB = null; fortB = fortInfo = null; selW = null; wallMode = false; wallA = null; gateMode = false; renderTools(); renderCard(); if (placeKind) toast(k === 'fort' ? 'Тапни по своей земле: от построек и стен 26 px, от воды и гор 20 px' : 'Тапни по своей земле: здание встанет сразу'); };
      towerBtns.push(['b', k, c]);
      return c;
    });
    const wc = el('button', 'tc' + (wallMode ? ' sel' : ''), `${svg('wall')}<span>Стена</span><span class="price">${chips({ wood: WALL.rate.wood, iron: WALL.rate.iron, gold: WALL.rate.gold })}</span>`);
    wc.onclick = () => { wallMode = !wallMode; wallA = null; placeKind = null; fortB = fortInfo = null; selW = null; renderTools(); renderCard(); toast(wallMode ? 'Стена: тапни первую башню, затем вторую (до 520 px)' : 'Режим стены выключен'); };
    cards.push(wc);
    const gb = el('button', 'tc' + (gateMode ? ' sel' : ''), `${svg('fort')}<span>Ворота</span><span class="price">${chips(GATE_COST)}</span>`);
    gb.onclick = () => { gateMode = !gateMode; wallMode = false; wallA = null; placeKind = null; selW = null; renderTools(); renderCard(); toast(gateMode ? 'Ворота: тапни по своей стене, где врезать проём' : 'Режим ворот выключен'); };
    cards.push(gb);
    tools.appendChild(block(placeKind === 'fort' ? 'Крепость · вторая соединится стеной сама' : placeKind ? `${BUILDINGS[placeKind].name} · тапни по своей земле` : 'Стройка: выбери здание', cards));

  } else if (tab === 'tech') {
    renderTechTools(tools, block);
  } else if (tab === 'city') {
    renderCityTools(tools, block);
  } else {
    const ctl = [
      ['all', 'Все', () => { sel = new Set(W.squads.filter(s => s.owner === 0).map(s => s.id)); toast(`Выбрано отрядов: ${sel.size}`); }],
      ['select', boxMode ? 'Рамка ✓' : 'Рамка', () => { boxMode = !boxMode; renderTools(); if (boxMode) toast('Проведи пальцем по карте: отряды внутри рамки выделятся'); }],
      ['stop', 'Стоп / Отмена', () => { const n = cancelOrder(W, W.squads.filter(s => sel.has(s.id))); if (n) toast('Приказ отменён: бойцы держат позицию'); }],
      ['army', 'Сгруппировать', () => { const l = W.squads.filter(s => sel.has(s.id) && s.owner === 0 && s.type !== 'battering_ram'); if (!l.length) { toast('Сначала выбери отряды', true); return; } setFormation(l, l[0].formation || 'line'); renderTools(); }],
      ['infantry', 'Расформировать', () => { let k = 0; for (const s of W.squads) if (sel.has(s.id) && s.owner === 0) k += disbandSquad(W, s, slotPositions(s)); toast(k ? `Бойцы действуют по одному: ${k}` : 'Некого расформировывать', !k); renderTools(); }],
    ].map(([i, n, f]) => { const c = el('button', 'tc' + (n.startsWith('Рамка ✓') ? ' sel' : ''), `${svg(i)}<span>${n}</span>`); c.onclick = f; return c; });
    tools.appendChild(block('Управление', ctl));
    const one = sel.size === 1 ? W.squads.find(q => sel.has(q.id)) : null;
    if (one && one.owner === 0 && one.type !== 'battering_ram') {
      const bcards = [one.scattered
        ? ['army', 'Собрать в строй', () => { const k = gatherSquad(map, W, one, slotPositions(one)); toast(k ? `Бойцы возвращаются в строй: ${k}` : 'Все в строю'); renderTools(); }]
        : ['infantry', 'По одному', () => { const k = scatterSquad(W, one, slotPositions(one)); if (!k) { toast('Этот отряд нельзя распустить', true); return; } sel = new Set([one.id]); toast(`Отряд рассыпан: ${k} бойцов`); renderTools(); }]
      ].map(([i, n, f]) => { const c = el('button', 'tc', `${svg(i)}<span>${n}</span>`); c.onclick = f; return c; });
      tools.appendChild(block('Отряд', bcards));
    }
    const mineSel = W.squads.filter(q => sel.has(q.id) && q.owner === 0);
    const fm = FORM_KEYS.map(k => {
      const on = mineSel.length > 0 && mineSel.every(q => q.formation === k);
      const c = el('button', 'tc' + (on ? ' sel' : ''), `${svg(k)}<span>${FORMS[k].name}</span><span class="price">${FORMS[k].hint.split(' ')[0]}</span>`);
      c.onclick = () => { if (!mineSel.length) { toast('Сначала выбери отряды', true); return; } setFormation(mineSel, k); renderTools(); };
      return c;
    });
    tools.appendChild(block(`Строй · выбрано ${mineSel.length}`, fm));
    const hire = TROOP_ORDER.map(k => {
      const T = TROOPS[k], lock = troopLock(me(), k) || (supplied(me()) ? '' : 'нет снабжения'), locked = !!lock;
      const c = el('button', 'tc' + (locked ? ' lock' : ''), locked
        ? `${svg('lock', 'class="lockic"')}${svg(k)}<span>${TYPES[k].name}</span><span class="price">${lock}</span>`
        : `${svg(k)}<span>${TYPES[k].name}</span><span class="price">${chips(T.cost)}</span>`);
      if (!locked) c.onclick = () => {
        const r = hireSquad(map, econs, W, 0, k, hubId);
        if (!r.ok) { toast(r.reason, true); return; }
        sel = new Set([r.s.id]);
        toast(`${TYPES[k].name}: отряд у казармы`);
        resKey = ''; renderTools();
      };
      towerBtns.push(['t', k, c]);
      return c;
    });
    tools.appendChild(block(`Найм · отряды ${squadCount(W, 0)}/${armyCap(me())}`, hire));
  }
  tools.classList.add('show');
  syncDock();
  updateAfford();
}

function updateAfford() {
  if (!econs.length) return;
  for (const [t, k, c] of towerBtns) {
    if (t === 'b') c.classList.toggle('dim', !canPay(me(), buildCost(me(), k)));
    else if (!c.classList.contains('lock')) c.classList.toggle('dim', !canPay(me(), TROOPS[k].cost));
  }
}

// ---------- карточка здания (снизу): название, Ур. X/5, HP, прирост, «Улучшить» и «Починить» ----------
function netText(kind, lv) {
  if (kind === 'fort') { const L = FORT_LV[Math.min(5, Math.max(1, lv))]; return `обстрел ${L.dmg} урона / ${FORT.every} с · радиус ${L.range} px · броня ${L.armor}`; }
  const out = Object.entries(zoneOutput(kind, lv)).map(([r, v]) => `+${num(v)} ${RES_GEN[r].toLowerCase()}`);
  const up = Object.entries(zoneUpkeep(kind)).map(([r, v]) => `−${num(v)} ${RES_GEN[r].toLowerCase()}`);
  return [...out, ...up].join(', ') + ' / д';
}
function nameOf(econ, b) {
  if (b.kind === 'castle') return `Столица · ${econ.name}`;
  if (b.kind === 'city') return `Город ${econ.cities.indexOf(b) + 1}`;
  return BUILDINGS[b.kind].name;
}
// карточка стены / ворот: иконка, Ур. X/5, HP, броня, урон, «Улучшить до Ур. X+1» с ценой и «Починить»
function renderWallCard() {
  const box = $('bcard'), w = selW, econ = econs[0], s = wallStats(w), up = wallUpCost(w), rp = wallRepairInfo(econ, w);
  const gate = w.gate || w.segs.some(g => g.gate), onGate = gate && wallTap && w.gate && Math.hypot(wallTap.x - w.gate.G[0], wallTap.y - w.gate.G[1]) < 22;
  const hp = onGate && s.gate ? Math.max(0, s.gate.hp) : s.hp, max = onGate && s.gate ? s.gate.max : s.max, pct = Math.max(0, Math.min(100, hp / (max || 1) * 100));
  const chips = o => Object.entries(o).map(([r, v]) => `<span class="chip${econ.res[r] >= v ? '' : ' no'}">${svg(RES_ICON[r])}${Math.ceil(v)}</span>`).join('');
  const can = up && Object.entries(up).every(([r, v]) => econ.res[r] >= v);
  box.innerHTML = `<button class="x" aria-label="Закрыть">✕</button>` +
    `<div class="hd">${svg('fort')}<div><b>${onGate ? 'Ворота' : 'Стена'}</b><small>Ур. ${s.lv} / 5</small></div></div>` +
    `<div class="hp"><div class="bar"><i class="${pct < 35 ? 'low' : ''}" style="width:${pct}%"></i></div><span>${Math.round(hp)} / ${Math.round(max)} HP</span></div>` +
    `<div class="ln st"><span>${svg('shield')}Броня</span><b>${s.armor}</b></div><div class="ln st"><span>${svg('sword')}Урон</span><b>—</b></div>` +
    `<div class="act"><div class="chips">${up ? chips(up) : ''}</div><div class="btns">` +
    `<button class="rp" ${rp.units > 0 ? '' : 'disabled'}>Починить</button>` +
    `<button class="rm" style="color:#ffb4a8">Снести стену</button>` +
    `<button class="go" ${up && can ? '' : 'disabled'}>${up ? 'Улучшить до Ур. ' + (s.lv + 1) : 'Максимум'}</button></div></div>` +
    (up && !can ? `<div class="why">Не хватает ресурсов для улучшения</div>` : '') + (!gate ? `<div class="why" style="color:#c9c3ac">Ворота — кнопка «Ворота» в меню «Стройка»</div>` : '');
  box.classList.add('show'); cardKey = '';
  box.querySelector('.x').onclick = () => { selW = null; renderTools(); renderCard(); };
  box.querySelector('.go').onclick = () => { const r = upgradeWall(econ, w); if (!r.ok) { toast(cap1(r.reason), true); return; } toast('Стена: уровень ' + w.level); resKey = ''; renderWallCard(); saveGame(); };
  box.querySelector('.rm').onclick = () => {                                     // снос: стена и её ворота уходят вместе
    if (!removeWall(econs, 0, w.id)) { toast('Стена уже снесена', true); selW = null; renderTools(); renderCard(); return; }
    toast('Стена снесена'); selW = null; wallTap = null; resKey = ''; renderTools(); renderCard(); saveGame();
  };
  box.querySelector('.rp').onclick = () => { const r = repairWall(econ, w); if (!r.ok) { toast(cap1(r.reason), true); return; } toast(r.full ? 'Отремонтировано' : `Отремонтировано частично: +${Math.round(r.hp)} HP`); resKey = ''; renderWallCard(); saveGame(); };
}
let cardKey = '';
function renderCard(force) {
  const box = $('bcard');
  if (selW && !selB && econs.length) { renderWallCard(); return; }
  if (!selB || !econs.length) { box.classList.remove('show'); cardKey = ''; return; }
  const b = selB, mineB = b.owner === 0, econ = econs[b.owner];
  const castle = b.kind === 'castle', big = castle || b.kind === 'city';
  const lv = levelOf(econ, b), hp = Math.round(hpOf(econ, b)), mhp = maxHpFor(econ, b);
  const chk = mineB ? canUpgrade(econ, b, posOf(b)) : { ok: false, reason: '' };
  const rp = mineB ? repairInfo(econ, b) : null;
  const qr = mineB && !castle && b.kind !== 'city' ? quickRepairInfo(econ, b) : null;
  const key = [b.kind, b.id, lv, hp, !!b.ruined, b.upg ? Math.ceil(b.upg.left * 10) : '', b.fix ? Math.ceil(b.fix.left * 10) : '', b.build ? Math.ceil(b.build.left * 10) : '', qr ? qr.ok : '', chk.ok, chk.reason, Object.values(econ.res).map(v => Math.floor(v)).join(',')].join('|');
  if (!force && key === cardKey && box.classList.contains('show')) return;
  cardKey = key;
  const done = lv >= maxLevelOf(b.kind);
  const cost = chk.cost || {};
  const chipsHtml = o => Object.entries(o).map(([r, v]) => `<span class="chip${econ.res[r] >= v ? '' : ' no'}">${svg(RES_ICON[r])}${v}</span>`).join('');
  const costLine = o => Object.entries(o).map(([r, v]) => `${v} ${{ food: 'ед', wood: 'дер', gold: 'зол', iron: 'жел' }[r] || r}`).join(' · ');
  const lack = mineB && !done && !chk.ok && /^не хватает/.test(chk.reason || '');
  const pl = done ? '' : lack ? 'Не хватает: ' + chk.reason.replace(/^не хватает: /, '') : (Object.keys(cost).length ? `Цена Ур. ${lv + 1}: ${costLine(cost)}` : '');
  const pct = Math.max(0, Math.min(100, hp / mhp * 100));
  box.innerHTML =
    `<button class="x" aria-label="Закрыть">✕</button>` +
    `<div class="hd">${svg(KIND_ICON[b.kind])}<div><b>${nameOf(econ, b)}</b><small>Ур. ${lv} / ${maxLevelOf(b.kind)}${b.ruined ? ' · разрушено' : ''}</small></div></div>` +
    `<div class="hp"><div class="bar"><i class="${pct < 35 ? 'low' : ''}" style="width:${pct}%"></i></div><span>${hp} / ${mhp} HP</span></div>` +
    (b.kind === 'fort' ? `<div class="ln st"><span>${svg('shield')}Броня</span><b>${fortLv(b).armor}</b></div><div class="ln st"><span>${svg('sword')}Урон</span><b>${fortLv(b).dmg} / ${FORT.every} с</b></div>` : '') +
    (b.fix ? `<div class="hp upg"><div class="bar"><i style="width:${Math.round((1 - b.fix.left / b.fix.total) * 100)}%;background:#e6c46a"></i></div><span>Ремонт: ещё ${Math.ceil(b.fix.left)} д.</span></div>` : '') +
    (b.build ? `<div class="hp upg"><div class="bar"><i style="width:${Math.round((1 - b.build.left / b.build.total) * 100)}%;background:#8fe08f"></i></div><span>Стройка: ещё ${Math.ceil(b.build.left)} д.</span></div>` : '') +
    (b.upg ? `<div class="hp upg"><div class="bar"><i style="width:${Math.round((1 - b.upg.left / b.upg.total) * 100)}%;background:#4aa8ff"></i></div><span>Улучшение до Ур. ${lv + 1}: ещё ${Math.ceil(b.upg.left)} д.</span></div>` : '') +
    `<div class="ln"><span>Прирост</span><b>${netText(b.kind, lv)}</b></div>` +
    (mineB && !done ? `<div class="ln nx"><span>Ур. ${lv + 1}</span><b>${netText(b.kind, lv + 1)} · ${mhp + (maxHpOf(b.kind, lv + 1) - maxHpOf(b.kind, lv))} HP</b></div>` : '') +
    (mineB ? `<div class="act"><div class="cline${lack ? ' no' : ''}">${pl}</div><div class="btns">` +
      `<button class="go" ${chk.ok ? '' : 'disabled'}>${done ? 'Максимум' : b.build ? 'Стройка' : b.upg ? 'Идёт улучшение' : `Улучшить (Ур. ${lv + 1})`}</button>` +
      `<button class="rp" ${qr ? (qr.need && qr.ok ? '' : 'disabled') : (rp.missing > 0 && rp.units > 0 && !b.fix ? '' : 'disabled')}>${qr ? 'Починить · ' + qr.cost.wood + ' дер + ' + qr.cost.gold + ' зол' : (b.fix ? 'Ремонт идёт' : 'Починить')}</button>` +
      (big ? '' : `<button class="rm">Снести</button>`) +
      `</div></div>` +
      (qr ? (qr.need ? `<div class="why rpc">Быстрый ремонт за ${qr.pct}% стоимости: полное восстановление</div>` : '') : rp.missing > 0 ? `<div class="why rpc">Ремонт: 1 дерево + 1 золото за каждые ${REPAIR_STEP} HP · сейчас ${rp.need} + ${rp.need}</div>` : '') +
      (!chk.ok && !done ? `<div class="why">${cap1(chk.reason)}</div>` : '') : `<div class="why" style="color:#a3a593">Чужая страна</div>`);
  box.classList.add('show');
  box.querySelector('.x').onclick = () => { selB = null; renderCard(); };
  const go = box.querySelector('.go');
  if (go) go.onclick = () => {
    const r = upgrade(econ, b, posOf(b));
    if (!r.ok) { toast(cap1(r.reason), true); return; }
    toast(b.upg ? `${nameOf(econ, b)}: улучшение до Ур. ${lv + 1} — ${Math.ceil(b.upg.total)} дн.` : `${nameOf(econ, b)}: уровень ${levelOf(econ, b)}`);
    resKey = ''; renderCard(true); renderTools(); saveGame();
  };
  const rpb = box.querySelector('.rp');
  if (rpb) rpb.onclick = () => {
    const r = qr ? quickRepair(econ, b) : repair(econ, b);
    if (r.ok && qr) b.fixT = performance.now() / 1000;
    if (!r.ok) { toast(cap1(r.reason), true); return; }
    toast(r.days ? `Ремонт начат: ${r.days} дн.` : 'Отремонтировано', false);
    resKey = ''; renderCard(true); saveGame();
  };
  const rm = box.querySelector('.rm');
  if (rm) rm.onclick = () => {
    const back = demolish(econ, b);
    if (b.kind === 'fort') { removeFortCascade(econs, 0, b.id); if (wallA && wallA.id === b.id) wallA = null; }
    selB = null; renderCard();
    toast('Снесено' + (back ? `: возвращено ${Object.entries(back).filter(([, v]) => v).map(([r, v]) => `${v} ${RES_GEN[r].toLowerCase()}`).join(', ')}` : ''));
    resKey = ''; renderTools(); saveGame();
  };
}

// ---------- меню / статистика ----------
function openStats() {
  savedSpeed = st.speed || 1;
  setSpeed(st, 0);
  const rows = st.countries.map((c, i) => {
    const e = econs[i];
    const [r, g, b] = COLORS[i];
    return `<tr><td><i style="background:rgb(${r},${g},${b})"></i>${c.name}${c.player ? ' (вы)' : ''}</td><td>${ownedBy(st, i)}</td><td>${e.buildings.length}</td><td>${squadCount(W, i)}</td><td>${i ? STATUS_NAME[statusOf(st.dip, 0, i)] : '—'}</td></tr>`;
  }).join('');
  $('statsBody').innerHTML = `<table><thead><tr><th>Страна</th><th>Земли</th><th>Здания</th><th>Отряды</th><th>Статус</th></tr></thead><tbody>${rows}</tbody></table>` +
    `<p class="sub" style="margin:10px 0 0">Дипломатия и ветки фокусов — следующий этап.</p>`;
  $('stats').classList.add('show');
}
$('btnResume').onclick = () => { $('stats').classList.remove('show'); setSpeed(st, savedSpeed); };
$('btnStatsNew').onclick = () => { $('stats').classList.remove('show'); $('seed').value = randomSeed(); showScreen('newgame'); };

// ---------- верхняя панель ресурсов: запас и чистый прирост в день (+14/д) ----------
let resKey = '';
function updateRes() {
  const show = screen === 'play' && econs.length;
  const bar = $('res');
  bar.classList.toggle('show', !!show);
  if (!show) return;
  const inc = dailyIncome(me()), mp = maxManpower(me());
  const key = RESOURCES.map(r => Math.floor(me().res[r]) + '/' + Math.round(inc[r] * 10)).join(',') + '/' + mp;
  if (key !== resKey) {
    resKey = key;
    const ar = incomeBreakdown(me()).army;           // содержание армии по ресурсам, в день
    bar.innerHTML = RESOURCES.map(r =>
      `<span title="${RES_NAME[r]}${ar[r] ? ' · армия −' + ar[r] + '/д' : ''}">${svg(RES_ICON[r])}${Math.floor(me().res[r])}${r === 'manpower' ? `<small class="cap">/${mp}</small>` : ''}<small class="inc${inc[r] < -0.05 ? ' neg' : Math.abs(inc[r]) <= 0.05 ? ' zero' : ''}">${fmt(inc[r])}/д</small></span>`).join('');
    updateAfford(); renderCard();
  }
  if (tab === 'city') { const L = $('ledger'); if (L) { const h = ledgerHtml(me()); if (h !== ledgerKey) { ledgerKey = h; L.innerHTML = h; } } }
}

// ---------- ввод: тащить — камера, короткое касание — действие ----------
const pointers = new Map();
let lastDist = 0, lastMid = null, tap = null;

fx.addEventListener('pointerdown', e => {
  fx.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  tap = pointers.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), moved: false } : null;
  box = boxMode && pointers.size === 1 && screen === 'play' ? { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY } : null;
  lastDist = 0; lastMid = null;
});
fx.addEventListener('pointermove', e => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const cur = { x: e.clientX, y: e.clientY };
  pointers.set(e.pointerId, cur);
  if (tap && Math.hypot(cur.x - tap.x, cur.y - tap.y) > 10) tap.moved = true;
  if (pointers.size === 1) {
    if (box) { box.x1 = cur.x; box.y1 = cur.y; } else cam.pan(cur.x - prev.x, cur.y - prev.y);
  } else {
    box = null;
    const [a, b] = pointers.values();
    const dist = Math.hypot(a.x - b.x, a.y - b.y), mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (lastDist > 0) { cam.zoomAt(lastMid.x, lastMid.y, dist / lastDist); cam.pan(mid.x - lastMid.x, mid.y - lastMid.y); }
    lastDist = dist; lastMid = mid; tap = null;
  }
});
fx.addEventListener('pointerup', e => {
  const single = pointers.size === 1;
  pointers.delete(e.pointerId);
  if (box && single && tap && tap.moved) {
    const x0 = Math.min(box.x0, box.x1), x1 = Math.max(box.x0, box.x1), y0 = Math.min(box.y0, box.y1), y1 = Math.max(box.y0, box.y1);
    const picked = [];                                                           // рамка проверяет каждого бойца
    for (const s of W.squads) {
      if (s.owner !== 0) continue;
      const inside = [];
      figurePositions(s).forEach((p, i) => { const px = (p.x - cam.x) * cam.scale + cam.viewW / 2, py = (p.y - cam.y) * cam.scale + cam.viewH / 2; if (px >= x0 && px <= x1 && py >= y0 && py <= y1) inside.push(i); });
      if (inside.length) { picked.push(s.id); if (s.scattered) s.selSoldiers = inside; }
    }
    sel = new Set(picked);
    toast(sel.size ? `Выбрано отрядов: ${sel.size}` : 'В рамке нет ваших отрядов');
    boxMode = false; renderTools();
  } else if (single && tap && !tap.moved && performance.now() - tap.t < 400) onTap(e.clientX, e.clientY);
  box = null; tap = null; lastDist = 0; lastMid = null;
});
fx.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); tap = null; box = null; lastDist = 0; lastMid = null; });
fx.addEventListener('wheel', e => { e.preventDefault(); cam.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.001)); }, { passive: false });

function onTap(sx, sy) {
  if (!map) return;
  const nowT = performance.now();
  if (screen === 'play' && W && lastTapAt && nowT - lastTapAt.t < 380 && Math.hypot(sx - lastTapAt.x, sy - lastTapAt.y) < 26) {
    lastTapAt = null;
    if (soloTap(sx, sy)) return;
    if (!squadAtScreen(W, cam, sx, sy) && sel.size) { cancelOrder(W, W.squads.filter(s => sel.has(s.id))); toast('Приказ отменён'); return; }
  } else if (screen === 'play') lastTapAt = { t: nowT, x: sx, y: sy };
  const wx = cam.x + (sx - cam.viewW / 2) / cam.scale, wy = cam.y + (sy - cam.viewH / 2) / cam.scale;

  if (screen === 'pick') {
    const ok = map.canSettle(wx, wy);
    selected = ok ? { x: wx, y: wy } : null;
    $('btnCapital').disabled = !ok;
    $('pickHint').textContent = ok ? 'Основать столицу здесь?' : 'Здесь нельзя основать столицу: выберите зелёную равнину';
    return;
  }
  if (screen !== 'play') return;

  if (foundMode) {
    const r = foundCity(map, st, econs, W, 0, wx, wy);
    if (!r.ok) { toast(r.reason, true); return; }
    flash = { x: wx, y: wy, t: performance.now() / 1000 };
    foundMode = false; resKey = ''; renderBar(); renderTools();
    toast(r.road ? 'Город основан, дорога проложена' : 'Город основан (по суше к своим городам дороги нет)');
    saveGame();
    return;
  }
  const sh = soldierAt(W, cam, sx, sy, 0);                                       // рассыпанный боец: выбрать его (приказы — только ему)
  if (sh) { sh.s.selSoldiers = [sh.i]; sel = new Set([sh.s.id]); selB = null; renderCard(); if (tab === 'army') renderTools(); return; }
  const mineSq = squadAtScreen(W, cam, sx, sy, 0);
  if (mineSq) { sel = sel.has(mineSq.id) && sel.size === 1 ? new Set() : new Set([mineSq.id]); selB = null; renderCard(); if (tab === 'army') renderTools(); return; }
  const foe = squadAtScreen(W, cam, sx, sy);
  if (foe && foe.owner !== 0) {
    const mine = W.squads.filter(s => sel.has(s.id));
    if (mine.length) { orderMove(map, W, mine, foe.x, foe.y); toast(`Атака: ${TYPES[foe.type].name} · ${st.countries[foe.owner].name}`); }
    else toast(`${TYPES[foe.type].name} · ${st.countries[foe.owner].name} · ${count(foe)} точек`);
    return;
  }
  if (gateMode) {                                               // ворота врезаются в точке тапа на своей стене
    const wl = wallAtScreen(sx, sy);
    if (!wl) { toast('Тапни по своей стене', true); return; }
    const r = placeGate(map, econs, W, 0, wl, wx, wy);
    if (!r.ok) { toast(r.reason, true); return; }
    gateMode = false; resKey = ''; renderTools(); saveGame();
    toast('Ворота врезаны');
    return;
  }
  if (wallMode || placeKind === 'fort') {                       // режим стройки: карточка прокачки закрыта, тап — магнит
    selB = null; selW = null; renderCard();
    buildTap(sx, sy, wx, wy);
    return;
  }
  if (!placeKind) {
    const b = buildingAtScreen(econs, cam, sx, sy), c = castleAtScreen(sx, sy);
    if (b && (!c || b.score < c.score)) {
      selB = b.b; if (selB.owner === 0 && selB.kind === 'barracks') hubId = selB.id;
      if (tab === 'build') renderTools();
      renderCard(true);
      return;
    }
    if (c && c.owner !== 0) { selB = null; renderCard(); dipView.open(c.owner); return; }   // чужой замок или город: окно дипломатии
    if (c) { selB = c.kind === 'city' ? c.city : { kind: 'castle', id: 0, owner: c.owner }; renderTools(); renderCard(true); return; }
  }
  if (!placeKind) {
    const wl = wallAtScreen(sx, sy);
    if (wl) { selW = wl; wallTap = { x: wx, y: wy }; selB = null; tab = 'build'; renderBar(); renderTools(); renderCard(true); return; }
  }
  if (placeKind) {
    const r = (placeKind === 'fort' ? placeFort : placeBuilding)(map, st, econs, W, 0, placeKind, wx, wy);
    if (!r.ok) { toast(r.reason, true); return; }
    flash = { x: wx, y: wy, t: performance.now() / 1000 };
    if (placeKind === 'barracks') hubId = r.b.id;
    toast(`${BUILDINGS[placeKind].short} построена`);
    resKey = ''; renderTools(); saveGame();
    return;
  }
  selW = null;
  const mine = W.squads.filter(s => sel.has(s.id));
  if (mine.length) {
    const n = orderMove(map, W, mine, wx, wy);
    if (!n) toast('Туда не добраться по суше', true);
    return;
  }
  selB = null; renderCard();
  const c = countryAt(st, map.provinceAt(wx, wy));
  toast(c ? `${c.name}${c.player ? ' · это вы' : ''}` : 'Ничья земля');
}

// ---------- стены: тап по первой крепости/городу, тап по второй (предпросмотр с ценой), повторный тап — подтверждение ----------
function wallNodeAt(sx, sy) {
  // стена соединяет только свои башни (форты); столица и города не участвуют
  const b = buildingAtScreen(econs, cam, sx, sy);
  return b && b.b.owner === 0 && b.b.kind === 'fort' && b.b.hp > 0 ? { x: b.b.x, y: b.b.y, id: b.b.id, kind: 'fort' } : null;
}
const costText = c => `${num(c.wood)} дерева · ${num(c.iron)} железа · ${num(c.gold)} золота`;
// Вторая крепость: первый тап — линия, расстояние и цена; второй тап в ту же точку — строим крепость и стену
function fortTap(wx, wy) {
  const p = fortPlan(map, st, econs, W, 0, wx, wy);
  if (!p.anchor) {                                                // первая крепость: сразу, без стены
    const r = placeFort(map, st, econs, W, 0, 'fort', wx, wy);
    if (!r.ok) { toast(r.reason, true); return; }
    flash = { x: wx, y: wy, t: performance.now() / 1000 };
    resKey = ''; renderTools(); saveGame();
    toast('Крепость построена');
    return;
  }
  const same = fortB && Math.hypot(fortB.x - wx, fortB.y - wy) < 40;
  fortInfo = p;
  if (!same) {
    fortB = { x: wx, y: wy };
    toast(p.ok ? `Стена ${Math.round(p.wall.len)} px: ${costText(p.wall.cost)}. Тапни ещё раз — построить` : p.reason, !p.ok);
    return;
  }
  if (!p.ok) { toast(p.reason, true); return; }
  const r = placeFortWall(map, st, econs, W, 0, wx, wy);
  if (!r.ok) { toast(r.reason, true); return; }
  flash = { x: wx, y: wy, t: performance.now() / 1000 };
  fortB = fortInfo = null; resKey = ''; renderTools(); saveGame();
  toast(`Крепость и стена ${Math.round(r.len)} px построены`);
}

// ---------- магнит: своя башня или город в радиусе 45 px от тапа ----------
const MAGNET_PX = 45, LINK_MAX = 520;
let startFlash = 0, purgeT = 0;
// разрушенная башня (HP <= 0): каскадно убираем её стены и ворота; сбрасываем старт, если он на ней
function purgeRuins() {
  if (!econs[0]) return;
  let dirty = false;
  for (const b of econs[0].buildings) {
    if (b.kind !== 'fort' || !(b.hp <= 0) || b.cascaded) continue;
    removeFortCascade(econs, 0, b.id);
    b.cascaded = true; dirty = true;
    if (wallA && wallA.id === b.id) wallA = null;
  }
  if (dirty) { resKey = ''; saveGame(); }
}
function ownNodes() {
  const out = [];
  for (const b of econs[0] ? econs[0].buildings : []) if (b.kind === 'fort' && b.hp > 0) out.push({ x: b.x, y: b.y, id: b.id, kind: 'fort' });
  return out;
}
function magnetAt(sx, sy) {
  let best = null, bd = MAGNET_PX;
  for (const n of ownNodes()) {
    const px = (n.x - cam.x) * cam.scale + cam.viewW / 2, py = (n.y - cam.y) * cam.scale + cam.viewH / 2;
    const d = Math.hypot(px - sx, py - sy);
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}
// соединяет a и b стеной; если стена уже есть — тихо ок; возвращает true, если можно продолжать от b
function linkNodes(a, b) {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  if (d > LINK_MAX) { toast(`Слишком далеко: до ${LINK_MAX} px`, true); return false; }
  const p = wallPlan(map, econs, 0, a, b);
  if (p.reason === 'Стена здесь уже есть') return true;
  if (!p.ok) { toast(p.reason, true); return false; }
  if (!canPay(econs[0], p.cost)) { toast('Не хватает на стену: ' + lacking(econs[0], p.cost).replace('не хватает: ', ''), true); return false; }
  const r = manualWall(map, econs, W, 0, a, b);
  if (!r.ok) { toast(r.reason, true); return false; }
  resKey = ''; saveGame();
  toast(`Стена ${Math.round(p.len)} px: ${costText(p.cost)}`);
  return true;
}
// тап в режимах стройки: магнит к своей башне; свободное место — в режиме «Крепость» новая башня + стена к старту
function buildTap(sx, sy, wx, wy) {
  const near = magnetAt(sx, sy);
  if (wallMode) {
    if (!near) { toast('Тапни по своей башне или городу', true); return; }
    if (!wallA) { wallA = near; startFlash = performance.now(); toast('Старт выбран: тапни следующую башню'); return; }
    if (near.x === wallA.x && near.y === wallA.y) { toast('Выбери другую башню', true); return; }
    if (linkNodes(wallA, near)) wallA = near;
    renderTools();
    return;
  }
  // режим «Крепость (Форт)»
  if (near) {
    if (!wallA) { wallA = near; startFlash = performance.now(); return; }
    if (near.x === wallA.x && near.y === wallA.y) return;
    if (linkNodes(wallA, near)) wallA = near;
    return;
  }
  const fcost = buildCost(econs[0], 'fort');
  let total = fcost;
  let wp = null;
  if (wallA) {
    wp = wallPlan(map, econs, 0, wallA, { x: wx, y: wy });
    if (wp.reason !== 'Стена здесь уже есть' && !wp.ok) { toast(wp.reason, true); return; }
    if (wp.ok) total = { wood: fcost.wood + wp.cost.wood, iron: fcost.iron + wp.cost.iron, gold: fcost.gold + wp.cost.gold };
  }
  if (!canPay(econs[0], total)) { toast('Не хватает: ' + lacking(econs[0], total).replace('не хватает: ', ''), true); return; }
  const r = placeFort(map, st, econs, W, 0, 'fort', wx, wy);
  if (!r.ok) { toast(r.reason, true); return; }
  flash = { x: wx, y: wy, t: performance.now() / 1000 };
  if (wallA && wp && wp.ok) {
    const w = manualWall(map, econs, W, 0, wallA, r.b);
    if (!w.ok) toast(w.reason, true);
  }
  wallA = { x: r.b.x, y: r.b.y, id: r.b.id }; startFlash = performance.now();
  resKey = ''; renderTools(); saveGame();
  toast('Крепость построена' + (wp && wp.ok ? ' и соединена стеной' : ''));
}

// режим «Стена»: первый тап — первая своя башня/город, второй — вторая; стена строится сразу, цена в подсказке
function wallModeTap(sx, sy) {
  const node = wallNodeAt(sx, sy);
  if (!node) { toast('Выбери свою крепость или город', true); return; }
  if (!wallA) { wallA = node; renderTools(); toast('Теперь тапни вторую свою башню или город (до 520 px)'); return; }
  if (Math.hypot(node.x - wallA.x, node.y - wallA.y) < 1) { toast('Выбери другую башню', true); return; }
  const p = wallPlan(map, econs, 0, wallA, node);
  if (!p.ok) { toast(p.reason, true); return; }
  const r = manualWall(map, econs, W, 0, wallA, node);
  if (!r.ok) { toast(r.reason, true); return; }
  toast(`Стена ${Math.round(p.len)} px: ${costText(p.cost)}`);
  wallA = null; resKey = ''; renderTools(); saveGame();
}

// ближайшая своя стена к тапу (ошибка до 16 px на экране)
function wallAtScreen(sx, sy) {
  let best = null, bd = 16;
  for (const w of econs[0].walls || []) {
    const S = (x, y) => [(x - cam.x) * cam.scale + cam.viewW / 2, (y - cam.y) * cam.scale + cam.viewH / 2];
    const [ax, ay] = S(w.ax, w.ay), [bx, by] = S(w.bx, w.by);
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((sx - ax) * dx + (sy - ay) * dy) / l2));
    const d = Math.hypot(sx - (ax + dx * t), sy - (ay + dy * t));
    if (d < bd) { bd = d; best = w; }
  }
  return best;
}

function castleAtScreen(sx, sy) {
  let best = null, bs = 1;
  const test = (x, y, lv, kk, obj) => {
    const R = Math.max(30 * kk, castleSizePx(cam, lv, kk) * 0.55);   // палец: не меньше 30 px и весь увеличенный замок
    const px = (x - cam.x) * cam.scale + cam.viewW / 2, py = (y - cam.y) * cam.scale + cam.viewH / 2;
    const score = Math.hypot(px - sx, py - sy) / R;
    if (score < bs) { bs = score; best = { ...obj, score }; }
  };
  for (const c of st.countries) test(c.x, c.y, econs[c.id].castle, 1, { kind: 'castle', id: 0, owner: c.id });
  for (const e of econs) for (const c of e.cities) test(c.x, c.y, c.lv, CITY_K, { kind: 'city', city: c, owner: e.id });
  return best;
}

// место будущей столицы: кольцо в точке касания
function drawPick() {
  const x = (selected.x - cam.x) * cam.scale + cam.viewW / 2, y = (selected.y - cam.y) * cam.scale + cam.viewH / 2;
  const r = Math.max(11, 18 * cam.scale);
  fxc.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const [w, col] of [[6, '#0a0c12'], [3, '#ffd45a']]) {
    fxc.strokeStyle = col; fxc.lineWidth = w;
    fxc.beginPath(); fxc.arc(x, y, r, 0, Math.PI * 2); fxc.stroke();
  }
}

// допустимая зона нового города: зелёное полупрозрачное кольцо 300–650 px вокруг своих городов, красные круги 300 px у чужих
function drawFoundZone() {
  fxc.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sc = cam.scale, toS = (x, y) => [(x - cam.x) * sc + cam.viewW / 2, (y - cam.y) * sc + cam.viewH / 2];
  const near = (x, y, r) => { const [px, py] = toS(x, y); return px > -r * sc && py > -r * sc && px < cam.viewW + r * sc && py < cam.viewH + r * sc; };
  econs.forEach((e, i) => {
    if (i === 0) return;
    for (const c of [W.caps[i], ...e.cities]) {
      if (!near(c.x, c.y, CITY_FOE_GAP)) continue;
      const [px, py] = toS(c.x, c.y);
      fxc.beginPath(); fxc.arc(px, py, CITY_FOE_GAP * sc, 0, Math.PI * 2); fxc.fillStyle = 'rgba(220,60,60,0.18)'; fxc.fill();
      fxc.lineWidth = 1.5; fxc.strokeStyle = 'rgba(255,110,110,0.6)'; fxc.stroke();
    }
  });
}

// ---------- HUD ----------
function hudUpdate() {
  if (!st || screen === 'menu' || screen === 'newgame') return;
  if (screen === 'pick') { $('hudTitle').textContent = 'Выбор столицы'; $('hudSub').textContent = 'Время остановлено'; return; }
  const c = countryAt(st, map.provinceAt(cam.x, cam.y));
  const wk = W ? weatherOf(W).kind : 'clear';
  $('hudTitle').textContent = `${calendarLabel(st.day)} · ${WEATHER_ICON[wk]} ${WEATHER_NAME[wk]} · ${c ? c.name : 'Ничья земля'}`;
  $('hudSub').textContent = `Земли ${ownedBy(st, 0)} · отряды ${squadCount(W, 0)}/${armyCap(me())} · дух ${Math.round(me().morale)}% · стран ${st.countries.length}`;
  if (sel.size === 1 && W) { const one = W.squads.find(q => sel.has(q.id)); if (one && one.owner === 0 && (one.solo || count(one) === 1)) $('hudSub').textContent = `${TYPES[one.type].name} · HP ${Math.ceil(one.hp)}/${Math.ceil(one.maxHp)} · ${one.fight ? 'в бою' : one.path ? 'в пути' : one.solo ? 'разведка' : 'стоит'}`; }
  document.querySelectorAll('#speed button').forEach(b => b.classList.toggle('on', Number(b.dataset.speed) === st.speed));
}

// ---------- цикл ----------
// ---------- защита цикла: ошибка выводится красным уведомлением, кадры не останавливаются ----------
const seenErr = new Set();
function reportErr(err) {
  const msg = (err && err.message) || String(err);
  const at = ((err && err.stack) || '').split('\n').slice(1, 2).join('').trim().replace(/^at\s+/, '');
  console.error(err);
  const key = msg + at;
  if (seenErr.has(key)) return;
  seenErr.add(key);
  toast('Ошибка: ' + msg + (at ? ' · ' + at : ''), true);
}
window.addEventListener('error', e => reportErr(e.error || new Error(e.message)));
window.addEventListener('unhandledrejection', e => reportErr(e.reason || new Error('promise')));
// тёплая цветокоррекция и виньетка поверх мира (до HUD): лёгкий солнечный оттенок и тёмные края
function postFx(c, w, h) {
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingEnabled = false;
  c.fillStyle = 'rgba(255,225,165,0.06)'; c.fillRect(0, 0, w, h);
  const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.38, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(12,15,10,0)'); g.addColorStop(1, 'rgba(12,15,10,0.25)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.restore();
}
// ---------- осада: баннеры, победа и поражение ----------
let captures = 0, bannerT = 0;
function banner(text, warn) {
  const el = $('banner');
  el.textContent = text;
  el.classList.toggle('warn', !!warn);
  el.classList.add('show');
  clearTimeout(bannerT);
  bannerT = setTimeout(() => el.classList.remove('show'), 4800);
}
function showEnd(won) {
  setSpeed(st, 0);
  $('endTitle').textContent = won ? 'Победа!' : 'Поражение';
  $('endBody').innerHTML = `<p class="sub">Дней прошло: ${st.day}</p><p class="sub">Захвачено столиц и городов: ${captures}</p><p class="sub">Армия: ${squadCount(W, 0)} отрядов</p>`;
  $('victory').classList.add('show');
}
function onSiege(ev) {
  const nm = id => st.countries[id].name;
  if (ev.type === 'ruin') { if (ev.owner === 0) scrollNote(`Разрушено: ${ev.name}`, true); return; }
  if (ev.type === 'gate') {
    if (ev.owner === 0) banner('Ворота вашей столицы пали! Враг у донжона', true);
    else toast(`Ворота страны ${nm(ev.owner)} пали`);
  } else if (ev.type === 'city') {
    if (ev.winner === 0) captures++;
    banner(`${nm(ev.winner)} захватил город королевства ${nm(ev.loser)}`, ev.loser === 0);
  } else if (ev.type === 'capital') {
    if (ev.winner === 0) captures++;
    if (ev.out) banner(`Королевство ${nm(ev.loser)} пало! Столица захвачена, трофеи +${ev.trophy} золота`, ev.loser === 0);
    else banner(`Столица ${nm(ev.loser)} захвачена! Двор переехал в другой город`, ev.loser === 0);
  } else if (ev.type === 'victory') showEnd(true);
  else if (ev.type === 'defeat') showEnd(false);
}
$('btnEndGo').onclick = () => { $('victory').classList.remove('show'); setSpeed(st, 1); };
$('btnEndNew').onclick = () => { $('victory').classList.remove('show'); $('seed').value = randomSeed(); showScreen('newgame'); };

function frame(now) {
  fpsMeter.begin(now);
  try { frameBody(now); } catch (err) { reportErr(err); }
  fpsMeter.end();
  requestAnimationFrame(frame);
}
function frameBody(now) {
  const real = Math.min(0.1, (now - last) / 1000);
  last = now;
  panByKeys(real);
  if (st) {
    tick(st, real, onNewDay);
    if (st.version !== overlayKey) {
      paintOverlay(overlay, st);
      renderer.uploadBorders(borderSegments(st));
      renderer.uploadFill(overlay);
      overlayKey = st.version;
    }
  }
  if (W && screen === 'play' && st.speed > 0) {
    const secs = real * st.speed, days = secs / DAY_LENGTH;      // непрерывно: ratePerDay / 5.0 * dt * gameSpeed
    refreshHubs(W, econs);
    W.supply = econs.map(e => supplied(e));          // без снабжения отряды медленнее (world.js)
    econs.forEach((e, i) => { e.armyUpkeep = armyUpkeep(W.squads.filter(s => s.owner === i && s.hp > 0)); });   // содержание армии
    for (const e of econs) if (!e.out) stepEconomy(e, days, secs);
    W.morale = econs.map(e => e.morale / 100);
    acc += real * st.speed;
    let guard = 40;
    while (acc >= STEP && guard--) {
      const dead = stepWorld(map, W, STEP);
      botRetreat(map, st, econs, W, STEP);
      botTactics(map, econs, W, STEP);
      if (dead.length) for (const id of dead) sel.delete(id);
      const sg = stepSiege(map, st, econs, W, STEP, st.dip);
      for (const id of sg.dead) sel.delete(id);
      for (const ev of sg.events) onSiege(ev);
      acc -= STEP;
    }
    if (guard <= 0) acc = 0;
  }
  if (W && now - purgeT > 400) { purgeT = now; purgeRuins(); }
  if (W) W.treeBoxes = [];                                // вырубки уже пометили плитки грязными (map.cutTrees)
  if (map && renderer && (screen === 'pick' || screen === 'play')) streamTiles(now);
  if (renderer && map && (screen === 'pick' || screen === 'play')) renderer.draw(cam, now / 1000);
  fxc.setTransform(1, 0, 0, 1, 0, 0);
  fxc.clearRect(0, 0, fx.width, fx.height);
  fxc.imageSmoothingEnabled = false;
  if (waterFx && (screen === 'pick' || screen === 'play')) waterFx.draw(fxc, cam, dpr, now / 1000);
  if (screen === 'pick' && selected) drawPick();
  if (st && screen === 'play' && W) {
    const t = now / 1000;
    drawWalls(fxc, cam, dpr, econs, t, W);
    drawCastles(fxc, cam, dpr, st, econs.map(e => e.castle), t);
    drawCities(fxc, cam, dpr, st, econs, t);
    drawHolds(fxc, cam, dpr, econs, W, t);
    if (foundMode) drawFoundZone();
    // форты рисует render.js (drawWalls) сам; здесь их тень легла бы поверх корпуса башни, поэтому отдаём без фортов
    drawBuildings(fxc, cam, dpr, econs.map(e => ({ ...e, buildings: e.buildings.filter(b => b.kind !== 'fort' && !b.ruined) })), selB && selB.kind !== 'castle' && selB.kind !== 'fort' ? selB : null, t, flash);
    drawBuildingState(fxc, cam, dpr, econs, t);
    if (wallA && (wallMode || placeKind === 'fort')) {                     // золотое кольцо: от какой башни пойдёт следующая стена
      const gx = (wallA.x - cam.x) * cam.scale + cam.viewW / 2, gy = (wallA.y - cam.y) * cam.scale + cam.viewH / 2;
      fxc.save(); fxc.setTransform(dpr, 0, 0, dpr, 0, 0);
      fxc.shadowColor = '#ffd45a'; fxc.shadowBlur = 16; fxc.strokeStyle = '#ffd45a'; fxc.lineWidth = 3;
      fxc.beginPath(); fxc.arc(gx, gy, 24 + Math.sin(t * 4) * 2, 0, Math.PI * 2); fxc.stroke();
      fxc.restore();
    }
    drawSquads(fxc, cam, dpr, W, sel, sprites, t);
    drawTacticsFx(fxc, cam, dpr, W, sel, t);
    drawFortFx(fxc, cam, dpr, W.shots, selB && selB.kind === 'fort' ? selB : null, selB && selB.kind === 'fort' ? fortLv(selB).range : FORT.range);
    if (placeKind === 'fort' && fortB && fortInfo && fortInfo.anchor) drawWallPreview(fxc, cam, dpr, fortInfo.anchor, fortB, fortInfo.wall, fortInfo.ok ? costText(fortInfo.wall.cost) + ' · тап ещё раз' : fortInfo.reason);
    drawLabels(fxc, cam, dpr, st, econs.map(e => e.castle));
    if (wallA && (wallMode || placeKind === 'fort')) drawWallReach(fxc, cam, dpr, wallA, ownNodes(), t);
    if (box) {
      fxc.setTransform(dpr, 0, 0, dpr, 0, 0);
      fxc.fillStyle = 'rgba(74,168,255,.16)'; fxc.strokeStyle = '#4aa8ff'; fxc.lineWidth = 2; fxc.setLineDash([7, 5]);
      fxc.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); fxc.strokeRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
      fxc.setLineDash([]);
    }
  }
  postFx(fxc, fx.width, fx.height);
  if (W && screen === 'play') { stepWeatherFx(W, real); drawWeather(fxc, W, now / 1000, fx.width, fx.height, dpr); }
  hudUpdate();
  updateRes();
  if (W && screen === 'play') techFrame();
  dipFrame(now);
}

dipView = createDipView({ $, ctx: dctx, toast: scrollNote, onChange: () => { selB = null; renderCard(); resKey = ''; } });
let evtNext = 0;
function dipFrame(now) {
  const play = screen === 'play' && st && st.dip;
  dipView.tick(now, !!play);
  if (!play && dipView.isOpen) dipView.close();
  if (play && st.dip.events.length && now > evtNext) { const e = st.dip.events.shift(); scrollNote(e.text, e.bad, undefined, e.warn); evtNext = now + 2600; }
}
renderBar();
showScreen('menu');
console.info('Сборка 20: крепости topdown + отладка ошибок');
setTimeout(() => toast('Сборка 20 · крепости topdown + отладка'), 600);
requestAnimationFrame(frame);

// ---------- клавиатура: WASD и стрелки ----------
const PAN_KEYS = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const heldKeys = new Set();
window.addEventListener('keydown', e => {
  if (!PAN_KEYS[e.code] || e.target instanceof HTMLInputElement) return;
  if (screen !== 'play' && screen !== 'pick') return;
  heldKeys.add(e.code); e.preventDefault();
});
window.addEventListener('keyup', e => heldKeys.delete(e.code));
window.addEventListener('blur', () => heldKeys.clear());
function panByKeys(dt) {
  let dx = 0, dy = 0;
  for (const k of heldKeys) { dx += PAN_KEYS[k][0]; dy += PAN_KEYS[k][1]; }
  if ((!dx && !dy) || !cam.viewW) return;
  const sp = 0.9 * Math.min(cam.viewW, cam.viewH) * dt;
  cam.pan(-dx * sp, -dy * sp);
}
fx.addEventListener('contextmenu', e => { e.preventDefault(); if (screen === 'play' && W && sel.size) { cancelOrder(W, W.squads.filter(s => sel.has(s.id))); toast('Приказ отменён'); } });

if (new URLSearchParams(location.search).has('debug')) {
  window.__game = { cam, get map() { return map; }, get st() { return st; }, renderer: () => renderer, get W() { return W; }, get econs() { return econs; }, fortPlan: (x, y) => fortPlan(map, st, econs, W, 0, x, y), placeFortWall: (x, y) => placeFortWall(map, st, econs, W, 0, x, y), openGate: w => openGate(map, econs, W, 0, w), foundCity, cityCheck, saveGame, readSave,
    found(x, y) { selected = { x, y }; $('btnCapital').disabled = false; $('btnCapital').click(); } };
}


// ---------- сохранение в localStorage ----------
function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; } }
function readSave() {
  try { const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); return d && d.v === 2 ? d : null; } catch { return null; }
}
// мир восстанавливается по seed; сохраняются: страны и владения, время и скорость, экономика (ресурсы, дух, столица, города, здания, HP, уровни), отряды
function saveGame() {
  if (!st || !W || st.phase !== 'play') return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      v: 2, seed: st.seed,
      st: { countries: st.countries, owner: Array.from(st.owner), day: st.day, acc: st.acc, speed: st.speed, dip: packDip(st.dip) },
      econs, W: { squads: W.squads, nextSquad: W.nextSquad, caps: W.caps },
    }));
  } catch { /* переполнено или запрещено: игра идёт без сохранения */ }
}
// дипломатия: типизированные массивы и Map превращаем в обычные структуры
function packDip(d) {
  if (!d) return null;
  return { n: d.n, t: d.t, rel: Array.from(d.rel), status: d.status, until: Array.from(d.until), wars: [...d.wars], cb: d.cb, ready: d.ready, offers: d.offers, cd: [...d.cd], vassalOf: Array.from(d.vassalOf), lost: d.lost, role: d.role, threat: Array.from(d.threat), prep: d.prep };
}
function unpackDip(p, n, seed) {
  const d = createDiplomacy(n, seed);
  if (!p || p.n !== n) return d;
  d.t = p.t; d.rel = Float32Array.from(p.rel); d.status = p.status; d.until = Float32Array.from(p.until);
  d.wars = new Map(p.wars); d.cb = p.cb; d.ready = p.ready; d.offers = p.offers; d.cd = new Map(p.cd);
  d.vassalOf = Int16Array.from(p.vassalOf); d.lost = p.lost;
  if (p.role) d.role = p.role;
  if (p.threat) d.threat = Float32Array.from(p.threat);
  d.prep = p.prep || [];
  return d;
}
function loadGame(d) {
  createWorldMap(d.seed);
  st.countries = d.st.countries;
  st.owner = Int16Array.from(d.st.owner);
  st.day = d.st.day; st.acc = d.st.acc || 0; st.phase = 'play'; st.speed = Math.min(3, d.st.speed ?? 1); st.version++;   // старые сохранения ×10 → ×3
  st.rand = makeRand(st.seed + 7 + st.day);
  st.dip = unpackDip(d.st.dip, st.countries.length, st.seed);
  econs = d.econs.map((e, i) => ({ cities: [], capHp: 1500, morale: 100, ...e, res: { manpower: 0, ...e.res } }));
  W = createWorld();
  W.squads = d.W.squads; W.nextSquad = d.W.nextSquad; W.caps = d.W.caps;
  W.hostile = (a, b) => hostile(st.dip, a, b);
  W.onLost = o => { st.dip.lost[o]++; };
  attachForts(W, econs, map);
  foundRoads(map, st.countries.map(c => [c.x, c.y]));
  restoreSites(map, econs, W);
  botRand = makeRand(st.seed * 7919 + 13 + st.day);
  renderBar(); renderTools();
  showScreen('play');
  cam.focus(st.countries[0].x, st.countries[0].y, 2.5);
  toast('Игра загружена');
}
window.addEventListener('pagehide', saveGame);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(); });
