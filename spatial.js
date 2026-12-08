// Пространственная сетка: мир делится на ячейки cell x cell (по умолчанию 256: 8192 / 256 = 32 ячейки на сторону,
// ровно по границам плиток 512). Объекты лежат в связных списках на типизированных массивах, поэтому:
//   — вставка и очистка не создают новых объектов (Zero-GC);
//   — запрос видимой рамки обходит только ячейки под камерой, а не весь массив из тысяч элементов.
// Порядок выдачи: ячейки по строкам сверху вниз, слева направо (для деревьев это правильный порядок отрисовки).
export class SpatialGrid {
  constructor(worldW, worldH, cell = 256, capacity = 512) {
    this.cell = cell;
    this.inv = 1 / cell;
    this.cols = Math.max(1, Math.ceil(worldW / cell));
    this.rows = Math.max(1, Math.ceil(worldH / cell));
    this.head = new Int32Array(this.cols * this.rows).fill(-1);
    this.next = new Int32Array(capacity);
    this.items = new Array(capacity).fill(null);
    this.count = 0;
  }

  clear() {
    this.head.fill(-1);
    const items = this.items;
    for (let i = 0; i < this.count; i++) items[i] = null;     // не держим ссылки на мёртвые отряды
    this.count = 0;
  }

  insert(obj, x, y) {
    if (this.count === this.next.length) this._grow();
    let ci = (x * this.inv) | 0, cj = (y * this.inv) | 0;
    if (x < 0) ci = 0; else if (ci >= this.cols) ci = this.cols - 1;
    if (y < 0) cj = 0; else if (cj >= this.rows) cj = this.rows - 1;
    const c = cj * this.cols + ci, i = this.count++;
    this.items[i] = obj;
    this.next[i] = this.head[c];
    this.head[c] = i;
  }

  // кладёт в out[0..n) объекты из ячеек, пересекающих рамку; возвращает n. Массив out переиспользуется вызывающим.
  // Объекты в ячейках отбираются грубо (по ячейкам): точную проверку по рамке делает вызывающий.
  query(x0, y0, x1, y1, out) {
    let i0 = Math.floor(x0 * this.inv), i1 = Math.floor(x1 * this.inv), j0 = Math.floor(y0 * this.inv), j1 = Math.floor(y1 * this.inv);
    if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0;
    if (i1 >= this.cols) i1 = this.cols - 1; if (j1 >= this.rows) j1 = this.rows - 1;
    let n = 0;
    const head = this.head, next = this.next, items = this.items;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        for (let k = head[j * this.cols + i]; k !== -1; k = next[k]) out[n++] = items[k];
      }
    }
    return n;
  }

  _grow() {
    const cap = this.next.length * 2, nx = new Int32Array(cap);
    nx.set(this.next);
    this.next = nx;
    for (let i = this.items.length; i < cap; i++) this.items.push(null);
  }
}
