// What a drawer tells its content (Drawer.svelte sets it): whether another drawer lies over it now; one that has
// started to leave no longer does. A value behind the table map waits for it to leave, then rolls (`table-saved`).
// Outside any drawer (the DS page), nothing covers it.
import { getContext, setContext } from 'svelte';

export interface DrawerCover {
  readonly covered: boolean;
}

const DRAWER_COVER = Symbol('drawer-cover');

/** Drawer.svelte: what it tells its content. */
export function setDrawerCover(cover: DrawerCover): void {
  setContext(DRAWER_COVER, cover);
}

/** Whether another drawer covers the one this content is in. */
export function drawerCover(): DrawerCover {
  return getContext<DrawerCover | undefined>(DRAWER_COVER) ?? { covered: false };
}
