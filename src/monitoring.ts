import type * as SentryType from "@sentry/react";

/** Failure reports for mic, socket and token trouble. Off without a DSN. */
let sentry: typeof SentryType | null = null;
let starting = false;
const early: [string, Record<string, string | number>][] = [];

/** A wall link is a key. So is what follows the # in a rival's link. */
export const redactWall = (url: string) => url.replace(/\/([rb])\/[^/?#]+/, "/$1/[wall]").replace(/#.*$/, "");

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
      if (event.request?.url) event.request.url = redactWall(event.request.url);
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
  sentry.captureMessage(message, {
    level: "error",
    // Tags are what the alert mail prints, so the mail says which failure it was
    // and whether a scripted browser (our own tests) or a person met it.
    tags: { area: message.split(" ")[0], ...context, robot: globalThis.navigator?.webdriver ? "yes" : "no" },
    // Bundles are renamed on every deploy. Group by what failed, not by file names.
    fingerprint: [message, ...Object.values(context).map(String)],
    extra: context,
  });
}
