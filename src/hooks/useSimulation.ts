/**
 * useSimulation.ts
 * React hook that drives the simulation engine.
 *
 * Placement: src/hooks/useSimulation.ts
 */

import { useEffect, useRef, useCallback } from 'react';
import { useSimStore } from '../store/simStore';
import { useStore } from '../store';
import {
  evaluate, initNetValues, snapshot, addToHistory,
} from '../simulation/simulation';

export function useSimulation() {
  const clockIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopClock = useCallback(() => {
    if (clockIntervalRef.current !== null) {
      clearInterval(clockIntervalRef.current);
      clockIntervalRef.current = null;
    }
  }, []);

  // Restart clock whenever running state or Hz changes
  useEffect(() => {
    return useSimStore.subscribe((state, prev) => {
      if (
        state.running  !== prev.running ||
        state.clockHz  !== prev.clockHz
      ) {
        stopClock();
        if (state.running) {
          // Each interval = one HALF-period (toggle clock)
          const halfPeriodMs = Math.max(16, 500 / state.clockHz);
          clockIntervalRef.current = setInterval(() => {
            useSimStore.getState().clockTick();
          }, halfPeriodMs);
        }
      }
    });
  }, [stopClock]);

  // When graph changes while running, re-evaluate
  useEffect(() => {
    return useStore.subscribe((state, prev) => {
      if (state.graph !== prev.graph) {
        const sim = useSimStore.getState();
        if (sim.running) {
          useSimStore.getState().reEvaluate(state.graph);
        }
      }
    });
  }, []);

  useEffect(() => {
    return () => stopClock();
  }, [stopClock]);
}
