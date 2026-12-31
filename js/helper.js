import { findShirts, liftPrint } from './dieline.js';
import { railSound } from './sound.js';
// ask('find' | 'lift' | 'sound', ...) runs one slow job on a worker, or on the page where a worker will not start.
const here = { find: findShirts, lift: liftPrint, sound: railSound };
let w = null,
  dead = typeof Worker === 'undefined',
  n = 0;
const open = new Map();
const give = () => {
  dead = true;
  if (w) w.terminate();
  w = null;
  for (const [, j] of open) j.local();
  open.clear();
};
export const ask = (kind, ...args) =>
  new Promise((ok, no) => {
    const local = () =>
      setTimeout(() => {
        try {
          ok(here[kind](...args));
        } catch (e) {
          no(e);
        }
      }, 0);
    if (dead) return local();
    try {
      if (!w) {
        w = new Worker(new URL('worker.js', import.meta.url), { type: 'module' });
        w.onmessage = (e) => {
          const j = open.get(e.data.id);
          open.delete(e.data.id);
          if (j) e.data.err ? j.no(new Error(e.data.err)) : j.ok(e.data.out);
        };
        w.onerror = (e) => {
          e.preventDefault?.();
          give();
        };
      }
      const id = ++n;
      open.set(id, { ok, no, local });
      w.postMessage({ id, ask: kind, args });
    } catch {
      open.delete(n);
      dead = true;
      local();
    }
  });
