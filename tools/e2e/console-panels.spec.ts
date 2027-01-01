// Regressions at tablet sizes: celebrating must not push anything down, and the FX grid
// shares one frame with either host (the Effects tab in play, a panel during breaks).
import { expect, test } from '@playwright/test';
import { startRelay } from './support/relay.ts';

test('tablet console keeps the music panel height and draws a single frame around effects', async ({ page }) => {
  const relay = await startRelay();
  try {
    for (const viewport of [{ width: 1024, height: 768 }, { width: 820, height: 1180 }]) {
      await page.setViewportSize(viewport);
      let breakHeight = 0;
      for (const scene of ['interval', 'celebration', 'celebrationBingo', 'play']) {
        await page.goto(relay.url + '/console/?demo=' + scene);
        await page.locator('.console__main').waitFor();
        await page.evaluate(() => document.fonts.ready);
        if (scene === 'play') {
          await page.getByRole('tab', { name: /Efectes/ }).click();
        } else {
          const height = await page.locator('.interval-music').evaluate((el) => el.getBoundingClientRect().height);
          if (scene === 'interval') breakHeight = height;
          else {
            expect(height).toBe(breakHeight);
            const status = page.locator('.celebration-panel__head [role="status"]');
            await expect(status).toHaveCount(1);
            const field = page.locator('.winner-form input').first();
            const top = await field.evaluate((el) => el.getBoundingClientRect().top);
            await field.fill('Maria');
            expect(await field.evaluate((el) => el.getBoundingClientRect().top)).toBe(top);
            const buttons = page.locator('.interval-music .win-music button');
            await expect(buttons).toHaveCount(3);
            expect(await buttons.evaluateAll((els) => els.every((el) =>
              el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight))).toBe(true);
          }
        }
        if (scene === 'play' || scene === 'interval') {
          const pad = page.locator('.sound-pad:visible').first();
          await expect(pad).toHaveCSS('border-top-width', '0px');
          await expect(pad).toHaveCSS('box-shadow', 'none');
          if (scene === 'play') {
            expect(await pad.evaluate((el) => getComputedStyle(el.closest('.tabs')!, '::after').content)).toBe('none');
          }
          expect(await pad.evaluate((el) => {
            const frame = getComputedStyle(el.closest('.panel, .tabs__panel')!);
            const radius = parseFloat(frame.borderTopLeftRadius) - parseFloat(frame.borderTopWidth);
            return radius > 0 && parseFloat(getComputedStyle(el.firstElementChild!).borderTopLeftRadius) === radius
              && parseFloat(getComputedStyle(el.lastElementChild!).borderBottomRightRadius) === radius;
          })).toBe(true);
        }
      }
      for (const scene of ['checkStarted', 'checkTwo']) {
        await page.goto(relay.url + '/console/?demo=' + scene);
        const grid = page.locator('.check-grid');
        await grid.waitFor();
        await page.evaluate(() => document.fonts.ready);
        expect(await grid.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
        if (scene === 'checkStarted') {
          await expect(page.locator('.check-board__back')).toBeEnabled();
          await expect(page.locator('.check-board__back')).toContainText('Descarta el cartró');
        }
      }
    }
  } finally {
    await relay.stop();
  }
});

test('the Break countdown and controls stay put while background music loads and starts', async ({ page }) => {
  const relay = await startRelay();
  try {
    const start = Date.now();
    await page.clock.install({ time: start });
    await page.clock.pauseAt(start + 1000);
    const layout = () => page.evaluate(() => [
      '.interval-music', '.interval-music__song', '.interval-music__steps', '.break-time',
    ].map(selector => {
      const { top, height } = document.querySelector(selector)!.getBoundingClientRect();
      return [top, height];
    }));
    const pattern = page.getByTestId('music-toggle').locator('.ds-pattern[data-pattern="stripes"]');
    for (const width of [375, 936, 1024]) {
      await page.emulateMedia({ reducedMotion: width === 936 ? 'reduce' : 'no-preference' });
      await page.setViewportSize({ width, height: 820 });
      await page.goto(relay.url + '/console/?demo=intervalLoading');
      await page.clock.runFor(350);
      await page.evaluate(() => document.fonts.ready);
      const song = page.locator('.interval-music__song');
      const cover = page.locator('.interval-music__covers');
      await expect(song).toContainText('Last Christmas');
      await expect(page.getByText('Mantén per silenciar', { exact: true })).toHaveCount(0);
      await expect(pattern).toHaveCount(0);
      const initial = await layout();
      const art = await cover.innerHTML();
      await page.clock.runFor(1000);
      await expect(page.getByTestId('music-toggle')).toHaveAccessibleName('Reprèn la música del descans');
      await expect(page.getByTestId('interval-skip')).toBeDisabled();
      await expect(song).toContainText('Last Christmas');
      await expect(song).toContainText('Wham!');
      await expect(song).not.toContainText(/Encara sona|Carregant/);
      expect(await cover.innerHTML()).toEqual(art);
      expect(await layout()).toEqual(initial);
      await page.clock.runFor(1000);
      await expect(song).toContainText('Snowman');
      await expect(pattern).toBeVisible();
      const animation = () => pattern.evaluate(el => getComputedStyle(el, '::before').animationName);
      expect(await animation()).toBe(width === 936 ? 'none' : 'ds-pattern-pan');
      await expect(page.getByTestId('interval-skip')).toBeEnabled();
      expect(await layout()).toEqual(initial);
      await page.goto(relay.url + '/console/?demo=intervalSilent');
      await page.clock.runFor(350);
      await expect(song).toContainText('Silenci');
      await expect(pattern).toBeVisible();
      expect(await animation()).toBe(width === 936 ? 'none' : 'ds-pattern-pan');
      expect(await layout()).toEqual(initial);
    }
  } finally {
    await relay.stop();
  }
});

test('the next song folds into a button, and stays hidden through a reload and a landing', async ({ browser }) => {
  const relay = await startRelay();
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  try {
    const page = await context.newPage();
    const eye = page.getByRole('switch', { name: 'Mostra la cançó següent' });
    const dock = page.locator('.next-dock');
    const now = page.getByTestId('now-playing');
    await page.goto(relay.url + '/console/?demo=play');
    await expect(dock).toContainText('Waka Waka');
    await expect(eye).toBeChecked();
    await eye.tap();
    await expect(eye).not.toBeChecked();
    // Folded, the song has left the page, and its button ends the Pace's row, a finger wide.
    await expect(dock.locator('.song-tile')).toHaveCount(0);
    await expect(dock.locator('.next-song__disc')).toHaveCSS('opacity', '1');
    const [button, faster] = [await eye.boundingBox(), await page.getByRole('button', { name: /^Més ràpid/ }).boundingBox()];
    expect(button!.width).toBe(48);
    expect(button!.y).toBeCloseTo(faster!.y, 0);
    expect(button!.x).toBeGreaterThan(faster!.x + faster!.width);
    await page.goto(relay.url + '/console/?demo=spinFlow');
    await expect(eye).not.toBeChecked();
    await expect(dock).not.toContainText('Waka Waka');
    await expect(now).toContainText('Waka Waka', { timeout: 15_000 });
    await expect(dock.locator('.song-tile')).toHaveCount(0);
    // A Line's Celebration has no Pace: the button is in the winners' title row.
    await page.goto(relay.url + '/console/?demo=celebration');
    await eye.tap();
    await expect(eye).toBeChecked();
    await expect(dock).toContainText('Waka Waka');
  } finally {
    await context.close();
    await relay.stop();
  }
});

test('the opening console opens the guide on «Horari», then where it was left, and Llançament stays at the break', async ({ page }) => {
  const relay = await startRelay();
  try {
    for (const viewport of [{ width: 1024, height: 768 }, { width: 820, height: 1180 }]) {
      await page.setViewportSize(viewport);
      await page.goto(relay.url + '/console/?demo=before');
      const script = page.getByTestId('opening-script');
      await expect(script).toContainText('Guió de la nit');
      await expect(page.getByTestId('throw-button')).toHaveCount(0);
      await script.click();
      await expect(page.getByTestId('script-hours')).toBeVisible();
      await page.getByRole('tab', { name: 'Benvinguda' }).click();
      await page.reload();
      await script.click();
      await expect(page.getByTestId('script-welcome')).toBeVisible();
      await page.getByRole('tab', { name: 'Horari' }).click();
      await page.locator('.script-dialog__close').click();
      await expect(page.getByTestId('script-hours')).toBeHidden();
      await expect(script).toBeVisible();
      await page.goto(relay.url + '/console/?demo=interval');
      await expect(page.getByTestId('throw-button')).toBeVisible();
      await expect(script).toHaveCount(0);
    }
  } finally {
    await relay.stop();
  }
});

test('the first intro offers Back and the projector pause covers even the highest stickers', async ({ page }) => {
  const relay = await startRelay();
  try {
    await page.goto(relay.url + '/console/?demo=openingIntro');
    await expect(page.getByRole('button', { name: /Enrere/ }).first()).toBeEnabled();
    await page.goto(relay.url + '/projector/?demo=openingIntroPaused');
    await expect(page.locator('.stage__pause')).toBeVisible();
    // The projector is normally non-interactive. Allow hit-testing the layers here.
    await page.addStyleTag({ content: '.stage__pause, .round-start__collage > * { pointer-events: auto !important }' });
    const logos = page.locator('.scene--roundStart .round-start__collage > *');
    await expect(logos.first()).toBeVisible();
    await expect.poll(() => logos.evaluateAll(items => items.every(item => {
      const { x, y, width, height } = item.getBoundingClientRect();
      return !!document.elementFromPoint(x + width / 2, y + height / 2)?.closest('.stage__pause');
    }))).toBe(true);
  } finally {
    await relay.stop();
  }
});

test('presenters see the plan and both screens wait for the same heartbeat before revealing an answer', async ({ page }) => {
  const relay = await startRelay();
  try {
    await page.setViewportSize({ width: 1024, height: 768 });
    const start = Date.UTC(2026, 11, 19, 18);
    await page.clock.install({ time: start });
    await page.clock.pauseAt(start + 1000);
    for (const screen of ['console', 'projector']) {
      const tablet = screen === 'console';
      const go = async (demo: string) => {
        await page.goto(relay.url + '/' + screen + '/?demo=' + demo);
        await page.clock.runFor(250);
      };
      await go('checkPlannedBingo');
      await expect(page.locator('[data-suspense="planned"]')).toHaveCount(tablet ? 2 : 0);
      if (tablet) {
        await expect(page.locator('.check-card__head')).not.toContainText('Suspens');
        await expect(page.locator('[data-suspense="planned"] .check-pulse')).toHaveCount(2);
      }
      for (const [demo, mark] of [['checkHeartbeat', 'bad'], ['checkHeartbeatPass', 'ok']]) {
        await go(demo);
        const active = page.locator('[data-suspense="active"]');
        await expect(active).toHaveCount(1);
        await expect(active).not.toHaveAttribute('data-mark', /ok|bad/);
        const cell = await active.elementHandle();
        if (tablet) await expect(page.locator('[data-anim="check-pace"]').first()).toContainText(/Resol ara/i);
        // The badge pulses for as long as this suspense lasts, on the heartbeats the show sent.
        const pulse = await active.locator('.card-cell__badge').evaluate((badge) => badge.getAnimations().flatMap((a) => (a.effect instanceof KeyframeEffect
          ? [{ ms: a.effect.getTiming().duration, beats: a.effect.getKeyframes().filter((k) => k.scale === '1.26').map((k) => Math.round(k.computedOffset * 2000) - 55) }] : [])));
        expect(pulse).toContainEqual({ ms: 2000, beats: [0, 800, 1200, 1600] });
        await page.clock.runFor(1900);
        if (!tablet) {
          // The show hasn't said how it ended: the room's page can't know, however long it waits.
          await expect(active).toHaveCount(1);
          await expect(active).not.toHaveAttribute('data-mark', /ok|bad/);
          await go(mark === 'ok' ? 'checkValid' : 'checkFailed');
          await expect(page.locator(`[data-mark="${mark}"]`).first()).toBeVisible();
          continue;
        }
        await expect(active).toHaveCount(0);
        expect(await cell?.getAttribute('data-mark')).toBe(mark);
        await expect(page.locator('[data-anim="check-pace"]').first()).toContainText(mark === 'ok' ? /Celebrem/i : /Fallada/i);
      }
    }
  } finally {
    await relay.stop();
  }
});

test('Pausa has one timed resume button in every console layout', async ({ page }) => {
  const relay = await startRelay();
  try {
    const start = Date.UTC(2026, 11, 19, 18);
    await page.clock.install({ time: start });
    await page.clock.pauseAt(start + 1000);
    for (const viewport of [{ width: 1024, height: 768 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      for (const scene of ['openingIntroPaused', 'pause', 'checkStartedPaused', 'checkReviewPaused', 'beforePaused', 'intervalPaused', 'celebrationPaused', 'afterPaused']) {
        await page.goto(relay.url + '/console/?demo=' + scene);
        await page.clock.runFor(250);
        await page.evaluate(() => document.fonts.ready);
        if (scene === 'pause') {
          const music = page.getByTestId('music-toggle');
          await expect(music).toHaveText('Descans');
          await expect(music).toHaveAccessibleName('Posa música del descans');
          for (const id of ['interval-back', 'music-toggle', 'interval-skip']) {
            const button = page.getByTestId(id);
            expect((await button.boundingBox())!.width).toBeGreaterThanOrEqual(44);
          }
        }
        const resume = page.getByRole('button', { name: 'Acaba la pausa' });
        await expect(resume, scene).toBeVisible();
        await expect(resume).toBeEnabled();
        await expect(resume).toHaveAttribute('data-icon-placement', 'top');
        const zigzag = resume.locator('.ds-pattern[data-pattern="zigzag"]');
        await expect(zigzag).toBeVisible();
        expect(await zigzag.evaluate(el => el.getAnimations({ subtree: true }).some(a =>
          a instanceof CSSAnimation && a.animationName === 'ds-pattern-pan' && a.playState === 'running'))).toBe(true);
        await expect(resume.locator('.two-level__strip')).toHaveCount(0);
        await expect(page.locator('.pause-panel, [data-testid="chime-switch"], [data-testid="check-talk-auto"]')).toHaveCount(0);
        const elapsed = resume.locator('.elapsed-pill');
        const time = await elapsed.innerText();
        await expect(resume).toHaveAccessibleDescription('Pausa des de fa ' + time);
        await page.clock.runFor(1100);
        await expect(elapsed).not.toHaveText(time);
        expect(await resume.evaluate((button) => {
          const outer = button.getBoundingClientRect();
          const icon = button.querySelector('.button__icon')!.getBoundingClientRect();
          const label = button.querySelector('.button__label')!.getBoundingClientRect();
          return icon.bottom <= label.top + 1 && ['.button__icon', '.button__label', '.elapsed-pill'].every((selector) => {
            const rect = button.querySelector(selector)!.getBoundingClientRect();
            return rect.left >= outer.left && rect.right <= outer.right && rect.top >= outer.top && rect.bottom <= outer.bottom;
          });
        }), scene).toBe(true);
      }
    }
  } finally {
    await relay.stop();
  }
});

test('Spotify slides retained requests both ways and fades the playing artist in place', async ({ page }) => {
  const relay = await startRelay();
  try {
    let current = 0;
    const songs = ['A', 'B', 'C', 'D'].map(id => ({ id, title: 'Track ' + id, artist: 'Artist ' + id, album: '', cover: null }));
    await page.route('**/api/spotify', r => r.fulfill({ json: {
      connected: true, ready: true, eligible: true, phase: 'live', revision: 'one',
      track: songs[current], queue: songs.slice(current + 1), background: true, volume: 75,
    } }));
    await page.goto(relay.url + '/console/?demo=interval');
    await page.locator('.sp-preview').waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        const animation = animate.apply(this, args);
        if (this.closest('[data-anim="spotify-queue"]')) {
          animation.pause();
          animation.currentTime = 0;
        }
        return animation;
      };
    });
    for (const dialog of [false, true]) {
      if (dialog) {
        await page.locator('.sp-preview').click();
        await page.locator('.sp-list').waitFor();
        // The entire dialog scales in. Wait for its transform before measuring row positions.
        await page.getByRole('dialog', { name: 'Cua de Spotify' }).evaluate(el =>
          Promise.all(el.getAnimations().map(a => a.finished)));
      }
      const root = page.locator(dialog ? '.sp-queue' : '.interval-music__layout');
      const currentTitle = root.locator(dialog ? '.sp-now .list-row__title' : '.sp-heading strong');
      const rows = root.locator(dialog ? '.sp-list .cover' : '.sp-preview .cover');
      const artist = root.locator(dialog ? '.sp-now .list-row__sub' : '.sp-heading [data-sp-part=artist]');
      const at = (ms: number) => root.evaluate((el, t) => {
        for (const animation of el.getAnimations({ subtree: true })) animation.currentTime = t;
      }, ms);
      for (const next of [1, 0]) {
        const y = (index: number) => rows.nth(index).evaluate(el => el.getBoundingClientRect().y);
        const before = await y(next);
        current = next;
        await expect(currentTitle.first()).toHaveText(songs[next].title);
        await at(0);
        const target = 1 - next;
        expect(await y(target)).toBeCloseTo(before, 0);
        await at(105);
        const outgoing = await artist.evaluateAll(els => els.map(el => Number(getComputedStyle(el).opacity)));
        expect(outgoing.some(o => o > 0 && o < 1)).toBe(true);
        await at(200);
        const middle = await y(target);
        await at(320);
        const incoming = await artist.first().evaluate(el => ({ opacity: getComputedStyle(el).opacity, transform: getComputedStyle(el).transform }));
        expect(Number(incoming.opacity)).toBeGreaterThan(0);
        expect(Number(incoming.opacity)).toBeLessThan(1);
        expect(incoming.transform).toBe('none');
        await at(550);
        const end = await y(target);
        expect(middle).toBeGreaterThan(Math.min(before, end) + 1);
        expect(middle).toBeLessThan(Math.max(before, end) - 1);
        await root.evaluate(el => el.getAnimations({ subtree: true }).forEach(a => a.cancel()));
      }
    }
  } finally { await relay.stop(); }
});

test('Cerca keeps all twelve card positions visible in Dempeus and regular rounds', async ({ page }) => {
  const relay = await startRelay();
  try {
    for (const scene of ['desgraciat', 'play']) {
      await page.setViewportSize({ width: 1194, height: 829 });
      await page.goto(relay.url + '/console/?demo=' + scene);
      await page.getByRole('tab', { name: 'Cerca' }).click();
      const tab = page.locator('.search-tab');
      const modes = tab.locator('.search-tab__modes');
      await modes.getByText('Cartró').click();
      const pad = tab.locator('.numpad');
      for (const digit of '57') await pad.getByRole('button', { name: digit, exact: true }).click();
      await pad.locator('.numpad__key--enter').click();
      await expect(tab.locator('.card-peek__cell')).toHaveCount(12);
      await page.evaluate(() => document.fonts.ready);
      for (const future of [false, true]) {
        if (future) await tab.getByRole('switch', { name: 'Mostra el futur' }).click();
        for (const [width, height] of [[1194, 829], [1024, 768], [1280, 720], [820, 1180]]) {
          await page.setViewportSize({ width, height });
          const fits = await tab.evaluate(el => {
            const rect = (selector: string) => el.querySelector(selector)!.getBoundingClientRect();
            const bottom = rect('.search-box--card').bottom;
            const grid = rect('.card-peek__grid');
            return el.scrollWidth <= el.clientWidth && Math.abs(rect('.search-tab__modes').bottom - bottom) < 1
              && rect('.search-tab__future').bottom <= bottom
              && grid.bottom <= Math.min(rect('.card-peek').bottom, el.getBoundingClientRect().bottom) + 1;
          });
          expect(fits, scene + ' ' + width + ' future=' + future).toBe(true);
        }
      }
      await modes.getByText('Cançons').click();
      await expect(tab.locator('input[type=search]')).toBeVisible();
    }
  } finally { await relay.stop(); }
});

test('the Desgraciat winner gets a Quina and phone picker dismissal leaves settings alone', async ({ page }) => {
  const relay = await startRelay();
  try {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(relay.url + '/console/?demo=celebrationStanding');
    await page.locator('.open-prizes').press('Enter');
    const drawer = page.locator('#show-winners');
    await expect(drawer.locator('.sheet-grip')).toBeFocused();
    const row = drawer.locator('.record').first();
    await expect(row.locator('.round-mark')).toHaveAttribute('data-kind', 'desgraciat');
    await expect(row.locator('.prize-kind')).toHaveText('Quina');
    await expect(drawer.locator('.round-info')).toContainText('Quina del Desgraciat');
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(relay.url + '/console/?demo=afterMusic');
    await page.locator('.header__menu').click();
    await page.locator('.phone-jumps button').last().click();
    const theme = page.locator('.console');
    const before = await theme.getAttribute('data-theme');
    await page.locator('.fxkey').first().click();
    await expect(page.locator('.fx-pop:popover-open')).toBeVisible();
    const target = await page.locator('.theme-options button').last().boundingBox();
    if (!target) throw new Error('theme controls missing');
    await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
    await expect(page.locator('.fx-pop:popover-open')).toHaveCount(0);
    expect(await theme.getAttribute('data-theme')).toBe(before);
  } finally {
    await relay.stop();
  }
});

test('console warnings, navigation and neutral button edges follow the active theme', async ({ page }) => {
  const relay = await startRelay();
  try {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(relay.url + '/console/?demo=interval&theme=dark');
    const face = (selector: string) => page.locator(selector + ' .icon-button__piece').evaluate(el => [
      getComputedStyle(el).backgroundColor, getComputedStyle(el).color, getComputedStyle(el, '::before').boxShadow,
    ]);
    const reference = await face('.open-script');
    expect(await face('[data-testid=interval-back]')).toEqual(reference);
    expect(await face('[data-testid=interval-skip]')).toEqual(reference);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.header__menu').click();
    await expect(page.locator('#spotify')).toContainText('Quina Musical');
    await expect(page.locator('#spotify h2 svg')).toBeVisible();
    const jump = page.locator('.attention-strip button').filter({ hasText: 'Wii' });
    await expect(jump).toHaveAttribute('data-level', 'warning');
    await expect(page.locator('.settings-count .icon')).toBeAttached();
    await expect(page.locator('#pending-settings')).toContainText('Wii desconnectada');
    await jump.click();
    await expect(page.locator('.phone-jumps [aria-current]')).toHaveText('Equip');
    await expect(page.locator('#equipment[data-located]')).toBeVisible();
    const top = await page.locator('#equipment').evaluate(el => el.getBoundingClientRect().top - el.closest('.workarea')!.getBoundingClientRect().top);
    expect(top).toBeGreaterThanOrEqual(10);
    const acknowledge = page.locator('#equipment').getByRole('button', { name: /^Entès/ });
    const pos = await acknowledge.boundingBox();
    await acknowledge.click();
    await expect(jump).toHaveCount(0);
    await expect(page.locator('#pending-settings')).not.toContainText('Wii desconnectada');
    if (pos) expect(await page.evaluate(({ x, y, width, height }) =>
      !!document.elementFromPoint(x + width / 2, y + height / 2)?.closest('[role=switch]'), pos)).toBe(false);
    await page.reload();
    await page.locator('.header__menu').click();
    await expect(page.locator('#equipment .reminder-head button')).toHaveText('Mostra');
    await page.locator('#equipment .reminder-head button').click();
    await expect(jump).toBeVisible();
  } finally {
    await relay.stop();
  }
});

test('the Desgraciat keypad leaves standing card numbers visible and tappable on a short tablet', async ({ browser }) => {
  const relay = await startRelay();
  const context = await browser.newContext({ hasTouch: true, reducedMotion: 'reduce', viewport: { width: 960, height: 600 } });
  try {
    const page = await context.newPage();
    await page.goto(relay.url + '/console/?demo=desgraciatFew');
    await page.getByTestId('finale-start').tap();
    const pad = page.getByTestId('finale-pad');
    const cards = pad.locator('.finale-picks__scroller');
    const keys = pad.locator('.claim-pad__keys');
    await expect(cards).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of [[960, 600], [1024, 660], [1194, 834], [820, 1180]]) {
      await page.setViewportSize({ width, height });
      const picks = await cards.boundingBox();
      const digits = await keys.boundingBox();
      expect(picks && digits && (picks.x + picks.width <= digits.x || picks.y + picks.height <= digits.y), width + '×' + height).toBe(true);
    }
    await page.setViewportSize({ width: 960, height: 600 });
    const enter = pad.getByTestId('finale-enter');
    const first = cards.locator('.finale-pick__card').first();
    await first.tap({ timeout: 3000 });
    await expect(pad.locator('.claim-pad__display')).toContainText('22');
    await enter.tap();
    await expect(cards.locator('[data-card-id="22"]')).toHaveAttribute('data-added', 'true');
    // With #22 standing, #23's hit cannot be a shared save.
    await page.keyboard.type('23');
    await enter.tap();
    await expect(pad.getByTestId('finale-card')).toHaveAttribute('data-verdict', 'fallen');
    await expect(enter).toBeInViewport({ ratio: 1 });
    await cards.evaluate(el => { el.scrollTop = el.scrollHeight; });
    const last = cards.locator('.finale-pick__card').last();
    const number = (await last.innerText()).replace('#', '').trim();
    await last.tap({ timeout: 3000 });
    await expect(pad.locator('.claim-pad__display')).toContainText(number);
    await enter.tap();
    await expect(pad.getByTestId('finale-go')).toBeEnabled();
  } finally {
    await context.close();
    await relay.stop();
  }
});

test('rapid Wii picker edits compose before the first reply and an occupied key needs confirmation', async ({ page }) => {
  const relay = await startRelay();
  try {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(relay.url + '/console/?demo=interval');
    await page.locator('.header__menu').click();
    await page.locator('.phone-jumps button').last().click();
    await page.locator('#equipment .fxkey').first().click();
    const picker = page.locator('.fx-pop:popover-open');
    const sent = () => page.evaluate(() => (window as { __quinaDemoLog?: { cmd: string; fxUp?: string[] }[] })
      .__quinaDemoLog?.filter(c => c.cmd === 'setGame') ?? []);
    const tada = picker.locator('[data-sound="tada"]');
    await expect(tada).toHaveAttribute('aria-pressed', 'true');
    await tada.press('Space');
    expect(await sent()).toHaveLength(0);
    // The demo logs commands without echoing any snapshot.
    await picker.evaluate(root => {
      for (const id of ['horn', 'boom', 'buzzer', 'boom']) root.querySelector<HTMLButtonElement>(`[data-sound="${id}"]`)!.click();
    });
    expect((await sent()).at(-1)?.fxUp).toEqual(['tada', 'horn', 'buzzer']);
    await picker.locator('[data-sound="among-us"]').click();
    const swap = picker.getByRole('button', { name: /Intercanvia/ });
    await expect(swap).toContainText('Among Us');
    expect(await sent()).toHaveLength(4);
    await swap.click();
    expect((await sent()).at(-1)).toMatchObject({ fxUp: ['among-us', 'horn', 'buzzer'], fxLeft: 'tada' });
  } finally { await relay.stop(); }
});
