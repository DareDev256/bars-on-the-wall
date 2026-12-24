import { httpRouter } from "convex/server";
import { registerStaticRoutes } from "@convex-dev/static-hosting";
import { components } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { securityHeaders } from "./headers";

const http = httpRouter();

// The hosting component serves the files; this wraps each reply in headers.
const wrapped = {
  route(spec: Parameters<typeof http.route>[0]) {
    const inner = spec.handler as unknown as {
      _handler: (ctx: unknown, req: Request) => Promise<Response>;
    };
    http.route({
      ...spec,
      handler: httpAction(async (ctx, req) => {
        const res = await inner._handler(ctx, req);
        const headers = new Headers(res.headers);
        for (const [k, val] of Object.entries(securityHeaders(new URL(req.url).host))) headers.set(k, val);
        return new Response(res.body, { status: res.status, headers });
      }),
    });
  },
};
registerStaticRoutes(wrapped as unknown as typeof http, components.staticHosting, { spaFallback: true });

export default http;
