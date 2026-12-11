// Интерфейс дипломатии: окно страны (герб, сила, казна, шкала отношений, 6 действий) и компактные плашки
// обоснования войны сверху экрана. Логика — в diplomacy.js. Окно обновляется на месте, поэтому списки не сбрасываются.
import { COLORS } from './strategy.js?v=410';
import {
  statusOf, relOf, casusOf, truceLeft, warTime, cooldownLeft, strength, ratio, borderCities, cityName, fmtTime,
  chancePeace, chanceAlliance, chanceVassal, chanceTerritory, chanceTrade,
  startCasus, declareWar, proposePeace, proposeAlliance, breakAlliance, sendAid, demandVassal, demandTerritory, giveTerritory, proposeTrade, breakTrade,
  STATUS_NAME, CASUS_COST, CASUS_TIME, PEACE_AFTER, allyMinRel, vassalNeed, TRIBUTE, AID_GOLD, AID_RES, AID_REL, GIVE_REL, DAY_SEC, TRADE_GOLD, TRADE_REL, ROLE_NAME, ROLE_DESC, THREAT_LIM,
} from './diplomacy.js?v=410';

const rgb = id => `rgb(${COLORS[id % COLORS.length].join(',')})`;
// как бот видит отношения: Враг / Нейтралитет / Торговый партнёр / Союзник / Вассал
const relWord = (s, rel) => s === 'war' ? 'Враг' : s === 'alliance' ? 'Союзник' : s === 'trade' ? 'Торговый партнёр' : s === 'vassal' ? 'Вассал' : rel <= -30 ? 'Враг' : 'Нейтралитет';
export const flag = (id, w = 22) =>
  `<svg class="flag" width="${w}" height="${Math.round(w * 0.82)}" viewBox="0 0 22 18" aria-hidden="true"><path d="M3 17V1" stroke="#d9cfb8" stroke-width="2" stroke-linecap="round"/><path d="M3 2h17l-3.5 4.5L20 11H3z" fill="${rgb(id)}" stroke="#0c0d0f" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
const shield = id =>
  `<svg viewBox="0 0 48 56" width="48" height="56" aria-hidden="true"><path d="M4 4h40v26c0 12-10 20-20 24C14 50 4 42 4 30z" fill="${rgb(id)}" stroke="#b8955a" stroke-width="3" stroke-linejoin="round"/><path d="M24 8v42M8 22h32" stroke="rgba(255,243,196,.55)" stroke-width="3"/><circle cx="24" cy="22" r="5" fill="#d9cfb8" stroke="#0c0d0f" stroke-width="1.5"/></svg>`;

const ROWS = [['war', 'Война'], ['ally', 'Альянс'], ['trade', 'Торговля'], ['aid', 'Помощь'], ['vas', 'Дань'], ['terr', 'Территория'], ['give', 'Передача']];

export function createDipView({ $, ctx, toast, onChange }) {
  const root = $('dip'), chips = $('cbs');
  let target = 1, open = false, aidMode = 'gold', lastChips = '', lastUpd = 0;
  const el = {};

  root.innerHTML = `<div class="card dipcard">
    <button class="x" aria-label="Закрыть">✕</button>
    <div class="dh"><div class="coa"></div><div class="dn"><select class="dsel"></select><span class="dst"></span><span class="drole" style="display:block;font-size:12px;opacity:.85;margin-top:2px"></span></div></div>
    <div class="dstats"><span class="sa"></span><span class="sg"></span></div><div class="pw" title="Военная мощь: синяя — ваша, красная — их"><i class="me"></i><i class="them"></i></div>
    <div class="rel"><div class="rbar"><i class="mid"></i><b class="pt"></b></div><div class="rv"><span>−100</span><b class="rn"></b><span>+100</span></div></div>
    <div class="acts">${ROWS.map(([k]) => `<div class="act" data-k="${k}"><div class="at"><b></b><small></small><span class="pick"></span></div><span class="pc"></span><button></button></div>`).join('')}</div>
  </div>`;
  const q = s => root.querySelector(s);
  Object.assign(el, { coa: q('.coa'), sel: q('.dsel'), st: q('.dst'), role: q('.drole'), sa: q('.sa'), sg: q('.sg'), pt: q('.pt'), rn: q('.rn'), pwMe: q('.pw .me'), pwThem: q('.pw .them') });
  for (const [k] of ROWS) {
    const r = root.querySelector(`.act[data-k="${k}"]`);
    el[k] = { row: r, t: r.querySelector('b'), h: r.querySelector('small'), p: r.querySelector('.pc'), b: r.querySelector('button'), pick: r.querySelector('.pick') };
  }
  el.aid.pick.innerHTML = `<select class="amode"><option value="gold">${AID_GOLD} золота</option><option value="res">${AID_RES} ресурсов</option></select>`;
  el.aid.pick.querySelector('select').onchange = e => { aidMode = e.target.value; };
  el.terr.pick.innerHTML = '<select></select>'; el.give.pick.innerHTML = '<select></select>';
  const terrSel = el.terr.pick.firstChild, giveSel = el.give.pick.firstChild;

  q('.x').onclick = () => close();
  root.addEventListener('pointerdown', e => { if (e.target === root) close(); });
  el.sel.onchange = e => { target = Number(e.target.value); update(true); };

  const C = () => ctx();
  const run = res => { toast(res.ok ? res.msg : res.reason, !res.ok); if (res.ok) onChange && onChange(); update(true); };
  el.war.b.onclick = () => {
    const { st } = C(), d = st.dip, s = statusOf(d, 0, target), cb = casusOf(d, 0, target);
    if (s === 'war') run(proposePeace(d, C(), 0, target));
    else if (cb.phase === 'ready') run(declareWar(d, C(), 0, target));
    else run(startCasus(d, C(), 0, target));
  };
  el.ally.b.onclick = () => { const { st } = C(), d = st.dip; run(statusOf(d, 0, target) === 'alliance' ? breakAlliance(d, C(), 0, target) : proposeAlliance(d, C(), 0, target)); };
  el.trade.b.onclick = () => { const { st } = C(), d = st.dip; run(statusOf(d, 0, target) === 'trade' ? breakTrade(d, C(), 0, target) : proposeTrade(d, C(), 0, target)); };
  el.aid.b.onclick = () => run(sendAid(C().st.dip, C(), 0, target, aidMode));
  el.vas.b.onclick = () => run(demandVassal(C().st.dip, C(), 0, target));
  el.terr.b.onclick = () => { if (terrSel.value) run(demandTerritory(C().st.dip, C(), 0, target, Number(terrSel.value))); };
  el.give.b.onclick = () => { if (giveSel.value) run(giveTerritory(C().st.dip, C(), 0, target, Number(giveSel.value))); };

  function fillSel(sel, list, st) {
    const key = list.join(',');
    if (sel.dataset.key === key) return;
    const cur = sel.value;
    sel.dataset.key = key;
    sel.innerHTML = list.map(i => `<option value="${i}">${cityName(st, i)}</option>`).join('');
    if (list.includes(Number(cur))) sel.value = cur;
  }
  function set(r, title, hint, pc, btn, on) {
    if (r.t.textContent !== title) r.t.textContent = title;
    if (r.h.textContent !== hint) r.h.textContent = hint;
    r.p.textContent = pc === null ? '—' : pc + '%';
    r.p.classList.toggle('hi', pc !== null && pc >= 60); r.p.classList.toggle('lo', pc !== null && pc < 30);
    if (r.b.textContent !== btn) r.b.textContent = btn;
    r.b.disabled = !on;
  }

  function update() {
    if (!open) return;
    const c = C();
    if (!c.st || !c.st.dip) return;
    const { st, econs } = c, d = st.dip, t = target, e = econs[t], me = econs[0];
    if (el.sel.dataset.n !== String(st.countries.length)) {
      el.sel.dataset.n = String(st.countries.length);
      el.sel.innerHTML = st.countries.filter(x => x.id !== 0).map(x => `<option value="${x.id}">${x.name}</option>`).join('');
    }
    el.sel.value = String(t);
    if (el.coa.dataset.id !== String(t)) { el.coa.dataset.id = String(t); el.coa.innerHTML = shield(t); }
    const s = statusOf(d, 0, t), rel = Math.round(relOf(d, 0, t));
    el.st.textContent = (relWord(s, rel) === STATUS_NAME[s] ? STATUS_NAME[s] : relWord(s, rel) + ' · ' + STATUS_NAME[s]) + (s === 'truce' ? ' · ' + fmtTime(truceLeft(d, 0, t)) : s === 'war' ? ' · ' + fmtTime(warTime(d, 0, t)) : '') + (d.vassalOf[t] === 0 ? ' (ваш)' : '');
    el.st.className = 'dst s-' + s;
    const role = d.role[t];
    const roleText = role ? `Характер: ${ROLE_NAME[role]}` + (d.threat[t] >= THREAT_LIM ? ' · опасается вашей экспансии' : '') : '';
    if (el.role.textContent !== roleText) el.role.textContent = roleText;
    el.role.title = role ? ROLE_DESC[role] : '';
    const sa = strength(c, t), sm = strength(c, 0), sq = c.W ? c.W.squads.filter(x => x.owner === t).length : 0;
    el.sa.textContent = `Армия ${sa} · отрядов ${sq} · ×${(sa / sm).toFixed(1)} от вашей`;
    const share = sm / ((sa + sm) || 1) * 100; el.pwMe.style.flexBasis = share.toFixed(0) + '%'; el.pwThem.style.flexBasis = (100 - share).toFixed(0) + '%';
    el.sg.textContent = `Казна: ${Math.floor(e.res.gold)} зол · ${Math.floor(e.res.food)} еды · ${Math.floor(e.res.wood)} дер · ${Math.floor(e.res.iron)} жел`;
    el.pt.style.left = (rel + 100) / 2 + '%';
    el.rn.textContent = (rel > 0 ? '+' : rel < 0 ? '−' : '') + Math.abs(rel);
    el.pt.className = 'pt ' + (rel >= allyMinRel(d, 0, t) ? 'good' : rel <= -30 ? 'bad' : '');
    const cdl = k => cooldownLeft(d, k, 0, t);
    const offer = type => d.offers.some(o => o.type === type && o.from === t && o.to === 0);

    // 1. война / мир
    const cb = casusOf(d, 0, t);
    if (s === 'war') {
      const wait = PEACE_AFTER - warTime(d, 0, t);
      set(el.war, offer('peace') ? 'Предложить мир (они просят)' : 'Предложить мир', wait > 0 ? 'Через ' + fmtTime(wait) : cdl('peace') > 0 ? 'Повтор через ' + fmtTime(cdl('peace')) : 'Перемирие на 150 с',
        chancePeace(d, c, 0, t), 'Мир', wait <= 0 && cdl('peace') <= 0);
    } else if (s === 'neutral' && cb.phase === 'ready') set(el.war, 'Объявить войну', 'Окно: ' + fmtTime(cb.left), null, 'Объявить', true);
    else if (s === 'neutral' && cb.phase === 'building') set(el.war, 'Обоснование идёт', `${fmtTime(cb.left)} · ${Math.round((cb.total - cb.left) / DAY_SEC)}/${Math.round(cb.total / DAY_SEC)} д.`, null, 'Идёт…', false);
    else if (s === 'neutral') set(el.war, 'Обосновать войну', `${CASUS_COST} золота · ${fmtTime(CASUS_TIME)} (${CASUS_TIME / DAY_SEC} д.)`, null, 'Начать', me.res.gold >= CASUS_COST);
    else if (s === 'truce') set(el.war, 'Перемирие', 'Война заблокирована: ' + fmtTime(truceLeft(d, 0, t)), null, 'Война', false);
    else set(el.war, s === 'alliance' ? 'Союзник' : 'Вассал', 'Воевать нельзя', null, 'Война', false);

    // 2. альянс
    if (s === 'alliance') set(el.ally, 'Расторгнуть альянс', 'Отношения −15', null, 'Разорвать', true);
    else {
      const ca = chanceAlliance(d, c, 0, t), minRel = allyMinRel(d, 0, t), ok = rel >= minRel && s !== 'war' && s !== 'vassal' && cdl('ally') <= 0;
      set(el.ally, offer('alliance') ? 'Предложить альянс (они просят)' : 'Предложить альянс',
        rel < minRel ? `Нужны отношения ≥ +${minRel}` : s === 'war' ? 'Сначала мир' : cdl('ally') > 0 ? 'Повтор через ' + fmtTime(cdl('ally')) : 'Союзники вступают в ваши войны',
        ca, 'Предложить', ok || offer('alliance') && s !== 'war');
    }

    // 2б. торговый договор: +5 золота в день каждой стороне
    const tr = cdl('trade');
    if (s === 'trade') set(el.trade, 'Разорвать торговлю', `+${TRADE_GOLD} золота в день каждой стороне`, null, 'Разорвать', true);
    else set(el.trade, 'Торговый договор', s === 'neutral' ? (tr > 0 ? 'Повтор через ' + fmtTime(tr) : `+${TRADE_GOLD} золота в день · отношения +${TRADE_REL}`) : s === 'war' ? 'Сначала мир' : 'Сейчас недоступно',
      chanceTrade(d, c, 0, t), 'Заключить', s === 'neutral' && tr <= 0);

    // 3. помощь
    set(el.aid, 'Отправить помощь', `Отношения +${AID_REL}`, 100, 'Отправить',
      aidMode === 'gold' ? me.res.gold >= AID_GOLD : me.res.food >= AID_RES / 2 && me.res.wood >= AID_RES / 2);

    // 4. дань / вассал
    const r = ratio(c, 0, t);
    if (d.vassalOf[t] === 0) set(el.vas, 'Ваш вассал', `Платит +${TRIBUTE} золота в день`, null, 'Вассал', false);
    else if (d.vassalOf[t] > 0) set(el.vas, 'Чей-то вассал', 'Недоступно', null, 'Потребовать', false);
    else set(el.vas, 'Потребовать дань / вассализацию', `Нужна сила ×${vassalNeed(c, 0)} (сейчас ×${r.toFixed(1)}) · +${TRIBUTE} зол/д`,
      chanceVassal(d, c, 0, t), 'Потребовать', r >= vassalNeed(c, 0) && s !== 'alliance' && cdl('vassal') <= 0);

    // 5. забрать город
    const terr = borderCities(st, 0, t);
    fillSel(terrSel, terr, st);
    set(el.terr, 'Потребовать город', terr.length ? (cdl('terr') > 0 ? 'Повтор через ' + fmtTime(cdl('terr')) : 'Выберите приграничный город') : 'Нет общей границы',
      terr.length ? chanceTerritory(d, c, 0, t) : null, 'Потребовать', terr.length > 0 && s !== 'alliance' && cdl('terr') <= 0);
    terrSel.style.display = terr.length ? '' : 'none';

    // 6. отдать город
    const give = borderCities(st, t, 0);
    fillSel(giveSel, give, st);
    set(el.give, 'Передать город', give.length ? `Отношения +${GIVE_REL}${s === 'neutral' || s === 'war' ? ' и перемирие' : ''}` : 'Нет общей границы', give.length ? 100 : null, 'Передать', give.length > 0);
    giveSel.style.display = give.length ? '' : 'none';
  }

  function openFor(id) {
    const { st } = C();
    if (!st || !st.dip) return;
    target = id && id > 0 ? id : (target > 0 && target < st.countries.length ? target : 1);
    open = true; root.classList.add('show'); update(true);
  }
  function close() { open = false; root.classList.remove('show'); }

  // плашки обоснования войны над картой: свои (синие), готовые (золотые) и чужие против вас (красные)
  function renderChips(screenOk) {
    const { st } = C();
    let html = '';
    if (screenOk && st && st.dip) {
      const d = st.dip;
      const chip = (cls, id, who, left, total, ready) => {
        const pct = ready ? (left / total) * 100 : ((total - left) / total) * 100;
        const days = ready ? '' : ` · ${Math.round((total - left) / DAY_SEC)}/${Math.round(total / DAY_SEC)} д.`;
        return `<button class="cbchip ${cls}" data-id="${id}" title="${cls}">${flag(who)}<span class="cbi"><span class="cbbar"><i style="width:${pct.toFixed(0)}%"></i></span><small>${ready ? (cls === 'foe' ? '⚠ ' : '⚔ ') : ''}${fmtTime(left)}${days}</small></span></button>`;
      };
      for (const c of d.cb) {
        if (c.from === 0) html += chip('mine', c.to, c.to, c.left, c.total, false);
        else if (c.to === 0) html += chip('foe', c.from, c.from, c.left, c.total, false);
      }
      for (const r of d.ready) {
        if (r.from === 0) html += chip('mine ready', r.to, r.to, r.left, 150, true);
        else if (r.to === 0) html += chip('foe ready', r.from, r.from, r.left, 150, true);
      }
    }
    if (html !== lastChips) { lastChips = html; chips.innerHTML = html; }
  }
  chips.addEventListener('click', e => { const b = e.target.closest('.cbchip'); if (b) openFor(Number(b.dataset.id)); });

  return {
    open: openFor, close, update, renderChips,
    get isOpen() { return open; },
    tick(now, screenOk) {
      if (now - lastUpd < 250) return;
      lastUpd = now;
      renderChips(screenOk);
      if (open) update();
    },
  };
}
