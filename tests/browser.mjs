// Браузерная проверка: меню → мир → выбор столицы → время → карта, бой, ТД.
// Не входит в npm test: нужен Playwright (npm i -D playwright && npx playwright install chromium)
// и запущенный сервер в папке проекта: python3 -m http.server 8765
// Запуск: npm run smoke   (или node tests/browser.mjs http://127.0.0.1:8765/index.html shots)
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const URL = process.argv[2] || 'http://127.0.0.1:8765/index.html';
const OUT = process.argv[3] || 'screenshots';
mkdirSync(OUT, { recursive: true });

const problems = [];
const need = (cond, msg) => { if (!cond) problems.push(msg); };

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  page.on('pageerror', e => problems.push('ошибка страницы: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push('консоль: ' + m.text()); });

  await page.goto(URL, { waitUntil: 'load' });
  need(await page.isVisible('#menu'), 'меню не показано при запуске');
  await page.screenshot({ path: `${OUT}/01-menu.png` });

  await page.click('#btnNew');
  await page.fill('#seed', '42');
  await page.click('#btnCreate');
  await page.waitForSelector('#pick.show', { timeout: 15000 });
  need(await page.isDisabled('#btnCapital'), 'кнопка столицы активна до выбора провинции');
  const before = await page.textContent('#hudTitle');
  need(before.includes('Выбор столицы'), 'до выбора столицы не стоит время: ' + before);

  await page.screenshot({ path: `${OUT}/01b-pick.png` });
  for (const [x, y] of [[195, 420], [170, 400], [220, 450], [195, 460], [150, 430], [240, 400]]) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(450);
    if (!(await page.isDisabled('#btnCapital'))) break;
  }
  await page.click('#btnCapital');
  await page.waitForFunction(() => !document.getElementById('pick').classList.contains('show'));
  await page.waitForTimeout(2500);
  const day = await page.textContent('#hudTitle');
  need(/День \d+/.test(day), 'после столицы время не пошло: ' + day);
  await page.screenshot({ path: `${OUT}/02-play.png` });

  for (const mode of ['battle', 'td', 'map']) {
    await page.click(`#bar button[data-mode="${mode}"]`);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}/03-${mode}.png` });
  }
} catch (e) {
  problems.push('сценарий прервался: ' + e.message.split('\n')[0]);
} finally {
  await browser.close();
}

if (problems.length) {
  console.log('Найдено проблем:', problems.length);
  for (const p of problems) console.log('  - ' + p);
  process.exitCode = 1;
} else {
  console.log('Браузерная проверка пройдена, скриншоты в папке ' + OUT);
}
