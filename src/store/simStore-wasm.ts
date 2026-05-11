/**
 * store/simStore-wasm.ts
 *
 * WASM-backed Zustand simulation store.
 * Drop-in replacement for the original simStore.ts.
 *
 * Public state shape is a superset of the original SimState so that
 * SimToolbar, TimingDiagram, and useSimulation work with zero changes
 * (other than the import shim in simStore.ts).
 *
 * Key differences from the old JS store:
 *   - No `history` array (timing data lives in the WASM ring buffer).
 *     `traces` is populated after every clock tick via GET_TRACES.
 *   - `netValues`  is Record<NetId, SigVal> exactly as before.
 *   - `clockState` is 0|1 exactly as before.
 *   - Clock interval is managed here, not in useSimulation.ts.
 *
 * Placement: src/store/simStore-wasm.ts
 */

import { create }      from 'zustand';
import { immer }       from 'zustand/middleware/immer';
import { useStore }    from './index';
import { WasmBridge, graphToFlat } from '../bridge/wasm';
import type { SimSignals, SignalTrace, SigVal } from '../bridge/wasm';
import type { NetId, ComponentId, CircuitGraph } from '../model/types';
import { getComponentDef } from '../model/types';

// ── Store shape ───────────────────────────────────────────────────────────────

export interface SimState {
  running:        boolean;
  tick:           number;
  clockHz:        number;
  clockState:     0 | 1;
  /** NetId → current value — used by the canvas renderer */
  netValues:      Record<string, SigVal>;
  /** Timing traces consumed by TimingDiagram */
  traces:         SignalTrace[];
  /** Manual overrides set via the Inputs menu */
  inputOverrides: Record<string, 0 | 1>;
}

export interface SimActions {
  start():                          void;
  stop():                           void;
  reset():                          void;
  step():                           void;
  clockTick():                      void;
  manualClockPulse():               void;
  setClockHz(hz: number):           void;
  setInput(netId: NetId, v: 0|1):  void;
  /** Called when graph structure changes — pushes new circuit to WASM. */
  reinit():                         void;
  /** Legacy compat — just calls reinit(). */
  reEvaluate(graph: CircuitGraph):  void;
}

type SimStore = SimState & SimActions;

// ── Worker singleton ──────────────────────────────────────────────────────────

const bridge = new WasmBridge(
  new URL('../worker/worker.ts', import.meta.url),
);

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Map from net index → component color, populated during buildNetLabels. */
let _lastNetColors: Record<number, string> = {};

/** Build the [netIdx, label] pairs the timing diagram needs. */
function buildNetLabels(graph: CircuitGraph): [number, string][] {
  const netIds = Object.keys(graph.nets) as NetId[];
  const labels: [number, string][] = [];
  const netColors: Record<number, string> = {};

  // Only label nets attached to INPUT / OUTPUT / CLOCK pins (for a clean diagram).
  const compIds = graph.componentOrder as ComponentId[];
  for (const cid of compIds) {
    const comp = graph.components[cid];
    if (!['INPUT', 'OUTPUT', 'CLOCK'].includes(comp.kind)) continue;

    const def  = getComponentDef(comp.kind);
    if (!def) continue;

    comp.pinIds.forEach((pid, j) => {
      const pin = graph.pins[pid];
      if (!pin?.netId) return;
      const netIdx = netIds.indexOf(pin.netId as NetId);
      if (netIdx < 0) return;

      const pinDef = j < def.inputs.length
        ? def.inputs[j]
        : def.outputs[j - def.inputs.length];

      const label = comp.label
        ? comp.label
        : `${comp.kind}[${cid.slice(-4)}].${pinDef?.name ?? j}`;

      labels.push([netIdx, label]);

      // Carry the component's assigned color (if any) for this net.
      if (comp.color) netColors[netIdx] = comp.color;
    });
  }

  _lastNetColors = netColors;
  return labels;
}

/** Convert flat net_values array back to NetId-keyed Record. */
function netValuesToRecord(
  netValues: readonly SigVal[],
  graph: CircuitGraph,
): Record<string, SigVal> {
  const netIds = Object.keys(graph.nets) as NetId[];
  const out: Record<string, SigVal> = {};
  netIds.forEach((nid, i) => {
    out[nid] = (netValues[i] ?? 2) as SigVal;
  });
  return out;
}

// ── Store ─────────────────────────────────────────────────────────────────────

let _lastStructureGraph: CircuitGraph | null = null;

function _structureChanged(graph: CircuitGraph): boolean {
  const prev = _lastStructureGraph;
  if (!prev) return true;

  // Fast reference check — same object means nothing changed at all
  if (prev === graph) return false;

  // Compare only structural fields: component kinds/pins, net connectivity
  // Ignore component.color and wire.color
  const prevComps = prev.componentOrder;
  const nextComps = graph.componentOrder;
  if (prevComps.length !== nextComps.length) return true;
  for (let i = 0; i < prevComps.length; i++) {
    if (prevComps[i] !== nextComps[i]) return true;
    const pc = prev.components[prevComps[i]];
    const nc = graph.components[nextComps[i]];
    if (pc.kind !== nc.kind) return true;
    if (pc.pinIds.join(',') !== nc.pinIds.join(',')) return true;
    if (pc.position.x !== nc.position.x || pc.position.y !== nc.position.y) return true;
  }
  if (Object.keys(prev.nets).join(',') !== Object.keys(graph.nets).join(',')) return true;
  for (const nid in graph.nets) {
    const pn = prev.nets[nid as NetId];
    const nn = graph.nets[nid as NetId];
    if (!pn) return true;
    if (pn.pinIds.join(',') !== nn.pinIds.join(',')) return true;
  }
  if (Object.keys(prev.pins).join(',') !== Object.keys(graph.pins).join(',')) return true;
  for (const pid in graph.pins) {
    if (prev.pins[pid as any]?.netId !== graph.pins[pid as any]?.netId) return true;
  }

  return false; // only cosmetic properties differ
}

export const useSimStore = create<SimStore>()(
  immer((set, get) => {

    // ── Wire up bridge handlers ─────────────────────────────────────────────

    bridge.on('READY', () => {
      const graph = useStore.getState().graph;
      bridge.init(graphToFlat(graph));
    });

    bridge.on('SIGNALS', (msg) => {
      if (msg.type !== 'SIGNALS') return;
      const graph  = useStore.getState().graph;
      const record = netValuesToRecord(msg.signals.net_values, graph);
      set(s => {
        s.tick        = msg.signals.tick;
        s.clockState  = (msg.signals.clock_state === 1 ? 1 : 0) as 0 | 1;
        s.netValues   = record;
      });
    });

    bridge.on('TRACES', (msg) => {
      if (msg.type !== 'TRACES') return;
      // Attach the color that was captured during buildNetLabels for each net.
      const coloredTraces = msg.traces.map(tr => ({
        ...tr,
        color: _lastNetColors[tr.net_idx] ?? undefined,
      }));
      set(s => { s.traces = coloredTraces as any; });
    });

    bridge.on('ERROR', (msg) => {
      if (msg.type === 'ERROR') console.error('[WASM Sim]', msg.message);
    });

    // ── Clock interval handle ───────────────────────────────────────────────

    let clockInterval: ReturnType<typeof setInterval> | null = null;

    function stopClock() {
      if (clockInterval !== null) { clearInterval(clockInterval); clockInterval = null; }
    }

    function startClock(hz: number) {
      stopClock();
      const halfPeriodMs = Math.max(16, 500 / hz);
      clockInterval = setInterval(() => {
        bridge.clockTick();
        requestTraces();
      }, halfPeriodMs);
    }

    function requestTraces() {
      const graph  = useStore.getState().graph;
      const labels = buildNetLabels(graph);
      setTimeout(() => bridge.getTraces(labels), 0);
    }

    // ── Initial state ─────────────────────────────────────────────────────────

    return {
      running:        false,
      tick:           0,
      clockHz:        1,
      clockState:     0,
      netValues:      {},
      traces:         [],
      inputOverrides: {},

      // ── Actions ─────────────────────────────────────────────────────────────

      start() {
        set(s => { s.running = true; });
        startClock(get().clockHz);
      },

      stop() {
        stopClock();
        set(s => { s.running = false; });
      },

      reset() {
        stopClock();
        bridge.reset();
        set(s => {
          s.running        = false;
          s.tick           = 0;
          s.clockState     = 0;
          s.traces         = [];
          s.inputOverrides = {};
        });
      },

      step() {
        bridge.step(1);
        requestTraces();
      },

      clockTick() {
        bridge.clockTick();
        requestTraces();
      },

      manualClockPulse() {
        // One full cycle: HIGH then LOW.
        bridge.clockTick();
        bridge.clockTick();
        requestTraces();
      },

      setClockHz(hz: number) {
        const clamped = Math.max(0.1, Math.min(1000, hz));
        set(s => { s.clockHz = clamped; });
        if (get().running) startClock(clamped);
      },

      setInput(netId: NetId, value: 0 | 1) {
        set(s => { s.inputOverrides[netId] = value; });
        const graph  = useStore.getState().graph;
        const netIds = Object.keys(graph.nets) as NetId[];
        const netIdx = netIds.indexOf(netId);
        if (netIdx >= 0) {
          bridge.setInput(netIdx, value);
          requestTraces();
        }
      },

      reinit() {
  const graph = useStore.getState().graph;
  // Only do a full WASM re-init (which wipes timing history) if the
  // circuit STRUCTURE changed. Cosmetic-only changes (wire/output colours)
  // just need fresh traces — the WASM state is still valid.
  if (_structureChanged(graph)) {
    _lastStructureGraph = graph;
    bridge.init(graphToFlat(graph));
  }
  requestTraces();
},
      reEvaluate(_graph: CircuitGraph) {
        // Legacy compat: the new engine handles re-eval automatically.
        get().reinit();
      },
    };
  }),
);
