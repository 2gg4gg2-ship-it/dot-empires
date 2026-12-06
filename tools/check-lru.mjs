import { evictLru } from '../render.js';
const cache = new Map(), MAX = 18; let peak = 0;
for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
  const vis = []; for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) if (i + a < 16 && j + b < 16) vis.push((j + b) * 16 + i + a);
  for (const k of vis) { cache.delete(k); cache.set(k, { k }); }
  evictLru(cache, Math.max(MAX, vis.length + 2), new Set(vis), (k, v) => { if (!v || v.k !== k) throw new Error('потерян объект'); });
  peak = Math.max(peak, cache.size);
  if (!vis.every(k => cache.has(k))) throw new Error('выброшена видимая плитка');
}
console.log('LRU ok: пик', peak, 'лимит', MAX);
