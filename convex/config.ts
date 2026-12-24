import { query } from "./_generated/server";

/** What the page may know about this deployment. A Sentry DSN is public. */
export const get = query({
  args: {},
  handler: async () => ({
    micReady: Boolean(process.env.ASSEMBLYAI_API_KEY?.trim()),
    sentryDsn: process.env.SENTRY_DSN?.trim() || null,
  }),
});
