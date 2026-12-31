// A number box beside a slider. Type a value, tap down or up, hold to keep going, or use the arrow keys (with Shift for ten steps).
const arrow = (up) => `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="${up ? 'M2 8l4-4 4 4' : 'M2 4l4 4 4-4'}"/></svg>`;
const parse = (text) => {
  const v = parseFloat(
    String(text)
      .trim()
      .replace(',', '.')
      .replace(/^[\u2212\u2013]/, '-'),
  );
  return Number.isFinite(v) ? v : null;
};
const all = [];
export const numbers = () => {
  for (const b of all) b.sync();
};
// slider: the range input. name: what it sets, for screen readers. step: one tap. places: decimals kept. get, set, min, max, show: only where the box and the slider count differently.
export function numberBox(slider, { name, unit = '', step = 1, places = 0, get, set, min, max, show }) {
  const lo = min || (() => +slider.min),
    hi = max || (() => +slider.max),
    value = get || (() => +slider.value),
    round = (v) => +v.toFixed(places),
    fit = (v) => round(Math.max(lo(), Math.min(hi(), v))),
    words = show || ((v) => String(round(v)));
  const put =
    set ||
    ((v) => {
      slider.value = v;
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
  if (!set) slider.step = 10 ** -places;
  slider.setAttribute('aria-label', name);
  const row = document.createElement('span'),
    num = document.createElement('span'),
    box = document.createElement('input'),
    tag = document.createElement('i'),
    down = document.createElement('button'),
    up = document.createElement('button');
  row.className = 'slide';
  num.className = 'num';
  box.type = 'text';
  box.autocomplete = 'off';
  box.spellcheck = false;
  box.id = slider.id + '-n';
  box.setAttribute('role', 'spinbutton');
  box.setAttribute('aria-label', name);
  if (lo() >= 0) box.inputMode = 'decimal';
  tag.textContent = unit;
  slider.replaceWith(row);
  num.append(box, tag, down, up);
  row.append(slider, num);
  const label = row.closest('label');
  if (label) label.htmlFor = slider.id;
  const typing = () => document.activeElement === box;
  const sync = (force) => {
    const v = value(),
      off = slider.disabled;
    if (force || !typing()) box.value = words(v);
    box.disabled = off;
    down.disabled = off || round(v) <= lo();
    up.disabled = off || round(v) >= hi();
    num.classList.toggle('off', off);
    box.setAttribute('aria-valuenow', round(v));
    box.setAttribute('aria-valuemin', lo());
    box.setAttribute('aria-valuemax', round(hi()));
  };
  const give = (v) => {
    v = fit(v);
    if (v !== round(value())) put(v);
    sync(true);
  };
  const nudge = (by) => {
    const typed = typing() ? parse(box.value) : null;
    give((typed === null ? round(value()) : typed) + by);
  };
  const settle = () => {
    const v = parse(box.value);
    if (v === null) sync(true);
    else give(v);
  };
  box.onfocus = () => box.select();
  box.onchange = settle;
  box.onblur = () => sync(true);
  box.oninput = () => {
    const v = parse(box.value);
    if (v !== null && v >= lo() && v <= hi() && round(v) !== round(value())) {
      put(round(v));
      sync();
    }
  }; // follows along while you type, once the number is one it can use
  box.onkeydown = (e) => {
    const k = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (k) {
      e.preventDefault();
      nudge(k * step * (e.shiftKey && Math.abs(k) === 1 ? 10 : 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      settle();
      box.select();
    } else if (e.key === 'Escape') {
      sync(true);
      box.blur();
    }
  };
  tag.onclick = (e) => {
    e.preventDefault();
    if (!box.disabled) box.focus();
  };
  for (const [b, dir] of [
    [down, -1],
    [up, 1],
  ]) {
    let wait = 0,
      held = false;
    const stop = () => {
        clearTimeout(wait);
        wait = 0;
      },
      again = () => {
        held = true;
        nudge(dir * step);
        if (!b.disabled) wait = setTimeout(again, 70);
      };
    b.type = 'button';
    b.innerHTML = arrow(dir > 0);
    b.setAttribute('aria-label', `${name}, ${dir > 0 ? 'up' : 'down'}`);
    b.tabIndex = -1; // the arrow keys do the same from inside the box
    b.onpointerdown = (e) => {
      if (e.button) return;
      held = false;
      stop();
      wait = setTimeout(again, 420);
    };
    b.onpointerup = b.onpointerleave = b.onpointercancel = stop;
    b.oncontextmenu = (e) => e.preventDefault();
    b.onclick = (e) => {
      e.preventDefault();
      stop();
      if (held) {
        held = false;
        return;
      }
      nudge(dir * step);
    };
  }
  all.push({ sync });
  sync(true);
  return { sync };
}
