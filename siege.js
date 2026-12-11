// Осада столиц и городов: ворота и донжон, тревога, гарнизон, стрелы со стен, захват и судьба побеждённого королевства.
// Восьмиугольник, ворота и донжон рисует capital-town.js (спрайт кэшируется по цвету и уровню). Здесь: прочность,
// бой у ворот, переход земель и построек победителю, руины ворот, полоски HP и тревожное кольцо.
import { TYPES, count, orderMove } from './world.js?v=440';
import { GEOM } from './capital-town.js?v=440';
import { maxHpOf, maxHpFor, BUILDINGS, TROOPS, canPay, pay } from './economy.js?v=440';
import { techMod } from './tech.js?v=440';

const TAU = Math.PI * 2;
export const GATE_BASE = 1500, GATE_STEP = 750;    // прочность ворот: 1500 на ур. 1, +750 за уровень (×2.5)
export const ALARM_R = 220;                        // тревога: враг ближе этого к центру столицы или города
export const ALARM_HOLD = 20;                      // сек тревоги после ухода последнего врага
export const GATE_HIT_R = 46;                      // ворота бьют отряды на таком расстоянии от проёма
export const KEEP_HIT_R = 70;                      // донжон бьют, когда ворота сломаны и враг внутри
export const OUT_GAP = 26;                         // точка «под воротами» снаружи стены
export const INFANTRY_SIEGE = 0.25;                // пехота по укреплениям: 25% обычного урона
export const RAM_SIEGE = 6;                        // осадный таран: ×6 по укреплениям
export const TOWER_DPS = 2.5;                      // стрела одной башни на стене, в секунду
export const TOWERS_BASE = 4;                      // башен на стене на ур. 1, +1 за уровень
export const GUARD_BASE = 3, GUARD_PER_LV = 1, GUARD_COOL = 6;   // защитники: лимит и пауза между наймами, сек
export const REGEN = { gate: 1.2, keep: 0.6 };                   // HP/сек, пока вокруг нет врага
export const REGEN_CAPTURED = { gate: 4, keep: 2 };              // у захваченной столицы ремонт быстрее
export const REGEN_SIEGE = { gate: 0.3, keep: 0.15 };            // под осадой, пока кольцо не замкнуто: медленное восстановление гарнизоном
export const BLOCKADE_N = 4;                                     // врагов рядом, при которых осада полная (кольцо замкнуто)
const CAPTURE_R = 360;                                           // земли и постройки в этом радиусе переходят победителю

export const gateMaxOf = lv => GATE_BASE + GATE_STEP * (Math.min(5, Math.max(1, lv)) - 1);

// Укрепление (столица или город): объект хранит gateHp/gateMax/capHp/alarmT/hitT/attacker прямо на себе (сохраняется с сейвом)
function holdOf(obj, owner, x, y, lv, isCap, captured, econ) {
  const L = Math.min(5, Math.max(1, lv || 1));
  const gm = gateMaxOf(L) * techMod(econ, 'gate');        // «Земляные валы» и «Каменные бастионы»
  if (obj.gateMax !== gm) {                                  // при прокачке прибавляем разницу к текущей прочности
    obj.gateHp = obj.gateMax == null ? gm : Math.min(gm, Math.max(0, obj.gateHp) + gm - obj.gateMax);
    obj.gateMax = gm;
  }
  if (obj.gateHp == null) obj.gateHp = gm;
  if (obj.capHp == null) obj.capHp = maxHpOf('castle', L);
  const sc = isCap || captured ? 1 : GEOM.CITY_K;            // город меньше столицы (спрайт 0.725)
  return {
    obj, owner, x, y, lv: L, isCap, captured, sc,
    rin: GEOM.APO * GEOM.K * sc,                             // радиус вписанной окружности (внутри стены никого чужого)
    wallR: GEOM.WALL_R * GEOM.K * sc,                        // радиус по вершинам восьмиугольника
    gateHalf: 9 * GEOM.K * sc,                               // полуширина проёма ворот
    gateMax: gm, keepMax: maxHpOf('castle', L) * techMod(econ, 'keep'),
  };
}

// все укрепления живых стран: столицы и их города
export function holdsOf(econs, W) {
  const out = [];
  for (const e of econs) {
    if (e.out) continue;
    const cap = W.caps[e.id];
    if (cap) out.push(holdOf(e, e.id, cap.x, cap.y, e.castle, true, false, e));
    for (const c of e.cities) out.push(holdOf(c, e.id, c.x, c.y, c.lv, false, !!c.captured, e));
  }
  return out;
}

export const gateIn = h => [h.x, h.y + h.rin];
export const gateOut = h => [h.x, h.y + h.rin + OUT_GAP];

function guardSquad(W, owner, h) {
  const a = (W.nextSquad * 2.39996) % TAU, r = h.rin * 0.5, D = TYPES.infantry;
  W.squads.push({
    id: W.nextSquad++, owner, type: 'infantry', hp: D.n * D.hp, maxHp: D.n * D.hp,
    x: h.x + Math.cos(a) * r, y: h.y + Math.sin(a) * r, path: null, pi: 0,
    face: owner === 0 ? 0 : Math.PI, fight: 0, pend: 0, chase: 0, dest: null, guard: owner,
  });
}

// разрыв дипломатических связей выбывшей страны (статусы — массив строк, см. diplomacy.js)
function dropRelations(dip, id) {
  if (!dip || !Array.isArray(dip.status)) return;
  for (let x = 0; x < dip.n; x++) if (x !== id) dip.status[id * dip.n + x] = dip.status[x * dip.n + id] = 'neutral';
  if (dip.vassalOf) {
    dip.vassalOf[id] = -1;
    for (let v = 0; v < dip.n; v++) if (dip.vassalOf[v] === id) dip.vassalOf[v] = -1;
  }
}

// захват укрепления победителем: город переходит целиком; столица — земли и постройки в радиусе, двор переезжает
// в другой город побеждённого, а если городов нет — королевство капитулирует и выбывает из игры
function captureHold(h, map, st, econs, W, dip, events) {
  const loserId = h.owner, winner = h.obj.attacker;
  if (winner == null || winner === loserId || !econs[winner]) return;
  const loser = econs[loserId], win = econs[winner], kingdom = st.countries[loserId].name;
  const gm = gateMaxOf(h.lv);
  const ruined = () => ({ x: h.x, y: h.y, lv: h.lv, captured: true, capHp: Math.round(h.keepMax * 0.35), gateMax: gm, gateHp: Math.round(gm * 0.25) });
  if (!h.isCap) {                                            // обычный город
    loser.cities = loser.cities.filter(c => c !== h.obj);
    win.cities.push(ruined());
    events.push({ type: 'city', winner, loser: loserId, kingdom });
    st.version++;
    return;
  }
  const near = (x, y, r) => Math.hypot(x - h.x, y - h.y) <= r;
  st.provinces.forEach((p, idx) => { if (st.owner[idx] === loserId && near(p.cx, p.cy, CAPTURE_R)) st.owner[idx] = winner; });
  const stay = [], moved = [];
  for (const b of loser.buildings) (near(b.x, b.y, CAPTURE_R) ? moved : stay).push(b);
  loser.buildings = stay;
  for (const b of moved) { b.owner = winner; b.id = win.nextId++; win.buildings.push(b); }
  win.cities.push(ruined());                                  // бывшая столица остаётся у победителя крупным городом
  const alt = loser.cities.slice().sort((a, b) => b.lv - a.lv)[0];
  if (alt) {                                                  // новый двор: самый сильный город побеждённого
    loser.cities = loser.cities.filter(c => c !== alt);
    loser.castle = Math.min(5, Math.max(1, alt.lv));
    loser.capHp = maxHpOf('castle', loser.castle);
    loser.gateMax = gateMaxOf(loser.castle); loser.gateHp = loser.gateMax;
    W.caps[loserId] = { x: alt.x, y: alt.y };
    const ci = map.provinceAt(alt.x, alt.y);
    st.owner[ci] = loserId;
    Object.assign(st.countries[loserId], { x: alt.x, y: alt.y, capital: ci });
    events.push({ type: 'capital', winner, loser: loserId, kingdom, out: false });
  } else {                                                    // капитуляция
    for (let idx = 0; idx < st.owner.length; idx++) if (st.owner[idx] === loserId) st.owner[idx] = winner;
    for (const b of loser.buildings) { b.owner = winner; b.id = win.nextId++; win.buildings.push(b); }
    loser.buildings = [];
    const trophy = Math.floor(loser.res.gold * 0.5);
    win.res.gold += trophy;
    for (const r of Object.keys(loser.res)) loser.res[r] = 0;
    loser.out = true; st.countries[loserId].out = true;
    for (const s of W.squads) if (s.owner === loserId) s.hp = 0;
    dropRelations(dip, loserId);
    events.push({ type: 'capital', winner, loser: loserId, kingdom, out: true, trophy });
  }
  st.version++;
}

// Размах осаждающих: раз в 0.55–0.85 с (таран реже) отряд бьёт по воротам, донжону или зданию.
// units.js по счётчику swing запускает у каждого бойца поворот к цели, выпад и щепки/пыль.
function swing(W, s, dt, x, y, kind) {
  if (s.swingTick === W.siegeTick) return;                  // за шаг не больше одного размаха
  s.swingTick = W.siegeTick;
  s.swingT = (s.swingT == null ? Math.random() * 0.4 : s.swingT) - dt;
  if (s.swingT > 0) return;
  s.swingT = s.type === 'battering_ram' ? 1.1 : 0.55 + Math.random() * 0.3;
  s.swing = (s.swing || 0) + 1;
  s.swingAt = { x, y, kind };
}

// Разрушение построек: вражеские отряды рядом (при проходе или у цели) крушат здания; у HP <= 0 — руины.
const BUILD_HIT_R = 34;                            // дистанция до здания, с которой отряд его бьёт
const BUILD_MUL = { battering_ram: 5, cavalry: 1.2 };   // тараны и конница крушат сильнее пехоты (по умолчанию 0.6)
export function buildingRuins(econs, W, dt) {
  W.ruinT = (W.ruinT || 0) + dt;
  if (W.ruinT < 0.5) return [];                    // считаем раз в полсекунды, этого достаточно
  const step = W.ruinT; W.ruinT = 0;
  const hostile = W.hostile || ((a, b) => a !== b);
  const events = [];
  for (const e of econs) {
    if (e.out) continue;
    for (const b of e.buildings) {
      if (b.ruined) continue;
      if (b.hp == null) b.hp = maxHpFor(e, b);
      let dmg = 0;
      for (const s of W.squads) {
        if (s.hp <= 0 || !hostile(s.owner, e.id)) continue;
        if (Math.hypot(s.x - b.x, s.y - b.y) > BUILD_HIT_R) continue;
        const T = TYPES[s.type];
        if (T) dmg += T.dps * count(s) * step * 0.5 * (BUILD_MUL[s.type] || 0.6);
      }
      if (dmg > 0) { b.hp -= dmg; b.hitT = 0.4; }
      if (dmg > 0) for (const s of W.squads) if (s.hp > 0 && hostile(s.owner, e.id) && Math.hypot(s.x - b.x, s.y - b.y) <= BUILD_HIT_R) s.bldHit = { x: b.x, y: b.y, t: 0.7 };
      else b.hitT = Math.max(0, (b.hitT || 0) - step);
      if (b.hp <= 0) {
        b.hp = 0; b.ruined = true; b.hitT = 0;
        events.push({ type: 'ruin', owner: e.id, kind: b.kind, name: (BUILDINGS[b.kind] || {}).name || 'Постройка' });
      }
    }
  }
  return events;
}

// Один шаг осады (вызывается после stepWorld). Возвращает { dead: id погибших, events: баннеры и победа }
export function stepSiege(map, st, econs, W, dt, dip) {
  const events = [], fallen = [];
  const hostile = W.hostile || ((a, b) => a !== b);
  const sq = W.squads;
  if (!W.shots) W.shots = [];
  W.siegeTick = (W.siegeTick || 0) + 1;
  for (const s of sq) if (s.bldHit && (s.bldHit.t -= dt) > 0) swing(W, s, dt, s.bldHit.x, s.bldHit.y, 'building');   // здания: размах, пока идёт урон
  let redirects = 6;                                          // переназначений пути за шаг, чтобы не тормозить
  for (const h of holdsOf(econs, W)) {
    const obj = h.obj, owner = h.owner;
    const [gx, gy] = gateIn(h);
    const gateUp = obj.gateHp > 0;
    // 1. тревога и стрелы со стен: по ближайшему врагу в радиусе
    let near = null, bd = Infinity, nEnemy = 0;
    for (const s of sq) {
      if (s.hp <= 0 || !hostile(s.owner, owner)) continue;
      const d = Math.hypot(s.x - h.x, s.y - h.y);
      if (d < ALARM_R) nEnemy++;
      if (d < ALARM_R && d < bd) { bd = d; near = s; }
    }
    const alarm = !!near;
    const blockaded = nEnemy >= BLOCKADE_N;                   // кольцо замкнуто: гарнизон не латает стены
    obj.alarmT = alarm ? ALARM_HOLD : Math.max(0, (obj.alarmT || 0) - dt);
    obj.cool = Math.max(0, (obj.cool || 0) - dt);
    obj.shotT = Math.max(0, (obj.shotT || 0) - dt);
    if (near && obj.alarmT > 0) {
      near.hp -= TOWER_DPS * (TOWERS_BASE + h.lv - 1) * dt;
      if (obj.shotT <= 0 && W.shots) {
        obj.shotT = 0.5;
        W.shots.push({ x0: h.x, y0: h.y - 8, x1: near.x, y1: near.y, life: 0.3, ours: true });
      }
    }
    // 2. гарнизон: тревога поднимает защитников за счёт казны владельца
    if (alarm && obj.cool <= 0) {
      const econ = econs[owner], cost = TROOPS.infantry.cost;
      const guards = sq.reduce((a, s) => a + (s.guard === owner && s.hp > 0 && Math.hypot(s.x - h.x, s.y - h.y) < h.rin + 90 ? 1 : 0), 0);
      if (guards < GUARD_BASE + GUARD_PER_LV * h.lv && canPay(econ, cost)) {
        pay(econ, cost); obj.cool = GUARD_COOL; guardSquad(W, owner, h);
      }
    }
    // 3. удары врагов: по воротам, пока они целы, иначе по донжону
    let hit = false;
    for (const s of sq) {
      if (s.hp <= 0 || !hostile(s.owner, owner)) continue;
      const T = TYPES[s.type];
      if (!T) continue;
      const atk = econs[s.owner];                              // «Осадные инженеры» и «Тяжёлые тараны» — у атакующего
      const dmg = T.dps * count(s) * dt * 0.5 * (s.type === 'battering_ram' ? RAM_SIEGE * techMod(atk, 'ram') : INFANTRY_SIEGE) * techMod(atk, 'siege');
      if (gateUp) {
        if (Math.hypot(s.x - gx, s.y - gy) < GATE_HIT_R) { obj.gateHp -= dmg; hit = true; swing(W, s, dt, gx, gy, 'gate'); }
      } else if (Math.hypot(s.x - h.x, s.y - h.y) < KEEP_HIT_R) {
        obj.capHp -= dmg; obj.attacker = s.owner; hit = true; swing(W, s, dt, h.x, h.y, 'keep');
      }
    }
    obj.hitT = hit ? 0.35 : Math.max(0, (obj.hitT || 0) - dt);
    if (gateUp && obj.gateHp <= 0) { obj.gateHp = 0; events.push({ type: 'gate', owner, kingdom: st.countries[owner].name }); }
    if (obj.capHp <= 0) { obj.capHp = 0; if (obj.attacker != null) fallen.push(h); }
    // 4. ремонт: без врага ворота и донжон восстанавливаются
    if (!alarm && !hit) {
      const r = h.captured ? REGEN_CAPTURED : REGEN;
      obj.gateHp = Math.min(h.gateMax, obj.gateHp + r.gate * dt);
      obj.capHp = Math.min(h.keepMax, obj.capHp + r.keep * dt);
    } else if (!blockaded) {                                   // осада не полная: гарнизон медленно латает ворота и донжон
      obj.gateHp = Math.min(h.gateMax, obj.gateHp + REGEN_SIEGE.gate * dt);
      obj.capHp = Math.min(h.keepMax, obj.capHp + REGEN_SIEGE.keep * dt);
    }
    // 5. враги у стены: внутрь не пускаем, пока ворота целы; подводим их к воротам или к донжону
    const [tx, ty] = gateUp ? gateOut(h) : [h.x, h.y];
    const key = (gateUp ? 'G' : 'K') + owner + ':' + Math.round(h.x) + ',' + Math.round(h.y);
    for (const s of sq) {
      if (s.hp <= 0 || !hostile(s.owner, owner)) continue;
      const dx = s.x - h.x, dy = s.y - h.y, d = Math.hypot(dx, dy);
      if (gateUp && d < h.rin) {
        if (d < 0.01) { s.x = h.x; s.y = h.y + h.rin + 4; } else { const k = (h.rin + 4) / d; s.x = h.x + dx * k; s.y = h.y + dy * k; }
      }
      if (redirects > 0 && d < ALARM_R + 80 && !s.fight) {
        s.siegeT = Math.max(0, (s.siegeT || 0) - dt);
        const far = Math.hypot(s.x - tx, s.y - ty) > 40;
        if (s.siegeKey !== key || (!s.path && far && s.siegeT <= 0)) {
          s.siegeKey = key; s.siegeT = 3; redirects--;
          orderMove(map, W, [s], tx, ty);
        }
      }
    }
  }
  if (W.shots) W.shots = W.shots.filter(sh => !sh.ours || (sh.life -= dt) > 0);
  for (const h of fallen) captureHold(h, map, st, econs, W, dip, events);
  if (fallen.length) {
    if (econs.every((e, i) => i === 0 || e.out)) events.push({ type: 'victory' });
    if (econs[0].out) events.push({ type: 'defeat' });
  }
  events.push(...buildingRuins(econs, W, dt));
  const dead = [];
  for (const s of sq) if (s.hp <= 0) dead.push(s.id);
  if (dead.length) {
    if (W.onLost) for (const s of sq) if (s.hp <= 0) W.onLost(s.owner);
    W.squads = sq.filter(s => s.hp > 0);
  }
  return { dead, events };
}

// ---------- отрисовка: полоски HP, трещины, искры, руины ворот, тревожное кольцо ----------
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

function bar(ctx, x, y, w, f) {
  f = Math.max(0, Math.min(1, f));
  ctx.fillStyle = 'rgba(8,10,6,0.78)'; ctx.fillRect(x - w / 2, y, w, 6);
  ctx.fillStyle = f > 0.5 ? '#5fd35f' : f > 0.25 ? '#f0c443' : '#e5484d';
  ctx.fillRect(x - w / 2 + 1, y + 1, Math.max(0, (w - 2) * f), 4);
  ctx.strokeStyle = 'rgba(235,225,190,0.75)'; ctx.lineWidth = 1; ctx.strokeRect(x - w / 2 + 0.5, y + 0.5, w - 1, 5);
}

function cracks(ctx, x, y, gw, sc, seed) {
  ctx.strokeStyle = 'rgba(16,14,12,0.85)'; ctx.lineWidth = 1; ctx.lineCap = 'round';
  for (let k = 0; k < 3; k++) {
    let px = x + (hash(seed + k) - 0.5) * gw * 1.4, py = y - 6 * sc;
    ctx.beginPath(); ctx.moveTo(px, py);
    for (let s = 0; s < 3; s++) { px += (hash(seed * 5 + k * 3 + s) - 0.5) * 9 * sc; py += (4 + hash(seed + s) * 3) * sc; ctx.lineTo(px, py); }
    ctx.stroke();
  }
}

function sparks(ctx, x, y, gw, sc, t, k, seed) {
  for (let i = 0; i < 6; i++) {
    const a = hash(i + t * 13 + seed) * TAU, d = gw * 0.5 * hash(i * 3 + t * 7);
    ctx.fillStyle = `rgba(255,${190 + ((hash(i + seed) * 60) | 0)},80,${k})`;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y - 6 * sc + Math.sin(a) * d * 0.4, 1.4, 0, TAU); ctx.fill();
  }
}

function ruin(ctx, x, y, gw, sc, t, seed) {
  ctx.fillStyle = '#17150f';
  ctx.fillRect(x - gw, y - 6 * sc - 1, gw * 2, 12 * sc + 2);                      // пролом в стене
  for (let i = 0; i < 9; i++) {
    const a = hash(seed + i) * TAU, d = gw * (0.2 + hash(seed * 3 + i) * 0.9), r = 1.5 + hash(seed + i * 7) * 2.5;
    ctx.fillStyle = i % 3 ? '#6f6a62' : '#4c4943';
    ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.5 + 4 * sc, r, r * 0.7, a, 0, TAU); ctx.fill();
  }
  for (let k = 0; k < 4; k++) {                                                   // дым над проломом
    const u = (t * 0.22 + k / 4 + hash(seed + k)) % 1;
    ctx.fillStyle = `rgba(92,90,86,${(1 - u) * 0.45})`;
    ctx.beginPath(); ctx.arc(x + Math.sin(u * 5 + k) * 4 + u * 6, y - u * 26 * sc - 4, 3 + u * 6, 0, TAU); ctx.fill();
  }
}

// Полоски HP над воротами и донжоном, руины ворот, трещины и искры. Экранные размеры, мировая геометрия.
export function drawHolds(ctx, cam, dpr, econs, W, t) {
  const sc = cam.scale;
  const S = (x, y) => [(x - cam.x) * sc + cam.viewW / 2, (y - cam.y) * sc + cam.viewH / 2];
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const h of holdsOf(econs, W)) {
    const obj = h.obj, [cx, cy] = S(h.x, h.y), m = (h.wallR + 80) * sc;
    if (cx < -m || cy < -m || cx > cam.viewW + m || cy > cam.viewH + m) continue;
    const [gx, gy] = S(h.x, h.y + h.rin), gw = h.gateHalf * sc, R = h.wallR * sc;
    const seed = Math.round(h.x * 7 + h.y * 3);
    if (obj.alarmT > 0) {                                                         // тревога: пульсирующее кольцо
      ctx.setLineDash([8, 6]); ctx.lineDashOffset = -t * 20; ctx.lineWidth = 2;
      ctx.strokeStyle = `rgba(230,70,50,${0.35 + 0.25 * Math.sin(t * 6)})`;
      ctx.beginPath(); ctx.arc(cx, cy, R + 8 * sc, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    }
    if (obj.gateHp <= 0) ruin(ctx, gx, gy, gw, sc, t, seed);
    else {
      if (obj.hitT > 0) sparks(ctx, gx, gy, gw, sc, t, Math.min(1, obj.hitT / 0.35), seed);
      if (obj.gateHp < h.gateMax * 0.5) cracks(ctx, gx, gy, gw, sc, seed);
    }
    if (obj.gateHp < h.gateMax) bar(ctx, gx, gy + 12 * sc + 4, 44, obj.gateHp / h.gateMax);
    if (obj.capHp < h.keepMax) bar(ctx, cx, cy - R - 14, 72, obj.capHp / h.keepMax);
  }
  ctx.restore();
}
