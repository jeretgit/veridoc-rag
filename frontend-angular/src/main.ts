import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';

bootstrapApplication(AppComponent, appConfig).catch((err) => console.error(err));

/**
 * Register the minimal service worker that makes the app installable as a
 * standalone desktop window.
 *
 * Guarded on purpose:
 *  - `serviceWorker` is absent on insecure origins (plain http on a LAN IP),
 *    where registration would throw — PWA install simply stays unavailable.
 *  - The worker only enables installability; it does not cache or intercept
 *    `/api/` traffic, so answers always come from the live backend.
 */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((err) => {
      // Non-fatal: the app works fully without it, it just won't be installable.
      console.warn('[veridoc] Service worker registration skipped:', err);
    });
  });
}
