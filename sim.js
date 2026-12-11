// Симуляция боя и башенной обороны (ТД). Без DOM: фиксированный шаг, один seed — один бой.
import { WORLD_W, WORLD_H } from './map.js?v=351';
import { hostile as dipHostile } from './diplomacy.js?v=351';
import { fortFire } from './forts.js?v=351';

export const DT = 0.05;
export const TOTAL_WAVES = 8;
export const BASE_X = WORLD_W / 2;
export const BASE_Y = WORLD_H - 90;
export const BASE_R = 60;

const AGGRO = 420;       // наступающие отряды видят врага на этом расстоянии
const HOLD_AGGRO = 300;  // стоящие отряды атакуют в этом радиусе
const TREE_CELL = 64;    // ячейка для подсчёта укрытия в лесу
const WAVE_GAP = 25;     // секунд между волнами
const SPAWN_Y = 60;
const ROUTE_AT = 20;     // ниже этой морали отряд бежит
const ROUTE_END = 45;    // выше этой морали бегство прекращается
const TIME_LIMIT = 240;

const PLAYER_ARMY = ['infantry', 'infantry', 'infantry', 'sniper', 'cavalry', 'artillery', 'tank'];
const ENEMY_ARMY = ['infantry', 'infantry', 'cavalry', 'cavalry', 'sniper', 'artillery', 'tank'];
const WAVE_POOLS = [
  ['infantry', 'infantry', 'sniper'],
  ['infantry', 'cavalry', 'sniper'],
  ['infantry', 'cavalry', 'artillery', 'sniper'],
  ['cavalry', 'artillery', 'tank', 'sniper', 'infantry'],
];

// n — точек в отряде, hp — прочность одной точки, dps — урон одной точки в секунду, dot — радиус точки на экране
export const TYPES = {
  infantry:  { name: 'Пехота',     n: 20, hp: 10,  dps: 2.2, range: 70,  speed: 45,  armor: 0,   dot: 7,   cost: 1 },
  sniper:    { name: 'Снайперы',   n: 6,  hp: 6,   dps: 4.5, range: 200, speed: 32,  armor: 0,   dot: 5.5, cost: 2 },
  cavalry:   { name: 'Конница',    n: 8,  hp: 14,  dps: 3.2, range: 36,  speed: 105, armor: 0,   dot: 8,   cost: 2 },
  artillery: { name: 'Артиллерия', n: 3,  hp: 30,  dps: 9,   range: 260, speed: 22,  armor: 0.1, dot: 10,  cost: 3, splash: 45 },
  tank:      { name: 'Танк',       n: 2,  hp: 120, dps: 10,  range: 110, speed: 38,  armor: 0.5, dot: 13,  cost: 4 },
};

export const TOWERS = {
  gun:    { name: 'Пулемёт',   cost: 60,  range: 150, rate: 6,   dmg: 6,  splash: 0,  slow: false, hp: 200 },
  cannon: { name: 'Пушка',     cost: 120, range: 230, rate: 0.8, dmg: 30, splash: 40, slow: false, hp: 260 },
  frost:  { name: 'Заморозка', cost: 90,  range: 120, rate: 1.5, dmg: 3,  splash: 0,  slow: true,  hp: 200 },
};

export const count = s => (s.hp > 0 ? Math.max(1, Math.ceil(s.hp / TYPES[s.type].hp)) : 0);
export const foot = s => 12 + Math.sqrt(count(s)) * 7; // радиус, который занимает отряд

const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const angDiff = (a, b) => {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
};

// Генератор случайных чисел (mulberry32)
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Ближайшая точка отрезка-бревна к (px, py)
function segClosest(px, py, sg) {
  const dx = sg.bx - sg.ax, dy = sg.by - sg.ay;
  const L2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - sg.ax) * dx + (py - sg.ay) * dy) / L2));
  return [sg.ax + dx * t, sg.ay + dy * t];
}

// Отряд не проходит сквозь брёвна и пни, и не выходит за карту
function resolve(state, s) {
  const r = foot(s) * 0.6;
  for (const sg of state.segs) {
    const [cx, cy] = segClosest(s.x, s.y, sg);
    const need = r + sg.r, ox = s.x - cx, oy = s.y - cy, d = Math.hypot(ox, oy);
    if (d < need) {
      if (d < 1e-6) s.x += need;
      else { s.x = cx + ox / d * need; s.y = cy + oy / d * need; }
    }
  }
  for (const c of state.circles) {
    const ox = s.x - c.x, oy = s.y - c.y, d = Math.hypot(ox, oy), need = r + c.r;
    if (d < need) {
      if (d < 1e-6) s.x += need;
      else { s.x = c.x + ox / d * need; s.y = c.y + oy / d * need; }
    }
  }
  s.x = Math.max(r, Math.min(WORLD_W - r, s.x));
  s.y = Math.max(r, Math.min(WORLD_H - r, s.y));
}

// Укрытие: чем больше деревьев рядом, тем меньше урона (до 45%)
function coverAt(state, x, y) {
  const cx = Math.floor(x / TREE_CELL), cy = Math.floor(y / TREE_CELL);
  let n = 0;
  for (let j = Math.max(0, cy - 1); j <= Math.min(state.cols - 1, cy + 1); j++) {
    for (let i = Math.max(0, cx - 1); i <= Math.min(state.cols - 1, cx + 1); i++) {
      n += state.treeCells[j * state.cols + i];
    }
  }
  return Math.min(0.45, n / 300);
}

function addSquad(state, team, type, x, y) {
  const T = TYPES[type];
  const s = {
    id: state.nextId++, team, type, x, y,
    face: team === 0 ? 0 : Math.PI, faceMove: 0,
    hp: T.n * T.hp, maxHp: T.n * T.hp, morale: 100,
    route: false, hold: team === 0,      // игрок по умолчанию стоит, ИИ наступает
    order: null, target: null,
    cover: 0, coverT: 0, aggroT: 0, slow: 0, charged: false,
    path: [], pathGoal: null, pathT: 0,
    moving: false, spd: 0, dead: false,
  };
  state.squads.push(s);
  resolve(state, s);
  return s;
}

function spawnArmy(state, team, list, x0) {
  list.forEach((type, i) => {
    const y = 330 + (i + 0.5) * (1400 / list.length) + (state.rand() - 0.5) * 60;
    addSquad(state, team, type, x0 + (state.rand() - 0.5) * 60, y);
  });
}

// дипломатия: команды боя соответствуют странам owners[team]; не воюющие страны не атакуют друг друга
export function bindDiplomacy(state, dip, owners = [0, 1]) {
  state.friendly = (a, b) => !dipHostile(dip, owners[a], owners[b]);
}

export function createSim({ seed = 1, mode = 'battle', terrain }) {
  const state = {
    mode, t: 0, rand: rng(seed), squads: [], towers: [], nextId: 1,
    segs: [], circles: [], cols: Math.ceil(WORLD_W / TREE_CELL), treeCells: null,
    base: null, gold: 0, wave: 0, waveTimer: 4, over: null,
  };
  for (const l of terrain.logs) {
    const h = l.len / 2 - l.w / 2;
    const dx = Math.cos(l.ang) * h, dy = Math.sin(l.ang) * h;
    state.segs.push({ ax: l.x - dx, ay: l.y - dy, bx: l.x + dx, by: l.y + dy, r: l.w / 2 });
  }
  for (const s of terrain.stumps) state.circles.push({ x: s.x, y: s.y, r: s.r });
  buildNav(state);
  state.treeCells = new Int16Array(state.cols * state.cols);
  for (const t of terrain.trees) {
    const cx = Math.min(state.cols - 1, Math.floor(t.x / TREE_CELL));
    const cy = Math.min(state.cols - 1, Math.floor(t.y / TREE_CELL));
    state.treeCells[cy * state.cols + cx]++;
  }
  if (mode === 'battle') {
    spawnArmy(state, 0, PLAYER_ARMY, 260);
    spawnArmy(state, 1, ENEMY_ARMY, WORLD_W - 260);
  } else {
    state.base = { x: BASE_X, y: BASE_Y, hp: 200 };
    state.gold = 260;
  }
  return state;
}

function nearestEnemy(state, s, maxD) {
  let best = null, bd = maxD;
  for (const o of state.squads) {
    if (o.dead || o.team === s.team || (state.friendly && state.friendly(s.team, o.team))) continue;
    const d = dist(s.x, s.y, o.x, o.y);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

// Урон с учётом брони и укрытия
function applyHit(s, raw) {
  const T = TYPES[s.type];
  const d = raw * (1 - T.armor) * (1 - s.cover * 0.6);
  s.hp -= d;
  s.morale -= (d / s.maxHp) * 60;
  if (s.hp <= 0) s.dead = true;
}

// Удар с фланга или сзади усиливает урон: спереди ×1, сбоку ×1.3, сзади ×1.7
function flankMult(src, tgt) {
  const diff = angDiff(Math.atan2(src.y - tgt.y, src.x - tgt.x), tgt.face);
  return diff < Math.PI / 3 ? 1 : diff < (2 * Math.PI) / 3 ? 1.3 : 1.7;
}

function fire(state, s, tgt, raw) {
  const d = raw * flankMult(s, tgt);
  applyHit(tgt, d);
  const splash = TYPES[s.type].splash;
  if (!splash) return;
  for (const o of state.squads) {
    if (o.dead || o === tgt || o.team !== tgt.team) continue;
    if (dist(tgt.x, tgt.y, o.x, o.y) < splash) applyHit(o, d * 0.5);
  }
}

function fireAtTower(state, s, n, dt) {
  const T = TYPES[s.type];
  for (const t of state.towers) {
    if (dist(s.x, s.y, t.x, t.y) < T.range) { t.hp -= n * T.dps * dt; return; }
  }
}

const NAV = 32;                    // шаг сетки пути, px
const NN = WORLD_W / NAV;          // клеток по стороне
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

// Клетки, куда нельзя ставить отряд: рядом с брёвнами и пнями
function buildNav(state) {
  state.nav = new Uint8Array(NN * NN);
  for (let j = 0; j < NN; j++) {
    for (let i = 0; i < NN; i++) {
      const x = (i + 0.5) * NAV, y = (j + 0.5) * NAV;
      let blocked = false;
      for (const sg of state.segs) {
        const [cx, cy] = segClosest(x, y, sg);
        if (Math.hypot(x - cx, y - cy) < sg.r + 34) { blocked = true; break; }
      }
      if (!blocked) {
        for (const c of state.circles) {
          if (Math.hypot(x - c.x, y - c.y) < c.r + 34) { blocked = true; break; }
        }
      }
      state.nav[j * NN + i] = blocked ? 1 : 0;
    }
  }
}

// Путь по сетке (BFS). Если цель закрыта препятствием, путь ведёт к ближайшей доступной клетке
function findPath(state, sx, sy, gx, gy) {
  const nav = state.nav;
  const cl = v => Math.max(0, Math.min(NN - 1, Math.floor(v / NAV)));
  const start = cl(sy) * NN + cl(sx);
  const goal = cl(gy) * NN + cl(gx);
  const prev = new Int32Array(NN * NN).fill(-1);
  const queue = new Int32Array(NN * NN);
  let head = 0, tail = 0;
  queue[tail++] = start;
  prev[start] = start;
  let best = start, bestD = Infinity;
  while (head < tail) {
    const cur = queue[head++];
    const ci = cur % NN, cj = (cur - ci) / NN;
    if (cur === goal) { best = cur; break; }
    const dd = (ci * NAV + NAV / 2 - gx) ** 2 + (cj * NAV + NAV / 2 - gy) ** 2;
    if (dd < bestD) { bestD = dd; best = cur; }
    for (const [di, dj] of DIRS) {
      const ni = ci + di, nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= NN || nj >= NN) continue;
      const nxt = nj * NN + ni;
      if (prev[nxt] !== -1 || nav[nxt]) continue;
      if (di && dj && (nav[cj * NN + ni] || nav[nj * NN + ci])) continue; // без срезания углов
      prev[nxt] = cur;
      queue[tail++] = nxt;
    }
  }
  const path = [];
  for (let c = best; c !== start; c = prev[c]) {
    const ci = c % NN, cj = (c - ci) / NN;
    path.push({ x: ci * NAV + NAV / 2, y: cj * NAV + NAV / 2 });
  }
  return path.reverse();
}

// Движение к цели по пути: путь пересчитывается, если цель сдвинулась или путь устарел
function navigate(state, s, gx, gy, dt, speed) {
  s.pathT -= dt;
  const pg = s.pathGoal;
  if (!pg || s.pathT <= 0 || Math.hypot(pg.x - gx, pg.y - gy) > 96) {
    s.path = findPath(state, s.x, s.y, gx, gy);
    s.pathGoal = { x: gx, y: gy };
    s.pathT = 1.5;
  }
  while (s.path.length && Math.hypot(s.path[0].x - s.x, s.path[0].y - s.y) < 12) s.path.shift();
  const next = s.path.length ? s.path[0] : { x: gx, y: gy };
  const dx = next.x - s.x, dy = next.y - s.y, d = Math.hypot(dx, dy);
  if (d < 0.5) return;
  const st = Math.min(d, speed * dt);
  s.x += dx / d * st;
  s.y += dy / d * st;
  s.moving = true;
  s.spd = st / dt;
  s.faceMove = Math.atan2(dy, dx);
}

function updateSquad(state, s, dt) {
  const T = TYPES[s.type];
  const n = count(s);
  s.slow = Math.max(0, s.slow - dt);
  s.coverT -= dt;
  if (s.coverT <= 0) { s.cover = coverAt(state, s.x, s.y); s.coverT = 0.5; }

  // цель обновляется раз в 0.25 с, пока текущая цель не ушла слишком далеко
  s.aggroT -= dt;
  if (s.aggroT <= 0) {
    s.aggroT = 0.25;
    const lim = s.hold ? HOLD_AGGRO * 1.3 : AGGRO * 1.5;
    if (!(s.target && !s.target.dead && dist(s.x, s.y, s.target.x, s.target.y) < lim)) {
      s.target = nearestEnemy(state, s, s.hold ? HOLD_AGGRO : AGGRO);
    }
  }

  // мораль: растёт, когда врагов нет рядом
  const near = nearestEnemy(state, s, 300);
  s.morale = Math.max(0, Math.min(100, s.morale + (near ? 0.5 : 3) * dt));
  if (!s.route && s.morale <= ROUTE_AT) s.route = true;
  else if (s.route && s.morale >= ROUTE_END) s.route = false;

  // куда идти
  let gx = null, gy = null;
  let speed = T.speed * (s.slow > 0 ? 0.5 : 1);
  if (s.route) {
    if (near) {
      const a = Math.atan2(s.y - near.y, s.x - near.x);
      gx = s.x + Math.cos(a) * 300; gy = s.y + Math.sin(a) * 300;
    }
    speed *= 1.3;
  } else if (s.order) {
    gx = s.order.x; gy = s.order.y;
    if (dist(s.x, s.y, gx, gy) < 8) s.order = null;
  } else if (s.target) {
    if (dist(s.x, s.y, s.target.x, s.target.y) > T.range * 0.9) { gx = s.target.x; gy = s.target.y; }
  } else if (!s.hold) {
    const e = nearestEnemy(state, s, Infinity);
    if (e) { gx = e.x; gy = e.y; }
  }

  s.moving = false;
  if (gx !== null) navigate(state, s, gx, gy, dt, speed);
  resolve(state, s);

  // огонь: цель-приказ, если в радиусе, иначе ближайший враг в радиусе (стреляют и на ходу)
  const reach = T.range + 12;
  let tgt = s.target && !s.target.dead && dist(s.x, s.y, s.target.x, s.target.y) <= reach ? s.target : null;
  if (!tgt) tgt = nearestEnemy(state, s, reach);
  if (!s.route && tgt) {
    s.face = Math.atan2(tgt.y - s.y, tgt.x - s.x);
    if (s.type === 'cavalry' && !s.charged && s.moving && s.spd > 60) {
      fire(state, s, tgt, n * T.dps * 2.5); // разгон: один сильный удар
      s.charged = true;
    } else {
      fire(state, s, tgt, n * T.dps * dt * (0.6 + 0.4 * s.morale / 100));
    }
  } else {
    if (!tgt) s.charged = false;
    if (!s.route && !tgt && state.mode === 'td' && s.team === 1) fireAtTower(state, s, n, dt);
    if (s.moving) s.face = s.faceMove;
  }
}

function separate(state) {
  const L = state.squads;
  for (let i = 0; i < L.length; i++) {
    const a = L[i];
    if (a.dead) continue;
    for (let j = i + 1; j < L.length; j++) {
      const b = L[j];
      if (b.dead) continue;
      const need = (foot(a) + foot(b)) * 0.8;
      const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
      if (d < need && d > 1e-6) {
        const k = (need - d) / d * 0.5;
        a.x += dx * k; a.y += dy * k;
        b.x -= dx * k; b.y -= dy * k;
      }
    }
  }
  for (const s of L) if (!s.dead) resolve(state, s);
}

function updateTower(state, t, dt) {
  const K = TOWERS[t.kind];
  t.cd -= dt;
  if (t.cd > 0) return;
  let best = null, bd = K.range;
  for (const s of state.squads) {
    if (s.team !== 1 || s.dead) continue;
    const d = dist(t.x, t.y, s.x, s.y);
    if (d < bd) { bd = d; best = s; }
  }
  if (!best) return;
  t.cd = 1 / K.rate;
  applyHit(best, K.dmg);
  if (K.splash) {
    for (const s of state.squads) {
      if (s !== best && s.team === 1 && !s.dead && dist(best.x, best.y, s.x, s.y) < K.splash) {
        applyHit(s, K.dmg * 0.5);
      }
    }
  }
  if (K.slow) best.slow = 2;
}

const WAVE_TYPE_POOLS = WAVE_POOLS;

function updateWaves(state, dt) {
  if (state.wave >= TOTAL_WAVES) return;
  state.waveTimer -= dt;
  if (state.waveTimer > 0) return;
  state.waveTimer = WAVE_GAP;
  const pool = WAVE_TYPE_POOLS[Math.min(WAVE_TYPE_POOLS.length - 1, Math.floor(state.wave / 2))];
  const size = 2 + state.wave;
  for (let i = 0; i < size; i++) {
    const type = pool[Math.floor(state.rand() * pool.length)];
    const s = addSquad(state, 1, type,
      200 + (i % 9) * 200 + (state.rand() - 0.5) * 40, SPAWN_Y + Math.floor(i / 9) * 60);
    s.order = { x: BASE_X, y: BASE_Y };
  }
  state.wave++;
}

function cleanup(state) {
  if (state.mode === 'td') {
    for (const s of state.squads) if (s.dead && s.team === 1) state.gold += TYPES[s.type].cost * 12;
  }
  state.squads = state.squads.filter(s => !s.dead);
  state.towers = state.towers.filter(t => t.hp > 0);
}

function checkOver(state) {
  if (state.over) return;
  if (state.mode === 'battle') {
    const a = state.squads.some(s => s.team === 0);
    const b = state.squads.some(s => s.team === 1);
    if (!a || !b) state.over = a ? 'player' : b ? 'enemy' : 'draw';
    else if (state.t > TIME_LIMIT) state.over = 'timeout';
  } else {
    if (state.base.hp <= 0) state.over = 'lose';
    else if (state.wave >= TOTAL_WAVES && !state.squads.some(s => s.team === 1)) state.over = 'win';
  }
}

export function step(state, dt = DT) {
  if (state.over) return;
  state.t += dt;
  if (state.mode === 'td') updateWaves(state, dt);
  for (const s of state.squads) if (!s.dead) updateSquad(state, s, dt);
  if (state.mode === 'td') {
    for (const t of state.towers) updateTower(state, t, dt);
    for (const s of state.squads) {
      if (s.dead || s.team !== 1) continue;
      if (dist(s.x, s.y, BASE_X, BASE_Y) < BASE_R + foot(s)) {
        state.base.hp -= count(s) * 0.25 * dt;
        s.order = null;
      }
    }
  }
  if (state.forts) for (const f of state.forts) {       // форты боевой симуляции: { x, y, team }
    fortFire(f, state.squads, o => o.team !== f.team && !(state.friendly && state.friendly(f.team, o.team)), (o, d) => applyHit(o, d), dt);
  }
  separate(state);
  cleanup(state);
  checkOver(state);
}

// Строительство башни (только ТД). Возвращает { ok, reason }
export function build(state, kind, x, y) {
  if (state.mode !== 'td') return { ok: false, reason: 'строить можно только в ТД' };
  const K = TOWERS[kind];
  if (!K) return { ok: false, reason: 'нет такой башни' };
  if (state.gold < K.cost) return { ok: false, reason: 'мало золота' };
  if (x < 40 || y < 40 || x > WORLD_W - 40 || y > WORLD_H - 40) return { ok: false, reason: 'слишком близко к краю' };
  if (dist(x, y, BASE_X, BASE_Y) < BASE_R + 60) return { ok: false, reason: 'слишком близко к базе' };
  for (const c of state.circles) {
    if (dist(x, y, c.x, c.y) < c.r + 40) return { ok: false, reason: 'место занято препятствием' };
  }
  for (const sg of state.segs) {
    const [cx, cy] = segClosest(x, y, sg);
    if (dist(x, y, cx, cy) < sg.r + 40) return { ok: false, reason: 'место занято препятствием' };
  }
  for (const t of state.towers) {
    if (dist(x, y, t.x, t.y) < 60) return { ok: false, reason: 'здесь уже башня' };
  }
  state.gold -= K.cost;
  state.towers.push({ kind, x, y, hp: K.hp, cd: 0 });
  return { ok: true };
}

// Приказы игрока: { type: 'move' | 'attack' | 'build', ... }
export function command(state, cmd) {
  if (state.over) return { ok: false, reason: 'бой окончен' };
  if (cmd.type === 'build') return build(state, cmd.kind, cmd.x, cmd.y);
  const ids = new Set(cmd.ids);
  const mine = state.squads.filter(s => s.team === 0 && ids.has(s.id));
  if (cmd.type === 'move') {
    for (const s of mine) { s.order = { x: cmd.x, y: cmd.y }; s.target = null; }
  } else if (cmd.type === 'attack') {
    const t = state.squads.find(s => s.id === cmd.target && s.team === 1 && !s.dead);
    if (t) for (const s of mine) { s.order = null; s.target = t; }
  }
  return { ok: true };
}

// Форт в боевой симуляции: стреляет по вражеским отрядам (18 урона раз в 1.5 с, радиус 165 px)
export function addFort(state, team, x, y) { (state.forts || (state.forts = [])).push({ team, x, y, cd: 0 }); }
