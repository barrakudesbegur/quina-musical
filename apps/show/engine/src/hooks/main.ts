// The hook editor (audition.html): a one-off tool with its own look, apart from the design system.
import './ui/editor.css';
import { mount } from 'svelte';
import { el } from '../dom.ts';
import App from './ui/App.svelte';

mount(App, { target: el('app') });
