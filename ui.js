// Свитки-уведомления вверху экрана: ответы ИИ в дипломатии, события осады и разрушений.
// Сами уходят через несколько секунд; храним не больше трёх.
const MAX_VISIBLE = 3;
export function scrollNote(text, bad = false, ms = 4300, warn = false) {
  const host = document.getElementById('scrolls');
  if (!host || !text) return;
  const el = document.createElement('div');
  el.className = 'svitok' + (bad ? ' bad' : '') + (warn ? ' warn' : '');
  el.textContent = text;
  host.appendChild(el);
  while (host.children.length > MAX_VISIBLE) host.firstElementChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 700); }, ms);
}
