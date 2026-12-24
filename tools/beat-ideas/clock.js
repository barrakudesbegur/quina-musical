// PROTOTYPE TOOL: a page on a clock the recorder moves by hand, so each video frame is drawn at its own exact time
// whatever the machine is doing. Timers, rAF, Date and performance.now follow it; CSS and Web Animations are held and
// put at its time (those pinned to the timeline's zero, as the beat's are, at the clock itself).
(() => {
  const EPOCH = Date.UTC(2026, 11, 27, 21, 0, 0);
  const real = { Date, raf: requestAnimationFrame.bind(window), setTimeout: window.setTimeout.bind(window) };
  let now = 0;
  let id = 1;
  const timers = new Map();
  let frames = [];
  const D = class extends real.Date {
    constructor(...a) { a.length ? super(...a) : super(EPOCH + now); }
    static now() { return EPOCH + now; }
  };
  window.Date = D;
  performance.now = () => now;
  Object.defineProperty(performance, 'timeOrigin', { get: () => EPOCH });
  window.setTimeout = (fn, ms = 0, ...args) => { const k = id++; timers.set(k, { at: now + Math.max(1, Number(ms) || 0), fn, args }); return k; };
  window.setInterval = (fn, ms = 0, ...args) => { const every = Math.max(1, Number(ms) || 0); const k = id++; timers.set(k, { at: now + every, fn, args, every }); return k; };
  window.clearTimeout = window.clearInterval = (k) => { timers.delete(k); };
  window.requestAnimationFrame = (fn) => { const k = id++; frames.push([k, fn]); return k; };
  window.cancelAnimationFrame = (k) => { frames = frames.filter((f) => f[0] !== k); };
  window.requestIdleCallback = (fn) => window.setTimeout(() => fn({ didTimeout: false, timeRemaining: () => 10 }), 50);
  window.cancelIdleCallback = window.clearTimeout;
  let rnd = 12345;
  Math.random = () => ((rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648);
  const held = new WeakMap();
  const animations = () => {
    for (const a of document.getAnimations()) {
      if (a.timeline !== document.timeline) continue;
      let h = held.get(a);
      if (!h) held.set(a, (h = { from: now - (a.startTime === 0 ? now : Math.max(0, Math.min(17, Number(a.currentTime) || 0))), pinned: false }));
      if (a.playState === 'running' && a.startTime === 0) h.pinned = true;
      if (a.playState === 'finished') continue;
      const t = h.pinned ? now : now - h.from;
      if (a.playState !== 'paused') a.pause();
      const end = Number(a.effect?.getComputedTiming().endTime);
      if (Number.isFinite(end) && t >= end) a.finish();
      else a.currentTime = t;
    }
  };
  window.quinaClock = {
    epoch: EPOCH,
    /** Move on to `to` ms: due timers in order, then one frame's callbacks, then every animation at that time. */
    async tick(to) {
      for (;;) {
        let next = null;
        for (const [k, t] of timers) if (t.at <= to && (!next || t.at < next[1].at)) next = [k, t];
        if (!next) break;
        now = Math.max(now, next[1].at);
        if (next[1].every) next[1].at += next[1].every; else timers.delete(next[0]);
        try { next[1].fn(...next[1].args); } catch (e) { console.error(e); }
      }
      now = to;
      await Promise.resolve();
      const due = frames;
      frames = [];
      for (const [, fn] of due) { try { fn(now); } catch (e) { console.error(e); } }
      await Promise.resolve();
      animations();
      // A real frame, so new animations start (their events pin them) and observers answer; then place them again.
      await new Promise((r) => real.raf(() => real.raf(r)));
      animations();
    },
  };
})();
