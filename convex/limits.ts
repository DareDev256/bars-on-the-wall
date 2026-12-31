import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

/** Per anonymous id, plus a ceiling for the whole deployment each day. */
export const RATE = {
  roomPerPlayer: { kind: "token bucket", rate: 6, period: HOUR, capacity: 3 },
  roomPerDay: { kind: "fixed window", rate: 400, period: 24 * HOUR },
  joinPerPlayer: { kind: "token bucket", rate: 30, period: HOUR, capacity: 10 },
  turnPerPlayer: { kind: "token bucket", rate: 40, period: HOUR, capacity: 6 },
  tokenPerPlayer: { kind: "token bucket", rate: 12, period: HOUR, capacity: 4 },
  tokenPerDay: { kind: "fixed window", rate: 150, period: 24 * HOUR },
  reaction: { kind: "token bucket", rate: 30, period: MINUTE, capacity: 8 },
  vote: { kind: "token bucket", rate: 30, period: MINUTE, capacity: 8 },
  votePerBattle: { kind: "fixed window", rate: 1200, period: MINUTE },
  upload: { kind: "token bucket", rate: 10, period: HOUR, capacity: 3 },
  uploadPerDay: { kind: "fixed window", rate: 200, period: 24 * HOUR },
} as const;

export const limiter = new RateLimiter(components.rateLimiter, RATE);
