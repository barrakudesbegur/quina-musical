// view(): each mockup World against the content spec (temp/mac-app/mac-app-spec.md): §3's S1–S11 table (the header,
// the icon, what's enabled), the E1–E13 table (the light, its level, the banner), §2.2's OK words, §1.2's menu, and
// the mockups' D369 defaults (alerts, not held buttons; the toolbar's one button).
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { APP_CHECKLIST, SHOW_SCENES, type AppAction, type AppButton, type AppLightId, type AppView, type GameStand, type ShowScene } from '@quina/protocol';
import { NOW, WORLDS } from './test-worlds.ts';
import { describeGame, failures, levelFromDb, startNeedsChoice, view } from './view.ts';
import type { World } from './world.ts';

const V = (name: string): AppView => {
  const w = WORLDS[name];
  assert.ok(w, name);
  return view(w());
};
const light = (v: AppView, id: AppLightId) => v.estat.lights.find((l) => l.id === id)!;
const menuItem = (v: AppView, title: string) => v.menu.find((m) => m.kind === 'item' && m.title === title) as Extract<AppView['menu'][number], { kind: 'item' }> | undefined;
const confirmOf = (a: AppAction) => (a.do === 'cmd' ? a.confirm : undefined);
const screen = (v: AppView, n: number) => v.pantalles.screens.find((s) => s.n === n)!;
const enabled = (b: AppButton) => b.enabled;

describe('S1–S11 (spec §3)', () => {
  test('S1: not set up, its steps, «Prepara aquest portàtil», no start', () => {
    const v = V('s01a-not-set-up');
    assert.equal(v.code, 'S1');
    assert.equal(v.estat.header.title, 'Aquest portàtil no està preparat');
    assert.deepEqual(v.estat.header.buttons.map((b) => [b.title, b.style]), [['Prepara aquest portàtil', 'prominent'], ['Torna a comprovar', 'plain']]);
    assert.equal(v.toolbar.primary.title, 'Engegar el show');
    assert.equal(v.toolbar.primary.enabled, false);
    assert.equal(v.icon.badge, 'fail', 'neutral, with a failure mark');
    assert.equal(v.estat.lightsTitle, null);
    const [auto, hand] = v.estat.steps;
    assert.equal(auto!.title, "Ho fa l'app");
    // The app carries its engine, packages and pages (D381): only what this laptop still needs.
    assert.deepEqual(auto!.steps.map((s) => s.name), ['Espai al disc', 'MacWiiPair', 'Pla de la nit', 'Fitxers del repertori'], 'the plan first: it names the repertoire (D633)');
    assert.equal(hand!.title, 'A mà');
    assert.deepEqual(hand!.steps.map((s) => [s.name, s.state, s.button?.title]), [
      ['Vinculació amb el núvol', 'needsYou', 'Vincula amb el núvol'],
      ['Aparellar el comandament', 'pending', 'Obre MacWiiPair'],
    ]);
    // D382: one organizers' sign-in, the same as Admin's; no file to choose.
    assert.equal(hand!.steps[0]!.detail, "Inicia la sessió amb el compte de Barrakudes, el mateix que l'Admin. Només cal un cop per portàtil.");
    assert.deepEqual(hand!.steps[0]!.button!.action, { do: 'signIn', url: 'https://quina.barrakudesbegur.org/api/laptop/key', failed: "No s'ha pogut vincular amb el núvol. Torna-ho a provar." });
    assert.equal(v.estat.signInAgain, null);
    // The plan and the media need the link's token first; the media the plan too (it names the repertoire, D633).
    assert.equal(auto!.steps.find((s) => s.id === 'plan')!.button!.enabled, false);
    assert.equal(auto!.steps.find((s) => s.id === 'media')!.button, null);
    assert.equal(menuItem(v, 'Falten 4 passos: «Prepara aquest portàtil»')?.enabled, true);
    assert.equal(menuItem(v, 'Engegar el show')?.enabled, false);
    assert.equal(menuItem(v, 'Comprova-ho tot')?.enabled, false);
    assert.equal(v.sidebar.find((s) => s.pane === 'estat')!.mark, 'warn');
  });

  test('S1 preparing: the running step with its bar, «Atura la preparació»', () => {
    const v = V('s01b-preparing');
    assert.equal(v.state, 'preparing');
    assert.equal(v.estat.header.title, 'Preparant aquest portàtil…');
    const media = v.estat.steps[0]!.steps.find((s) => s.id === 'media')!;
    assert.equal(media.state, 'running');
    assert.equal(media.detail, '3,1 de 7,2 GB · queden uns 6 min');
    assert.ok(media.progress !== null && Math.abs(media.progress - 3.1 / 7.2) < 1e-9);
    assert.equal(v.estat.steps[0]!.steps.find((s) => s.id === 'plan')!.detail, 'Quina Musical 2026 · 6 quines.');
    const queuedWorld = WORLDS['s01b-preparing']!();
    queuedWorld.preparing = { step: 'plan', queue: ['media'], progress: null };
    assert.equal(view(queuedWorld).estat.steps[0]!.steps.find((s) => s.id === 'media')!.detail, 'Després del pla de la nit.');
    assert.deepEqual(v.estat.header.buttons.map((b) => b.title), ['Atura la preparació']);
    assert.equal(v.icon.badge, 'busy');
  });

  test('S1 with only the by-hand step left', () => {
    const v = V('s01c-needs-hand');
    assert.equal(v.state, 'needsHand');
    assert.equal(v.estat.header.title, 'Falta un pas a mà');
    assert.equal(v.estat.header.note, "L'app ja ha fet la seva part. Falta «Vincula amb el núvol».");
    assert.equal(menuItem(v, 'Falta 1 pas: «Prepara aquest portàtil»')?.enabled, true);
  });

  test('S1 when the cloud refuses the key (D382): the step says so, the alert asks once to sign in again', () => {
    const v = V('p-cloud-key-refused');
    assert.equal(v.code, 'S1');
    const step = v.estat.steps.flatMap((g) => g.steps).find((s) => s.id === 'cloudKey')!;
    assert.deepEqual([step.state, step.detail, step.button?.title], ['needsYou', "El núvol ja no accepta la clau d'aquest portàtil. Torna a iniciar la sessió.", 'Vincula amb el núvol']);
    const signIn = { do: 'signIn', url: 'https://quina.barrakudesbegur.org/api/laptop/key', failed: "No s'ha pogut vincular amb el núvol. Torna-ho a provar." };
    assert.deepEqual(v.estat.signInAgain, {
      id: 'cloudKeyRefused',
      alert: { title: "El núvol ja no accepta la clau d'aquest portàtil.", message: 'Torna a iniciar la sessió.', confirm: 'Vincula amb el núvol', cancel: 'Ara no', destructive: false, critical: false },
      confirm: signIn,
    });
    assert.deepEqual(v.settings.cloud.rows.map((r) => [r.value, r.level]), [['quina.barrakudesbegur.org', null], ["El núvol ja no accepta la clau d'aquest portàtil", 'warn']]);
    assert.deepEqual(v.settings.cloud.button?.action, signIn);
    // While the show runs, the cloud light's banner offers the same sign-in.
    const w = WORLDS['s06-round']!();
    w.setup.cloudKey = { ...w.setup.cloudKey, done: false, problem: 'refused' };
    w.cloud.answer = { ...w.cloud.answer!, refused: true };
    const running = view(w);
    const banner = running.estat.banners.find((b) => b.id === 'refused')!;
    assert.equal(banner.detail, "El núvol ja no accepta la clau d'aquest portàtil. Torna a iniciar la sessió.");
    assert.deepEqual(banner.action?.action, signIn);
    assert.equal(running.estat.signInAgain?.id, 'cloudKeyRefused');
  });

  test('S2: «Preparat», the note, «Engegar» on, the lights «aturat», local addresses greyed', () => {
    const v = V('s02-ready');
    assert.equal(v.code, 'S2');
    assert.equal(v.estat.header.title, 'Preparat');
    assert.equal(v.estat.header.note, 'Engega el portàtil per a la nit. La nit es comença a la consola: «Començar la nit».');
    assert.equal(v.subtitle, 'Preparat');
    // A green check before «Preparat», in the subtitle and the header (the user, 5 Dec: «Preparant» looks too alike).
    assert.equal(v.subtitleLevel, 'ok');
    assert.deepEqual([v.estat.header.symbol, v.estat.header.tone], ['checkmark.circle.fill', 'ok']);
    assert.deepEqual([v.toolbar.primary.title, v.toolbar.primary.enabled, v.toolbar.primary.style], ['Engegar el show', true, 'prominent']);
    // No Game anywhere: «Engegar» still opens the start sheet (D634: its resume code), «Continua» first and chosen.
    assert.deepEqual(v.toolbar.primary.action, { do: 'sheet', sheet: { sheet: 'start' } });
    assert.deepEqual(v.sheets.start!.options.map((o) => [o.game, o.detail.slice(0, 4)]), [['continue', 'Cap:'], ['new', 'A «A'], ['code', 'Sens']]);
    assert.equal(v.sheets.start!.selected, 'continue');
    assert.ok(v.estat.lights.every((l) => l.level === 'off' && l.word === 'aturat' && l.message === ''));
    assert.equal(v.icon.badge, 'none');
    const rows = v.adreces.sections.flatMap((s) => s.rows);
    assert.deepEqual(rows.map((r) => [r.id, r.open.enabled]), [['tablet', false], ['laptop', false], ['online', true], ['adminLaptop', false], ['adminOnline', true]]);
    assert.equal(screen(v, 1).calibrate.enabled, false);
    assert.equal(v.comprovacions.summary.title, '0 FALLA, 2 AVÍS, 17 OK: A punt');
    const repertori = v.comprovacions.groups[0]!.rows.map((r) => r.name);
    assert.deepEqual(repertori.slice(-3), ['Campaneta', 'Logos i imatges', 'Fitxers'], "the plan's images, with the repertoire's files");
    assert.deepEqual(v.estat.banners, [], 'every image here: no banner');
    assert.ok(v.comprovacions.summary.detail.startsWith('Amb el show aturat només es comproven el repertori i el portàtil.'));
    assert.deepEqual(v.comprovacions.groups.map((g) => [g.title, g.empty]), [['Repertori', null], ['Portàtil', null], ['Xarxa', 'Quan el show estigui engegat.'], ['Núvol', 'Quan el show estigui engegat.']]);
    assert.equal(v.estat.game!.rows.find((r) => r.label === 'Partida en aquest portàtil')!.value, 'Cap: en engegar, comença a «Abans de començar»');
  });

  test('test mode (D356): the subtitle, the header line, «Proves» beside the icon', () => {
    const v = V('s02t-ready-test-mode');
    assert.equal(v.subtitle, 'Preparat · Mode proves');
    assert.equal(v.estat.header.testModeLine, 'Mode proves: la consola diu «Proves». Mai la nit.');
    assert.equal(v.icon.title, 'Proves');
    assert.equal(v.menu[0]!.kind === 'header' && v.menu[0]!.title, 'Preparat · Mode proves');
    assert.equal(V('s05t-doors-test-mode').subtitle, 'Abans de començar · Mode proves');
  });

  test('S3: «Engegant…», the six steps, «Cancel·la» only', () => {
    const v = V('s03-starting');
    assert.equal(v.code, 'S3');
    assert.deepEqual(v.estat.steps[0]!.steps.map((s) => [s.name, s.state]), [
      ['Portàtil despert', 'done'], ['Show', 'done'], ['So', 'done'], ['Enllaç amb el núvol', 'running'], ['Pantalles locals', 'pending'], ['Comprovacions', 'pending'],
    ]);
    assert.equal(v.estat.steps[0]!.steps[3]!.detail, 'Connectant amb quina.barrakudesbegur.org…');
    assert.deepEqual([v.toolbar.primary.title, v.toolbar.primary.action], ['Cancel·la', { do: 'cmd', cmd: { cmd: 'cancelStart' } }]);
    assert.equal(v.icon.badge, 'busy');
    assert.equal(v.menu[0]!.kind === 'header' && v.menu[0]!.title, 'Engegant… · Enllaç amb el núvol');
    assert.equal(menuItem(v, 'Engegar el show')?.enabled, false);
  });

  test('S4: «No s\'ha pogut engegar: Show», its fix, «Torna-ho a provar» / «Cancel·la»', () => {
    const v = V('s04-start-failed');
    assert.equal(v.code, 'S4');
    assert.equal(v.estat.header.title, "No s'ha pogut engegar: Show");
    assert.match(v.estat.header.note!, /El port 5174 ja és ocupat/);
    assert.equal(v.toolbar.primary.title, 'Torna-ho a provar');
    assert.deepEqual(v.estat.header.buttons.map((b) => b.title), ['Cancel·la']);
    assert.equal(v.icon.badge, 'fail');
    const none = V('s04b-nothing-to-continue').estat;
    assert.equal(none.header.note, "No s'ha pogut recuperar la partida del núvol. Torna-ho a provar, o «Cancel·la» i «Partida nova» per començar de zero.");
    assert.equal(none.steps[0]!.steps[1]!.detail, "No s'ha pogut recuperar la partida del núvol.");
  });

  test('S5: the doors, the note, how long, «Aturar» asks (plainly), «Calibra» on, Sortida asks nothing', () => {
    const v = V('s05-doors');
    assert.equal(v.code, 'S5');
    assert.equal(v.estat.header.title, 'Abans de començar');
    assert.equal(v.estat.header.note, 'Per començar la nit: «Començar la nit» a la consola.');
    assert.equal(v.estat.header.since, 'En marxa fa 25 min');
    assert.equal(v.toolbar.primary.title, 'Aturar el show…');
    const stop = confirmOf(v.toolbar.primary.action)!;
    assert.deepEqual([stop.title, stop.confirm, stop.destructive, stop.critical], ['Aturar el show?', 'Atura el show', false, false]);
    assert.equal(stop.message, "La música s'atura i les pantalles es queden sense show. La partida es desa: en tornar a engegar, continua a l'última cançó comptada.");
    assert.ok(enabled(screen(v, 1).calibrate) && enabled(screen(v, 1).identify));
    assert.equal(screen(v, 1).footer, null);
    assert.ok(v.so.output.sections.flatMap((s) => s.options).every((o) => !confirmOf(o.action)));
    assert.equal(v.icon.badge, 'ok');
  });

  test('S6: a round, «Aturar» in red with the caution symbol, «Calibra» off, Sortida asks first', () => {
    const v = V('s06-round');
    assert.equal(v.code, 'S6');
    assert.equal(v.estat.header.title, 'Quina 3 · En joc · 14 cançons comptades');
    assert.equal(v.subtitle, 'Quina 3 · En joc');
    assert.equal(v.estat.header.since, 'En marxa fa 1 h 12 min');
    const stop = confirmOf(v.toolbar.primary.action)!;
    assert.deepEqual([stop.title, stop.destructive, stop.critical], ['Aturar el show? Hi ha una quina en joc.', true, true]);
    assert.equal(screen(v, 1).calibrate.enabled, false);
    assert.equal(screen(v, 1).identify.enabled, false);
    assert.equal(screen(v, 1).footer, 'Calibra i Identifica: només abans de començar o al descans.');
    const scarlett = v.so.output.sections.flatMap((s) => s.options).find((o) => o.title === 'Scarlett 2i2 · USB')!;
    assert.equal(confirmOf(scarlett.action)?.title, "Canviar la sortida enmig d'una quina?");
    const quit = menuItem(v, 'Sortir de Quina Musical…')!;
    assert.equal(confirmOf(quit.action)?.confirm, 'Atura el show i surt');
  });

  test('S7: Pausa and the Hold', () => {
    assert.equal(V('s07a-pause').estat.header.title, 'Quina 3 · En joc · 14 cançons comptades · Pausa');
    assert.equal(V('s07a-pause').subtitle, 'Quina 3 · Pausa');
    assert.equal(V('s07b-hold').estat.header.title, 'Quina 3 · En joc · 14 cançons comptades · En espera');
    assert.equal(V('s07b-hold').code, 'S7');
    assert.ok(confirmOf(V('s07a-pause').toolbar.primary.action)!.destructive, 'as S6');
  });

  test('S8: the Break, «Calibra» on', () => {
    const v = V('s08-break');
    assert.equal(v.code, 'S8');
    assert.equal(v.estat.header.title, 'Descans després de la Quina 3');
    assert.equal(v.subtitle, 'Descans');
    assert.ok(screen(v, 1).calibrate.enabled);
    assert.equal(confirmOf(v.toolbar.primary.action)!.destructive, false);
  });

  test("a round's intro (F73, leak 20): the introduced round, with no count; the Break's line keeps the round before", () => {
    const v = V('s08b-intro');
    assert.equal(v.estat.header.title, 'Comença la Quina 4');
    assert.equal(v.subtitle, 'Comença la Quina 4');
    assert.equal(v.menu[0]!.kind === 'header' && v.menu[0]!.title, 'Comença la Quina 4', "the menu's state line");
    assert.equal(v.state, 'round', 'its state is still the round\'s (the app can stop it as one)');
    assert.equal(V('s08-break').estat.header.title, 'Descans després de la Quina 3');
  });

  test('S9: the end, its note, «Aturar» not red, «Calibra» off', () => {
    const v = V('s09-end');
    assert.equal(v.code, 'S9');
    assert.equal(v.estat.header.title, 'Final de la nit');
    assert.equal(v.estat.header.note, 'Tot és al núvol: Admin → Importar i exportar.');
    assert.equal(confirmOf(v.toolbar.primary.action)!.destructive, false);
    assert.equal(screen(v, 1).calibrate.enabled, false);
    assert.equal(v.estat.game!.rows.find((r) => r.label === 'Partida en aquest portàtil')!.value, 'Final de la nit · 6 quines jugades');
  });

  test('S10: «Aturant…», the uploads first, nothing enabled; stuck after 30 s: «Atura igualment…»', () => {
    const v = V('s10a-stopping');
    assert.equal(v.code, 'S10');
    assert.equal(v.estat.header.title, 'Aturant…');
    assert.deepEqual(v.estat.steps[0]!.steps.map((s) => s.name), ['Pujant 12 entrades al núvol', 'Show', 'Pantalles locals', 'Portàtil despert']);
    assert.equal(v.estat.steps[0]!.steps[0]!.progress, 0.6);
    assert.equal(v.toolbar.primary.enabled, false);
    assert.equal(v.icon.badge, 'busy');
    assert.deepEqual(v.estat.header.buttons, []);
    const stuck = V('s10b-stopping-stuck');
    assert.equal(stuck.state, 'stoppingStuck');
    const anyway = stuck.estat.header.buttons[0]!;
    assert.equal(anyway.title, 'Atura igualment…');
    assert.deepEqual(anyway.action.do === 'cmd' && anyway.action.cmd, { cmd: 'stop', force: true });
    assert.equal(confirmOf(anyway.action)!.message, 'Queden 12 entrades per pujar al núvol. Es pujaran en tornar a engegar el show.');
    // The menu bar too: a stop asked from there had no way on but the window (21 Dec, no internet).
    const item = (x: typeof v) => x.menu.find((e) => e.kind === 'item' && (e.title === 'Aturar el show…' || e.title === 'Atura igualment…'));
    const menuStop = item(v)!;
    assert.ok(menuStop.kind === 'item' && menuStop.title === 'Aturar el show…' && !menuStop.enabled, 'while uploads progress: nothing to do');
    const menuAnyway = item(stuck)!;
    assert.ok(menuAnyway.kind === 'item' && menuAnyway.enabled && menuAnyway.title === 'Atura igualment…');
    assert.deepEqual(menuAnyway.action, anyway.action);
  });

  test('S11: as S2, with this laptop\'s Game and the start sheet', () => {
    const v = V('s11-ready-after-game');
    assert.equal(v.code, 'S11');
    assert.equal(v.estat.header.title, 'Preparat');
    // The same Game here and in the cloud: «Engegar» continues at once (D634); the sheet is «Engegar amb opcions…».
    assert.equal(v.estat.game!.footer, '«Engegar el show» continua la partida. Per començar una partida nova o recuperar-ne una altra, tria «Opcions…».');
    assert.deepEqual(v.toolbar.primary.action, { do: 'cmd', cmd: { cmd: 'start', game: 'continue', takeOver: false } });
    assert.deepEqual(v.toolbar.options, { title: 'Opcions…', enabled: true, style: 'plain', symbol: 'chevron.down', action: { do: 'sheet', sheet: { sheet: 'start' } } });
    assert.deepEqual(menuItem(v, 'Engegar amb opcions…')!.action, { do: 'sheet', sheet: { sheet: 'start' } });
    // A real choice opens the sheet: the cloud on another Game, or no Game on this laptop (S2's).
    const differs = V('sh-start-cloud-differs');
    assert.deepEqual(differs.toolbar.primary.action, { do: 'sheet', sheet: { sheet: 'start' } });
    assert.equal(differs.toolbar.options, null, 'the main button already opens the chooser');
    assert.equal(V('s02-ready').toolbar.options, null, 'no duplicate action on first launch');
    assert.equal(differs.estat.game!.footer, 'En engegar, trieu «Continua la partida», «Partida nova» o una partida del núvol.');
    assert.equal(V('s06-round').toolbar.options, null, 'running: no start');
    const sheet = v.sheets.start!;
    assert.deepEqual(sheet.options.map((o) => [o.title, o.detail]), [
      ['Continua la partida', 'Descans després de la Quina 3 · 41 cançons comptades · fa 20 min'],
      ['Partida nova', "A «Abans de començar», sense cartrons en joc. La partida d'abans (assaig) no continua. Els mòbils guarden els cartrons."],
      ['Recupera amb el codi', "Sense internet ni partida en aquest portàtil: el codi de recuperació de la quina (el menú de la consola el mostra, o el paper). Cal que hi hagi els cartrons en joc."],
    ]);
    assert.deepEqual(sheet.code, { label: 'Codi de recuperació', placeholder: 'Q3N-4K7XM2P-17-S41' });
    assert.equal(sheet.selected, 'continue');
    const differsSheet = V('sh-start-cloud-differs').sheets.start!;
    assert.equal(differsSheet.selected, 'continue');
    assert.equal(differsSheet.options[0]!.detail, "Quina 6 · En joc · 23 cançons comptades · fa 3 min\nContinua l'última partida jugada, d'aquest portàtil o del núvol.");
    assert.equal(differsSheet.warning, "El núvol té una altra partida que aquest portàtil. Si substituïu l'altre portàtil: «Continua la partida». Per començar la nit: «Partida nova».");
  });

  test("the start sheet takes over the cloud's other Games (D633, Q15: Admin's manual resume, moved); never the one «Continua» resumes", () => {
    const sheet = V('sh-start-cloud-games').sheets.start!;
    assert.deepEqual(sheet.options.map((o) => [o.game, o.title]), [
      ['continue', 'Continua la partida'],
      ['new', 'Partida nova'],
      ['cloud:g-2026-12-22-assaig', 'Partida del núvol · fa 5 dies'],
      ['cloud:g-2026-12-20-proves', 'Partida del núvol · fa 7 dies'],
      ['code', 'Recupera amb el codi'],
    ]);
    assert.equal(sheet.options[3]!.detail, "1 quina · g-2026-12-20-proves. Aquest portàtil la continua on la va deixar el núvol.");
    assert.equal(sheet.selected, 'continue');
    // This laptop's own Game is the one «Continua» resumes: the cloud's night Game is offered to take over.
    const own = WORLDS['sh-start-cloud-games']!();
    own.ownGame!.atMs = own.nowMs - 60_000;
    assert.deepEqual(view(own).sheets.start!.options.slice(2).map((o) => o.game), ['cloud:g-2026-12-27-r2x9', 'cloud:g-2026-12-22-assaig', 'cloud:g-2026-12-20-proves', 'code']);
    // No cloud answer: none.
    const offline = WORLDS['sh-start-cloud-games']!();
    offline.cloud.answer!.ok = false;
    assert.deepEqual(view(offline).sheets.start!.options.map((o) => o.game), ['continue', 'new', 'code']);
    // The cloud refused the take-over: the start stops and says so.
    const refused = V('s04c-cloud-game-refused');
    assert.equal(refused.estat.steps[0]!.steps.find((x) => x.id === 'show')!.detail, 'El núvol no ha deixat agafar la partida (error 404).');
    assert.equal(refused.estat.header.note, "No s'ha pogut agafar la partida del núvol. Torneu-ho a provar amb internet, o «Cancel·la» i trieu-ne una altra.");
  });

  test('a start from a resume code (D634, Q21 b): its banner while the show runs, taken or refused with «Torna a provar el codi»', () => {
    const ok = V('p-resume-code-resumed').estat.banners.find((b) => b.id === 'resume-code')!;
    assert.deepEqual([ok.level, ok.title, ok.action], ['warn', 'Quina 3 recuperada amb el codi: 14 cançons comptades.', null]);
    const refused = V('p-resume-code-refused').estat.banners.find((b) => b.id === 'resume-code')!;
    assert.deepEqual([refused.level, refused.title, refused.action?.title], ['fail', 'El show no ha acceptat el codi de la Quina 3.', 'Torna a provar el codi']);
    assert.deepEqual(refused.action!.action, { do: 'cmd', cmd: { cmd: 'resumeCode' } });
    const later = WORLDS['p-resume-code-resumed']!();
    later.nowMs += 10 * 60_000;
    assert.ok(!view(later).estat.banners.some((b) => b.id === 'resume-code'), 'the taken one goes after a few minutes');
  });

  test('«Acaba la partida…» (D633, Q15): the Mac app ends the Game, with a critical alert; not once the night has ended', () => {
    const b = V('s06-round').estat.header.buttons;
    assert.deepEqual(b.map((x) => x.title), ['Acaba la partida…']);
    assert.deepEqual(b[0]!.action.do === 'cmd' && b[0]!.action.cmd, { cmd: 'endGame' });
    const confirm = confirmOf(b[0]!.action)!;
    assert.deepEqual([confirm.title, confirm.confirm, confirm.destructive, confirm.critical], ['Acabar la partida?', 'Acaba la partida', true, true]);
    for (const name of ['s05-doors', 's08-break', 's07a-pause']) assert.deepEqual(V(name).estat.header.buttons.map((x) => x.title), ['Acaba la partida…'], name);
    for (const name of ['s09-end', 's02-ready', 's11-ready-after-game']) assert.ok(!V(name).estat.header.buttons.some((x) => x.title === 'Acaba la partida…'), name);
  });

  test('the start sheet names the Game the engine will resume (chooseResume), and only when it can tell', () => {
    const sheet = (change: (w: World) => void, name = 'sh-start-cloud-differs') => {
      const w = WORLDS[name]!();
      change(w);
      const s = view(w).sheets.start!;
      return { first: s.options[0]!.detail.split('\n')[0], selected: s.selected, warning: s.warning };
    };
    const latest = "Continua l'última partida jugada, d'aquest portàtil o del núvol.";
    const HOUR = 3_600_000;
    // This laptop's was played last (offline): its own.
    assert.equal(sheet((w) => { w.ownGame!.atMs = w.nowMs - 60_000; }).first, 'Quina 1 · En joc · 4 cançons comptades · fa 1 min');
    // A cloud that doesn't say where its Game stands (before this version's): no guess.
    const untold = sheet((w) => { w.cloud.answer!.current = { gameId: 'g-other', seq: 361 }; });
    assert.deepEqual([untold.first, untold.selected], [latest, 'continue']);
    // The same Game, gone further on another laptop: the cloud's place, and no warning.
    const further = sheet((w) => { w.cloud.answer!.current = { ...w.ownGame!, seq: 300, atMs: w.nowMs - 120_000, scene: 'play', round: { number: 5, kind: 'normal' }, songsCounted: 12 }; }, 's11-ready-after-game');
    assert.deepEqual([further.first, further.warning], ['Quina 5 · En joc · 12 cançons comptades · fa 2 min', null]);
    // The same Game with entries not uploaded: this laptop's.
    assert.match(sheet((w) => { w.cloud.answer!.current = { ...w.ownGame!, seq: 200, songsCounted: 35 }; }, 's11-ready-after-game').first!, /41 cançons/);
    // A new laptop.
    const only = sheet((w) => { w.ownGame = null; w.lastGame = null; });
    assert.deepEqual([only.first, only.selected, only.warning], ['Quina 6 · En joc · 23 cançons comptades · fa 3 min', 'continue', null]);
    // Admin's manual resume, after this laptop's last entry.
    assert.match(sheet((w) => { w.ownGame!.atMs = w.nowMs - 120_000; w.manualResume = { gameId: 'g-2026-12-27-r2x9', atMs: w.nowMs - 60_000 }; }).first!, /^Quina 6/);
    // The night on the show laptop, after the morning's test: one Game, the test, named with its time.
    const night = sheet((w) => { for (const g of [w.ownGame!, w.cloud.answer!.current as GameStand]) Object.assign(g, { atMs: w.nowMs - 6 * HOUR }); }, 's11-ready-after-game');
    assert.deepEqual([night.first, night.selected, night.warning], ['Descans després de la Quina 3 · 41 cançons comptades · fa 6 h 0 min', 'continue', null]);
    // Over 12 h old: the engine would resume neither.
    const old = sheet((w) => { w.ownGame!.atMs = w.nowMs - 20 * HOUR; w.cloud.answer!.current = { ...w.ownGame! }; }, 's11-ready-after-game');
    assert.equal(old.selected, 'new');
    // …and «Engegar» opens the sheet for it instead of continuing at once (19 Dec: the show refused to start).
    const w = WORLDS['s11-ready-after-game']!();
    w.ownGame!.atMs = w.nowMs - 20 * HOUR; w.cloud.answer!.current = { ...w.ownGame! };
    assert.equal(startNeedsChoice(w), true);
    for (const g of [w.ownGame!, w.cloud.answer!.current as GameStand]) g.atMs = w.nowMs - 6 * HOUR;
    assert.equal(startNeedsChoice(w), false);
  });
});

describe('the lights (spec §2.2)', () => {
  test('all OK, in the spec\'s words', () => {
    const v = V('s06-round');
    assert.deepEqual(v.estat.lights.map((l) => [l.name, l.word, l.message]), [
      ['Show', 'OK', 'En marxa · repertori 2026'],
      ['So', 'OK', 'Altaveus: Auriculars externs (cable)'],
      ['Enllaç', 'OK', 'Al dia'],
      ['Núvol', 'OK', 'Connectat · edició 26'],
      ['Pantalles', 'OK', '2 de 2 connectades'],
      ['Consoles', 'OK', 'Tauleta + 1 en línia'],
      ['Comandament', 'OK', 'Connectat · bateria 80 %'],
    ]);
    assert.deepEqual(v.estat.banners, []);
    assert.equal(menuItem(v, 'Tot correcte')?.enabled, true);
  });
});

describe('E1–E13 (spec §3)', () => {
  const cases: [string, AppLightId | null, 'warn' | 'fail' | 'ok', string][] = [
    ['e01a-show-crashed', 'show', 'fail', "El show s'ha aturat. Tornant a engegar…"],
    ['e01b-show-restart-failed', 'show', 'fail', "El show no s'ha pogut tornar a engegar."],
    ['e01c-show-resumed', 'show', 'ok', 'Represa: la quina és en Pausa. Acabeu la Pausa a la consola per continuar.'],
    ['e02-link-stopped', 'enllac', 'fail', "L'enllaç amb el núvol s'ha aturat. Tornant a engegar…"],
    ['e02b-link-failed', 'enllac', 'fail', "L'enllaç amb el núvol no s'ha pogut tornar a engegar."],
    ['e03-no-cloud', 'nuvol', 'warn', 'Sense núvol: el show continua.'],
    ['e04a-cloud-slow', 'nuvol', 'warn', 'Connexió lenta: els mòbils van amb retard.'],
    ['e04b-cloud-quota', 'nuvol', 'fail', 'Quota diària gairebé exhaurida: passeu a Workers Paid.'],
    ['e04c-cloud-writes-tripped', 'nuvol', 'warn', "El núvol escrivia massa i s'ha frenat."],
    ['e05-uploads-stopped', 'enllac', 'fail', "Les pujades al núvol s'han aturat: els mòbils no s'actualitzen. El show continua."],
    ['e06-other-laptop-took-over', 'enllac', 'fail', 'Un altre portàtil porta ara la partida: aquest ja no puja res.'],
    ['e07a-sound-device-gone', 'so', 'fail', 'La sortida de so ha desaparegut: Scarlett 2i2 (USB).'],
    ['e07b-sound-laptop-speakers', 'so', 'warn', 'El so surt pels altaveus del portàtil.'],
    ['e08-audio-stalled', 'so', 'fail', "L'àudio s'ha encallat: el show no avança."],
    ['e09a-remote-lost', 'comandament', 'warn', "Comandament: s'ha desconnectat."],
    ['e09b-remote-battery-low', 'comandament', 'warn', 'Queda poca bateria: canvieu les piles al descans.'],
    ['e10-screen-disconnected', 'pantalles', 'fail', 'El Projector 1 no està connectat.'],
    ['e11a-media-missing', null, 'fail', 'Falten fitxers del repertori: 3 cançons sense àudio.'],
    ['e11b-wrong-repertoire', 'show', 'fail', 'El show serveix el repertori 2025, no el 2026.'],
    ['e13-no-console', 'consoles', 'warn', 'Cap consola connectada.'],
  ];
  for (const [name, id, level, title] of cases) {
    test(`${name}: ${id ?? 'no light'} ${level}, «${title}»`, () => {
      const v = V(name);
      if (id) assert.equal(light(v, id).level, level);
      assert.equal(v.estat.banners[0]?.title, title);
      if (level === 'fail') assert.equal(v.estat.header.tone, 'fail');
    });
  }

  test("E8: what the app does by itself, then what a person does if it comes back; none of Chrome's steps", () => {
    const b = V('e08-audio-stalled').estat.banners[0]!;
    assert.equal(b.detail, "L'app torna a engegar el so tota sola i, si així no avança, el show: la partida continua on era. No cal esperar: el botó ho fa ara.\nSi torna a passar: tanqueu les altres apps i, al proper descans, reinicieu el Mac i «Engegar el show».");
    assert.ok(!/Chrome|coreaudiod|Terminal/.test(b.detail ?? ''));
    assert.deepEqual([b.action!.title, b.action!.style], ['Torna a engegar el so', 'prominent'], 'the button the detail calls «el botó»');
    assert.equal(V('m06-running-fail').estat.banners.find((x) => x.id === 'e8')?.detail, b.detail, 'the same words in the window\'s other mockup');
  });

  test('the link: entries past the cloud\'s ack are still to upload, even with nothing sent (the cloud unreachable)', () => {
    const w = WORLDS['s06-round']!();
    w.link.status = { ...w.link.status!, journalled: 125, ackSeq: 120, pending: 0, cloud: 'offline' };
    assert.deepEqual([light(view(w), 'enllac').level, light(view(w), 'enllac').message], ['warn', '5 entrades per pujar']);
  });

  test('the banners\' actions', () => {
    const action = (name: string) => V(name).estat.banners[0]!.action;
    assert.deepEqual(action('e01b-show-restart-failed')!.action, { do: 'cmd', cmd: { cmd: 'restartShow' } });
    assert.deepEqual([action('e02b-link-failed')!.title, action('e02b-link-failed')!.style, action('e02b-link-failed')!.action], ['Torna a engegar', 'prominent', { do: 'cmd', cmd: { cmd: 'restartLink' } }]);
    assert.equal(action('e04b-cloud-quota')!.title, 'Obre Cloudflare');
    const retake = action('e06-other-laptop-took-over')!;
    assert.equal(retake.title, 'Torna a agafar el relleu…');
    assert.deepEqual([confirmOf(retake.action)!.title, confirmOf(retake.action)!.critical], ['Tornar a agafar el relleu?', true]);
    assert.deepEqual(action('e07a-sound-device-gone')!.action, { do: 'pane', pane: 'so' });
    assert.deepEqual(action('e08-audio-stalled')!.action, { do: 'cmd', cmd: { cmd: 'restartSound' } });
    assert.deepEqual(action('e09b-remote-battery-low')!.action, { do: 'cmd', cmd: { cmd: 'rumble' } });
    assert.deepEqual(action('e10-screen-disconnected')!.action, { do: 'cmd', cmd: { cmd: 'screen', op: 'open', screen: 1 } });
    assert.deepEqual(action('e11a-media-missing')!.action, { do: 'cmd', cmd: { cmd: 'prepareStep', step: 'media' } });
    assert.deepEqual(action('e13-no-console')!.action, { do: 'pane', pane: 'adreces' });
  });

  test("the plan's images not all here before the start: a banner with «Baixa el pla de la nit», FALLA for a PNG, AVÍS for a JPEG XL", () => {
    const missing = WORLDS['s02-ready']!();
    missing.setup.plan = { ...missing.setup.plan, imagesMissing: 3, jxlMissing: 3 };
    missing.preflight.checks = missing.preflight.checks!.map((c) => (c.name === 'Plan images' ? { ...c, status: 'fail', detail: 'Falten 3 de 56: sense internet, el projector no les mostraria. «Baixa el pla de la nit» (Estat)' } : c));
    const v = view(missing);
    assert.equal(v.state, 'ready', 'a missing logo never keeps the show from starting');
    assert.equal(v.toolbar.primary.enabled, true);
    const b = v.estat.banners.find((x) => x.id === 'images')!;
    assert.deepEqual([b.level, b.title, b.detail], ['fail', 'Falten 3 de 56 logos i imatges del pla de la nit.', "Sense internet, el projector no les mostraria. Baixeu-les abans d'engegar."]);
    assert.deepEqual([b.action!.title, b.action!.style, b.action!.action], ['Baixa el pla de la nit', 'prominent', { do: 'cmd', cmd: { cmd: 'prepareStep', step: 'plan' } }]);
    assert.equal(v.estat.header.tone, 'fail');
    const row = v.comprovacions.groups[0]!.rows.find((r) => r.name === 'Logos i imatges')!;
    assert.deepEqual([row.level, row.word], ['fail', 'FALLA']);

    const jxl = WORLDS['s02-ready']!();
    jxl.setup.plan = { ...jxl.setup.plan, jxlMissing: 2 };
    const w = view(jxl).estat.banners.find((x) => x.id === 'images')!;
    assert.deepEqual([w.level, w.title, w.action!.style], ['warn', '2 logos o imatges sense la versió JPEG XL.', 'plain']);
    // An AVÍS leaves «Preparat» its green check (5 Dec); only a FALLA takes it.
    assert.deepEqual([view(jxl).estat.header.symbol, view(jxl).estat.header.tone, view(jxl).subtitleLevel], ['checkmark.circle.fill', 'ok', 'ok']);
  });

  test("S1: the plan's step offers «Baixa el pla de la nit» again while its images aren't all here", () => {
    const w = WORLDS['s01a-not-set-up']!();
    w.setup.plan = { ...w.setup.plan, done: true, title: 'Quina Musical 2026', rounds: 6, images: 56, imagesMissing: 2, jxlMissing: 2 };
    const step = view(w).estat.steps.flatMap((g) => g.steps).find((s) => s.id === 'plan')!;
    assert.deepEqual([step.state, step.detail, step.button?.title], ['done', 'Quina Musical 2026 · 6 quines · falten 2 logos o imatges.', 'Baixa el pla de la nit']);
    w.setup.plan = { ...w.setup.plan, imagesMissing: 0, jxlMissing: 0 };
    const whole = view(w).estat.steps.flatMap((g) => g.steps).find((s) => s.id === 'plan')!;
    assert.deepEqual([whole.detail, whole.button], ['Quina Musical 2026 · 6 quines.', null]);
  });

  test("E4c: the cloud's write breaker is an AVÍS that says what it means for the night and what to do, never Workers Paid", () => {
    const v = V('e04c-cloud-writes-tripped');
    const nuvol = light(v, 'nuvol');
    assert.deepEqual([nuvol.level, nuvol.message], ['warn', "Escrivia massa: s'ha frenat"]);
    const b = v.estat.banners[0]!;
    assert.equal(b.id, 'e4c');
    assert.equal(b.action, null, 'nothing to press');
    assert.equal(
      b.detail,
      "Ara se salta les escriptures que no calen. La partida és desada i els mòbils continuen funcionant. No cal fer res: digueu-ho al desenvolupador.\n" +
        "Frenat fa 4 min · el que més escriu: INSERT usage, 2.280 files en l'últim minut.",
    );
    assert.doesNotMatch(JSON.stringify(v.estat.banners), /Workers Paid|Cloudflare/);
    assert.ok(v.menu.some((m) => m.kind === 'item' && m.title === "AVÍS · Núvol: escrivia massa, s'ha frenat"));
    assert.equal(v.icon.badge, 'warn');
    assert.notEqual(v.estat.header.tone, 'fail');

    // Without the time or the statement (a cloud that gives neither): the words alone.
    const w = WORLDS['e04c-cloud-writes-tripped']!();
    w.cloud.answer!.writes = { tripped: true, trippedAtMs: null, top: null };
    assert.equal(view(w).estat.banners[0]!.detail, 'Ara se salta les escriptures que no calen. La partida és desada i els mòbils continuen funcionant. No cal fer res: digueu-ho al desenvolupador.');

    // A real quota (the day's level) keeps its FALLA and its Workers Paid banner first; the breaker's stands beside it.
    w.cloud.answer!.usage = { share: 0.88, level: 'fail' };
    const both = view(w);
    assert.equal(light(both, 'nuvol').level, 'fail');
    assert.deepEqual(both.estat.banners.map((x) => x.id), ['e4', 'e4c']);
    assert.equal(both.estat.banners[0]!.title, 'Quota diària gairebé exhaurida: passeu a Workers Paid.');

    // Not tripped, or a cloud before the breaker: nothing.
    for (const writes of [{ tripped: false, trippedAtMs: NOW - 60_000, top: null }, null]) {
      const ok = WORLDS['s06-round']!();
      ok.cloud.answer!.writes = writes;
      assert.equal(light(view(ok), 'nuvol').level, 'ok');
    }
  });

  test('E12: the take-over prompt at the start, held as a standard alert (D369 (1))', () => {
    const p = V('e12-take-over-at-start').prompt!;
    assert.deepEqual([p.alert.title, p.alert.confirm, p.alert.cancel, p.alert.critical], ['Un altre portàtil porta la partida', 'Agafa el relleu', 'Cancel·la', true]);
    assert.deepEqual(p.confirm, { cmd: 'start', game: 'continue', takeOver: true });
    assert.deepEqual(p.cancel, { cmd: 'cancelStart' });
  });

  test('the menu lists the lights that aren\'t OK, worst first, with their level word', () => {
    const items = V('m06-running-fail').menu.filter((m) => m.kind === 'item').map((m) => (m as { title: string }).title);
    assert.deepEqual(items.slice(0, 2), ["FALLA · So: l'àudio s'ha encallat", 'AVÍS · Comandament: bateria 15 %']);
    assert.equal(V('m06-running-fail').icon.badge, 'fail');
    assert.equal(V('m05-running-warn').icon.badge, 'warn');
  });

  test("D354's notifications: one per FALLA light, and E1b and E2b one of their own after E1's and E2's on the same light", () => {
    assert.deepEqual(failures(V('e02-link-stopped')).map((f) => [f.id, f.title, f.body, f.pane]), [
      ['enllac', 'Enllaç: FALLA', "L'enllaç amb el núvol s'ha aturat. Tornant a engegar…", 'comprovacions'],
    ]);
    // The light stays FALLA from E2 to E2b, but now a person has to press «Torna a engegar»: a new key, so a new
    // notification (keyed by the light alone, E2's would have stood for it).
    assert.deepEqual(failures(V('e02b-link-failed')).map((f) => [f.id, f.title, f.body, f.pane]), [
      ['enllac-e2b', 'Enllaç: FALLA', "L'enllaç amb el núvol no s'ha pogut tornar a engegar.", 'comprovacions'],
    ]);
    assert.deepEqual(failures(V('m06-running-fail')).map((f) => f.id), ['so']);
    // E1 → E1b the same way: the show stopped restarting by itself and waits for a person.
    assert.deepEqual(failures(V('e01a-show-crashed')).map((f) => f.id), ['show']);
    assert.deepEqual(failures(V('e01b-show-restart-failed')).map((f) => f.id), ['show-e1b']);
    assert.deepEqual(failures(V('e04c-cloud-writes-tripped')), [], 'an AVÍS notifies nothing');
  });

  test('a pane with a problem is marked in the sidebar', () => {
    assert.equal(V('e10-screen-disconnected').sidebar.find((s) => s.pane === 'pantalles')!.mark, 'fail');
    assert.equal(V('e09b-remote-battery-low').sidebar.find((s) => s.pane === 'comandament')!.mark, 'warn');
  });
});

describe('the menu-bar menu (spec §1.2, D350)', () => {
  test('its items in order, stopped and running', () => {
    const titles = (v: AppView) => v.menu.map((m) => (m.kind === 'separator' ? '—' : m.title));
    assert.deepEqual(titles(V('s02-ready')), ['Preparat', '—', 'Obre Quina Musical', 'Obre la consola en aquest portàtil', 'Obre les pantalles locals', 'Comprova-ho tot', '—', 'Engegar el show', 'Engegar amb opcions…', 'Configuració…', 'Cerca actualitzacions…', '—', 'Sortir de Quina Musical']);
    assert.deepEqual(titles(V('s06-round')), ['En joc · Quina 3 · 14 cançons comptades', 'Tot correcte', '—', 'Obre Quina Musical', 'Obre la consola en aquest portàtil', 'Obre les pantalles locals', 'Comprova-ho tot', '—', 'Aturar el show…', 'Configuració…', 'Cerca actualitzacions…', '—', 'Sortir de Quina Musical…']);
    assert.equal(menuItem(V('s02-ready'), 'Obre la consola en aquest portàtil')!.enabled, false);
    assert.equal(menuItem(V('s02-ready'), 'Obre Quina Musical')!.key, '0');
    // «Aturar el show…» never stops from the menu: it opens the stop alert.
    assert.ok(confirmOf(menuItem(V('s06-round'), 'Aturar el show…')!.action));
    const header = V('s10a-stopping').menu[0]!;
    assert.equal(header.kind === 'header' && header.title, 'Aturant… · Pujant 12 entrades al núvol');
  });
});

describe('Sparkle’s updates (D379): only while the show is stopped', () => {
  test('«Cerca actualitzacions…» and the gate: allowed stopped, never running, starting, stopping or preparing', () => {
    const allowed: string[] = [];
    const refused: string[] = [];
    for (const name of Object.keys(WORLDS)) {
      const v = V(name);
      const item = menuItem(v, 'Cerca actualitzacions…');
      assert.ok(item, `${name}: the item is always there (dimmed, never hidden)`);
      assert.deepEqual(item.action, { do: 'checkForUpdates' });
      assert.equal(item.key, null);
      assert.equal(item.enabled, v.updates.allowed, `${name}: the item is enabled exactly when the gate is open`);
      (v.updates.allowed ? allowed : refused).push(v.state);
      if (v.running) assert.equal(v.updates.allowed, false, `${name}: never while the show runs`);
    }
    assert.deepEqual([...new Set(allowed)].sort(), ['needsHand', 'notSetUp', 'ready', 'readyAfterGame', 'startFailed']);
    assert.deepEqual([...new Set(refused)].sort(), ['doors', 'end', 'interval', 'paused', 'preparing', 'round', 'starting', 'stopping', 'stoppingStuck']);
  });

  test('the words when an install is picked while it isn’t allowed', () => {
    assert.equal(V('s06-round').updates.refused, "Ara no es pot actualitzar Quina Musical: el show està engegat. Atura'l i torna a cercar actualitzacions.");
    assert.equal(V('s01b-preparing').updates.refused, "Ara no es pot actualitzar Quina Musical: s'està preparant el portàtil. Quan acabi, torna a cercar actualitzacions.");
  });
});

describe('the panes', () => {
  test('Adreces: the tablet\'s address carries the token, with its note; no network says so', () => {
    const rows = V('s05-doors').adreces.sections[0]!.rows;
    assert.equal(rows[0]!.url, 'http://192.168.43.27:5174/console/?t=K7Q2M9XDHT4PVW3N');
    assert.equal(rows[0]!.note, "Porta el codi de vinculació: com la contrasenya del punt d'accés, cap foto.");
    const w = WORLDS['s05-doors']!();
    // https while it works (D684): the tablet's address and its QR, with http beside it for a phone without data.
    w.show.secure = 'https://192-168-43-17.quina-lan.barrakudesbegur.org:5175';
    const [secure, plain] = view(w).adreces.sections[0]!.rows;
    const token = new URL(rows[0]!.url).search;
    assert.equal(secure!.url, `https://192-168-43-17.quina-lan.barrakudesbegur.org:5175/console/${token}`);
    assert.match(secure!.note!, /^Manté la pantalla de la tauleta encesa\. .*cap foto\.$/);
    assert.ok(JSON.stringify(secure!.qr.action).includes(secure!.url), 'the QR too');
    assert.deepEqual([plain!.id, plain!.url], ['tabletPlain', rows[0]!.url]);
    w.show.secure = null;
    assert.equal(view(w).adreces.sections[0]!.rows[0]!.url, rows[0]!.url, 'it stops working: http again');
    assert.equal(rows[1]!.url, 'http://localhost:5174/console/');
    assert.deepEqual(rows[1]!.open.action, { do: 'cmd', cmd: { cmd: 'openConsoleWindow' } });
    assert.equal(rows[2]!.url, 'https://quina.barrakudesbegur.org/console/');
    const none = V('p-adreces-no-network').adreces.sections[0]!.rows[0]!;
    assert.equal(none.url, 'Sense xarxa');
    assert.match(none.note!, /^Sense xarxa: connecteu el portàtil al punt d'accés del mòbil/);
    assert.equal(none.open.enabled, false);
  });

  test('Pantalles: the delay pop-up, the distance, the total (plan §1.3\'s sign), the pending note', () => {
    const v = V('s05-doors');
    const one = screen(v, 1);
    assert.equal(one.delay.selected, 'epson-eb-w49');
    assert.deepEqual(one.delay.sections[0]!.options.map((o) => o.title), ['Epson EB-W49 · divisor HDMI (48 ms)', 'BenQ MW560 · HDMI sense fil (95 ms)']);
    assert.deepEqual(one.delay.extra.map((b) => b.title), ['Afegeix un projector…']);
    assert.equal(one.lag, null, '«Retard del projector» only with «A mà»');
    assert.equal(one.distance.suffix, 'm ≈ 35 ms');
    assert.equal(one.total.value, '-13 ms', '12 m × 2.9 ms − 48 ms');
    const two = screen(v, 2);
    assert.equal(two.delay.selected, 'manual');
    assert.equal(two.lag!.value, '120');
    assert.deepEqual(two.addresses.map((a) => a.url), ['http://localhost:5174/projector/?screen=2', 'https://quina.barrakudesbegur.org/projector/?screen=2']);
    assert.equal(screen(V('p-pantalles-round'), 1).total.pending, "S'aplica al proper gir");
    assert.equal(screen(V('e10-screen-disconnected'), 1).connection.status.text, 'desconnectada');
    assert.equal(screen(V('e10-screen-disconnected'), 1).connection.status.level, 'fail');
    const remove = two.remove;
    assert.deepEqual([remove.title, remove.style, confirmOf(remove.action)!.title], ['Treu…', 'destructive', "Treure «Pantalla de l'escenari»?"]);
  });

  test('Comandament: connected, lost, not paired (no «Connectar», D325)', () => {
    const ok = V('s06-round').comandament;
    assert.deepEqual(ok.rows.map((r) => [r.label, r.value]), [['Estat', 'Connectat · fa 42 min'], ['Bateria', '80 %'], ['Caigudes en els últims 10 minuts', '0'], ['Vist per última vegada', 'ara']]);
    assert.deepEqual(ok.buttons.map((b) => [b.title, b.enabled]), [['Fes-lo vibrar', true]]);
    assert.equal(V('e09a-remote-lost').comandament.buttons[0]!.enabled, false);
    const unpaired = V('p-comandament-not-paired').comandament;
    assert.equal(unpaired.text, 'Aparelleu-lo un sol cop, a casa, amb MacWiiPair i el botó vermell SYNC (sota la tapa de les piles).');
    assert.deepEqual(unpaired.buttons.map((b) => b.title), ['Obre MacWiiPair']);
    assert.ok(!JSON.stringify(V('s06-round')).includes('Connectar»'));
    assert.equal(ok.keys.rows[0]!.value, 'Següent');
    assert.equal(ok.permission, null, 'no alert while macOS lets the app read the remote');
  });

  test('Comandament: macOS refused the remote (Input Monitoring): the alert opens the setting, and says nothing of the media keys', () => {
    const c = V('p-comandament-permission').comandament;
    const url = 'x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent';
    assert.deepEqual(c.permission, {
      id: 'inputMonitoring',
      alert: {
        title: 'Quina Musical necessita permís per llegir el comandament',
        message: "Activeu Quina Musical a Configuració del Sistema › Privadesa i seguretat › Monitoratge de l'entrada.",
        confirm: 'Obre la configuració', cancel: 'Ara no', destructive: false, critical: false,
      },
      confirm: { do: 'url', url },
    });
    assert.ok(!/multimèdia/.test(JSON.stringify(c.permission)), 'the media keys need no permission (mac-app-form.md)');
    assert.equal(c.text, c.permission!.alert.message, 'not «press a button»: pressing does nothing until it is allowed');
    assert.deepEqual(c.buttons.map((b) => [b.title, b.action]), [['Obre la configuració', { do: 'url', url }]]);
  });

  test('So: the devices, Bluetooth refused, the level, the clock', () => {
    const so = V('s06-round').so;
    assert.deepEqual(so.output.sections.map((s) => s.options.map((o) => [o.title, o.enabled])), [
      [['Auriculars externs · cable', true], ['Scarlett 2i2 · USB', true], ['LG HDR 4K · HDMI', true], ['Altaveus del MacBook Pro · el portàtil', true]],
      [['AirPods · Bluetooth: no, el retard trenca les arribades al ritme', false]],
    ]);
    assert.deepEqual([so.level.value, so.level.off], [0.62, null]);
    assert.deepEqual([so.clock.text, so.clock.level], ['avança', 'ok']);
    assert.deepEqual([V('s02-ready').so.clock.text, V('s02-ready').so.level.value], ['aturat', null]);
  });

  test("So › Nivell (the user, 5 Dec: «empty when I open the page»): no level while the show doesn't run, so «aturat» in place of the meter", () => {
    for (const [name, w] of Object.entries(WORLDS)) {
      const v = view(w());
      if (v.running) assert.equal(v.so.level.off, null, `${name}: the meter while the show runs`);
      else assert.deepEqual([v.so.level.value, v.so.level.off], [null, 'aturat'], `${name}: no level, its word`);
    }
  });

  test('Adreces and Pantalles (the user, 5 Dec): every address says what it opens and where, as symbols before its title', () => {
    const v = V('s05-doors');
    assert.deepEqual(v.adreces.sections.flatMap((s) => s.rows.map((r) => [r.id, r.pageSymbol, r.placeSymbol])), [
      ['tablet', 'slider.vertical.3', 'ipad.landscape'],
      ['laptop', 'slider.vertical.3', 'laptopcomputer'],
      ['online', 'slider.vertical.3', 'globe'],
      ['adminLaptop', 'gearshape', 'laptopcomputer'],
      ['adminOnline', 'gearshape', 'globe'],
    ]);
    // Q14 (b): the laptop's Admin is the night's Plan B without internet, and says so.
    const admin = v.adreces.sections[1]!.rows[0]!;
    assert.deepEqual([admin.title, admin.note], ['Admin sense internet', "La còpia d'aquest portàtil, per si cau internet. Els canvis arriben al núvol quan torna."]);
    assert.deepEqual(screen(v, 1).addresses.map((r) => [r.id, r.pageSymbol, r.placeSymbol]), [
      ['screen-1-local', 'display', 'laptopcomputer'],
      ['screen-1-online', 'display', 'globe'],
    ]);
  });

  test('Configuració (the user, 17 Dec): the sidebar’s last pane, never marked, opened by «Configuració…» (⌘,) in every state', () => {
    for (const name of Object.keys(WORLDS)) {
      const v = V(name);
      assert.deepEqual(v.sidebar.at(-1), { pane: 'configuracio', title: 'Configuració', symbol: 'gearshape', mark: null }, name);
      const item = menuItem(v, 'Configuració…')!;
      assert.deepEqual([item.enabled, item.key, item.action], [true, ',', { do: 'pane', pane: 'configuracio' }], name);
    }
  });

  test('Cançons (D623, D630): only with the repertoire’s media here and the show stopped, before Configuració; never in the menu', () => {
    const panes = (v: AppView) => v.sidebar.map((x) => x.pane);
    for (const name of Object.keys(WORLDS)) {
      const v = V(name);
      const w = WORLDS[name]!();
      const shown = w.review.media && ['notSetUp', 'needsHand', 'preparing', 'ready', 'readyAfterGame', 'startFailed'].includes(v.state);
      assert.equal(v.cancons !== null, shown, name);
      assert.equal(panes(v).includes('cancons'), shown, name);
      assert.ok(!v.menu.some((m) => m.kind === 'item' && m.action.do === 'cmd' && m.action.cmd.cmd === 'hooks'), `${name}: the menu bar is for the night`);
    }
    assert.deepEqual(panes(V('p-cancons-new')), ['estat', 'pantalles', 'adreces', 'comandament', 'so', 'comprovacions', 'cancons', 'configuracio']);
    assert.deepEqual(V('p-cancons-new').sidebar.find((x) => x.pane === 'cancons'), { pane: 'cancons', title: 'Cançons', symbol: 'music.note.list', mark: null });
    // The media there, but the show running: nothing of it on the night.
    for (const life of [{ kind: 'running', sinceMs: NOW }, WORLDS['s03-starting']!().life] as World['life'][]) {
      const v = view({ ...WORLDS['s06-round']!(), life, review: WORLDS['p-cancons-saved']!().review });
      assert.equal(v.cancons, null, life.kind);
      assert.ok(!panes(v).includes('cancons'), life.kind);
    }
  });

  test('Cançons: its two pages, each with «Obre», served by the app; then where the saves stand', () => {
    const c = V('p-cancons-new').cancons!;
    assert.deepEqual(c.pages.rows.map((r) => [r.title, r.url, r.open.title, r.open.enabled, r.open.action]), [
      ['Hooks i transicions', 'http://localhost:5178/show/audition.html', 'Obre', true, { do: 'cmd', cmd: { cmd: 'hooks', op: 'open', page: 'audition' } }],
    ]);
    assert.match(c.pages.footer, /^Per preparar la quina, no per a la nit\./);
    assert.equal(c.saves.title, 'Desament');
    const saves = (name: string) => {
      const x = V(name).cancons!.saves;
      return [x.status.text, x.status.level, x.detail];
    };
    assert.deepEqual(saves('p-cancons-new'), ['Encara no hi ha res desat', 'off', null]);
    assert.deepEqual(saves('p-cancons-saved'), ['Tot desat al núvol', 'ok', "42 desades al núvol · l'última fa 3 min"]);
    assert.deepEqual(saves('p-cancons-pending'), ['Pendent de desar · 3', 'warn', "S'enviaran quan torni la connexió. 42 desades al núvol · l'última fa 25 min"]);
    assert.deepEqual(saves('p-cancons-unlinked'), ['Pendent de desar · 5', 'warn', "S'enviaran quan l'app estigui vinculada amb el núvol (Configuració)."]);
    assert.equal(V('p-cancons-port-taken').cancons!.pages.footer, "No s'han pogut obrir: el port 5178 l'ocupa un altre programa.");
  });

  test('Configuració: the test mode only while stopped; no repertoire (D633: the plan names it)', () => {
    assert.ok(!('repertoire' in V('s02-ready').settings));
    assert.equal(V('s02-ready').settings.testMode.toggle.enabled, true);
    assert.equal(V('s05-doors').settings.testMode.toggle.enabled, false);
    assert.match(V('s05-doors').settings.testMode.footer, /Només amb el show aturat/);
    for (const name of ['s02-ready', 's05-doors']) {
      const settings = V(name).settings;
      assert.match(settings.footer, /«Sense tauleta» adapta les comprovacions/);
      assert.deepEqual(settings.toggles.find(t => t.id === 'openConsoleAtStart'), {
        id: 'openConsoleAtStart', title: 'Obre la consola quan s’engega el show', value: true, enabled: true,
      });
    }
    assert.deepEqual(V('s02-ready').settings.cloud.rows.map((r) => r.value), ['quina.barrakudesbegur.org', 'Vinculat per organitzacio@barrakudesbegur.org']);
  });

  test('Configuració: «Desvincula aquest portàtil…» for the signed-in key, behind a standard alert, only while stopped', () => {
    const b = V('s02-ready').settings.cloud.button!;
    assert.equal(b.title, 'Desvincula aquest portàtil…');
    assert.equal(b.enabled, true);
    assert.deepEqual(b.action, {
      do: 'forgetCloudKey',
      confirm: {
        title: 'Vols desvincular aquest portàtil del núvol?',
        message: "La clau del núvol s'esborra d'aquest Mac. Per tornar-lo a vincular caldrà iniciar la sessió amb el compte de Barrakudes.",
        confirm: 'Desvincula', cancel: 'Cancel·la', destructive: true, critical: false,
      },
    });
    assert.equal(V('s05-doors').settings.cloud.button!.enabled, false, 'a running link keeps the key it started with');
    const unlinked = V('s01a-not-set-up').settings;
    assert.deepEqual(unlinked.cloud.rows.map((r) => r.value), ['—', 'Sense vincular']);
    assert.equal(unlinked.cloud.button?.title, 'Vincula amb el núvol');
    // A developer's `.env.link`: linked, nothing to unlink here.
    const w = WORLDS['s02-ready']!();
    w.setup.cloudKey = { step: 'cloudKey', done: true, source: 'file', cloudHost: 'quina.barrakudesbegur.org', by: null, problem: null };
    const dev = view(w);
    assert.deepEqual(dev.settings.cloud.rows.map((r) => r.value), ['quina.barrakudesbegur.org', 'Vinculat amb quina.barrakudesbegur.org']);
    assert.equal(dev.settings.cloud.button, null);
    assert.equal(dev.estat.steps.length, 0);
  });
});

describe('words', () => {
  test("«Preparat» alone carries the green check: never «Preparant», «No preparat» nor a «Preparat» under a FALLA", () => {
    for (const name of Object.keys(WORLDS)) {
      const v = V(name);
      const ready = (v.state === 'ready' || v.state === 'readyAfterGame') && !v.estat.banners.some((b) => b.level === 'fail');
      assert.equal(v.subtitleLevel, ready ? 'ok' : null, `${name}: ${v.subtitle}`);
      if (v.subtitleLevel) assert.ok(v.subtitle.startsWith('Preparat'), name);
    }
    assert.deepEqual([V('s01b-preparing').subtitle, V('s01b-preparing').subtitleLevel], ['Preparant', null]);
    assert.deepEqual([V('e11a-media-missing').subtitle, V('e11a-media-missing').subtitleLevel, V('e11a-media-missing').estat.header.symbol], ['Preparat', null, 'xmark.octagon.fill']);
  });

  test('the app\'s own start is never «Començar» (D299, D313): only the note quotes the console\'s', () => {
    for (const name of Object.keys(WORLDS)) {
      const v = V(name);
      const buttons = [v.toolbar.primary, ...v.estat.header.buttons].map((b) => b.title);
      assert.ok(buttons.every((t) => !t.includes('Començar')), name);
    }
  });

  test('no view says undefined, NaN or null as text', () => {
    for (const name of Object.keys(WORLDS)) {
      const text = JSON.stringify(V(name));
      assert.doesNotMatch(text, /undefined|NaN|"null"|\bnull ms\b/, name);
    }
  });

  test('describeGame: where a Game is, in the Console\'s words', () => {
    const g = { scene: 'play', status: 'playing', round: { number: 2, kind: 'normal' }, intro: null, songsCounted: 1, paused: false, held: false, audioStalled: false } as const;
    assert.equal(describeGame(g), 'Quina 2 · En joc · 1 cançó comptada');
    assert.equal(describeGame({ ...g, round: { number: 5, kind: 'desgraciat' }, songsCounted: 9 }), 'Quina del Desgraciat · En joc · 9 cançons comptades');
    assert.equal(describeGame({ ...g, scene: 'before', songsCounted: 0 }), 'Abans de començar · cap cançó comptada');
    // A round's intro (F73: no round in play yet): the introduced round, with no count; in Pausa, said so.
    const intro = { ...g, scene: 'roundStart', status: 'hold', songsCounted: 41, intro: { number: 3, kind: 'normal' } } as const;
    assert.equal(describeGame(intro), 'Comença la Quina 3');
    assert.equal(describeGame({ ...intro, paused: true }), 'Comença la Quina 3 · Pausa');
    assert.equal(describeGame({ ...intro, intro: { number: 5, kind: 'desgraciat' } }), 'Comença la Quina del Desgraciat');
    // A last-game.json from before it has no `intro`: the round's line, as then.
    const { intro: _none, ...older } = intro;
    assert.equal(describeGame(older as typeof g & { scene: 'roundStart' }), 'Quina 2 · En joc · 41 cançons comptades');
  });
});

describe('the show process wired (M8a)', () => {
  const W = (name: string, change: (w: World) => void = () => {}): AppView => {
    const w = WORLDS[name]!();
    change(w);
    return view(w);
  };
  const options = (v: AppView) => v.so.output.sections.flatMap((s) => s.options);

  test('E1: «Represa» says where the Game came back, in that scene\'s words: a Pausa only where the engine makes one (D366)', () => {
    const at = (name: string, id: string, scene: ShowScene) => W(name, (w) => { w.show.game = { ...w.show.game!, scene }; }).estat.banners.find((b) => b.id === id)!;
    const resumed = (scene: ShowScene) => at('e01c-show-resumed', 'e1c', scene).title;
    const crashed = (scene: ShowScene) => at('e01a-show-crashed', 'e1', scene).detail;
    assert.equal(resumed('before'), "Represa: abans de començar, amb la música d'entrada.");
    assert.equal(resumed('roundStart'), 'Represa: abans de la primera cançó, amb la música de presentació. Continueu a la consola.');
    assert.equal(resumed('play'), 'Represa: la quina és en Pausa. Acabeu la Pausa a la consola per continuar.');
    assert.equal(resumed('check'), resumed('play'));
    assert.equal(resumed('celebration'), 'Represa: la celebració continua, amb la seva música.');
    assert.equal(resumed('interval'), 'Represa: el descans continua.');
    assert.equal(resumed('after'), 'Represa: final de la nit.');
    assert.equal(crashed('before'), 'En tornar, el show és a «Abans de començar».');
    assert.equal(crashed('roundStart'), 'En tornar, el show és on era, abans de la primera cançó, amb la música de presentació.');
    assert.equal(crashed('celebration'), 'En tornar, la celebració continua, amb la seva música.');
    const inPausa: ShowScene[] = ['play', 'check'];
    for (const scene of SHOW_SCENES) {
      assert.equal(/Pausa/.test(resumed(scene)), inPausa.includes(scene), `«Represa», ${scene}`);
      assert.equal(/Pausa/.test(crashed(scene) ?? ''), inPausa.includes(scene), `«Tornant a engegar», ${scene}`);
    }
  });

  test('a testReset restarting the show is no E1: the Show light is busy, no banner', () => {
    const v = W('s05-doors', (w) => { w.show.child = 'starting'; w.show.repertoire = null; });
    assert.equal(light(v, 'show').level, 'busy');
    assert.equal(v.estat.banners.filter((b) => b.id.startsWith('e1')).length, 0);
  });

  test('So: «Sortida» lists the show process\'s devices, by name, with CoreAudio\'s kind; «Cap» only in test mode', () => {
    const v = W('s05-doors');
    assert.equal(v.so.output.selected, 'device:Auriculars externs');
    assert.deepEqual(options(v)[1]!.action, { do: 'cmd', cmd: { cmd: 'setOutput', uid: 'device:Scarlett 2i2' } });
    assert.ok(!options(v).some((o) => o.id === 'none'));
    const test = W('s05t-doors-test-mode');
    assert.deepEqual(options(test).at(-1), { id: 'none', title: 'Cap: sense so (mode proves)', enabled: true, action: { do: 'cmd', cmd: { cmd: 'setOutput', uid: 'none' } } });
    const none = W('s05t-doors-test-mode', (w) => { w.sound.none = true; });
    assert.equal(none.so.output.selected, 'none');
    assert.deepEqual([light(none, 'so').level, light(none, 'so').message], ['warn', 'Cap sortida · mode proves']);
  });

  test('So: the device the show lost (E7) even when CoreAudio still lists it', () => {
    const v = W('s06-round', (w) => { w.sound.engine = { ...w.sound.engine!, sink: 'none', lost: true }; });
    assert.equal(light(v, 'so').level, 'fail');
    assert.equal(v.estat.banners.find((b) => b.id === 'e7')!.title, 'La sortida de so ha desaparegut: Auriculars externs (cable).');
  });

  test("So: the audio clock from the engine: stalled when its health says the context isn't running or goes quiet (E8)", () => {
    const stopped = W('s06-round', (w) => { w.show.health = { atMs: NOW - 1000, contextState: 'suspended', memoryOver: false }; });
    assert.deepEqual([stopped.so.clock.text, light(stopped, 'so').level], ['encallat', 'fail']);
    assert.equal(stopped.estat.banners.find((b) => b.id === 'e8')!.action!.action.do, 'cmd');
    const quiet = W('s06-round', (w) => { w.show.health = { atMs: NOW - 20_000, contextState: 'running', memoryOver: false }; });
    assert.equal(quiet.so.clock.text, 'encallat');
    assert.equal(W('s06-round').so.clock.text, 'avança');
  });

  test('the meter: the peak from −60 to 0 dBFS, in steps of 1/50', () => {
    assert.deepEqual([levelFromDb(-80), levelFromDb(-60), levelFromDb(-30), levelFromDb(-6.2), levelFromDb(0), levelFromDb(3)], [0, 0, 0.5, 0.9, 1, 1]);
  });

  test('the engine over its memory budget: the Show light warns', () => {
    const v = W('s06-round', (w) => { w.show.health = { ...w.show.health!, memoryOver: true }; });
    assert.deepEqual([light(v, 'show').level, light(v, 'show').message], ['warn', 'Memòria alta']);
  });

  test("the repertoire is the plan's (D633, Q17): the media wait for the plan, and say so when it names none or one this app lacks", () => {
    const media = (v: AppView) => v.estat.steps[0]!.steps.find((x) => x.id === 'media')!;
    assert.deepEqual([media(V('s01a-not-set-up')).detail, media(V('s01a-not-set-up')).button], ['Després del pla de la nit: diu quin repertori cal.', null]);
    const none = V('s01d-plan-no-repertoire');
    assert.equal(none.code, 'S1');
    assert.deepEqual([media(none).detail, media(none).button], ["El pla de la nit no diu quin repertori fa servir. Poseu-lo a l'Admin (Preparació › Repertori).", null]);
    const unknown = V('s01e-repertoire-unknown');
    assert.deepEqual([media(unknown).detail, media(unknown).button], ["Aquesta versió de l'app no té el repertori 2027. Actualitzeu l'app.", null]);
    assert.equal(media(V('s01c-needs-hand')).detail, 'Repertori 2026 · 7,2 GB · coincideixen amb el manifest.');
    // Estat's Game section names it too.
    const row = (v: AppView) => v.estat.game?.rows.find((r) => r.label === 'Repertori')?.value;
    assert.equal(row(V('s02-ready')), '2026');
    // A plan changed to another repertoire while the show plays: E11b.
    const changed = W('s06-round', (w) => { w.setup.media.repertoire = 'default'; });
    assert.equal(changed.estat.banners.find((b) => b.id === 'e11b')?.title, 'El show serveix el repertori 2026, no el default.');
  });

  test('Pantalles: a delay changed during a Spin waits for the next one', () => {
    const v = W('s06-round', (w) => { w.screens = w.screens.map((s) => (s.n === 2 ? { ...s, pendingDelay: true } : s)); });
    assert.equal(screen(v, 2).total.pending, "S'aplica al proper gir");
    assert.equal(screen(v, 1).total.pending, null);
  });

  test('S1: a step running, then failed, says so on its row; the media bar says what is left', () => {
    const running = W('s01b-preparing', (w) => { w.preparing = { step: 'media', queue: [], progress: { doneBytes: 3.1e9, totalBytes: 7.2e9, etaS: 360 } }; w.setup.media.done = true; });
    const media = running.estat.steps[0]!.steps.find((x) => x.id === 'media')!;
    assert.deepEqual([media.state, media.detail, media.progress?.toFixed(2)], ['running', '3,1 de 7,2 GB · queden uns 6 min', '0.43']);
    const failed = W('s01a-not-set-up', (w) => { w.setupFailure = { step: 'macWiiPair', message: 'MacWiiPair: HTTP 503' }; });
    const macWiiPair = failed.estat.steps[0]!.steps.find((x) => x.id === 'macWiiPair')!;
    assert.deepEqual([macWiiPair.state, macWiiPair.detail, macWiiPair.button?.title], ['failed', "No s'ha pogut fer: MacWiiPair: HTTP 503", 'Instal·la']);
  });
});

describe("Comprovacions › «Preparació» (F1: the console's setup checklist, in the Mac app)", () => {
  const TITLES = [
    "Apagada automàtica del punt d'accés (hotspot) desactivada",
    "Mòbil del punt d'accés connectat al carregador",
    "Segon mòbil, d'una altra companyia, a punt com a punt d'accés de reserva",
    'Bloqueig automàtic de la tauleta: mai',
    "Portàtil i tauleta provats al punt d'accés de debò (es veuen l'un a l'altre)",
    "Adreça de la consola a la xarxa local apuntada, o el QR del portàtil a mà",
    'A cada barreja, codi de recuperació apuntat (menú de la consola › Recuperar el show) i guardat com la caixa dels cartrons',
    'Prova de so: els clics de la tauleta no se senten pels micròfons oberts (si se senten, menú de la consola › Sons de la tauleta)',
  ];

  test("the user's eight checks, in the printed cheat sheet's words and order (Q26), with the footer", () => {
    const c = V('s02-ready').comprovacions.checklist;
    assert.equal(c.title, 'Preparació');
    assert.deepEqual(c.items.map((i) => i.title), TITLES);
    assert.deepEqual(c.items.map((i) => i.id), ['hotspot', 'charger', 'backupPhone', 'autolock', 'reach', 'address', 'resumeCode', 'tabletClicks']);
    assert.equal(c.footer, 'Es marquen a mà i no impedeixen engegar el show. En aturar el show, es desmarquen totes.');
    assert.ok(c.items.every((i) => !i.done && i.enabled), 'stopped, nothing ticked yet: each one can be ticked');
  });

  test('ticked from the settings; tickable in every state but while the show stops', () => {
    assert.deepEqual(V('s05-doors').comprovacions.checklist.items.filter((i) => i.done).map((i) => i.id), ['hotspot', 'charger', 'autolock', 'reach']);
    for (const name of Object.keys(WORLDS)) {
      const v = V(name);
      const stopping = v.state === 'stopping' || v.state === 'stoppingStuck';
      assert.ok(v.comprovacions.checklist.items.every((i) => i.enabled === !stopping), name);
    }
  });

  test('informational: unticked checks never hold the start, light anything or mark a pane', () => {
    const unticked = V('s02-ready');
    assert.ok(unticked.comprovacions.checklist.items.every((i) => !i.done));
    assert.equal(unticked.toolbar.primary.enabled, true, '«Engegar el show» with none ticked');
    const w = WORLDS['s05-doors']!();
    const ticked = view({ ...w, settings: { ...w.settings, checklist: [...APP_CHECKLIST] } });
    const none = view({ ...w, settings: { ...w.settings, checklist: [] } });
    assert.deepEqual(none.estat, ticked.estat, 'the same lights, banners and header');
    assert.deepEqual(none.sidebar, ticked.sidebar, 'the same marks');
    assert.deepEqual(none.menu, ticked.menu);
    assert.deepEqual(none.icon, ticked.icon);
  });
});
