import type {
  AudioBufferLike,
  AudioBufferSourceNodeLike,
  AudioContextFactory,
  AudioContextLike,
  AudioNodeLike,
  AudioParamLike,
  BiquadFilterNodeLike,
  ConvolverNodeLike,
  DynamicsCompressorNodeLike,
  GainNodeLike,
  OscillatorNodeLike,
} from "@/lib/audio/types";

// A recording stand-in for the Web Audio API. It produces no sound; it logs
// what the code under test asked for so tests can assert on it.

export type FakeNodeKind =
  | "gain"
  | "oscillator"
  | "biquad"
  | "bufferSource"
  | "compressor"
  | "convolver";

export type FakeParamMethod =
  | "setValueAtTime"
  | "linearRampToValueAtTime"
  | "exponentialRampToValueAtTime"
  | "setTargetAtTime"
  | "cancelScheduledValues";

export type FakeAudioEvent =
  | { type: "factory" }
  | { type: "create"; node: string; kind: FakeNodeKind }
  | { type: "buffer"; channels: number; length: number; sampleRate: number }
  | { type: "connect"; from: string; to: string }
  | { type: "disconnect"; node: string }
  | { type: "start"; node: string; when: number }
  | { type: "stop"; node: string; when: number }
  | {
      type: "param";
      node: string;
      param: string;
      method: FakeParamMethod;
      value: number;
      time: number;
    }
  | { type: "resume" }
  | { type: "suspend" }
  | { type: "close" };

/**
 * How `resume()` behaves: reach `running`, resolve but stay `suspended`,
 * reject, or never settle (a browser that withholds playback).
 */
export type FakeResumeBehavior =
  "running" | "stay-suspended" | "reject" | "never-settle";

export interface FakeAudioOptions {
  /** The factory throws instead of returning a context. */
  throwOnCreate?: boolean;
  resume?: FakeResumeBehavior;
  sampleRate?: number;
}

export interface FakeAudio {
  createContext: AudioContextFactory;
  readonly events: FakeAudioEvent[];
  readonly contexts: FakeAudioContext[];
  factoryCalls(): number;
  /** Every node created, in creation order. */
  nodes(): FakeNode[];
  /** Ids of scheduled sources that were started and not stopped. */
  playing(): string[];
  /** Ids of the nodes `from` connects to. */
  connectionsFrom(from: string): string[];
}

type Log = (event: FakeAudioEvent) => void;

export class FakeParam implements AudioParamLike {
  value: number;
  /** `<node id>.<param name>`, the `to` of a modulation connect event. */
  readonly id: string;

  constructor(
    private readonly log: Log,
    private readonly node: string,
    private readonly name: string,
    initial: number,
  ) {
    this.value = initial;
    this.id = `${node}.${name}`;
  }

  private record(method: FakeParamMethod, value: number, time: number) {
    this.log({
      type: "param",
      node: this.node,
      param: this.name,
      method,
      value,
      time,
    });
    return this;
  }

  setValueAtTime(value: number, startTime: number) {
    this.value = value;
    return this.record("setValueAtTime", value, startTime);
  }

  linearRampToValueAtTime(value: number, endTime: number) {
    this.value = value;
    return this.record("linearRampToValueAtTime", value, endTime);
  }

  exponentialRampToValueAtTime(value: number, endTime: number) {
    this.value = value;
    return this.record("exponentialRampToValueAtTime", value, endTime);
  }

  setTargetAtTime(target: number, startTime: number) {
    this.value = target;
    return this.record("setTargetAtTime", target, startTime);
  }

  cancelScheduledValues(cancelTime: number) {
    return this.record("cancelScheduledValues", this.value, cancelTime);
  }
}

export class FakeNode implements AudioNodeLike {
  constructor(
    protected readonly log: Log,
    readonly id: string,
    readonly kind: FakeNodeKind | "destination",
  ) {}

  protected param(name: string, initial: number): FakeParam {
    return new FakeParam(this.log, this.id, name, initial);
  }

  connect(destination: AudioNodeLike | AudioParamLike) {
    const to =
      destination instanceof FakeNode || destination instanceof FakeParam
        ? destination.id
        : "unknown";
    this.log({ type: "connect", from: this.id, to });
    return destination;
  }

  disconnect() {
    this.log({ type: "disconnect", node: this.id });
  }
}

class FakeScheduledSource extends FakeNode {
  start(when = 0) {
    this.log({ type: "start", node: this.id, when });
  }

  stop(when = 0) {
    this.log({ type: "stop", node: this.id, when });
  }
}

class FakeGain extends FakeNode implements GainNodeLike {
  readonly gain = this.param("gain", 1);
}

class FakeOscillator extends FakeScheduledSource implements OscillatorNodeLike {
  type: OscillatorType = "sine";
  readonly frequency = this.param("frequency", 440);
  readonly detune = this.param("detune", 0);
}

class FakeBiquad extends FakeNode implements BiquadFilterNodeLike {
  type: BiquadFilterType = "lowpass";
  readonly frequency = this.param("frequency", 350);
  readonly Q = this.param("Q", 1);
  readonly gain = this.param("gain", 0);
}

class FakeBufferSource
  extends FakeScheduledSource
  implements AudioBufferSourceNodeLike
{
  buffer: AudioBufferLike | null = null;
  loop = false;
  readonly playbackRate = this.param("playbackRate", 1);
}

class FakeCompressor extends FakeNode implements DynamicsCompressorNodeLike {
  readonly threshold = this.param("threshold", -24);
  readonly knee = this.param("knee", 30);
  readonly ratio = this.param("ratio", 12);
  readonly attack = this.param("attack", 0.003);
  readonly release = this.param("release", 0.25);
}

export class FakeConvolver extends FakeNode implements ConvolverNodeLike {
  buffer: AudioBufferLike | null = null;
  normalize = true;
}

class FakeBuffer implements AudioBufferLike {
  private readonly channels: Float32Array[];

  constructor(
    readonly numberOfChannels: number,
    readonly length: number,
    readonly sampleRate: number,
  ) {
    this.channels = Array.from(
      { length: numberOfChannels },
      () => new Float32Array(length),
    );
  }

  getChannelData(channel: number): Float32Array {
    const data = this.channels[channel];
    if (!data) throw new RangeError(`No channel ${channel}`);
    return data;
  }
}

export class FakeAudioContext implements AudioContextLike {
  state: AudioContextState = "suspended";
  currentTime = 0;
  readonly sampleRate: number;
  readonly destination: FakeNode;
  readonly created: FakeNode[] = [];
  private counter = 0;

  constructor(
    private readonly log: Log,
    private readonly resumeBehavior: FakeResumeBehavior,
    sampleRate: number,
  ) {
    this.sampleRate = sampleRate;
    this.destination = new FakeNode(log, "destination", "destination");
  }

  private make<T extends FakeNode>(
    kind: FakeNodeKind,
    build: (log: Log, id: string) => T,
  ): T {
    this.counter += 1;
    const id = `${kind}#${this.counter}`;
    const node = build(this.log, id);
    this.created.push(node);
    this.log({ type: "create", node: id, kind });
    return node;
  }

  createGain() {
    return this.make("gain", (l, id) => new FakeGain(l, id, "gain"));
  }

  createOscillator() {
    return this.make(
      "oscillator",
      (l, id) => new FakeOscillator(l, id, "oscillator"),
    );
  }

  createBiquadFilter() {
    return this.make("biquad", (l, id) => new FakeBiquad(l, id, "biquad"));
  }

  createBufferSource() {
    return this.make(
      "bufferSource",
      (l, id) => new FakeBufferSource(l, id, "bufferSource"),
    );
  }

  createDynamicsCompressor() {
    return this.make(
      "compressor",
      (l, id) => new FakeCompressor(l, id, "compressor"),
    );
  }

  createConvolver() {
    return this.make(
      "convolver",
      (l, id) => new FakeConvolver(l, id, "convolver"),
    );
  }

  createBuffer(numberOfChannels: number, length: number, sampleRate: number) {
    this.log({
      type: "buffer",
      channels: numberOfChannels,
      length,
      sampleRate,
    });
    return new FakeBuffer(numberOfChannels, length, sampleRate);
  }

  resume(): Promise<void> {
    this.log({ type: "resume" });
    switch (this.resumeBehavior) {
      case "running":
        this.state = "running";
        return Promise.resolve();
      case "stay-suspended":
        return Promise.resolve();
      case "reject":
        return Promise.reject(
          new DOMException("Playback was not allowed.", "NotAllowedError"),
        );
      case "never-settle":
        return new Promise<void>(() => {});
    }
  }

  suspend(): Promise<void> {
    this.log({ type: "suspend" });
    if (this.state !== "closed") this.state = "suspended";
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.log({ type: "close" });
    this.state = "closed";
    return Promise.resolve();
  }
}

export function createFakeAudio(options: FakeAudioOptions = {}): FakeAudio {
  const events: FakeAudioEvent[] = [];
  const contexts: FakeAudioContext[] = [];
  const log: Log = (event) => {
    events.push(event);
  };

  return {
    events,
    contexts,
    createContext() {
      log({ type: "factory" });
      if (options.throwOnCreate) {
        throw new Error("Web Audio is unavailable.");
      }
      const context = new FakeAudioContext(
        log,
        options.resume ?? "running",
        options.sampleRate ?? 48000,
      );
      contexts.push(context);
      return context;
    },
    factoryCalls: () => events.filter((e) => e.type === "factory").length,
    nodes: () => contexts.flatMap((context) => context.created),
    playing() {
      const live = new Set<string>();
      for (const event of events) {
        if (event.type === "start") live.add(event.node);
        if (event.type === "stop") live.delete(event.node);
      }
      return [...live];
    },
    connectionsFrom: (from) =>
      events.flatMap((e) =>
        e.type === "connect" && e.from === from ? [e.to] : [],
      ),
  };
}
