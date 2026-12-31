import { simulate } from './sim.js';
import { readyRun } from './ready.js';
import { findShirts, liftPrint } from './dieline.js';
import { railSound } from './sound.js';
// Slow work done away from the page, so the preview keeps moving: the cloth, reading die lines, and the sound.
// Runs worked out here are kept in this browser, so the same movement is not worked out twice. Change VERSION when the cloth changes.
const VERSION = 'c1',
  ROOM = 24;
const store = () =>
  new Promise((ok, no) => {
    const r = indexedDB.open('shirts-on-a-rail-runs', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('runs');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
const wait = (r) =>
  new Promise((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
const keyOf = (j) => VERSION + ' ' + j.cut + JSON.stringify([j.m, j.spec]);
async function kept(job) {
  try {
    const d = await store(),
      o = await wait(d.transaction('runs').objectStore('runs').get(keyOf(job)));
    d.close();
    return o ? o.out : null;
  } catch {
    return null;
  }
}
async function keep(job, out) {
  try {
    const d = await store(),
      s = d.transaction('runs', 'readwrite').objectStore('runs');
    await wait(s.put({ out, at: Date.now() }, keyOf(job)));
    const keys = await wait(s.getAllKeys());
    if (keys.length > ROOM) {
      const all = await Promise.all(keys.map(async (k) => [k, k.startsWith(VERSION) ? (await wait(s.get(k))).at : 0]));
      all.sort((a, b) => a[1] - b[1]);
      for (const [k] of all.slice(0, keys.length - ROOM)) s.delete(k);
    }
    d.close();
  } catch {
    /* no room, or not allowed: it is worked out again next time */
  }
}
onmessage = async (e) => {
  const { id, job, ask, args } = e.data;
  try {
    if (ask) {
      const out = ask === 'find' ? findShirts(...args) : ask === 'lift' ? liftPrint(...args) : railSound(...args);
      postMessage({ id, out });
      return;
    }
    let out = (await readyRun(job)) || (await kept(job));
    if (!out) {
      out = simulate(job, (p) => postMessage({ id, p }));
      await keep(job, out);
    }
    postMessage({ id, out }, [out.buf.buffer]);
  } catch (err) {
    postMessage({ id, err: String((err && err.stack) || err) });
  }
};
