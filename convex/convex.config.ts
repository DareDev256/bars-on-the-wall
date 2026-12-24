import { defineApp } from "convex/server";
import presence from "@convex-dev/presence/convex.config";
import rateLimiter from "@convex-dev/rate-limiter/convex.config";
import staticHosting from "@convex-dev/static-hosting/convex.config";

const app = defineApp();
app.use(rateLimiter);
app.use(presence);
// No httpPrefix: convex/http.ts serves the site so it can add security headers.
app.use(staticHosting);

export default app;
