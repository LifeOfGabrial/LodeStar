// Reads .ics calendar files exported from Google, Apple or Outlook into busy time.

import { ymd, addDays, today, uid } from './util.js';

const DAY_KEYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

function unfold(text) {
  return text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
}

function parseWhen(value, params) {
  const m = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  if (m[4] === undefined) return { allDay: true, date: new Date(+m[1], +m[2] - 1, +m[3], 12) };
  // Times with Z are converted to local time. Zoned or floating times are read as local.
  const d = m[7] ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0))) : new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  return { allDay: false, date: d };
}

const unescapeText = (s) => s.replace(/\\n/gi, ' ').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim();

function readEvents(text) {
  const events = [];
  let cur = null;
  for (const line of unfold(text)) {
    if (line === 'BEGIN:VEVENT') cur = {};
    else if (line === 'END:VEVENT') {
      if (cur && cur.start) events.push(cur);
      cur = null;
    } else if (cur) {
      const i = line.indexOf(':');
      if (i < 0) continue;
      const [name, ...params] = line.slice(0, i).split(';');
      const value = line.slice(i + 1);
      const key = name.toUpperCase();
      if (key === 'DTSTART') cur.start = parseWhen(value, params);
      else if (key === 'DTEND') cur.end = parseWhen(value, params);
      else if (key === 'DURATION') {
        const d = value.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/);
        if (d) cur.durMin = (+d[1] || 0) * 1440 + (+d[2] || 0) * 60 + (+d[3] || 0);
      } else if (key === 'SUMMARY') cur.title = unescapeText(value);
      else if (key === 'UID') cur.uid = value;
      else if (key === 'RRULE') cur.rrule = Object.fromEntries(value.split(';').map((p) => p.split('=')));
      else if (key === 'EXDATE') (cur.ex ||= []).push(...value.split(',').map((v) => v.slice(0, 8)));
      else if (key === 'STATUS' && value.toUpperCase() === 'CANCELLED') cur.cancelled = true;
    }
  }
  return events.filter((e) => !e.cancelled);
}

export function parseICS(text, { pastDays = 7, horizonDays = 120 } = {}) {
  const from = addDays(today(), -pastDays);
  const to = addDays(today(), horizonDays);
  const out = [];
  let skippedAllDay = 0;

  for (const e of readEvents(text)) {
    if (e.start.allDay) {
      skippedAllDay++;
      continue;
    }
    const start = e.start.date;
    const end = e.end && !e.end.allDay ? e.end.date : new Date(start.getTime() + ((e.durMin || 60) * 60000));
    const dur = Math.max(15, Math.round((end - start) / 60000));
    const startMin = start.getHours() * 60 + start.getMinutes();
    const title = e.title || 'Busy';
    const id = e.uid || uid();
    const add = (dateStr) => {
      if (dateStr < from || dateStr > to) return;
      if (e.ex && e.ex.includes(dateStr.replace(/-/g, ''))) return;
      out.push({ id: uid(), date: dateStr, start: startMin, dur: Math.min(dur, 1440 - startMin), title, src: 'ics', key: `${id}|${dateStr}` });
    };
    const first = ymd(start);
    if (!e.rrule) {
      add(first);
      continue;
    }
    const r = e.rrule;
    const interval = +r.INTERVAL || 1;
    const limit = r.COUNT ? +r.COUNT : Infinity;
    const until = r.UNTIL ? `${r.UNTIL.slice(0, 4)}-${r.UNTIL.slice(4, 6)}-${r.UNTIL.slice(6, 8)}` : null;
    let count = 0;
    const days = r.BYDAY ? r.BYDAY.split(',').map((d) => DAY_KEYS.indexOf(d.slice(-2))) : null;
    let cursor = new Date(start);
    cursor.setHours(12, 0, 0, 0);
    for (let guard = 0; guard < 4000 && count < limit; guard++) {
      const ds = ymd(cursor);
      if (until && ds > until) break;
      if (ds > to) break;
      let hit = false;
      if (r.FREQ === 'DAILY') hit = Math.round((cursor - new Date(start).setHours(12, 0, 0, 0)) / 864e5) % interval === 0;
      else if (r.FREQ === 'WEEKLY') {
        const weeks = Math.floor(Math.round((cursor - new Date(start).setHours(12, 0, 0, 0)) / 864e5) / 7);
        hit = weeks % interval === 0 && (days ? days.includes(cursor.getDay()) : cursor.getDay() === start.getDay());
      } else if (r.FREQ === 'MONTHLY') hit = cursor.getDate() === start.getDate() && ((cursor.getFullYear() - start.getFullYear()) * 12 + cursor.getMonth() - start.getMonth()) % interval === 0;
      else if (r.FREQ === 'YEARLY') hit = cursor.getDate() === start.getDate() && cursor.getMonth() === start.getMonth();
      else break;
      if (hit && cursor >= new Date(start).setHours(0, 0, 0, 0)) {
        count++;
        add(ds);
      }
      cursor.setDate(cursor.getDate() + 1);
    }
  }
  return { events: out, skippedAllDay };
}
