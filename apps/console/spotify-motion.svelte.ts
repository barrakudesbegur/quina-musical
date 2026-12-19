// spotify-queue. The panel and the dialog each own a set of slots. A request
// can move between those slots, including across the current / upcoming split.
import { tick, untrack } from 'svelte';
import { parseCssDurationMs } from '../../packages/ui/components/hold/long-press.ts';
import { invert } from './logic/next-to-now.ts';

type Part = { el: HTMLElement; rect: DOMRect; color: string; opacity: string };
type Slot = { now: boolean; parts: Map<string, Part> };

function measure(root: HTMLElement) {
  const slots = new Map<string, Slot>();
  const bounds = root.getBoundingClientRect();
  const top = root.scrollTop ? root.querySelector('[data-sp-now]')?.getBoundingClientRect().bottom ?? bounds.top : bounds.top;
  for (const row of root.querySelectorAll<HTMLElement>('[data-sp-key]')) {
    const key = row.dataset.spKey!;
    const now = row.hasAttribute('data-sp-now');
    const box = row.getBoundingClientRect();
    if (!box.width || box.top >= bounds.bottom || box.bottom <= (now ? bounds.top : top)) continue;
    const slot = slots.get(key) ?? { now, parts: new Map<string, Part>() };
    slots.set(key, slot);
    for (const el of row.querySelectorAll<HTMLElement>('[data-sp-part], .cover, .list-row__title, .list-row__sub')) {
      if (el.hasAttribute('data-sp-exit')) continue;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const name = el.dataset.spPart ?? (el.classList.contains('cover') ? 'cover' :
        el.classList.contains('list-row__sub') ? 'artist' : 'title');
      const { color, opacity } = getComputedStyle(el);
      slot.parts.set(name, { el, rect, color, opacity });
    }
  }
  return slots;
}

// The playing slot reuses its DOM. Keep its outgoing artist in place
// for the crossfade even when the song moves back into the queue.
function departure(name: string, { el, opacity, rect, color }: Part, host?: HTMLElement) {
  const copy = el.cloneNode(true) as HTMLElement;
  copy.setAttribute('aria-hidden', 'true');
  copy.dataset.spExit = '';
  Object.assign(copy.style, {
    position: 'absolute', pointerEvents: 'none', margin: 0,
    left: el.offsetLeft + 'px', top: el.offsetTop + 'px',
    width: el.offsetWidth + 'px', height: el.offsetHeight + 'px',
  });
  if (host) {
    // A promoted row is removed before the next paint. Keep its outgoing
    // byline over the original slot, outside the keyed list.
    const bounds = host.getBoundingClientRect();
    const style = getComputedStyle(el);
    Object.assign(copy.style, {
      left: rect.left - bounds.left + host.scrollLeft + 'px',
      top: rect.top - bounds.top + host.scrollTop + 'px',
      font: style.font, color, lineHeight: style.lineHeight,
    });
  }
  return (easing: string, duration: number) => {
    (host ?? el.parentElement)?.append(copy);
    const exit = copy.animate(name === 'artist' ? [{ opacity }, { opacity: 0 }] : [
      { transform: 'none', opacity },
      { transform: 'translateY(-18%) scale(.82)', opacity: 0 },
    ], { duration: name === 'artist' ? duration * .36 : 155, easing: name === 'artist' ? 'ease-in-out' : easing, fill: 'forwards' });
    exit.onfinish = exit.oncancel = () => copy.remove();
    return exit;
  };
}

function travel(name: string, start: Part, end: Part, promoting: boolean, returning: boolean): Keyframe[] {
  const { dx, dy, sy: scale } = invert(start.rect, end.rect);
  if (Math.abs(dx) + Math.abs(dy) < 0.5 && Math.abs(1 - scale) < 0.01) return [];
  const at = (x: number, y: number, k: number) => ({
    zIndex: returning ? 2 : 'auto',
    transformOrigin: 'top left', transform: `translate(${x}px,${y}px) scale(${k})`,
  });
  const frames: Keyframe[] = [{ ...at(dx, dy, scale), color: start.color, opacity: start.opacity }];
  if (name === 'cover' && (promoting || returning) && Math.abs(dy) > 85 && scale !== 1) {
    // The phone's controls sit in the direct path. Bend around the lower
    // left corner of the buttons, keeping the cover small until it's clear.
    for (const t of [.25, .5, .75]) {
      const x = promoting ? (1 - t) ** 2 : 1 - t ** 2;
      const y = promoting ? 1 - t ** 2 : (1 - t) ** 2;
      frames.push(at(dx * x, dy * y, 1 + (scale - 1) * y));
    }
  }
  frames.push({ ...at(0, 0, 1), color: end.color, opacity: end.opacity });
  return frames;
}

export function queueMotion(root: () => HTMLElement | undefined, order: () => (string | undefined)[]) {
  // Compare primitive identities so polling, volume changes and pause labels
  // never measure the DOM or restart an in-flight transition.
  const signature = $derived(JSON.stringify(order()));
  let previous: string | undefined;
  let running: Animation[] = [];
  $effect.pre(() => {
    const host = root();
    const before = previous;
    previous = host ? signature : undefined;
    if (!host || !before || before === previous || !host.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    // Sample the painted positions before cancelling. A second skip can pick
    // up the first move partway through, without snapping to its destination.
    const from = measure(host);
    for (const animation of running) animation.cancel();
    running = [];
    const keys = untrack(order);
    const playing = [...from].find(([, slot]) => slot.now);
    const copies = playing && playing[0] !== keys[0] ? [...playing[1].parts]
      .filter(([name]) => name === 'artist' || !keys.includes(playing[0]))
      .map(([name, part]) => departure(name, part)) : [];
    const promoted = keys[0] && keys[0] !== playing?.[0] ? from.get(keys[0])?.parts.get('artist') : null;
    if (promoted) copies.push(departure('artist', promoted, host));
    let obsolete = false;
    void tick().then(() => {
      if (obsolete || !host.isConnected || !from.size) return;
      const to = measure(host);
      const style = getComputedStyle(host);
      const changed = [...to].some(([key, slot]) => slot.now && !from.get(key)?.now);
      const duration = changed ? parseCssDurationMs(style.getPropertyValue('--dur-spotify-queue'), 540) : 300;
      const easing = style.getPropertyValue('--ease-out').trim() || 'ease-out';
      // A soft takeoff leaves the artwork legible in its starting slot.
      const options = { duration, easing: changed ? style.getPropertyValue('--ease-spotify-queue').trim() || 'ease-in-out' : easing };
      if (changed) running.push(...copies.map(play => play(easing, duration)));
      for (const [key, slot] of to) {
        const old = from.get(key);
        for (const [name, part] of slot.parts) {
          const start = old?.parts.get(name);
          // A change of role crossfades the byline where it belongs. Rows
          // staying in the list carry theirs with them, at full opacity.
          if (name === 'artist' && changed && (!start || old?.now !== slot.now)) {
            // The moving title crosses this line near the first third.
            running.push(part.el.animate([
              { opacity: 0 }, { opacity: 0, offset: .36 }, { opacity: part.opacity, offset: .94 },
            ], { duration, easing: 'linear' }));
            continue;
          }
          if (start) {
            const frames = travel(name, start, part, slot.now && !old?.now, !slot.now && !!old?.now);
            if (frames.length) running.push(part.el.animate(frames, options));
          } else if (slot.now) {
            // Previous came from outside the visible queue. Give the
            // returning song time to clear the playing slot.
            running.push(part.el.animate([
              { transform: 'translateY(-20%) scale(.82)', opacity: 0 },
              { transform: 'none', opacity: part.opacity },
            ], { duration: 260, delay: 210, fill: 'backwards', easing }));
          } else if (!host.scrollTop) {
            const horizontal = part.el.closest('.second') && slot.parts.size === 1;
            const offset = horizontal ? 'translateX(24px)' : 'translateY(100%)';
            const clip = horizontal ? 'inset(0 100% 0 0)' : 'inset(0 0 100% 0)';
            // When mobile artwork gains a title, wait for the previous one to clear.
            const delay = old && name !== 'cover' ? 285 : 0;
            running.push(part.el.animate([
              { transform: offset, clipPath: clip }, { transform: 'none', clipPath: 'inset(0)' },
            ], { ...options, delay, duration: duration - delay, fill: 'backwards' }));
          }
        }
      }
    });
    return () => { obsolete = true; };
  });
  $effect(() => {
    if (!root()) return;
    return () => {
      for (const animation of running) animation.cancel();
      running = [];
    };
  });
}
