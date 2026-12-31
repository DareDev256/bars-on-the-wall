import { BEATS } from "./beats";
import { autoPlace } from "./verse";

/** Original bars written for this app. Shown only as a labelled sample. */
export const SAMPLE_BARS = [
  "Cold paste on the brick and my name in the rain",
  "Let it drip let it stick leave a stain on the train",
  "Got a pocket full of static and a habit of chalk",
  "Flip a crack in the pavement to a map when I walk",
];
export const SAMPLE_BEAT = BEATS.subway;
/** Two original verses for the sample battle, short enough for a fast beat. */
export const SAMPLE_BATTLE = {
  beat: BEATS.lights,
  a: {
    by: "Night Fox",
    bars: [
      "I paste my name where trains run late",
      "You tape yours up on a garden gate",
      "My glue sets hard and my ink stays loud",
      "Your ink ran off when it saw the crowd",
    ],
  },
  b: {
    by: "Brick Heron",
    bars: [
      "Your train was late and you missed the beat",
      "I chalk one line and I wake the street",
      "Bring out the brush and a bucket of glue",
      "The wall is full so I paste over you",
    ],
  },
  /** Made up votes, in the order they come in. */
  votes: ["b", "a", "b", "b", "a", "b", "a", "b", "b", "a", "b"] as ("a" | "b")[],
};
export const battleWords = (side: "a" | "b") =>
  autoPlace(SAMPLE_BATTLE.beat, SAMPLE_BATTLE[side].bars.map((l) => l.split(" ")));

export const sampleWords = () => autoPlace(SAMPLE_BEAT, SAMPLE_BARS.map((l) => l.split(" ")));
