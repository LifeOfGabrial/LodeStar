// Tiny router helper plus a place for views to ask each other to do things.

export const nav = {
  pending: null,
  handlers: {},
  go(route, pending = null) {
    this.pending = pending;
    if (location.hash === `#/${route}`) window.dispatchEvent(new HashChangeEvent('hashchange'));
    else location.hash = `#/${route}`;
  },
  take() {
    const p = this.pending;
    this.pending = null;
    return p;
  },
  run(name, arg) {
    const fn = this.handlers[name];
    if (fn) fn(arg);
    else this.go(name);
  },
  route() {
    return (location.hash.replace(/^#\//, '') || 'today').split('?')[0];
  },
};
