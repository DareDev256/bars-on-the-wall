import { useMutation } from "convex/react";
import { useEffect, useRef } from "react";
import { api } from "../../convex/_generated/api";
import { secret } from "../id";

/** Keeps presence alive and measures how far this clock is from the server's. */
export function usePresenceBeat(code: string, on: boolean, everyMs = 10_000) {
  const beat = useMutation(api.rooms.beat);
  const leave = useMutation(api.rooms.leave);
  const offset = useRef(0);
  useEffect(() => {
    if (!on) return;
    const sessionId = crypto.randomUUID();
    let token: string | null = null;
    const ping = async () => {
      const sent = Date.now();
      try {
        const res = await beat({ code, secret: secret(), sessionId });
        offset.current = res.serverNow - (sent + Date.now()) / 2;
        token = res.sessionToken;
      } catch {
        /* the next beat tries again */
      }
    };
    void ping();
    const id = setInterval(() => void ping(), everyMs);
    const bye = () => {
      if (token) void leave({ sessionToken: token });
    };
    window.addEventListener("pagehide", bye);
    return () => {
      clearInterval(id);
      window.removeEventListener("pagehide", bye);
      bye();
    };
  }, [code, on, everyMs, beat, leave]);
  return offset;
}
