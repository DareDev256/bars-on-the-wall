/// <reference types="vite/client" />
import presenceTest from "@convex-dev/presence/test";
import rateLimiterTest from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.{ts,js}");

export const HOST = "a".repeat(32);
export const GUEST = "b".repeat(32);
export const STRANGER = "c".repeat(32);

export function backend() {
  const t = convexTest(schema, modules);
  presenceTest.register(t);
  rateLimiterTest.register(t);
  return t;
}

/** A wall with a host who has the mic and a guest who joined by link. */
export async function wall() {
  vi.useFakeTimers({ now: new Date("2026-12-24T12:00:00Z"), toFake: ["Date", "setTimeout", "setInterval"] });
  const t = backend();
  const { code } = await t.mutation(api.rooms.create, { secret: HOST, name: "Host", beatId: "subway" });
  await t.mutation(api.rooms.join, { code, secret: GUEST, name: "Guest" });
  return { t, code };
}
