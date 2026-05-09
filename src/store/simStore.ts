/**
 * simStore.ts
 * Zustand store for simulation state (separate from circuit graph store).
 *
 * Placement: src/store/simStore.ts
 */

import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import type { CircuitGraph, ComponentId } from '../model/types';
import { getComponentDef } from '../model/types';
import {
  type SimState, type SigVal, type TickSnapshot,
  emptySimState, evaluate, initNetValues, snapshot, addToHistory, extractTraces,
  type SignalTrace,
} from '../simulation/simulation';
import { useStore } from './index';

interface InputOverride {
  netId: string;
  value: 0 | 1;
}

interface SimStore extends SimState {
  traces:         SignalTrace[];
  inputOverrides: Record<string, 0 | 1>;  // netId → forced value

  // Actions
  start:          () => void;
  stop:           () => void;
  reset:          () => void;
  step:           () => void;
  clockTick:      () => void;
  manualClockPulse: () => void;
  setClockHz:     (hz: number) => void;
  setInput:       (netId: string, value: 0 | 1) => void;
  reEvaluate:     (graph: CircuitGraph) => void;
}

function applyOverrides(
  vals: Record<string, SigVal>,
  overrides: Record<string, 0 | 1>,
): Record<string, SigVal> {
  const next = { ...vals };
  for (const nid in overrides) next[nid] = overrides[nid];
  return next;
}

export const useSimStore = create<SimStore>()(
  immer((set, get) => ({
    ...emptySimState(),
    traces:         [],
    inputOverrides: {},

    start: () => {
      const graph = useStore.getState().graph;
      set(s => {
        if (s.running) return;
        // If first run, initialise net values
        if (s.history.length === 0) {
          let vals = initNetValues(graph);
          vals = applyOverrides(vals, s.inputOverrides);
          vals = evaluate(graph, vals, s.clockState);
          s.netValues = vals;
          const snap = snapshot(s.tick, vals);
          s.history = addToHistory(s.history, snap);
          s.traces  = extractTraces(graph, [...s.history]);
        }
        s.running = true;
      });
    },

    stop: () => set(s => { s.running = false; }),

    reset: () => {
      const graph = useStore.getState().graph;
      set(s => {
        s.running    = false;
        s.tick       = 0;
        s.clockState = 0;
        s.netValues  = initNetValues(graph);
        s.history    = [];
        s.traces     = [];
        s.inputOverrides = {};
      });
    },

    step: () => {
      const graph = useStore.getState().graph;
      set(s => {
        s.tick++;
        let vals = applyOverrides({ ...s.netValues }, s.inputOverrides);
        vals = evaluate(graph, vals, s.clockState);
        s.netValues = vals;
        const snap = snapshot(s.tick, vals);
        s.history = addToHistory(s.history, snap);
        s.traces  = extractTraces(graph, [...s.history]);
      });
    },

    clockTick: () => {
      const graph = useStore.getState().graph;
      set(s => {
        s.clockState = s.clockState === 0 ? 1 : 0;
        s.tick++;
        let vals = applyOverrides({ ...s.netValues }, s.inputOverrides);
        vals = evaluate(graph, vals, s.clockState);
        s.netValues = vals;
        const snap = snapshot(s.tick, vals);
        s.history = addToHistory(s.history, snap);
        s.traces  = extractTraces(graph, [...s.history]);
      });
    },

    manualClockPulse: () => {
      const graph = useStore.getState().graph;
      set(s => {
        // HIGH pulse: toggle 0→1→0
        s.clockState = 1;
        s.tick++;
        let vals = applyOverrides({ ...s.netValues }, s.inputOverrides);
        vals = evaluate(graph, vals, 1);
        s.netValues = vals;
        s.history = addToHistory(s.history, snapshot(s.tick, vals));

        s.clockState = 0;
        s.tick++;
        vals = applyOverrides({ ...s.netValues }, s.inputOverrides);
        vals = evaluate(graph, vals, 0);
        s.netValues = vals;
        s.history = addToHistory(s.history, snapshot(s.tick, vals));
        s.traces = extractTraces(graph, [...s.history]);
      });
    },

    setClockHz: (hz) => set(s => { s.clockHz = Math.max(0.1, Math.min(1000, hz)); }),

    setInput: (netId, value) => {
      const graph = useStore.getState().graph;
      set(s => {
        s.inputOverrides[netId] = value;
        // Re-evaluate immediately
        s.tick++;
        let vals = applyOverrides({ ...s.netValues }, s.inputOverrides);
        vals = evaluate(graph, vals, s.clockState);
        s.netValues = vals;
        const snap = snapshot(s.tick, vals);
        s.history = addToHistory(s.history, snap);
        s.traces  = extractTraces(graph, [...s.history]);
      });
    },

    reEvaluate: (graph) => {
      set(s => {
        let vals = applyOverrides({ ...s.netValues }, s.inputOverrides);
        vals = evaluate(graph, vals, s.clockState);
        s.netValues = vals;
        const snap = snapshot(s.tick, vals);
        s.history = addToHistory(s.history, snap);
        s.traces  = extractTraces(graph, [...s.history]);
      });
    },
  })),
);
