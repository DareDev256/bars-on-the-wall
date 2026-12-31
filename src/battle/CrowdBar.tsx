import type { ReactNode } from "react";
import type { Side } from "./corners";

interface Props {
  names: Record<Side, string>;
  votes: Record<Side, number>;
  /** The line above the bar: what the crowd is waiting for, or the result. */
  children: ReactNode;
  /** Given while this device may vote. */
  onVote?: (side: Side) => void;
  picked?: Side | null;
}

/** Two inks pulling at one strip of paper. */
export function CrowdBar({ names, votes, children, onVote, picked }: Props) {
  return (
    <section className="crowd-bar" aria-label="Crowd vote">
      <p className="crowd-line" role="status">{children}</p>
      <div className="tug">
        {(["a", "b"] as const).map((side) => {
          const inside = (
            <>
              <b data-testid={`votes-${side}`}>{votes[side]}</b>
              <span>{onVote ? `Vote ${names[side]}` : names[side]}</span>
            </>
          );
          const look = { className: `tug-side tug-${side}`, style: { flexGrow: votes[side] + 2 } };
          return onVote ? (
            <button key={side} {...look} aria-pressed={picked === side} onClick={() => onVote(side)}>{inside}</button>
          ) : (
            <div key={side} {...look}>{inside}</div>
          );
        })}
      </div>
    </section>
  );
}
