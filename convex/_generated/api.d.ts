/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as battleRules from "../battleRules.js";
import type * as battles from "../battles.js";
import type * as cleanup from "../cleanup.js";
import type * as config from "../config.js";
import type * as crons from "../crons.js";
import type * as guards from "../guards.js";
import type * as headers from "../headers.js";
import type * as http from "../http.js";
import type * as limits from "../limits.js";
import type * as reactions from "../reactions.js";
import type * as recordings from "../recordings.js";
import type * as rooms from "../rooms.js";
import type * as sentry from "../sentry.js";
import type * as tokens from "../tokens.js";
import type * as turns from "../turns.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  battleRules: typeof battleRules;
  battles: typeof battles;
  cleanup: typeof cleanup;
  config: typeof config;
  crons: typeof crons;
  guards: typeof guards;
  headers: typeof headers;
  http: typeof http;
  limits: typeof limits;
  reactions: typeof reactions;
  recordings: typeof recordings;
  rooms: typeof rooms;
  sentry: typeof sentry;
  tokens: typeof tokens;
  turns: typeof turns;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
  presence: import("@convex-dev/presence/_generated/component.js").ComponentApi<"presence">;
  staticHosting: import("@convex-dev/static-hosting/_generated/component.js").ComponentApi<"staticHosting">;
};
