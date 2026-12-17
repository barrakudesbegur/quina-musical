// The quick review of the hooks (audition.html): the design system's tokens and base, the tools' own layout, the page.
import '../../../../../packages/ui/tokens.css';
import '../../../../../packages/ui/base.css';
import './tools.css';
import { mount } from 'svelte';
import { el } from '../dom.ts';
import App from './App.svelte';

mount(App, { target: el('app') });
