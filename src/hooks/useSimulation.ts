/**
 * useSimulation.ts
 * React hook that drives the WASM simulation engine.
 *
 * Changes from original:
 *   - Removed imports of JS evaluate/initNetValues (WASM handles that now).
 *   - Graph changes call simStore.reinit() so the WASM engine gets the new
 *     circuit, instead of calling the old JS reEvaluate().
 *   - Clock interval is now managed inside simStore-wasm.ts, so this hook
 *     only needs to react to running/clockHz changes for cleanup on unmount.
 *
 * Placement: src/hooks/useSimulation.ts
 */

import { useEffect } from 'react';
import { useSimStore } from '../store/simStore';   // ← this now resolves to simStore-wasm.ts
import { useStore }    from '../store';

export function useSimulation() {

  // When the circuit structure changes, push the new circuit to the WASM engine.
  // This replaces the old reEvaluate() call.
  useEffect(() => {
    return useStore.subscribe((state, prev) => {
      if (state.graph !== prev.graph) {
        // reinit() serialises the graph to FlatCircuit and sends INIT to the worker.
        useSimStore.getState().reinit();
      }
    });
  }, []);
}
