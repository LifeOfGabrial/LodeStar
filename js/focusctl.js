// The focus timer lives here so it keeps running while you move between views.

import { store } from './store.js';
import { A } from './actions.js';
import { focusQuality } from './engine.js';
import { chime, ambient } from './sound.js';
import { fmtClock } from './util.js';

const handlers = { tick: new Set(), complete: new Set(), change: new Set() };
let iv = null;

const fire = (name, arg) => handlers[name].forEach((fn) => fn(arg));

export const focus = {
  on(name, fn) {
    handlers[name].add(fn);
    return () => handlers[name].delete(fn);
  },

  get active() {
    return store.state && store.state.active;
  },

  elapsedMs(a = this.active) {
    if (!a) return 0;
    return (a.pausedAt || Date.now()) - a.startedAt - a.pausedTotal;
  },
  remainingSec(a = this.active) {
    if (!a) return 0;
    return Math.max(0, Math.round((a.plannedMin * 60000 - this.elapsedMs(a)) / 1000));
  },
  progress(a = this.active) {
    return a ? Math.min(1, this.elapsedMs(a) / (a.plannedMin * 60000)) : 0;
  },

  start({ plannedMin, mode = 'focus', taskId = null, goalId = null, blockId = null, sound = 'off', volume = 0.5 }) {
    if (this.active) return;
    if (store.state.settings.notify && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    store.update((s) => {
      s.active = { startedAt: Date.now(), plannedMin, mode, taskId, goalId, blockId, pausedAt: null, pausedTotal: 0, distractions: 0, pauses: 0, tabAways: 0, awayMs: 0, awayStart: null, sound };
    }, { silent: true });
    if (sound !== 'off') ambient.start(sound, volume);
    this.run();
    fire('change');
  },

  run() {
    clearInterval(iv);
    iv = setInterval(() => this.tick(), 250);
    this.tick();
  },

  tick() {
    const a = this.active;
    if (!a) return clearInterval(iv);
    if (!a.pausedAt && this.remainingSec(a) <= 0) return this.finish(true);
    fire('tick', a);
  },

  pause() {
    const a = this.active;
    if (!a || a.pausedAt) return;
    store.update(() => {
      a.pausedAt = Date.now();
      a.pauses += 1;
    }, { silent: true });
    ambient.stop();
    fire('change');
  },
  resume() {
    const a = this.active;
    if (!a || !a.pausedAt) return;
    store.update(() => {
      a.pausedTotal += Date.now() - a.pausedAt;
      a.pausedAt = null;
    }, { silent: true });
    if (a.sound && a.sound !== 'off') ambient.start(a.sound, store.state.settings.volume);
    fire('change');
  },
  distract() {
    const a = this.active;
    if (!a) return;
    store.update(() => {
      a.distractions += 1;
    }, { silent: true });
    fire('tick', a);
  },

  // Called by the page visibility handler.
  away(isAway) {
    const a = this.active;
    if (!a || a.mode !== 'focus' || a.pausedAt || !store.state.settings.trackTabAway) return;
    store.update(() => {
      if (isAway && !a.awayStart) a.awayStart = Date.now();
      if (!isAway && a.awayStart) {
        const gone = Date.now() - a.awayStart;
        a.awayStart = null;
        if (gone > 8000) {
          a.tabAways += 1;
          a.awayMs += gone;
        }
      }
    }, { silent: true });
  },

  finish(completed) {
    const a = this.active;
    if (!a) return null;
    clearInterval(iv);
    if (a.pausedAt) a.pausedTotal += Date.now() - a.pausedAt;
    const ms = Math.min(this.elapsedMs({ ...a, pausedAt: null, pausedTotal: a.pausedTotal }), a.plannedMin * 60000 * 1.02);
    const actualMin = Math.max(0, Math.round(ms / 60000));
    ambient.stop();
    store.update((s) => {
      s.active = null;
    }, { silent: true });
    let record = null;
    if (a.mode === 'focus' && actualMin >= 1) {
      const quality = focusQuality({ plannedMin: a.plannedMin, actualMin, distractions: a.distractions, tabAways: a.tabAways, awayMs: a.awayMs, pauses: a.pauses, finished: completed });
      record = A.recordSession({ start: a.startedAt, end: Date.now(), plannedMin: a.plannedMin, actualMin, goalId: a.goalId, taskId: a.taskId, blockId: a.blockId, distractions: a.distractions, tabAways: a.tabAways, pauses: a.pauses, quality, completed });
    }
    if (completed) {
      chime();
      if (store.state.settings.notify && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(a.mode === 'focus' ? 'Focus session complete' : 'Break is over', { body: a.mode === 'focus' ? `${actualMin} minutes done. Nice work.` : 'Ready for the next block?' });
        } catch (e) { /* notifications are optional */ }
      }
    }
    document.title = 'Lodestar';
    fire('change');
    fire('complete', { active: a, record, completed, actualMin });
    return record;
  },

  resumeIfAny() {
    if (this.active) {
      // A session that ended while the app was closed finishes now.
      this.run();
    }
  },

  label(a = this.active) {
    return a ? fmtClock(this.remainingSec(a)) : '';
  },
};

document.addEventListener('visibilitychange', () => focus.away(document.hidden));
