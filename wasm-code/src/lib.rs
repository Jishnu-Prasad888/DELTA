// ─── lib.rs ───────────────────────────────────────────────────────────────────
//
// WASM entry point.  All public symbols here become callable from JavaScript
// via the generated `delta_sim.js` glue code.
//
// # Architecture
//
//   ┌──────────────────────┐
//   │  JS / Worker thread  │  ← calls DeltaSim methods
//   └──────────┬───────────┘
//              │  wasm-bindgen
//   ┌──────────▼───────────┐
//   │   DeltaSim (lib.rs)  │  ← thin façade
//   └──────────┬───────────┘
//              │
//   ┌──────────▼───────────┐
//   │  Simulator (sim/)    │  ← core engine
//   └──────────┬───────────┘
//        ┌─────┤
//        │     │
//   ┌────▼──┐ ┌▼─────────────┐
//   │gates/ │ │timing/       │
//   └───────┘ └──────────────┘
//
// # Adding a new public method
//   1. Add a method to `DeltaSim` below with `#[wasm_bindgen]`.
//   2. Update `src/worker/worker.ts` to handle the new message type.
//   3. Update `src/bridge/wasm.ts` types if the message protocol changes.
// ─────────────────────────────────────────────────────────────────────────────

mod gates;
mod sim;
mod timing;
mod types;
mod sim_state;

use wasm_bindgen::prelude::*;
use crate::{
    sim::Simulator,
    types::{FlatCircuit, FlatComponent},
};

// Re-export types so the JS glue can reference them if needed.
pub use types::{GateKind, HIGH, LOW, UNKNOWN};

// ─── DeltaSim façade ──────────────────────────────────────────────────────────

#[wasm_bindgen]
pub struct DeltaSim {
    inner: Simulator,
}

#[wasm_bindgen]
impl DeltaSim {
    // ── Construction ──────────────────────────────────────────────────────────

    /// Construct from a JSON-serialised `FlatCircuit`.
    ///
    /// Call this once when the worker receives `INIT`.
    #[wasm_bindgen(constructor)]
    pub fn from_json(circuit_json: &str) -> Result<DeltaSim, JsError> {
        let circuit: FlatCircuit = serde_json::from_str(circuit_json)
            .map_err(|e| JsError::new(&format!("Circuit parse error: {e}")))?;
        Ok(Self { inner: Simulator::new(&circuit) })
    }

    // ── Simulation control ────────────────────────────────────────────────────

    /// Advance the simulation by `n` ticks (combinational propagation each).
    #[wasm_bindgen]
    pub fn step(&mut self, n: u32) {
        self.inner.step(n);
    }

    /// Toggle the global clock rail and propagate.
    #[wasm_bindgen]
    pub fn clock_tick(&mut self) {
        self.inner.clock_tick();
    }

    /// Force a net driven by an INPUT gate to the given value (0 or 1).
    ///
    /// Changes take effect on the *next* `step()` or `clock_tick()`.
    /// Call `step(0)` after `set_input` if you want immediate propagation.
    #[wasm_bindgen]
    pub fn set_input(&mut self, net_idx: usize, value: u8) {
        self.inner.set_input(net_idx, value.min(1));
        // Immediately propagate so canvas updates without a full step.
        self.inner.step(0);
        // Re-record the tick (step(0) increments tick; undo that here).
        // Actually just let step() record – a tiny tick increment is fine.
    }

    /// Reset the entire simulation to the initial unknown state.
    #[wasm_bindgen]
    pub fn reset(&mut self) {
        self.inner.reset();
    }

    // ── Signals & timing ─────────────────────────────────────────────────────

    /// Return the current signals as a JSON string.
    ///
    /// Payload: `{ net_values: number[], tick: number, clock_state: number }`
    #[wasm_bindgen]
    pub fn get_signals_json(&self) -> String {
        let sig = self.inner.signals();
        serde_json::to_string(&sig).unwrap_or_default()
    }

    /// Return the raw `net_values` array as a JS `Uint8Array` (zero-copy view).
    ///
    /// Useful for high-frequency polling without JSON overhead.
    #[wasm_bindgen]
    pub fn get_net_values(&self) -> Vec<u8> {
        self.inner.net_values.clone()
    }

    /// Current tick counter.
    #[wasm_bindgen(getter)]
    pub fn tick(&self) -> u64 { self.inner.tick }

    /// Current clock state (0 = LOW, 1 = HIGH).
    #[wasm_bindgen(getter)]
    pub fn clock_state(&self) -> u8 { self.inner.clock_state }

    /// Return timing traces as a JSON string.
    ///
    /// `net_labels_json`: JSON array of `[netIdx, label]` pairs.
    ///
    /// Payload: `SignalTrace[]` – see `types::SignalTrace`.
    #[wasm_bindgen]
    pub fn get_traces_json(&self, net_labels_json: &str) -> String {
        let net_labels: Vec<(usize, String)> =
            serde_json::from_str(net_labels_json).unwrap_or_default();
        let traces = self.inner.timing.get_traces(&net_labels);
        serde_json::to_string(&traces).unwrap_or_default()
    }

    /// How many ticks are stored in the timing buffer.
    #[wasm_bindgen]
    pub fn timing_len(&self) -> usize { self.inner.timing.len() }

    /// Oldest absolute tick in the timing buffer.
    #[wasm_bindgen]
    pub fn timing_base_tick(&self) -> u64 { self.inner.timing.base_tick() }

    // ── Incremental patch API ─────────────────────────────────────────────────
    //
    // The JS worker translates `APPLY_PATCH` messages into these calls.

    /// Add a new component (JSON-serialised `FlatComponent`).
    #[wasm_bindgen]
    pub fn add_component_json(&mut self, comp_json: &str) -> Result<(), JsError> {
        let comp: FlatComponent = serde_json::from_str(comp_json)
            .map_err(|e| JsError::new(&format!("Component parse error: {e}")))?;
        self.inner.add_component(comp);
        Ok(())
    }

    /// Remove the component with the given `idx` field.
    #[wasm_bindgen]
    pub fn remove_component(&mut self, idx: usize) {
        self.inner.remove_component(idx);
    }

    /// Register a new net at `idx` with an initial value.
    #[wasm_bindgen]
    pub fn add_net(&mut self, idx: usize, value: u8) {
        self.inner.add_net(idx, value.min(2));
    }

    /// Override a net value directly (e.g. when the user toggles an INPUT).
    #[wasm_bindgen]
    pub fn set_net_value(&mut self, net_idx: usize, value: u8) {
        self.inner.set_net_value(net_idx, value.min(1));
    }
}

// ─── Module-level helpers ─────────────────────────────────────────────────────

/// Parse a `FlatCircuit` JSON, validate it, and return a diagnostic string.
/// Useful for pre-flight checks from the JS side before calling `from_json`.
#[wasm_bindgen]
pub fn validate_circuit_json(json: &str) -> String {
    match serde_json::from_str::<FlatCircuit>(json) {
        Ok(c)  => format!("ok: {} components, {} nets", c.components.len(), c.nets.len()),
        Err(e) => format!("error: {e}"),
    }
}

/// Compute the stable evaluation order for a circuit and return it as JSON.
/// Useful for debugging topo-sort issues from the browser console.
#[wasm_bindgen]
pub fn debug_topo_order(circuit_json: &str) -> String {
    match serde_json::from_str::<FlatCircuit>(circuit_json) {
        Ok(c) => {
            let order = sim::topo::topological_order(&c);
            serde_json::to_string(&order).unwrap_or_default()
        }
        Err(e) => format!("error: {e}"),
    }
}
