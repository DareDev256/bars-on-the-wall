import { useEffect, useRef } from "react";
import { fontsReady } from "./poster/ink";
import { paintWall } from "./poster/wall";

export function Wall() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let last = "";
    const paint = () => {
      const h = Math.max(window.innerHeight, screen.height || 0);
      const key = `${window.innerWidth}x${h}`;
      if (key === last) return;
      last = key;
      paintWall(ref.current!, window.innerWidth, h);
    };
    void fontsReady().then(paint);
    window.addEventListener("resize", paint);
    return () => window.removeEventListener("resize", paint);
  }, []);
  return <canvas ref={ref} className="wall" aria-hidden="true" />;
}
