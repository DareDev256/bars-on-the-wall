/** Server side capture without an SDK: one envelope, no words, no audio, no ids. */
export async function report(message: string, context: Record<string, string | number>) {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn) return false;
  try {
    const url = new URL(dsn);
    const eventId = crypto.randomUUID().replace(/-/g, "");
    const event = {
      event_id: eventId,
      timestamp: Date.now() / 1000,
      platform: "javascript",
      level: "error",
      logger: "convex",
      message,
      tags: { side: "server" },
      extra: context,
    };
    await fetch(`${url.protocol}//${url.host}/api${url.pathname}/envelope/?sentry_key=${url.username}&sentry_version=7`, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope" },
      body: `${JSON.stringify({ event_id: eventId, dsn })}\n${JSON.stringify({ type: "event" })}\n${JSON.stringify(event)}`,
    });
    return true;
  } catch {
    return false;
  }
}
