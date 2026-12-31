import { run, stiff } from './sim.js';
import { restPose } from './rests.js';
import { readyRun } from './ready.js';
// Works out the cloth for every visit the video needs, on a few workers, and remembers the results.
export class ClothRuns {
  constructor(changed) {
    this.changed = changed;
    this.done = new Map();
    this.stiffs = new Map();
    this.want = [];
    this.jobs = new Map();
    this.part = {};
    this.slots = [];
    this.max = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1));
    this.here = typeof Worker === 'undefined';
    this.id = 0;
    this.error = null;
  }
  // jobs: Map of key -> { cut, m, spec }, most wanted first
  need(jobs) {
    this.jobs = jobs;
    this.want = [...jobs.keys()].filter((k) => !this.done.has(k));
    for (const M of [this.done, this.stiffs]) for (const k of M.keys()) if (!jobs.has(k)) M.delete(k);
    for (const s of this.slots)
      if (s.key && !jobs.has(s.key)) {
        s.w.terminate();
        s.gone = true;
      }
    this.slots = this.slots.filter((s) => !s.gone);
    this.next();
  }
  get(key) {
    const d = this.done.get(key);
    if (d) return d;
    let s = this.stiffs.get(key);
    if (!s) {
      const j = this.jobs.get(key);
      if (!j) return null;
      this.stiffs.set(key, (s = stiff({ ...j, rested: restPose(j.cut) })));
    }
    return s;
  }
  get progress() {
    const n = this.jobs.size;
    if (!n) return 1;
    let d = 0;
    for (const k of this.jobs.keys()) d += this.done.has(k) ? 1 : this.part[k] || 0;
    return d / n;
  }
  get ready() {
    return [...this.jobs.keys()].every((k) => this.done.has(k));
  }
  finish(key, out) {
    delete this.part[key];
    this.stiffs.delete(key);
    if (this.jobs.has(key)) this.done.set(key, out);
    this.changed(true);
  }
  next() {
    if (this.here) return this.nextHere();
    const busy = new Set(this.slots.map((s) => s.key));
    const open = this.want.filter((k) => !this.done.has(k) && !busy.has(k));
    for (const key of open) {
      let s = this.slots.find((q) => !q.key);
      if (!s) {
        if (this.slots.length >= this.max) return;
        s = this.hire();
        if (!s) return;
      }
      s.key = key;
      s.w.postMessage({ id: ++this.id, job: { ...this.jobs.get(key), rested: restPose(this.jobs.get(key).cut) } });
    }
  }
  hire() {
    const fail = () => {
      this.here = true;
      for (const q of this.slots) q.w.terminate();
      this.slots = [];
      this.nextHere();
      return null;
    };
    let w;
    try {
      w = new Worker(new URL('worker.js', import.meta.url), { type: 'module' });
    } catch {
      return fail();
    }
    const s = { w, key: null };
    w.onmessage = (e) => {
      const d = e.data;
      if (d.p !== undefined) {
        this.part[s.key] = d.p;
        this.changed(false);
        return;
      }
      const k = s.key;
      s.key = null;
      s.ok = true;
      if (d.err) {
        this.error = d.err;
        this.want = this.want.filter((q) => q !== k);
        console.error(d.err);
        this.changed(true);
      } else this.finish(k, d.out);
      this.next();
    };
    w.onerror = (e) => {
      if (e.preventDefault) e.preventDefault();
      if (!this.here) fail();
    }; // this browser will not start one: do the work on the page instead
    this.slots.push(s);
    return s;
  }
  async nextHere() {
    if (this.running) return;
    this.running = true;
    for (let key; (key = this.want.find((k) => !this.done.has(k)));) {
      const made = await readyRun(this.jobs.get(key));
      if (made) {
        this.finish(key, made);
        continue;
      }
      if (!this.jobs.has(key)) continue;
      const it = run({ ...this.jobs.get(key), rested: restPose(this.jobs.get(key).cut) });
      let r,
        t = performance.now();
      while (!(r = it.next()).done && this.jobs.has(key))
        if (performance.now() - t > 24) {
          this.part[key] = r.value;
          this.changed(false);
          await new Promise((q) => setTimeout(q, 12));
          t = performance.now();
        }
      if (r.done) this.finish(key, r.value);
    }
    this.running = false;
  }
}
