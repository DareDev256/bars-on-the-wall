import type { ReactNode } from "react";
import { PosterCanvas } from "../poster/PosterCanvas";
import type { PosterModel } from "../poster/render";
import type { Side } from "./corners";

interface Props {
  models: Record<Side, PosterModel>;
  clock: () => number;
  /** The sheet to show when a small screen has room for one. */
  focus?: Side;
  /** The sheet that comes first when they are stacked. */
  lead?: Side;
  /** What stands between the two posters. */
  children?: ReactNode;
}

/** Two posters facing each other. */
export function Duel({ models, clock, focus, lead, children }: Props) {
  return (
    <div className="duel" data-focus={focus} data-lead={lead}>
      {children && <div className="duel-middle">{children}</div>}
      {(["a", "b"] as const).map((side) => (
        <section key={side} className={`corner corner-${side}`} data-testid={`corner-${side}`} aria-label={models[side].by}>
          <PosterCanvas model={models[side]} clock={clock} />
        </section>
      ))}
    </div>
  );
}
