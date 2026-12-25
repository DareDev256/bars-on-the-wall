import type * as SentryType from "@sentry/react";

/** Failure reports for mic, socket and token trouble. Off without a DSN. */
let sentry: typeof SentryType | null = null;
let starting = false;
const early: [string, Record<string, string | number>][] = [];

export async function startMonitoring(dsn: string | null | undefined) {
  if (!dsn || starting) return;
  starting = true;
  const mod = await import("@sentry/react");
  mod.init({
    dsn,
    dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false },
    tracesSampleRate: 0,
    // Nothing that could hold words, names or a wall link leaves the page.
    beforeBreadcrumb: () => null,
    beforeSend(event) {
      delete event.user;
      // An error message can quote whatever was on screen. Keep type and stack only.
      // event.message is set only by report() below, which sends fixed text.
      for (const e of event.exception?.values ?? []) e.value = event.message ?? "[removed]";
      if (event.request?.url) event.request.url = event.request.url.replace(/\/r\/[^/?#]+/, "/r/[wall]");
      if (event.request) delete event.request.headers;
      return event;
    },
  });
  sentry = mod;
  for (const [m, c] of early.splice(0)) report(m, c);
}

export function report(message: string, context: Record<string, string | number> = {}) {
  if (!sentry) {
    if (early.length < 10) early.push([message, context]);
    return;
  }
  sentry.captureMessage(message, { level: "error", tags: { area: message.split(" ")[0] }, extra: context });
}
