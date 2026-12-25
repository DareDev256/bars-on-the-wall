import { audio } from "../audio/beat";

export interface Mic {
  /** Start handing over 16 kHz chunks. Returns the audio clock time it began. */
  listen: (onChunk: (chunk: ArrayBuffer) => void) => number;
  record: () => void;
  level: () => number;
  /** Called if the microphone itself goes away: unplugged, or taken back. */
  onLost: (gone: () => void) => void;
  /** The take as a file, if one was recorded. */
  stop: () => Promise<Blob | null>;
}

export async function openMic(): Promise<Mic> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
  });
  const ctx = audio();
  let source: MediaStreamAudioSourceNode;
  let node: AudioWorkletNode;
  try {
    await ctx.audioWorklet.addModule("/pcm-worklet.js");
    source = ctx.createMediaStreamSource(stream);
    node = new AudioWorkletNode(ctx, "pcm", { numberOfOutputs: 0 });
  } catch (e) {
    stream.getTracks().forEach((t) => t.stop());
    throw e;
  }
  const meter = ctx.createAnalyser();
  meter.fftSize = 512;
  source.connect(meter);
  const samples = new Float32Array(meter.fftSize);
  let recorder: MediaRecorder | null = null;
  const parts: Blob[] = [];

  return {
    listen(onChunk) {
      node.port.onmessage = (e) => onChunk(e.data as ArrayBuffer);
      source.connect(node);
      return ctx.currentTime;
    },
    record() {
      if (typeof MediaRecorder === "undefined") return;
      recorder = new MediaRecorder(stream, { audioBitsPerSecond: 48_000 });
      recorder.ondataavailable = (e) => parts.push(e.data);
      recorder.start();
    },
    level() {
      meter.getFloatTimeDomainData(samples);
      return Math.min(1, Math.sqrt(samples.reduce((a, s) => a + s * s, 0) / samples.length) * 5);
    },
    onLost(gone) {
      for (const track of stream.getAudioTracks()) track.onended = gone;
    },
    async stop() {
      node.port.onmessage = null;
      let blob: Blob | null = null;
      if (recorder && recorder.state !== "inactive") {
        const r = recorder;
        await new Promise<void>((resolve) => {
          r.onstop = () => resolve();
          r.stop();
        });
        blob = new Blob(parts, { type: r.mimeType || "audio/webm" });
      }
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      return blob;
    },
  };
}
