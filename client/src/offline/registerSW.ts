import { watchUpdates } from './updates';

/**
 * 018 R5 — register the service worker in a production build only: in
 * `npm run dev` Vite serves modules one by one and a cache in front of them
 * would only get in the way. 036: and say when it brings a newer version.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  let registration: ServiceWorkerRegistration | undefined;
  const mine = document.querySelector<HTMLMetaElement>('meta[name="tileflow-build"]')?.content;
  if (mine) watchUpdates(navigator.serviceWorker, mine, () => registration?.update().catch(() => undefined));
  const register = () => {
    navigator.serviceWorker.register('/sw.js').then(
      (r) => (registration = r),
      () => {
        /* An unsupported or blocked worker leaves the app working online. */
      }
    );
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
