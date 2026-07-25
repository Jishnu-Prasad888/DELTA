# Simulation Module

## Overview
The application uses the Rust/WASM simulator in `wasm-code/src/sim/mod.rs` through the worker bridge. `src/simulation/simulation.ts` is the matching TypeScript implementation used for parity tests and fallback development. Both engines implement three-valued, width-aware signals and the same component transition rules.

## Technical Details

### Engine Execution
- Evaluates directly against the static `CircuitGraph` structure to update logic values in the isolated `simStore`.
- **Tick order**: Settles combinational logic, samples clocks, computes every sequential next state, commits states simultaneously, then settles combinational logic again.
- **Per-component clocks**: Sequential devices detect a rising edge from their own `CLK` input (`prev=0`, `current=1`). Unclocked SR latches respond to their active input levels.
- **Topological Sorting**: Performs evaluations based on component dependencies and uses a bounded 64-pass settling loop.
- **Clock Execution**: The simulation drives `CLOCK` components automatically when the `simStore` `tickMode` is set to `play`. It alternates their output `1` and `0` based on the targeted `clockHz`.

### Component Evaluation
- **Custom Components**: For custom user definitions, the simulation dynamically queries the assigned `truthTable`. It reads the decimal representation of the input pins to instantly output the matched table row.
- **Built-In Primitives**: Basic gates and the 16:1 mux use native evaluation. Smaller composite components use generated truth tables with wildcard support.
- **State storage**: Flip-flops, registers, counters, and delay FIFOs have per-component state. Reset or circuit reinitialization restores deterministic initial state.
- **Delay semantics**: `DELAY1`, `DELAY4`, and `NOT_DELAY1` are tick-based FIFO elements, not wall-clock event-queue delays.
- **Propagation**: Updated values are forcefully pushed to all pins attached to common `NetIds`.

### Integration
- **`useSimulation` Hook**: A centralized React hook (`src/hooks/useSimulation.ts`) that manages the standard `setInterval` ticking loop. It connects React component lifecycles to the raw simulation evaluator.
- The `SimToolbar` serves as the primary visual interface to control the engine, exposing play/pause boundaries and clock rate adjustments.
