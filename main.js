// Точка входа: меню, новый мир, выбор столицы, стратегическая карта, бой и ТД.
import { generateMap, foundRoads, WORLD_W, WORLD_H, TEX_SIZE } from './map.js';
import { createStrategy, pickCapital, tick, setSpeed, countryAt, ownedBy } from './strategy.js';
import { createEconomy, canUpgrade, upgrade, dailyIncome, cityIncome, stepDay, botDay, zoneOutput, zoneUpkeep, zoneCap, armyCap, maxLevel,
  BUILDINGS, CASTLE, CASTLE_MAX, ORDER, RESOURCES, RES_NAME, RES_GEN, AGE_NAME } from './economy.js';
import { createTown } from './town.js';
import { drawLabels } from './labels.js';
import { paintOverlay, borderSegments, OVER_SIZE } from './overlay.js';
import { seaBytes } from './land.js';
import { createRenderer } from './render.js';
import { createCamera } from './camera.js';
import { createSim, step, command, DT, TOWERS, TOTAL_WAVES, foot, BASE_X } from './sim.js';
import { drawBattle } from './battle.js';
import { makeSprites } from './sprites.js';

const $ = id => document.getElementById(id);
const canvas = $('game');
const fx = $('fx');
const fxc = fx.getContext('2d');
const dpr = Math.min(window.devicePixelRatio || 1, 2);
const cam = createCamera(WORLD_W, WORLD_H);
const sprites = makeSprites();
const town = createTown($('town'), kind => renderCard(kind));
const BATTLE_ZOOM = 0.62;   // бой: отряды видны, поле целиком не влезает
const TD_ZOOM = 0.42;       // ТД: от спавна до базы по высоте экрана

let renderer = null;
try {
  renderer = createRenderer(canvas, WORLD_W, WORLD_H);
} catch (err) {
  $('btnNew').disabled = true;
}

let map = null;          // мир: местность и провинции
let econ = null;          // экономика игрока (= econs[0]), создаётся при основании столицы
let econs = [];           // экономика каждой страны: индекс = номер страны, 0 — игрок
let curCity = 0;          // какой город игрока открыт на экране «Города»
let botRand = Math.random;
let st = null;           // стратегический слой
let sim = null;          // бой или ТД
let overlay = null;     // слой владений: заливка стран (под водой не виден)
let overlayTop = null;  // верхний слой: границы, провинции, столицы, подписи
let overlayKey = '';
let screen = 'menu';     // menu | newgame | pick | play
let mode = 'map';        // map | battle | td
let selected = null;      // точка будущей столицы
let pickKey = 0;
let selectedUnits = new Set();
let buildKind = 'gun';
let acc = 0;
let last = performance.now();

// ---- Экраны ----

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
  set('tools', name === 'play' && mode !== 'map' && mode !== 'city');
  document.body.classList.toggle('in-game', name === 'pick' || name === 'play');
  $('btnContinue').disabled = !st;
}

let toastTimer = 0;
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function randomSeed() {
  return 1 + Math.floor(Math.random() * 999998);
}

function resize() {
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  fx.width = canvas.width;
  fx.height = canvas.height;
  cam.setView(innerWidth, innerHeight);
  const dk = $('dock'), dh = (dk && dk.offsetHeight) || 64;
  document.documentElement.style.setProperty('--dock', dh + 'px');
  town.resize(innerWidth, innerHeight, dpr, 134, dh + 6);
}
window.addEventListener('resize', resize);
resize();

// ---- Меню ----

$('btnNew').onclick = () => {
  $('seed').value = randomSeed();
  showScreen('newgame');
};
$('btnContinue').onclick = () => showScreen(st.phase === 'pick' ? 'pick' : 'play');
$('btnBack').onclick = () => showScreen(st ? (st.phase === 'pick' ? 'pick' : 'play') : 'menu');
$('btnRoll').onclick = () => { $('seed').value = randomSeed(); };
$('btnCreate').onclick = () => {
  const btn = $('btnCreate');
  btn.disabled = true;
  btn.textContent = 'Создаём мир…';
  // небольшая пауза, чтобы браузер успел показать надпись
  setTimeout(() => {
    const seed = Math.max(1, Math.min(999999, Math.floor(Number($('seed').value)) || randomSeed()));
    try {
      createWorld(seed);
    } catch (err) {
      toast('Не удалось создать мир: ' + err.message);
    }
    btn.disabled = false;
    btn.textContent = 'Создать мир';
  }, 40);
};

function createWorld(seed) {
  if (!renderer) throw new Error('WebGL недоступен');
  map = generateMap(seed, Math.min(TEX_SIZE, renderer.maxTexture));
  renderer.uploadBase(map.canvas);
  renderer.uploadMask(map.mask);
  renderer.uploadSea(seaBytes(map.land), map.land.size);
  renderer.uploadTrees(map.terrain.trees, map.atlas);
  st = createStrategy(seed, map.provinces, map.canSettle);
  econ = null;
  econs = [];
  curCity = 0;
  overlay = document.createElement('canvas');
  overlay.width = OVER_SIZE;
  overlay.height = OVER_SIZE;
  overlayTop = document.createElement('canvas');
  overlayTop.width = OVER_SIZE;
  overlayTop.height = OVER_SIZE;
  overlayKey = '';
  selected = null;
  sim = null;
  mode = 'map';
  cam.fit();
  $('btnCapital').disabled = true;
  $('pickHint').textContent = 'Выбери на карте место для столицы. Время стоит.';
  renderBar();
  showScreen('pick');
}

// ---- Выбор столицы ----

$('btnCapital').onclick = () => {
  if (!selected || !pickCapital(st, selected)) return;
  foundRoads(map, st.countries.map(c => [c.x, c.y]));
  renderer.uploadBase(map.canvas);
  renderer.uploadTrees(map.terrain.trees, map.atlas);
  econs = st.countries.map(c => createEconomy(c.name));
  econ = econs[0];
  curCity = 0;
  let a = (st.seed * 7919 + 13) >>> 0;
  botRand = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  mode = 'map';
  renderBar();
  showScreen('play');
  toast('Столица основана. Время пошло.');
};

// ---- Время ----

document.querySelectorAll('#speed button').forEach(b => {
  b.onclick = () => setSpeed(st, Number(b.dataset.speed));
});

// ---- Режимы игры ----

// ---- Режимы: карта и «Города» показывают одну стратегическую карту ----
function isMap() { return mode === 'map' || mode === 'city'; }

// новый игровой день: доход игрока и развитие ботов
function onNewDay() {
  if (!econ) return;
  stepDay(econ);
  for (let i = 1; i < econs.length; i++) botDay(econs[i], botRand, i);
}

// ключ перерисовки слоя карты: меняется при любом улучшении у любой страны
function cityKey() { return econs.map(e => e.cities.map(c => Object.values(c.lv).join('')).join('-')).join('|'); }

function setMode(m) {
  if (m === 'menu') { showScreen('menu'); return; }
  mode = m;
  selectedUnits = new Set();
  document.body.classList.toggle('in-city', m === 'city');
  if (m !== 'city') town.select(null);
  sim = isMap() ? null : createSim({ seed: st.seed, mode: m === 'td' ? 'td' : 'battle', terrain: map.terrain });
  if (m === 'battle') {
    // камера встаёт на свою армию, чтобы отряды были видны
    const mine = sim.squads.filter(s => s.team === 0);
    const cx = mine.reduce((a, s) => a + s.x, 0) / mine.length;
    const cy = mine.reduce((a, s) => a + s.y, 0) / mine.length;
    cam.focus(cx + 160, cy, BATTLE_ZOOM);
    toast('Выбери свой отряд, потом тап: движение или атака');
  } else if (m === 'td') {
    cam.focus(BASE_X, 1100, TD_ZOOM);
    toast('Тапни по полю, чтобы поставить башню');
  } else if (m === 'city') {
    town.setData(econ, curCity);
    town.select(null);
    town.focusCastle();
  } else {
    cam.fit();
  }
  renderBar();
  showScreen('play');
}

// ---- нижняя панель: иконки рисуются кодом (inline SVG) ----
const ICONS = {
  farm: '<path d="M12 3v18M12 8c-3-1-4-3-4-5 3 0 4 2 4 5zm0 0c3-1 4-3 4-5-3 0-4 2-4 5zm0 6c-3-1-4-3-4-5 3 0 4 2 4 5zm0 0c3-1 4-3 4-5-3 0-4 2-4 5z" fill="currentColor" stroke="currentColor" stroke-width="1.2"/>',
  barracks: '<path d="M3 20V10l9-6 9 6v10zM9 20v-6h6v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  factory: '<path d="M3 20V11l6 3v-3l6 3V6h3v14zM6 7h2v3H6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  infantry: '<path d="M4 20L19 5M17 4l3 0 0 3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M4 20l3-3" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  sniper: '<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>',
  cavalry: '<path d="M8 21c0-5 2-8 0-11l3-6 1 3c3 0 7 3 7 8l-3 1c0-2-1-3-3-3l-1 8z" fill="currentColor"/>',
  artillery: '<circle cx="12" cy="7" r="4" fill="currentColor"/><circle cx="7" cy="16" r="4" fill="currentColor"/><circle cx="17" cy="16" r="4" fill="currentColor"/>',
  tank: '<rect x="2.5" y="13" width="19" height="6" rx="3" fill="currentColor"/><rect x="6" y="8.5" width="9" height="5" rx="1.5" fill="currentColor"/><path d="M14 11h8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  gun: '<circle cx="8" cy="16" r="4.5" fill="currentColor"/><path d="M10 14l11-8" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  cannon: '<circle cx="9" cy="16" r="5.5" fill="currentColor"/><path d="M11 13l9-7" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>',
  frost: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  battle: '<path d="M4 20L18 6M20 20L6 6M17 4h3v3M4 4h3v3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  td: '<path d="M6 21V9h12v12M4 9V5h3v2h3V5h4v2h3V5h3v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  city: '<path d="M3 20V10h5v10M8 20V5h5v15M13 20v-8h8v8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  wood: '<rect x="3" y="5" width="18" height="4" rx="2" fill="currentColor"/><rect x="3" y="11" width="18" height="4" rx="2" fill="currentColor"/><rect x="3" y="17" width="18" height="4" rx="2" fill="currentColor"/>',
  coin: '<circle cx="12" cy="12" r="8.5" fill="currentColor"/><circle cx="12" cy="12" r="5" fill="none" stroke="#3a2a08" stroke-width="1.4" opacity=".6"/>',
  iron: '<path d="M2.5 18l3.5-8h12l3.5 8z" fill="currentColor"/><path d="M6 10l2-4h8l2 4" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  sawmill: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 4v16M4 12h16" stroke="currentColor" stroke-width="1.8"/>',
  forge: '<path d="M3 9h14c2 0 3 1 3 3H3z" fill="currentColor"/><rect x="8" y="12.5" width="5" height="4" fill="currentColor"/><rect x="5" y="17" width="11" height="3" rx="1" fill="currentColor"/>',
  market: '<path d="M3 10l2-5h14l2 5z" fill="currentColor"/><path d="M5 10v9h14v-9" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 018 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/>',
};
const svg = (name, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" ${extra}>${ICONS[name]}</svg>`;
const TAB_LABEL = { map: 'Карта', city: 'Города', battle: 'Бой', td: 'ТД', menu: 'Меню' };
const ECON = [['farm', 'Ферма'], ['barracks', 'Казарма'], ['factory', 'Завод']];
const TROOPS = [['infantry', 'Пехота'], ['sniper', 'Снайперы'], ['cavalry', 'Конница'], ['artillery', 'Артиллерия'], ['tank', 'Танк']];
let towerBtns = [];

// ---- Город: карточка постройки, переключатель городов, верхняя панель ресурсов ----
const RES_ICON = { food: 'farm', wood: 'wood', gold: 'coin', iron: 'iron' };
const BUILDING_ICON = { castle: 'city', farm: 'farm', sawmill: 'sawmill', forge: 'forge', market: 'market', barracks: 'barracks' };
let resKey = '', cardKey = '';
let cardKind = null, navT = 0;

const fmt = n => (n > 0 ? '+' : n < 0 ? '−' : '+') + Math.abs(n);
function prodText(kind, lv) {
  if (kind === 'castle') return lv > 1 ? `+${lv - 1} ко всему доходу города` : 'без бонуса';
  if (!lv) return 'ещё не построено';
  if (kind === 'barracks') return `армия до ${armyCap({ lv: { barracks: lv } })} отрядов · расход ${Object.entries(zoneUpkeep(kind, lv)).map(([r, v]) => `−${v} ${RES_GEN[r].toLowerCase()}`).join(', ')}`;
  return Object.entries(zoneOutput(kind, lv)).map(([r, v]) => `+${v} ${RES_GEN[r]} / день`).join(', ');
}
function curCityObj() { return econ.cities[Math.min(curCity, econ.cities.length - 1)]; }

function renderCard(kind, force) {
  cardKind = kind;
  const el = $('bcard');
  if (!kind || !econ || mode !== 'city') { el.classList.remove('show'); cardKey = ''; return; }
  const city = curCityObj(), lv = city.lv[kind], chk = canUpgrade(econ, city, kind);
  const cost = chk.cost || {};
  const key = [kind, lv, curCity, Object.entries(econ.res).map(([r, v]) => (cost[r] ? v >= cost[r] : 1)).join(''), chk.reason].join('|');
  if (!force && key === cardKey && el.classList.contains('show')) return;
  cardKey = key;
  const max = maxLevel(city, kind);
  const nextProd = kind === 'castle' ? `лимит площадок: ур. ${zoneCap({ lv: { castle: lv + 1 } })}, доход города +1` : prodText(kind, lv + 1);
  const name = kind === 'castle' ? CASTLE.name : BUILDINGS[kind].name;
  const chips = Object.entries(cost).map(([r, v]) => `<span class="chip${econ.res[r] >= v ? '' : ' no'}">${svg(RES_ICON[r])}${v}</span>`).join('');
  const done = lv >= (kind === 'castle' ? CASTLE_MAX : 5);
  el.innerHTML =
    `<button class="x" aria-label="Закрыть">✕</button>` +
    `<div class="hd">${svg(BUILDING_ICON[kind])}<div><b>${name}</b><small>Ур. ${lv} / ${max}${kind !== 'castle' && max < 5 ? ' · выше — улучшите замок' : ''}</small></div></div>` +
    `<div class="ln"><span>Сейчас</span><b>${prodText(kind, lv)}</b></div>` +
    (done ? '' : `<div class="ln nx"><span>Ур. ${lv + 1}</span><b>${nextProd}</b></div>`) +
    `<div class="act"><div class="chips">${chips}</div>` +
    `<button class="go" ${chk.ok ? '' : 'disabled'}>${done ? 'Максимум' : lv ? 'Улучшить' : 'Построить'}</button></div>` +
    (!chk.ok && !done ? `<div class="why">${cap(chk.reason)}</div>` : '');
  el.classList.add('show');
  el.querySelector('.x').onclick = () => town.select(null);
  el.querySelector('.go').onclick = () => {
    const r = upgrade(econ, city, kind);
    if (!r.ok) { toast(cap(r.reason)); return; }
    toast(`${kind === 'castle' ? 'Замок' : BUILDINGS[kind].short}: уровень ${city.lv[kind]}`);
    resKey = '';
    renderCard(kind, true);
  };
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

function renderCityNav() {
  const nav = $('cityNav'), on = screen === 'play' && mode === 'city' && econ;
  nav.classList.toggle('show', !!on);
  if (!on) return;
  const city = curCityObj(), many = econ.cities.length > 1;
  const html = `<button class="ar" ${many ? '' : 'hidden'} data-d="-1">‹</button><span class="nm"><b>${city.name}</b><small>Замок ур. ${city.lv.castle}${city.capital ? ' · столица' : ''}</small></span><button class="ar" ${many ? '' : 'hidden'} data-d="1">›</button>`;
  if (nav.dataset.k !== html) {
    nav.dataset.k = html; nav.innerHTML = html;
    nav.querySelectorAll('.ar').forEach(b => b.onclick = () => {
      curCity = (curCity + Number(b.dataset.d) + econ.cities.length) % econ.cities.length;
      town.setData(econ, curCity); town.select(null); renderCityNav();
    });
  }
}

// верхняя полоса ресурсов: запас и чистый прирост за день (зелёный плюс, красный минус)
function updateRes() {
  const show = screen === 'play' && econ && isMap();
  const bar = $('res');
  bar.classList.toggle('show', !!show);
  if (!show) return;
  const inc = dailyIncome(econ);
  const key = RESOURCES.map(r => Math.floor(econ.res[r]) + '/' + inc[r]).join(',');
  if (key !== resKey) {
    resKey = key;
    bar.innerHTML = RESOURCES.map(r =>
      `<span title="${RES_NAME[r]}">${svg(RES_ICON[r])}${Math.floor(econ.res[r])}<small class="inc${inc[r] < 0 ? ' neg' : inc[r] === 0 ? ' zero' : ''}">${fmt(inc[r])}</small></span>`).join('');
    if (mode === 'city') renderCard(cardKind);
  }
}

function renderBar() {
  document.querySelectorAll('#bar button').forEach(b => {
    const key = b.dataset.mode;
    b.innerHTML = `${svg(key)}<span>${TAB_LABEL[key]}</span>`;
    b.classList.toggle('on', key === mode);
  });
  const tools = $('tools');
  tools.innerHTML = '';
  towerBtns = [];
  const el = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
  const block = (title, cards) => {
    const b = el('div', 'blk');
    b.appendChild(el('div', 'cap', title));
    const row = el('div', 'row');
    cards.forEach(c => row.appendChild(c));
    b.appendChild(row);
    return b;
  };
  if (mode === 'td') {
    const row = Object.keys(TOWERS).map(k => {
      const c = el('button', 'tc' + (buildKind === k ? ' sel' : ''), `${svg(k)}<span>${TOWERS[k].name}</span><span class="price">${TOWERS[k].cost}</span>`);
      c.onclick = () => { buildKind = k; renderBar(); };
      towerBtns.push([k, c]);
      return c;
    });
    tools.appendChild(block('Башни', row));
  } else if (mode === 'battle') {
    // призыва и построек в игре ещё нет: карточки показаны заблокированными
    const locked = ([i, n]) => el('div', 'tc lock', `${svg('lock', 'class="lockic"')}${svg(i)}<span>${n}</span><span class="price">скоро</span>`);
    tools.appendChild(block('Экономика & постройки', ECON.map(locked)));
    tools.appendChild(block('Войска', TROOPS.map(locked)));
  }
  tools.classList.toggle('show', screen === 'play' && mode !== 'map' && mode !== 'city');
  renderCityNav(); renderCard(mode === 'city' ? cardKind : null);
}

// башни, на которые не хватает золота, приглушаются
let dimT = 0;
function updateAfford(now) {
  if (mode !== 'td' || !sim || now - dimT < 200) return;
  dimT = now;
  for (const [k, c] of towerBtns) c.classList.toggle('dim', sim.gold < TOWERS[k].cost);
}

document.querySelectorAll('#bar button').forEach(b => {
  b.onclick = () => setMode(b.dataset.mode);
});

// ---- Ввод: тащить — камера, короткое касание — действие ----

const pointers = new Map();
let lastDist = 0, lastMid = null, tap = null;

fx.addEventListener('pointerdown', e => {
  fx.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  tap = pointers.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), moved: false } : null;
  lastDist = 0;
  lastMid = null;
});

fx.addEventListener('pointermove', e => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const cur = { x: e.clientX, y: e.clientY };
  pointers.set(e.pointerId, cur);
  if (tap && Math.hypot(cur.x - tap.x, cur.y - tap.y) > 10) tap.moved = true;
  if (pointers.size === 1) {
    cam.pan(cur.x - prev.x, cur.y - prev.y);
  } else {
    const [a, b] = pointers.values();
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (lastDist > 0) {
      cam.zoomAt(lastMid.x, lastMid.y, dist / lastDist);   // точка между пальцами остаётся под ними
      cam.pan(mid.x - lastMid.x, mid.y - lastMid.y);
    }
    lastDist = dist;
    lastMid = mid;
    tap = null;
  }
});

fx.addEventListener('pointerup', e => {
  const single = pointers.size === 1;
  pointers.delete(e.pointerId);
  if (single && tap && !tap.moved && performance.now() - tap.t < 400) onTap(e.clientX, e.clientY);
  tap = null;
  lastDist = 0;
  lastMid = null;
});

fx.addEventListener('pointercancel', e => {
  pointers.delete(e.pointerId);
  tap = null;
  lastDist = 0;
  lastMid = null;
});

fx.addEventListener('wheel', e => {
  e.preventDefault();
  cam.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.001));
}, { passive: false });

function squadAt(x, y) {
  let best = null, bd = Infinity;
  for (const s of sim.squads) {
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < foot(s) + 14 && d < bd) { bd = d; best = s; }
  }
  return best;
}

function onTap(sx, sy) {
  if (!map) return;
  const wx = cam.x + (sx - cam.viewW / 2) / cam.scale;
  const wy = cam.y + (sy - cam.viewH / 2) / cam.scale;

  if (screen === 'pick') {
    const ok = map.canSettle(wx, wy);
    selected = ok ? { x: wx, y: wy } : null;
    pickKey++;
    $('btnCapital').disabled = !ok;
    $('pickHint').textContent = ok ? 'Основать столицу здесь?' : 'Здесь нельзя: нужна суша материка, не у самой воды.';
    return;
  }
  if (screen !== 'play') return;

  if (isMap()) {
    const c = countryAt(st, map.provinceAt(wx, wy));
    toast(c ? `${c.name}${c.player ? ' · это вы' : ''}` : 'Ничья земля');
    return;
  }
  if (!sim) return;
  if (mode === 'td') {
    const r = command(sim, { type: 'build', kind: buildKind, x: wx, y: wy });
    if (!r.ok) toast(r.reason);
    return;
  }

  // бой: выбрать свой отряд, отдать приказ движения или атаки
  const hit = squadAt(wx, wy);
  if (hit && hit.team === 0) {
    selectedUnits = selectedUnits.has(hit.id) ? new Set() : new Set([hit.id]);
    return;
  }
  const ids = [...selectedUnits].filter(id => sim.squads.some(s => s.id === id));
  if (!ids.length) { toast('Сначала выбери свой отряд (синий)'); return; }
  if (hit) command(sim, { type: 'attack', ids, target: hit.id });
  else command(sim, { type: 'move', ids, x: wx, y: wy });
}

// ---- HUD ----

const RESULT = { player: 'Победа', enemy: 'Поражение', draw: 'Ничья', timeout: 'Время вышло', win: 'Победа!', lose: 'База разрушена' };

function hudUpdate() {
  if (!st || screen === 'menu' || screen === 'newgame') return;
  if (screen === 'pick') {
    $('hudTitle').textContent = 'Выбор столицы';
    $('hudSub').textContent = 'Время остановлено';
    return;
  }
  if (isMap()) {
    const c = countryAt(st, map.provinceAt(cam.x, cam.y));
    $('hudTitle').textContent = mode === 'city' ? `День ${st.day} · ${curCityObj().name}` : `День ${st.day} · ${c ? c.name : 'Ничья земля'}`;
    $('hudSub').textContent = mode === 'city' ? `Армия до ${armyCap(curCityObj())}` : `Ваши земли: ${ownedBy(st, 0)} · стран: ${st.countries.length}`;
  } else if (mode === 'battle' && sim) {
    const mine = sim.squads.filter(s => s.team === 0).length;
    const theirs = sim.squads.filter(s => s.team === 1).length;
    $('hudTitle').textContent = 'Бой';
    $('hudSub').textContent = `Ваши ${mine} · их ${theirs}` + (selectedUnits.size ? ' · отряд выбран' : '') + (sim.over ? ' · ' + RESULT[sim.over] : '');
  } else if (mode === 'td' && sim) {
    $('hudTitle').textContent = 'Башенная оборона';
    $('hudSub').textContent = `Волна ${sim.wave}/${TOTAL_WAVES} · золото ${Math.floor(sim.gold)} · база ${Math.max(0, Math.ceil(sim.base.hp))}` + (sim.over ? ' · ' + RESULT[sim.over] : '');
  }
  document.querySelectorAll('#speed button').forEach(b => b.classList.toggle('on', Number(b.dataset.speed) === st.speed));
}

// ---- Цикл ----

function frame(now) {
  const real = Math.min(0.1, (now - last) / 1000);
  last = now;

  if (st) {
    tick(st, real, onNewDay);
    // в бою и ТД слой владений скрыт: поле чистое, без названий стран поверх отрядов
    const inMap = screen === 'pick' || isMap();
    const key = inMap ? st.version + ':' + (screen === 'pick' ? pickKey : -1) + ':' + cityKey() : 'tactical';
    if (key !== overlayKey) {
      if (inMap) paintOverlay(overlay, st, screen === 'pick' ? selected : null, econs.length ? st.countries.map((c, i) => ({ city: econs[i].cities[0], x: c.x, y: c.y, player: c.player })) : null, overlayTop);
      else for (const c of [overlay, overlayTop]) c.getContext('2d').clearRect(0, 0, c.width, c.height);
      renderer.uploadBorders(inMap ? borderSegments(st) : []);
      renderer.uploadFill(overlay);
      renderer.uploadTop(overlayTop);
      overlayKey = key;
    }
  }
  if (sim && !sim.over) {
    acc += real;
    while (acc >= DT) { step(sim, DT); acc -= DT; }
  }
  const inTown = mode === 'city' && screen === 'play';
  if (renderer && map && (screen === 'pick' || screen === 'play') && !inTown) renderer.draw(cam, now / 1000);
  fxc.setTransform(1, 0, 0, 1, 0, 0);
  fxc.clearRect(0, 0, fx.width, fx.height);
  if (inTown) { town.draw(now / 1000); if (now - navT > 400) { navT = now; renderCityNav(); } }
  else if (st && screen === 'play' && isMap()) drawLabels(fxc, cam, dpr, st, econs.length ? econs.map(e => e.cities[0].lv.castle) : null);
  if (sim) drawBattle(fxc, cam, dpr, sim, selectedUnits, sprites);
  hudUpdate();
  updateRes();
  updateAfford(performance.now());
  requestAnimationFrame(frame);
}

window.__de = { get econ() { return econ; }, get econs() { return econs; }, town };   // для автотестов в браузере
showScreen('menu');
requestAnimationFrame(frame);
