// This device's own settings: its label ("Tauleta", "Mòbil admin"), shown in the header so everyone sees
// which console did what, and its theme. Set once, kept in localStorage; `?label=` sets the label from a
// link (the QR in the menu uses it). Pure: the storage and the URL come in as arguments.
import type { Theme } from '../config.ts';

/** A clean label: trimmed, single spaces, at most `maxLength` characters; empty → null. */
export function normalizeLabel(raw: string | null | undefined, maxLength: number): string | null {
  if (raw === null || raw === undefined) return null;
  const clean = raw.replace(/\s+/g, ' ').trim().slice(0, maxLength).trim();
  return clean.length ? clean : null;
}

export interface LabelChoice {
  label: string | null;
  /** The label came from the URL and should be stored. */
  store: boolean;
}

/** `?label=` wins over the stored label, and is then stored, so it is set once. */
export function resolveLabel(param: string | null, stored: string | null, maxLength: number): LabelChoice {
  const fromUrl = normalizeLabel(param, maxLength);
  if (fromUrl !== null) return { label: fromUrl, store: fromUrl !== normalizeLabel(stored, maxLength) };
  return { label: normalizeLabel(stored, maxLength), store: false };
}

export const isTheme = (value: unknown): value is Theme => value === 'auto' || value === 'light' || value === 'dark';

/** A demo URL's `?theme=` (for review and screenshots; never stored), else the stored theme, else the default. */
export function resolveTheme(stored: string | null, fallback: Theme, demoParam: string | null = null): Theme {
  return isTheme(demoParam) ? demoParam : isTheme(stored) ? stored : fallback;
}

/**
 * The link for another device to open this console (the menu's QR): this origin's /console/ with the given
 * label preset. Null when the page is on localhost, where another device can't reach it.
 */
export function consoleLinkFor(origin: string, label: string): string | null {
  let url: URL;
  try {
    url = new URL('/console/', origin);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return null;
  url.searchParams.set('label', label);
  return url.toString();
}
