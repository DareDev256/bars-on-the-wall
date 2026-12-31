import { BARS, barMs, beatMs, stepMs, type Beat, type Voice } from "../../shared/beats";

/** Everything here is synthesised. No samples, so nothing to licence. */
let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

/** Call from a click or tap: browsers only let sound start after one. */
export function audio(): AudioContext {
  if (!context) context = new AudioContext();
  if (context.state === "suspended") void context.resume();
  return context;
}

function noiseSource(ctx: AudioContext) {
  if (!noise || noise.sampleRate !== ctx.sampleRate) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = noise;
  return src;
}

function envelope(ctx: AudioContext, out: AudioNode, at: number, peak: number, decay: number) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  g.connect(out);
  return g;
}

function burst(ctx: AudioContext, out: AudioNode, at: number, type: BiquadFilterType, freq: number, peak: number, decay: number) {
  const src = noiseSource(ctx);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  src.connect(f);
  f.connect(envelope(ctx, out, at, peak, decay));
  src.start(at, Math.random() * 0.5);
  src.stop(at + decay + 0.02);
}

function tone(ctx: AudioContext, out: AudioNode, at: number, type: OscillatorType, from: number, to: number, peak: number, decay: number) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(to, at + Math.min(0.09, decay));
  o.connect(envelope(ctx, out, at, peak, decay));
  o.start(at);
  o.stop(at + decay + 0.02);
}

const HITS: Record<Voice, (ctx: AudioContext, out: AudioNode, at: number) => void> = {
  kick: (c, o, t) => tone(c, o, t, "sine", 150, 44, 1, 0.42),
  snare: (c, o, t) => {
    burst(c, o, t, "bandpass", 1900, 0.75, 0.19);
    tone(c, o, t, "triangle", 210, 140, 0.4, 0.11);
  },
  clap: (c, o, t) => {
    for (const d of [0, 0.011, 0.023]) burst(c, o, t + d, "bandpass", 1300, 0.55, d ? 0.16 : 0.03);
  },
  hat: (c, o, t) => burst(c, o, t, "highpass", 7600, 0.2, 0.045),
  open: (c, o, t) => burst(c, o, t, "highpass", 6800, 0.18, 0.26),
  rim: (c, o, t) => tone(c, o, t, "square", 1750, 900, 0.14, 0.04),
};

export interface Transport {
  /** Milliseconds from the first downbeat, as heard. Negative during count-in. */
  now: () => number;
  /** AudioContext time of the first downbeat. */
  zero: number;
  stop: () => void;
}

/** Wet paper dragged down a wall, then the slap that sticks it. */
export function pasteSound() {
  const ctx = audio();
  const out = ctx.createGain();
  out.gain.value = 0.6;
  out.connect(ctx.destination);
  const t = ctx.currentTime + 0.02;
  for (let i = 0; i < 9; i++) burst(ctx, out, t + i * 0.09, "bandpass", 900 + i * 130, 0.22, 0.14);
  HITS.clap(ctx, out, t + 0.95);
  HITS.kick(ctx, out, t + 0.95);
}

/**
 * Schedule a count-in bar and the verse on the audio clock (eight bars for two verses back to back). `fromMs` joins a
 * turn already running (negative means the count-in has not finished).
 */
export function playBeat(beat: Beat, fromMs: number, bars = BARS): Transport {
  const ctx = audio();
  const master = ctx.createGain();
  const squash = ctx.createDynamicsCompressor();
  master.gain.value = 0.7;
  master.connect(squash);
  squash.connect(ctx.destination);
  const zero = ctx.currentTime + 0.08 - fromMs / 1000;
  const at = (ms: number) => zero + ms / 1000;
  const future = (ms: number) => at(ms) >= ctx.currentTime;

  for (let i = 0; i < 4; i++) {
    const ms = -barMs(beat) + i * beatMs(beat);
    if (future(ms)) tone(ctx, master, at(ms), "square", i === 0 ? 1320 : 990, i === 0 ? 1320 : 990, 0.18, 0.07);
  }
  for (let bar = 0; bar < bars; bar++) {
    const base = bar * barMs(beat);
    for (const [voice, pattern] of Object.entries(beat.drums) as [Voice, string][]) {
      for (let s = 0; s < 16; s++) {
        const ms = base + stepMs(beat, s);
        if (pattern[s] === "x" && future(ms)) HITS[voice](ctx, master, at(ms));
      }
    }
    for (const [step, midi, len] of beat.bass[bar % beat.bass.length]!) {
      const ms = base + stepMs(beat, step);
      if (!future(ms)) continue;
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      const dur = (len * beatMs(beat)) / 4000;
      tone(ctx, master, at(ms), "sine", freq, freq, 0.7, dur);
      tone(ctx, master, at(ms), "triangle", freq * 2, freq * 2, 0.16, dur * 0.8);
    }
  }
  // Last kick lands the verse.
  const end = bars * barMs(beat);
  if (future(end)) HITS.kick(ctx, master, at(end));

  return {
    zero,
    now: () => (ctx.currentTime - zero - (ctx.outputLatency || 0)) * 1000,
    stop: () => {
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      setTimeout(() => master.disconnect(), 200);
    },
  };
}
