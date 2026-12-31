// Works out both shirts hanging still and writes them into js/rests.js. Run it after a change to garment.js or cloth.js: node tools/make-rests.mjs
import fs from 'fs';
import { settle, UNIT } from '../js/sim.js';
const file = new URL('../js/rests.js', import.meta.url);
let text = fs.readFileSync(file, 'utf8');
for (const cut of ['drop', 'boxy']) {
  const o = settle(cut, 3.4), b = Buffer.alloc(o.length * 2);
  o.forEach((v, i) => b.writeInt16LE(Math.round(v / UNIT), 2 * i));
  text = text.replace(new RegExp(`${cut}: '[^']+'`), `${cut}: '${b.toString('base64')}'`);
}
fs.writeFileSync(file, text);
console.log('js/rests.js is written.');
