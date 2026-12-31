import { useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../convex/_generated/api";
import { errorText, secret, tag } from "./id";
import { startMonitoring } from "./monitoring";
import { Battle } from "./pages/Battle";
import { CallBattle } from "./pages/CallBattle";
import { Home } from "./pages/Home";
import { Room } from "./pages/Room";
import { Wall } from "./Wall";

const battleFrom = (path: string) => /^\/b\/([a-z0-9]{8,24})\/?$/.exec(path)?.[1] ?? null;
const roomFrom = (path: string) => /^\/r\/([a-z0-9]{8,24})\/?$/.exec(path)?.[1] ?? null;

export function App() {
  const [path, setPath] = useState(location.pathname);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = useMutation(api.rooms.create);
  const config = useQuery(api.config.get);
  const code = roomFrom(path);
  const battle = battleFrom(path);
  const calling = /^\/battle\/?$/.test(path);

  useEffect(() => void startMonitoring(config?.sentryDsn), [config?.sentryDsn]);
  useEffect(() => {
    const back = () => setPath(location.pathname);
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  const go = (to: string) => {
    history.pushState(null, "", to);
    setPath(to);
    window.scrollTo(0, 0);
  };

  const takeTheWall = async () => {
    setStarting(true);
    setError(null);
    try {
      const res = await create({ secret: secret(), name: tag(), beatId: "subway" });
      go(`/r/${res.code}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setStarting(false);
    }
  };

  return (
    <>
      <Wall />
      <div className="page" key={code ?? battle ?? (calling ? "calling" : "home")}>
        {code ? (
          <Room code={code} goHome={() => go("/")} />
        ) : battle ? (
          <Battle code={battle} go={go} />
        ) : calling ? (
          <CallBattle go={go} />
        ) : (
          <Home onBattle={() => go("/battle")} onStart={() => void takeTheWall()} starting={starting} error={error} />
        )}
      </div>
    </>
  );
}
