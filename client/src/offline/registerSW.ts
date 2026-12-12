/**
 * 018 R5 — register the service worker in a production build only: in
 * `npm run dev` Vite serves modules one by one and a cache in front of them
 * would only get in the way.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const register = () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* An unsupported or blocked worker leaves the app working online. */
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
