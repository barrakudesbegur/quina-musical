/** A page's ordinary unique client ID keeps a per-tab part when that page is reloaded.
 * This hint only identifies the presenter for Auto. Locks and commands always use the full ID. */
export function tabletClientId(label: string, tab: string, page: string): string {
  return `${label}-${tab}_${page}`;
}

export function sameTablet(a: string, b: string): boolean {
  if (a === b) return true;
  const tab = /-([a-z0-9]{8})_[a-z0-9]{4}$/;
  const key = tab.exec(a)?.[1];
  return key !== undefined && key === tab.exec(b)?.[1] && a.startsWith('cloud:') === b.startsWith('cloud:');
}

/** One tablet round trip, including the delay between the show's snapshot and the tablet receiving it. */
export const TABLET_PRESS_MS = 1_500;
