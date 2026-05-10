# Simulation Module

## Overview
The Simulation Engine (`src/simulation/simulation.ts`) provides a deterministic, event-driven logical solver. It evaluates truth tables, propagates logic levels across nets, and drives the internal clock components for the application.

## Technical Details

### Engine Execution
- Evaluates directly against the static `CircuitGraph` structure to update logic values in the isolated `simStore`.
- **Topological Sorting**: Performs evaluations sequentially based on component input-to-output dependencies to prevent oscillating loops on simple circuits and to rapidly settle combinatorial logic.
- **Clock Execution**: The simulation drives `CLOCK` components automatically when the `simStore` `tickMode` is set to `play`. It alternates their output `1` and `0` based on the targeted `clockHz`.

### Component Evaluation
- **Custom Components**: For custom user definitions, the simulation dynamically queries the assigned `truthTable`. It reads the decimal representation of the input pins to instantly output the matched table row.
- **Built-In Primitives**: Executes hardcoded bitwise JS logic (`&&`, `||`, `!`) for speed when evaluating base `AND`, `OR`, and `NOT` components.
- **Propagation**: Updated values are forcefully pushed to all pins attached to common `NetIds`.

### Integration
- **`useSimulation` Hook**: A centralized React hook (`src/hooks/useSimulation.ts`) that manages the standard `setInterval` ticking loop. It connects React component lifecycles to the raw simulation evaluator.
- The `SimToolbar` serves as the primary visual interface to control the engine, exposing play/pause boundaries and clock rate adjustments.
