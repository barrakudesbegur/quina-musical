// Opening the app clears song alerts, while order alerts live until the order changes.
// Query only this origin's active player registration. No permission request and no wait for a worker.
import { servedAtRoot } from './updates.ts';

export async function closeNotifications(tag: string): Promise<number> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !isSecureContext || !servedAtRoot(location.pathname)) return 0;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (typeof registration?.getNotifications !== 'function') return 0;
    const shown = await registration.getNotifications({ tag });
    let count = 0;
    for (const notification of shown) {
      if (notification.tag !== tag) continue;
      notification.close();
      count++;
    }
    return count;
  } catch {
    // Older mobile browsers can expose an incomplete notifications API.
    return 0;
  }
}
