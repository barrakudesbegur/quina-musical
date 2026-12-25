// The console page: tokens and base theme from ui/, the console's layout and light/dark themes, then the app.
import '../../packages/ui/tokens.css';
import '../../packages/ui/base.css';
// The Panel's look comes before the console's own rules, so a context class on a panel's part (a bigger title) wins:
// the hand-written `class="panel"` markup shares it (packages/ui/components/panel.css).
import '../../packages/ui/components/panel.css';
import './theme.css';
import './console.css';
import './menu.css';
import './rehearsal.css';
import './warnings.css';
// Lightning CSS cannot yet parse @container anchored(). Preserve these rules for supporting browsers.
import fxAnchors from './fx-anchor.css?raw';
if (CSS.supports('container-type:anchored')) {
  const anchors = new CSSStyleSheet();
  anchors.replaceSync(fxAnchors);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, anchors];
}
import { mount } from 'svelte';
import App from './App.svelte';
import { takeDevice } from './address.svelte.ts';
import { S } from './strings.ts';

document.title = S.pageTitle;
const target = document.getElementById('app');
if (!target) throw new Error('console: #app is missing from index.html');
takeDevice();
mount(App, { target });
