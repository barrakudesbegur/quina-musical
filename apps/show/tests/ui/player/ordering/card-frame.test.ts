// The card typed on the player's page (logic/card-frame.ts, pay/typed-card.svelte.ts; comandes ADR 0021): the address
// Redsys's frame is asked for, what it says in a few words, comandes's answers, and the form's state with a fake frame
// speaking Redsys's words: ready once it answers, a card given once, a wrong one said, another form, and the bank's page
// when the frame says this site isn't listed, says nothing, or comes from somewhere else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerSvelteModules } from '../../support/svelte-modules.ts';
import { problem } from './fixtures.ts';

registerSvelteModules();
const page = new EventTarget();
Object.assign(globalThis, {
  addEventListener: page.addEventListener.bind(page),
  removeEventListener: page.removeEventListener.bind(page),
  document: { activeElement: null },
});

const { frameError, frameSrc, frameWord, hex, typedNext, typedRefusal, typesCards } = await import('../../../../../player/ordering/logic/card-frame.ts');
const { ANSWER_MS, LOAD_MS, TypedCardForm } = await import('../../../../../player/ordering/pay/typed-card.svelte.ts');

const ORIGIN = 'https://sis-t.redsys.es:25443';
const FORM = { frameUrl: `${ORIGIN}/sis/getInputNC`, merchantCode: '999008881', terminal: '1', order: '0412ABCDEFGH', form: 'form_1' };
const LOOK = { background: 'rgb(255, 246, 229)', ink: 'rgb(23, 19, 43)' };

test('offered on Redsys with cardForm, unless this phone fell back to Stripe', () => {
  const redsys = { livemode: true, bizumRequest: true, savedCards: true, cardForm: true };
  assert.equal(typesCards({ redsys }, false), true);
  assert.equal(typesCards({ redsys }, true), false);
  assert.equal(typesCards({ redsys: { ...redsys, cardForm: false } }, false), false);
  assert.equal(typesCards({}, false), false);
  assert.equal(typesCards(null, false), false);
});

test('the frame’s address: Redsys’s compact layout, its values in hex, our colours', () => {
  const url = new URL(frameSrc(FORM, LOOK));
  assert.equal(url.origin + url.pathname, FORM.frameUrl);
  const plain = (name: string): string => Buffer.from(url.searchParams.get(name) ?? '', 'hex').toString();
  assert.deepEqual([plain('fuc'), plain('terminal'), plain('order')], ['999008881', '1', '0412ABCDEFGH']);
  assert.deepEqual(['estiloInsite', 'ocultarBoton', 'mostrarLogo', 'idioma', 'frame'].map((name) => url.searchParams.get(name)), ['inline', 'true', 'false', 'CA', 'inSite']);
  assert.match(plain('styleBox'), /grid-template-rows:52px 52px;height:104px;/u);
  assert.match(plain('styleBoxText'), /color:rgb\(23, 19, 43\)/u);
  assert.equal(hex('Pagar'), '5061676172');
});

test('the frame’s words, and nothing else', () => {
  assert.deepEqual(frameWord('merchantValidation'), { kind: 'asks' });
  assert.deepEqual(frameWord({ idOper: 'a998ca443f05c8ff' }), { kind: 'card', operationId: 'a998ca443f05c8ff' });
  assert.deepEqual(frameWord({ idOper: '-1' }), { kind: 'used' });
  assert.deepEqual(frameWord({ error: 'msg18' }), { kind: 'notHere' });
  assert.deepEqual(frameWord({ error: 'msg16' }), { kind: 'error', text: 'Repassa el número de la targeta.' });
  for (const other of [null, 'hola', 7, {}, { idOper: '<script>' }, { idOper: 7 }]) assert.equal(frameWord(other), null);
  assert.deepEqual(['msg1', 'msg5', 'msg12', 'msg99'].map(frameError), [
    'Omple les dades de la targeta.',
    'Repassa la caducitat.',
    'Repassa el CVV.',
    'Repassa les dades de la targeta.',
  ]);
});

test('comandes’s answers and refusals', () => {
  assert.deepEqual(typedNext({ outcome: 'unknown' }), { kind: 'pending' });
  assert.deepEqual(typedNext({ outcome: 'refused' }), { kind: 'refused' });
  const refusal = (code: string, extra = {}, status = 409): string => typedRefusal(problem(code as 'conflict', extra, status).error).kind;
  assert.equal(refusal('validation', { issues: [] }, 400), 'again');
  assert.equal(refusal('conflict'), 'pending');
  assert.equal(refusal('featureDisabled', { feature: 'cardForm' }, 503), 'off');
  assert.equal(refusal('paymentProviderChanged', { provider: 'stripe', reason: 'switched' }), 'providerChanged');
  assert.equal(refusal('internal', {}, 500), 'failed');
  assert.deepEqual(typedRefusal({ kind: 'network', reason: 'timeout' }), { kind: 'notSent' });
});

type Frame = Parameters<InstanceType<typeof TypedCardForm>['attach']>[0];

/** A form whose frame answers as Redsys's does: `card` is what it shows; `listed`: whether the bank lists this site. */
function made(options: { readonly listed?: boolean; readonly silent?: boolean; readonly noForm?: boolean; readonly from?: string } = {}) {
  const store = {
    cardFrameRefused: false,
    asked: 0,
    newCardForm() {
      store.asked += 1;
      return Promise.resolve(options.noForm === true ? null : { ...FORM, form: `form_${String(store.asked)}` });
    },
  };
  const frame = { card: '' as string, used: false, said: [] as unknown[] };
  const contentWindow = {
    postMessage(word: unknown, target: string): void {
      assert.equal(target, ORIGIN, 'only ever to Redsys’s own address');
      frame.said.push(word);
      if (options.silent === true) return;
      const say = (data: unknown): void => {
        page.dispatchEvent(Object.assign(new Event('message'), { data, origin: options.from ?? ORIGIN, source: contentWindow }));
      };
      if (typeof word !== 'object' || word === null) return;
      if ('payFromModule' in word) say(options.listed === false ? { error: 'msg18' } : 'merchantValidation');
      if ('validation' in word) {
        if (!frame.card.endsWith('3')) say({ error: frame.card === '' ? 'msg1' : 'msg16' });
        else say({ idOper: frame.used ? '-1' : 'a998ca443f05c8ff' });
        frame.used ||= frame.card.endsWith('3');
      }
    },
  };
  const node = { contentWindow, blur: () => setFocus(null) } as unknown as Frame;
  const form = new TypedCardForm(store);
  form.attach(node);
  return { form, store, frame, node };
}
const setFocus = (node: unknown): void => {
  Object.assign(document, { activeElement: node });
};
const settled = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

test('ready once the frame answers, and the try-out hands nothing over; the card typed is given, and given again to a second tap', async (context) => {
  const { form, frame } = made();
  const stop = form.start(LOOK);
  context.after(stop);
  await settled();
  assert.equal(form.src, frameSrc(FORM, LOOK));
  form.loaded();
  assert.equal(form.phase, 'ready');
  assert.deepEqual(frame.said, ['domain', { payFromModule: true }], 'never agreed to the try-out');
  frame.card = '4548810000000003';
  const card = { form: 'form_1', operationId: 'a998ca443f05c8ff' };
  assert.deepEqual(await form.typed(), card);
  assert.deepEqual(await form.typed(), card, 'the same card, without asking the frame again: its number gives it once');
  stop();
  assert.equal(await form.typed(), 'bank', 'the box gone');
});

test('a wrong card is said under the box, and going back into the frame clears it; one changed after it was given asks for it again', async (context) => {
  context.mock.timers.enable({ apis: ['setInterval'] });
  const { form, frame, node, store } = made();
  const stop = form.start(LOOK);
  context.after(stop);
  await settled();
  form.loaded();
  assert.equal(await form.typed(), null);
  assert.equal(form.error, 'Omple les dades de la targeta.');
  setFocus(node);
  context.mock.timers.tick(150);
  assert.deepEqual([form.inside, form.error], [true, null]);
  frame.card = '4548810000000003';
  assert.notEqual(await form.typed(), null);
  assert.equal(form.inside, false, 'Safari’s focus let go');
  context.mock.timers.tick(150);
  setFocus(node);
  context.mock.timers.tick(150);
  assert.equal(await form.typed(), null);
  assert.equal(form.error, 'Torna a escriure la targeta.');
  assert.equal(store.asked, 2, 'another form');
  setFocus(null);
});

test('the bank’s page takes the card when the site isn’t listed, the frame says nothing or never loads, or there’s no form', async (context) => {
  const unlisted = made({ listed: false });
  const stops = [unlisted.form.start(LOOK)];
  // Their timers would keep the process alive after a failure.
  context.after(() => {
    for (const stop of stops) stop();
  });
  await settled();
  unlisted.form.loaded();
  assert.deepEqual([unlisted.form.phase, unlisted.store.cardFrameRefused], ['failed', true]);
  assert.equal(await unlisted.form.typed(), 'bank');
  assert.equal(new TypedCardForm(unlisted.store).phase, 'failed', 'not tried again on this visit');

  const none = made({ noForm: true });
  stops.push(none.form.start(LOOK));
  await settled();
  assert.deepEqual([none.form.phase, none.store.cardFrameRefused], ['failed', false]);

  context.mock.timers.enable({ apis: ['setTimeout'] });
  const silent = made({ silent: true });
  stops.push(silent.form.start(LOOK));
  await settled();
  silent.form.loaded();
  const waiting = silent.form.typed();
  context.mock.timers.tick(ANSWER_MS);
  assert.equal(await waiting, 'bank', 'a tap meanwhile waits, then goes to the bank’s page');

  const stuck = made();
  stops.push(stuck.form.start(LOOK));
  await settled();
  context.mock.timers.tick(LOAD_MS);
  assert.equal(stuck.form.phase, 'failed');

  const other = made({ from: 'https://elsewhere.test' });
  stops.push(other.form.start(LOOK));
  await settled();
  other.form.loaded();
  assert.equal(other.form.phase, 'loading', 'only Redsys’s address is heard');
});
