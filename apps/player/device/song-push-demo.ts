// A stand-in browser for Ajustos › Notificacions in development and demos (`&avisos=switch|on|install|blocked|failure`, logic/router.ts
// devHints): the song pushes' switch as a phone would offer it, with nothing sent anywhere and no prompt. A tap turns it
// on (after the same short wait a real subscribe and the cloud take) and off. Hosted demos use it too.
import type { DemoAvisos } from '../logic/router.ts';
import type { SongFollow } from '../sw/push.ts';
import type { SongPushPort } from './song-push.svelte.ts';

const DEMO_KEY = 'BDemoKeyNeverSentAnywhere0000000000000000000000000000000000000000000000000000000000000000000';

export function demoSongPort(avisos: DemoAvisos | null): SongPushPort {
  let follow: SongFollow | null = avisos === 'on' ? { on: true, key: DEMO_KEY, edition: '26', cards: [], names: [] } : null;
  let permission: NotificationPermission = avisos === 'blocked' ? 'denied' : avisos === 'on' ? 'granted' : 'default';
  const subscription = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/demo',
    toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/demo', keys: { p256dh: 'demo', auth: 'demo' } }),
    unsubscribe: async () => true,
  };
  const wait = () => new Promise((resolve) => setTimeout(resolve, 400));
  return {
    ios: avisos === 'install',
    pushApi: true,
    standalone: () => false,
    pushManager: async () => ({
      getSubscription: async () => (permission === 'granted' ? subscription : null),
      subscribe: async () => {
        await wait();
        permission = 'granted';
        return subscription;
      },
    }),
    permission: () => permission,
    key: async () => avisos ? DEMO_KEY : null,
    readFollow: async () => follow,
    writeFollow: async (next) => {
      follow = next;
    },
    send: async () => {
      await wait();
      return avisos !== 'failure';
    },
    ordersFollowed: async () => false,
  };
}
