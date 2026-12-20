// Small helpers shared by every module.

export const APP_NAME = 'Lodestar';
export const cfg = { h24: true, weekStart: 1 };

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAYS_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

// Tiny element builder: h('div.card#id', {onclick}, child, child)
export function h(sel, props, ...kids) {
  const parts = sel.split(/(?=[.#])/);
  const tag = parts[0] && !/^[.#]/.test(parts[0]) ? parts.shift() : 'div';
  const el = document.createElement(tag);
  for (const p of parts) {
    if (p[0] === '.') el.classList.add(p.slice(1));
    else if (p[0] === '#') el.id = p.slice(1);
  }
  if (props != null && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) {
    kids.unshift(props);
    props = null;
  }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') v.split(' ').filter(Boolean).forEach((c) => el.classList.add(c));
    else if (k === 'style') {
      if (typeof v === 'string') el.style.cssText = v;
      else for (const [sk, sv] of Object.entries(v)) sk.startsWith('--') ? el.style.setProperty(sk, sv) : (el.style[sk] = sv);
    } else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'ref') v(el);
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in el && typeof v !== 'object' && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, kids);
  return el;
}

function append(el, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

export function html(str) {
  const t = document.createElement('template');
  t.innerHTML = str.trim();
  return t.content.firstElementChild;
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
export const today = () => ymd(new Date());
export const addDays = (s, n) => {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
export const diffDays = (a, b) => {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 864e5);
};
export const dow = (s) => parseYmd(s).getDay();
export const weekStartOf = (s, ws = cfg.weekStart) => addDays(s, -((dow(s) - ws + 7) % 7));
export const nowMins = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
export const tsToYmd = (ts) => ymd(new Date(ts));
export const tsToMins = (ts) => {
  const d = new Date(ts);
  return d.getHours() * 60 + d.getMinutes();
};

export function fmtTime(m) {
  m = ((Math.round(m) % 1440) + 1440) % 1440;
  const hh = Math.floor(m / 60);
  const mm = m % 60;
  if (cfg.h24) return `${pad(hh)}:${pad(mm)}`;
  return `${hh % 12 || 12}${mm ? ':' + pad(mm) : ''}${hh < 12 ? 'am' : 'pm'}`;
}
export const toInputTime = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
export const fromInputTime = (v) => {
  const [a, b] = (v || '0:0').split(':').map(Number);
  return a * 60 + (b || 0);
};
export const fmtDur = (m) => {
  m = Math.round(m);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h${m % 60 ? ' ' + (m % 60) + 'm' : ''}`;
};
export const fmtHours = (min) => `${(min / 60).toFixed(1).replace(/\.0$/, '')}h`;
export const fmtClock = (sec) => {
  sec = Math.max(0, Math.round(sec));
  const hh = Math.floor(sec / 3600);
  const mm = Math.floor((sec % 3600) / 60);
  const ss = sec % 60;
  return hh ? `${hh}:${pad(mm)}:${pad(ss)}` : `${pad(mm)}:${pad(ss)}`;
};

export function dayLabel(s) {
  const n = diffDays(today(), s);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return shortDate(s);
}
export const shortDate = (s) => {
  const d = parseYmd(s);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
export const longDate = (s) => {
  const d = parseYmd(s);
  return `${DAYS_FULL[d.getDay()]} ${d.getDate()} ${MONTHS_FULL[d.getMonth()]}`;
};
export const dayMonth = (s) => {
  const d = parseYmd(s);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
export const rangeLabel = (a, b) => {
  const da = parseYmd(a);
  const db = parseYmd(b);
  if (a === b) return longDate(a);
  if (da.getMonth() === db.getMonth()) return `${da.getDate()} to ${db.getDate()} ${MONTHS_FULL[da.getMonth()]} ${da.getFullYear()}`;
  return `${dayMonth(a)} to ${dayMonth(b)} ${db.getFullYear()}`;
};

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const sum = (arr, fn = (x) => x) => arr.reduce((a, x) => a + (fn(x) || 0), 0);
export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '');
export const plural = (n, w, pl) => `${n} ${n === 1 ? w : pl || w + 's'}`;
export function debounce(fn, ms) {
  let t;
  const d = (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
  d.cancel = () => clearTimeout(t);
  return d;
}
export function groupBy(arr, fn) {
  const m = new Map();
  for (const x of arr) {
    const k = fn(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}
export const greeting = () => {
  const hh = new Date().getHours();
  return hh < 5 ? 'Still up' : hh < 12 ? 'Good morning' : hh < 18 ? 'Good afternoon' : 'Good evening';
};
