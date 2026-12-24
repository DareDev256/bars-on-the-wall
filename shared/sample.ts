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
export const sampleWords = () => autoPlace(SAMPLE_BEAT, SAMPLE_BARS.map((l) => l.split(" ")));
