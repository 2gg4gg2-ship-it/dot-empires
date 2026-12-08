// Счётчик FPS в верхнем правом углу под панелью скорости. Включается кнопками в меню или клавишей F.
// Окно усреднения 0.5 с: показывает средний FPS, среднюю длину кадра и худший кадр окна (микрофризы видны сразу).
// В кадре ничего не создаётся: числа копятся в переменных, DOM трогается только дважды в секунду.
const KEY = 'dotEmpires.fps';
const load = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
const save = on => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* приватный режим */ } };

export function createFpsMeter() {
  const el = document.createElement('div');
  el.id = 'fps';
  el.style.cssText = 'position:fixed;right:12px;top:calc(var(--top,10px) + 48px);z-index:6;display:none;padding:3px 9px;border-radius:9px;' +
    'background:rgba(18,26,36,.82);border:1px solid rgba(255,255,255,.1);font:700 12px/1.4 ui-monospace,Menlo,Consolas,monospace;' +
    'color:#9be28b;pointer-events:none;white-space:nowrap;font-variant-numeric:tabular-nums';
  document.body.appendChild(el);

  let on = load(), frames = 0, acc = 0, worst = 0, last = 0, workAcc = 0, start = 0, fps = 60;
  const apply = () => { el.style.display = on ? 'block' : 'none'; document.querySelectorAll('.fpsToggle').forEach(b => { b.textContent = on ? 'Счётчик FPS: вкл' : 'Счётчик FPS: выкл'; }); };
  apply();

  return {
    get on() { return on; },
    // средний FPS последнего окна (для адаптивного DPR)
    get fps() { return fps; },
    set(v) { on = !!v; save(on); apply(); },
    toggle() { this.set(!on); },
    refreshButtons: apply,
    // в начале кадра (now — метка requestAnimationFrame)
    begin(now) {
      start = performance.now();
      if (last) {
        const dt = now - last;
        if (dt < 1000) { acc += dt; frames++; if (dt > worst) worst = dt; }
      }
      last = now;
      if (acc >= 500) {
        fps = frames * 1000 / acc;
        if (on) {
          const ms = acc / frames, w = workAcc / frames;
          el.textContent = `${fps.toFixed(0)} FPS · ${ms.toFixed(1)} мс · пик ${worst.toFixed(0)} · JS ${w.toFixed(1)}`;
          el.style.color = fps >= 55 ? '#9be28b' : fps >= 40 ? '#f0c443' : '#ff6b6b';
        }
        frames = 0; acc = 0; worst = 0; workAcc = 0;
      }
    },
    // в конце кадра: сколько миллисекунд ушло на работу скрипта
    end() { workAcc += performance.now() - start; },
  };
}
