// The transition playground (transitions.html): the design system's tokens and base, the tools' layout, the page.
import '../../../../../packages/ui/tokens.css';
import '../../../../../packages/ui/base.css';
import '../audition/tools.css';
import './transitions.css';
import { mount } from 'svelte';
import { el } from '../dom.ts';
import App from './App.svelte';

mount(App, { target: el('app') });
