/**
 * store/simStore-wasm.ts
 *
 * WASM-backed Zustand simulation store.
 */

import { create }      from 'zustand';
import { immer }       from 'zustand/middleware/immer';
import { useStore }    from './index';
import { WasmBridge, graphToFlat } from '../bridge/wasm';
import type { SimSignals, SignalTrace, SigVal } from '../bridge/wasm';
import type { NetId, ComponentId, CircuitGraph } from '../model/types';
import { getComponentDef } from '../model/types';

export interface SimState {
  running:        boolean;
  tick:           number;
  clockHz:        number;
  clockState:     0 | 1;
  netValues:      Record<string, SigVal>;
  traces:         SignalTrace[];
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
  reinit():                         void;
  reEvaluate(graph: CircuitGraph):  void;
}

type SimStore = SimState & SimActions;

const bridge = new WasmBridge(
  new URL('../worker/worker.ts', import.meta.url),
);

// ── Single source of truth for net ordering ───────────────────────────────────
// _lastNetIds is set ONCE per reinit() and used by ALL functions that need
// to convert between NetId strings and flat array indices.
// Never call Object.keys(graph.nets) for index lookups anywhere else.
let _lastNetIds: string[]            = [];
let _lastNetColors: Record<number, string> = {};
let _lastNetKinds: Record<number, 'clock' | 'input' | 'output' | 'other'> = {};
let _lastStructureGraph: CircuitGraph | null = null;

function buildNetLabels(graph: CircuitGraph): [number, string][] {
  // Always use _lastNetIds — the ordering the WASM engine was initialised with.
  const netIds  = _lastNetIds;
  const labels: [number, string][] = [];
  const friendly = new Map<number, string>();
  const netColors: Record<number, string> = {};
  const netKinds: Record<number, 'clock' | 'input' | 'output' | 'other'> = {};

  const compIds = graph.componentOrder as ComponentId[];
  for (const cid of compIds) {
    const comp = graph.components[cid];
    if (!['INPUT', 'OUTPUT', 'CLOCK'].includes(comp.kind)) continue;
    const def = getComponentDef(comp.kind);
    if (!def) continue;

    comp.pinIds.forEach((pid, j) => {
      const pin = graph.pins[pid];
      if (!pin?.netId) return;
      const netIdx = netIds.indexOf(pin.netId as string);
      if (netIdx < 0) return;

      const pinDef = j < def.inputs.length
        ? def.inputs[j]
        : def.outputs[j - def.inputs.length];

      const label = comp.label
        ? comp.label
        : `${comp.kind}[${cid.slice(-4)}].${pinDef?.name ?? j}`;

      friendly.set(netIdx, label);
      netKinds[netIdx] = comp.kind === 'CLOCK' ? 'clock' : comp.kind === 'OUTPUT' ? 'output' : 'input';
      if (comp.color) netColors[netIdx] = comp.color;
    });
  }

  netIds.forEach((nid, i) => {
    labels.push([i, friendly.get(i) ?? nid]);
    if (!netKinds[i]) netKinds[i] = 'other';
  });

  _lastNetColors = netColors;
  _lastNetKinds  = netKinds;
  return labels;
}

// Always use _lastNetIds for the index→NetId mapping, not Object.keys().
function netValuesToRecord(
  netValues: readonly SigVal[],
): Record<string, SigVal> {
  const out: Record<string, SigVal> = {};
  _lastNetIds.forEach((nid, i) => {
    out[nid] = (netValues[i] ?? 2) as SigVal;
  });
  return out;
}

function _structureChanged(graph: CircuitGraph): boolean {
  const prev = _lastStructureGraph;
  if (!prev) return true;
  if (prev === graph) return false;

  const prevComps = prev.componentOrder;
  const nextComps = graph.componentOrder;
  if (prevComps.length !== nextComps.length) return true;
  for (let i = 0; i < prevComps.length; i++) {
    if (prevComps[i] !== nextComps[i]) return true;
    const pc = prev.components[prevComps[i]];
    const nc = graph.components[nextComps[i]];
    if (pc.kind !== nc.kind) return true;
    if (pc.pinIds.join(',') !== nc.pinIds.join(',')) return true;
    // NOTE: position intentionally excluded — moving a component is cosmetic,
    // not a structural change, so it must NOT trigger a WASM reinit.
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

  return false;
}

export const useSimStore = create<SimStore>()(
  immer((set, get) => {

    bridge.on('READY', () => {
      const graph = useStore.getState().graph;
      // Capture net ordering before the very first init.
      _lastNetIds = Object.keys(graph.nets);
      bridge.init(graphToFlat(graph));
    });

    bridge.on('SIGNALS', (msg) => {
      if (msg.type !== 'SIGNALS') return;
      // Use the shared _lastNetIds — never re-derive from Object.keys here.
      const record = netValuesToRecord(msg.signals.net_values);
      set(s => {
        s.tick       = msg.signals.tick;
        s.clockState = (msg.signals.clock_state === 1 ? 1 : 0) as 0 | 1;
        s.netValues  = record;
      });
    });

    bridge.on('TRACES', (msg) => {
      if (msg.type !== 'TRACES') return;
      const coloredTraces = msg.traces.map(tr => ({
        ...tr,
        netId: _lastNetIds[tr.net_idx] ?? undefined,
        kind:  _lastNetKinds[tr.net_idx] ?? 'other',
        color: _lastNetColors[tr.net_idx] ?? undefined,
      }));
      set(s => { s.traces = coloredTraces as any; });
    });

    bridge.on('ERROR', (msg) => {
      if (msg.type === 'ERROR') console.error('[WASM Sim]', msg.message);
    });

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

    return {
      running:        false,
      tick:           0,
      clockHz:        1,
      clockState:     0,
      netValues:      {},
      traces:         [],
      inputOverrides: {},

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
        // Use _lastNetIds — the same ordering WASM was initialised with.
        const netIdx = _lastNetIds.indexOf(netId as string);
        if (netIdx >= 0) {
          bridge.setInput(netIdx, value);
          requestTraces();
        }
      },

      reinit() {
        const graph = useStore.getState().graph;
        if (_structureChanged(graph)) {
          _lastStructureGraph = graph;
          // Capture the canonical net ordering BEFORE calling graphToFlat,
          // so every other function (buildNetLabels, setInput, netValuesToRecord)
          // uses the exact same index mapping as the flat circuit sent to WASM.
          _lastNetIds = Object.keys(graph.nets);
          bridge.init(graphToFlat(graph));

          // Re-apply manual input overrides so the new WASM instance reflects
          // whatever the user had set before the reinit.
          const overrides = get().inputOverrides;
          for (const [netId, value] of Object.entries(overrides)) {
            const netIdx = _lastNetIds.indexOf(netId);
            if (netIdx >= 0) bridge.setInput(netIdx, value as 0 | 1);
          }
        }
        requestTraces();
      },

      reEvaluate(_graph: CircuitGraph) {
        get().reinit();
      },
    };
  }),
);
