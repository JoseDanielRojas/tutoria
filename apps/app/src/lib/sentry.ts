import * as Sentry from '@sentry/react-native';

import { setLogSink } from './logger';
import { scrubBreadcrumb, scrubEvent } from './scrub';

/** Initializes Sentry only when a DSN is configured; otherwise monitoring stays off. */
export function initMonitoring(): void {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    sendDefaultPii: false,
    attachScreenshot: false,
    beforeSend: (event) => scrubEvent(event),
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
  });
  // Logger events become breadcrumbs, scrubbed again by `beforeBreadcrumb`.
  setLogSink(({ name, data }) =>
    Sentry.addBreadcrumb({
      category: 'app',
      message: name,
      level: 'info',
      ...(data ? { data } : {}),
    }),
  );
}
