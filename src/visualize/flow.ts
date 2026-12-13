// How a change spreads through a circuit, one wire and one gate at a time.
//
// Time is measured in grid units of wire travelled, so playback speed scales
// everything together. Gate behaviour comes from the simulator itself.

import { tick } from '../simulation/simulation.ts';
import {
  bitToSignal,
  getComponentDef,
  signalToBit,
  type CircuitGraph,
  type ComponentId,
  type LogicBitX,
  type PinId,
  type SignalValue,
} from '../model/types.ts';
import type { StateMap } from '../model/state.ts';
import { netShapes, type NetShape } from './geometry.ts';

/** Time a gate takes to react once a signal reaches it. */
export const GATE_DELAY = 1.5;
/** Events handled per advance, so an oscillating loop cannot freeze the page. */
const MAX_EVENTS = 400;

export interface Wave { value: LogicBitX; start: number }

export interface NetState extends NetShape {
  /** What the whole net showed before the waves still on it. */
  base: LogicBitX;
  waves: Wave[];
  /** How far the net reaches from its driver. */
  length: number;
}

/** What a net shows at a distance from its driver. */
export function valueAt(net: NetState, distance: number, now: number): LogicBitX {
  let value = net.base;
  for (const wave of net.waves) if (now - wave.start >= distance) value = wave.value;
  return value;
}

type Event =
  | { time: number; kind: 'arrive'; pin: PinId; value: LogicBitX }
  | { time: number; kind: 'emit'; pin: PinId; value: LogicBitX };

export class Flow {
  now = 0;
  readonly nets = new Map<string, NetState>();
  /** The value each pin currently sees (inputs) or drives (outputs). */
  readonly pins = new Map<PinId, LogicBitX>();
  readonly graph: CircuitGraph;
  private events: Event[] = [];
  private state: StateMap = {};

  /**
   * `sources` gives the level of each switch and clock. `known` seeds net values
   * already in the simulator, so a latch starts in the state the canvas shows.
   */
  constructor(
    graph: CircuitGraph,
    sources: ReadonlyMap<ComponentId, 0 | 1>,
    known: ReadonlyMap<string, LogicBitX> = new Map(),
  ) {
    this.graph = graph;
    for (const shape of netShapes(graph)) {
      const length = Math.max(0, ...shape.edges.map((e) => e.db));
      this.nets.set(shape.net, { ...shape, base: 'X', waves: [], length });
    }
    this.settle(sources, known);
  }

  private netOf(pin: PinId): NetState | undefined {
    const net = this.graph.pins[pin]?.netId;
    return net ? this.nets.get(net) : undefined;
  }

  /** What a part drives, given what has reached its inputs so far. */
  private outputsOf(id: ComponentId): { pin: PinId; value: LogicBitX }[] {
    const component = this.graph.components[id];
    const def = component && getComponentDef(component.kind);
    if (!def || def.inputs.length === 0 || component.kind === 'JUNCTION') return [];

    // The part on its own, each pin on a private net.
    const pins = Object.fromEntries(component.pinIds.map((p) => [p, { ...this.graph.pins[p], netId: p }]));
    const alone = { ...this.graph, components: { [id]: component }, pins } as unknown as CircuitGraph;
    const values: Record<string, SignalValue> = {};
    for (const p of component.pinIds.slice(0, def.inputs.length)) values[p] = bitToSignal(this.pins.get(p) ?? 'X');
    const result = tick(alone, values, this.state, 0);
    this.state = result.componentState;

    return component.pinIds.slice(def.inputs.length).map((pin) => ({
      pin,
      value: result.netValues[pin] ? signalToBit(result.netValues[pin]) : 'X',
    }));
  }

  private settle(sources: ReadonlyMap<ComponentId, 0 | 1>, known: ReadonlyMap<string, LogicBitX>): void {
    const parts = Object.values(this.graph.components);
    const drive = (pin: PinId, value: LogicBitX) => {
      this.pins.set(pin, value);
      const net = this.netOf(pin);
      if (!net || net.driver !== pin) return;
      net.base = value;
      for (const sink of net.sinks) this.pins.set(sink.pin, value);
    };

    for (const c of parts) {
      const def = getComponentDef(c.kind);
      if (!def) continue;
      for (const pin of c.pinIds.slice(def.inputs.length)) {
        const net = this.graph.pins[pin]?.netId;
        const seed = def.inputs.length === 0 ? sources.get(c.id) ?? 0 : (net && known.get(net)) || 'X';
        drive(pin, seed);
      }
    }
    // A clock that is already high must not look like a fresh edge.
    for (const c of parts) {
      const def = getComponentDef(c.kind);
      if (!def?.sequential) continue;
      const clock = this.pins.get(c.pinIds[def.clockIndex ?? 0]) === 1 ? 1 : 0;
      const q = c.pinIds.slice(def.inputs.length).map((p) => this.pins.get(p));
      this.state[c.id] = { prevClk: clock, ...(q.every((v) => v === 0 || v === 1) ? { q: q as number[] } : {}) };
    }
    for (let pass = 0; pass < 32; pass++) {
      let changed = false;
      for (const c of parts) {
        for (const out of this.outputsOf(c.id)) {
          if (this.pins.get(out.pin) === out.value) continue;
          drive(out.pin, out.value);
          changed = true;
        }
      }
      if (!changed) break;
    }
  }

  private push(event: Event): void {
    // Keeps order of creation between events due at the same moment.
    const at = this.events.findIndex((e) => e.time > event.time);
    this.events.splice(at === -1 ? this.events.length : at, 0, event);
  }

  /** Sends `value` out of a pin, starting now. */
  private emit(pin: PinId, value: LogicBitX, time: number): void {
    this.pins.set(pin, value);
    const net = this.netOf(pin);
    if (!net || net.driver !== pin) return;
    net.waves.push({ value, start: time });
    for (const sink of net.sinks) this.push({ time: time + sink.distance, kind: 'arrive', pin: sink.pin, value });
  }

  /** A switch was flipped or a clock changed level. */
  setSource(id: ComponentId, value: 0 | 1): void {
    for (const pin of this.graph.components[id]?.pinIds ?? []) {
      if (this.pins.get(pin) !== value) this.emit(pin, value, this.now);
    }
  }

  advance(to: number): void {
    for (let handled = 0; this.events.length > 0 && this.events[0].time <= to && handled < MAX_EVENTS; handled++) {
      const event = this.events.shift()!;
      this.now = event.time;
      if (event.kind === 'emit') {
        this.emit(event.pin, event.value, event.time);
        continue;
      }
      if (this.pins.get(event.pin) === event.value) continue;
      this.pins.set(event.pin, event.value);
      const id = this.graph.pins[event.pin]?.componentId;
      for (const out of this.outputsOf(id)) {
        // Compare with what is already on its way out, not just what left.
        const queued = this.events.filter((e) => e.kind === 'emit' && e.pin === out.pin).pop();
        if ((queued?.value ?? this.pins.get(out.pin)) !== out.value) {
          this.push({ time: event.time + GATE_DELAY, kind: 'emit', pin: out.pin, value: out.value });
        }
      }
    }
    this.now = Math.max(this.now, to);
    for (const net of this.nets.values()) {
      while (net.waves.length > 0 && this.now - net.waves[0].start >= net.length) net.base = net.waves.shift()!.value;
    }
  }

  /** Jumps to the next thing that happens. */
  step(): void {
    const next = this.events[0];
    if (next) this.advance(next.time);
  }

  /** True while anything is still travelling or waiting. */
  get busy(): boolean {
    return this.events.length > 0 || [...this.nets.values()].some((n) => n.waves.length > 0);
  }
}
