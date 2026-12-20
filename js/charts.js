// Small hand-drawn SVG charts. Colors come from CSS variables so both themes work.

import { h, html, esc, DAYS, MONTHS, parseYmd } from './util.js';
import { goalColor } from './engine.js';

export function ring(pct, { size = 120, stroke = 10, color = 'var(--accent)', center = null, sub = null } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, pct));
  const svg = html(`<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${Math.round(p * 100)} percent">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" style="stroke:var(--track)" stroke-width="${stroke}"/>
    <circle class="ring-arc" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" style="stroke:${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
  </svg>`);
  return h('div.ring', { style: { width: `${size}px`, height: `${size}px` } }, svg, center != null && h('div.ring-in', h('b', center), sub && h('small', sub)));
}

// Half circle gauge for the plan strength score.
export function gauge(score, { size = 220, color = 'var(--accent)' } = {}) {
  const r = size / 2 - 14;
  const cx = size / 2;
  const cy = size / 2 + 6;
  const arc = (a0, a1) => {
    const p = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    const [x0, y0] = p(a0);
    const [x1, y1] = p(a1);
    return `M${x0} ${y0} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1} ${y1}`;
  };
  const end = Math.PI + (Math.PI * Math.max(0, Math.min(100, score))) / 100;
  return html(`<svg viewBox="0 0 ${size} ${size / 2 + 26}" width="${size}" role="img" aria-label="Score ${score} out of 100">
    <path d="${arc(Math.PI, 2 * Math.PI)}" fill="none" style="stroke:var(--track)" stroke-width="14" stroke-linecap="round"/>
    ${score > 0 ? `<path d="${arc(Math.PI, end)}" fill="none" style="stroke:${color}" stroke-width="14" stroke-linecap="round"/>` : ''}
  </svg>`);
}

// Intended share against actual share, one spoke per goal.
export function radar(rows, { size = 300 } = {}) {
  const n = rows.length;
  if (n < 3) return null;
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2 - 44;
  const max = Math.max(0.35, ...rows.flatMap((r) => [r.intended, r.actual])) * 1.1;
  const pt = (i, v) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [cx + (R * v) / max * Math.cos(a), cy + (R * v) / max * Math.sin(a)];
  };
  const poly = (key) => rows.map((r, i) => pt(i, r[key]).map((v) => v.toFixed(1)).join(',')).join(' ');
  const rings = [0.25, 0.5, 0.75, 1].map((f) => `<polygon points="${rows.map((_, i) => pt(i, max * f).map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="none" style="stroke:var(--line)" stroke-width="1"/>`).join('');
  const spokes = rows.map((_, i) => { const [x, y] = pt(i, max); return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" style="stroke:var(--line)"/>`; }).join('');
  const labels = rows.map((r, i) => {
    const [x, y] = pt(i, max * 1.2);
    const anchor = x < cx - 8 ? 'end' : x > cx + 8 ? 'start' : 'middle';
    const t = r.goal.title.length > 18 ? r.goal.title.slice(0, 17) + '…' : r.goal.title;
    return `<text x="${x}" y="${y + 4}" text-anchor="${anchor}" class="chart-label">${esc(t)}</text>`;
  }).join('');
  const dots = rows.map((r, i) => { const [x, y] = pt(i, r.actual); return `<circle cx="${x}" cy="${y}" r="4.5" style="fill:${goalColor(r.goal)};stroke:var(--surface-solid)" stroke-width="2"><title>${esc(r.goal.title)}: ${Math.round(r.actual * 100)}% of your time, intended ${Math.round(r.intended * 100)}%</title></circle>`; }).join('');
  return html(`<svg viewBox="-70 0 ${size + 140} ${size}" width="100%" style="max-width:${size + 140}px" role="img" aria-label="Intended versus actual time per goal">
    ${rings}${spokes}
    <polygon points="${poly('intended')}" fill="none" style="stroke:var(--text-2)" stroke-width="1.6" stroke-dasharray="4 4"/>
    <polygon points="${poly('actual')}" style="fill:rgba(var(--accent-rgb),.22);stroke:var(--accent)" stroke-width="2" stroke-linejoin="round"/>
    ${dots}${labels}
  </svg>`);
}

export function donut(items, { size = 180, stroke = 22, center = '', sub = '' } = {}) {
  const total = items.reduce((a, i) => a + i.value, 0);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let off = 0;
  const segs = total
    ? items.filter((i) => i.value > 0).map((i) => {
        const len = (i.value / total) * c;
        const seg = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" style="stroke:${i.color}" stroke-width="${stroke}" stroke-dasharray="${Math.max(0, len - 2)} ${c - Math.max(0, len - 2)}" stroke-dashoffset="${-off}" transform="rotate(-90 ${size / 2} ${size / 2})"><title>${esc(i.label)}: ${i.display}</title></circle>`;
        off += len;
        return seg;
      }).join('')
    : '';
  return h('div.ring', { style: { width: `${size}px`, height: `${size}px` } },
    html(`<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" style="stroke:var(--track)" stroke-width="${stroke}"/>${segs}</svg>`),
    h('div.ring-in', h('b', center), sub && h('small', sub)));
}

// Day of week by hour heat map of focus minutes.
export function heat(matrix, { from = 5, to = 23, weekStart = 1 } = {}) {
  const order = Array.from({ length: 7 }, (_, i) => (i + weekStart) % 7);
  const max = Math.max(1, ...matrix.flat());
  const cw = 22;
  const ch = 22;
  const left = 34;
  let cells = '';
  order.forEach((d, row) => {
    cells += `<text x="0" y="${row * (ch + 3) + 15}" class="chart-label">${DAYS[d]}</text>`;
    for (let hh = from; hh < to; hh++) {
      const v = matrix[d][hh];
      const a = v ? 0.12 + 0.88 * (v / max) : 0;
      cells += `<rect x="${left + (hh - from) * (cw + 3)}" y="${row * (ch + 3)}" width="${cw}" height="${ch}" rx="5" style="fill:${v ? `rgba(var(--accent-rgb),${a.toFixed(2)})` : 'var(--cell)'}"><title>${DAYS[d]} ${String(hh).padStart(2, '0')}:00, ${v} min of focus</title></rect>`;
    }
  });
  let axis = '';
  for (let hh = from; hh < to; hh += 3) axis += `<text x="${left + (hh - from) * (cw + 3) + cw / 2}" y="${7 * (ch + 3) + 14}" text-anchor="middle" class="chart-label">${String(hh).padStart(2, '0')}</text>`;
  const w = left + (to - from) * (cw + 3);
  return html(`<svg viewBox="0 0 ${w} ${7 * (ch + 3) + 22}" width="100%" style="max-width:760px" role="img" aria-label="When you focus, by weekday and hour">${cells}${axis}</svg>`);
}

// Last N weeks as a calendar style grid, one cell per day.
export function calHeat(byDate, endDate, weeks = 18, weekStart = 1) {
  const cell = 14;
  const gap = 3;
  const end = parseYmd(endDate);
  const lastCol = new Date(end);
  const start = new Date(lastCol);
  start.setDate(start.getDate() - ((end.getDay() - weekStart + 7) % 7) - (weeks - 1) * 7);
  const max = Math.max(30, ...Object.values(byDate));
  let out = '';
  let lastMonth = -1;
  for (let c = 0; c < weeks; c++) {
    for (let r = 0; r < 7; r++) {
      const d = new Date(start);
      d.setDate(start.getDate() + c * 7 + r);
      if (d > end) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const v = byDate[key] || 0;
      const a = v ? 0.18 + 0.82 * Math.min(1, v / max) : 0;
      out += `<rect x="${c * (cell + gap)}" y="${r * (cell + gap) + 16}" width="${cell}" height="${cell}" rx="4" style="fill:${v ? `rgba(var(--accent-rgb),${a.toFixed(2)})` : 'var(--cell)'}"><title>${key}: ${v} min</title></rect>`;
      if (r === 0 && d.getMonth() !== lastMonth) {
        out += `<text x="${c * (cell + gap)}" y="10" class="chart-label">${MONTHS[d.getMonth()]}</text>`;
        lastMonth = d.getMonth();
      }
    }
  }
  const w = weeks * (cell + gap);
  return html(`<svg viewBox="0 0 ${w} ${7 * (cell + gap) + 18}" width="100%" style="max-width:${w}px" role="img" aria-label="Daily focus over recent weeks">${out}</svg>`);
}

// Simple line for a trend, with a gentle area under it.
export function trend(points, { w = 520, hgt = 150, min = 0, max = 100, unit = '' } = {}) {
  if (points.length < 2) return null;
  const padL = 30;
  const padB = 22;
  const iw = w - padL - 8;
  const ih = hgt - padB - 8;
  const x = (i) => padL + (iw * i) / (points.length - 1);
  const y = (v) => 8 + ih - (ih * (v - min)) / (max - min);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  const grid = [0, 0.5, 1].map((f) => `<line x1="${padL}" x2="${w - 8}" y1="${8 + ih * f}" y2="${8 + ih * f}" style="stroke:var(--line)"/><text x="${padL - 6}" y="${8 + ih * f + 4}" text-anchor="end" class="chart-label">${Math.round(max - (max - min) * f)}</text>`).join('');
  const dots = points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="3.5" style="fill:var(--accent);stroke:var(--surface-solid)" stroke-width="2"><title>${esc(p.label)}: ${Math.round(p.v)}${unit}</title></circle>`).join('');
  const first = points[0].label;
  const last = points.at(-1).label;
  return html(`<svg viewBox="0 0 ${w} ${hgt}" width="100%" role="img" aria-label="Trend">
    ${grid}
    <path d="${d} L${x(points.length - 1)} ${8 + ih} L${x(0)} ${8 + ih} Z" style="fill:rgba(var(--accent-rgb),.12)"/>
    <path d="${d}" fill="none" style="stroke:var(--accent)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}
    <text x="${padL}" y="${hgt - 4}" class="chart-label">${esc(first)}</text><text x="${w - 8}" y="${hgt - 4}" text-anchor="end" class="chart-label">${esc(last)}</text>
  </svg>`);
}

// Vertical bars, one per item, used for the 7 day focus summary.
export function bars(items, { hgt = 130, unit = 'm' } = {}) {
  const max = Math.max(60, ...items.map((i) => i.value));
  const plot = hgt - 24;
  return h('div.vbars', { style: { '--h': `${hgt}px` }, role: 'img', 'aria-label': 'Focus minutes per day' },
    ...items.map((it) => h(`div.col${it.today ? '.today' : ''}`, { title: `${it.label}: ${it.value}${unit}` },
      h('i', { style: { height: `${Math.max(it.value ? 6 : 0, (it.value / max) * plot)}px` }, ...(it.value ? {} : { 'data-empty': '' }) }),
      h('span', it.label))));
}
