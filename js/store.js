// One state object, saved to the Python server and mirrored in localStorage.

const LS_KEY = 'lodestar.state.v1';

export function defaultState() {
  return {
    v: 1,
    onboarded: false,
    settings: {
      name: '',
      theme: 'dark',
      accent: 'amber',
      wake: 390,
      sleep: 1350,
      peak: 'morning',
      weekStart: 1,
      h24: true,
      focusLen: 50,
      breakLen: 10,
      longBreakLen: 20,
      dayCapH: 6,
      sound: 'off',
      volume: 0.5,
      notify: false,
      trackTabAway: true,
      blocklist: [],
    },
    seasons: [],
    activeSeason: null,
    goals: [],
    tasks: [],
    blocks: [],
    routines: [],
    routineDone: {},
    external: [],
    sessions: [],
    active: null,
    ritual: {},
    reviews: {},
    journal: [],
    memory: [],
    braindump: [],
  };
}

const listeners = new Set();
const statusListeners = new Set();
let emitQueued = false;
let saving = false;
let pending = false;
let timer = null;

function emit() {
  if (emitQueued) return;
  emitQueued = true;
  queueMicrotask(() => {
    emitQueued = false;
    listeners.forEach((fn) => fn(store.state));
  });
}

function setStatus(s) {
  store.status = s;
  statusListeners.forEach((fn) => fn(s));
}

export const store = {
  state: null,
  rev: 0,
  mode: 'server',
  status: 'saved',

  get s() {
    return this.state;
  },

  async load() {
    let local = null;
    try {
      local = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    } catch (e) {
      local = null;
    }
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (!res.ok) throw new Error('bad status');
      const doc = await res.json();
      this.mode = 'server';
      this.rev = doc.rev;
      if (doc.state) this.state = doc.state;
      else {
        this.state = local || defaultState();
        if (local) this.queueSave();
      }
    } catch (e) {
      this.mode = 'local';
      this.state = local || defaultState();
      setStatus('local');
    }
    this.fill();
    return this.state;
  },

  // Adds any fields a newer version of the app expects.
  fill() {
    const d = defaultState();
    for (const k of Object.keys(d)) if (this.state[k] === undefined) this.state[k] = d[k];
    for (const k of Object.keys(d.settings)) if (this.state.settings[k] === undefined) this.state.settings[k] = d.settings[k];
  },

  update(fn, opts = {}) {
    fn(this.state);
    this.queueSave();
    if (!opts.silent) emit();
  },

  replace(next) {
    this.state = next;
    this.fill();
    this.flush();
    emit();
  },

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  onStatus(fn) {
    statusListeners.add(fn);
    return () => statusListeners.delete(fn);
  },

  queueSave() {
    setStatus('saving');
    clearTimeout(timer);
    timer = setTimeout(() => this.flush(), 450);
  },

  async flush() {
    clearTimeout(timer);
    if (saving) {
      pending = true;
      return;
    }
    saving = true;
    try {
      try {
        localStorage.setItem(LS_KEY, JSON.stringify(this.state));
      } catch (e) {
        // Storage can be full or blocked, the server copy still works.
      }
      if (this.mode === 'server') {
        const res = await fetch('/api/state', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ baseRev: this.rev, state: this.state }),
        });
        if (res.status === 409) {
          const doc = await res.json();
          this.rev = doc.rev;
          this.state = doc.state;
          this.fill();
          emit();
          document.dispatchEvent(new CustomEvent('lodestar:conflict'));
        } else if (res.ok) {
          this.rev = (await res.json()).rev;
        } else throw new Error('save failed');
      }
      setStatus(this.mode === 'server' ? 'saved' : 'local');
    } catch (e) {
      setStatus('error');
    } finally {
      saving = false;
      if (pending) {
        pending = false;
        this.flush();
      }
    }
  },
};

window.addEventListener('pagehide', () => {
  if (store.state && store.status === 'saving') store.flush();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && store.state && store.status === 'saving') store.flush();
});

// Downloads a backup straight from the browser, so it works with or without the Python server.
export function exportBackup() {
  const blob = new Blob([JSON.stringify(store.state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `lodestar-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
