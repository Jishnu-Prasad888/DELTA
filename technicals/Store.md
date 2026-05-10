# Store Module

## Overview
The `store` module serves as the central data and state management layer for the application. It has been divided into two primary domains: `useStore` (`src/store/index.ts`) for immutable structural editing, and `simStore` (`src/store/simStore.ts`) for high-frequency, mutable simulation state.

## Technical Details

### `index.ts` (Structural Store)
- Uses **Zustand** + **Immer** to handle operations that structurally modify the circuit.
- **State Segments**:
  - `graph`: The primary `CircuitGraph` holding all persistent definitions (components, wires, nets).
  - `interaction`: UI interaction metadata, selected tools (`select`, `wire`, `pan`), and camera coordinates (`viewport`).
  - `selection`: Tracking actively selected `ComponentId` and `WireId` elements via Immer-compatible Sets.
- **Undo/Redo History**: Snapshots the structural graph upon changes using `history` and `historyIndex` properties.
- **Persistence**: Implements routines to dump and parse the current `graph` into `localStorage`.

### `simStore.ts` (Simulation Store)
- An isolated Zustand store built explicitly to bypass Immer overhead, crucial for performance when simulating at high tick rates.
- **State Segments**:
  - `clockHz`: Target frequency for the internal simulation clock.
  - `tickMode`: Execution state (`play`, `pause`, `step`).
  - `netValues`: A dense mapping of `NetId` to active logical states (`0`, `1`, `'X'`).
- **Timing Diagram Metrics**: Collects sequential logic states using `timingTraces`, capturing values across a maximum `maxTimeSteps` horizon to feed the `TimingDiagram.tsx` view.
- Evaluated completely independently of `useStore`. The main application loops poll `simStore` to update node values visually in the renderer without structurally triggering React re-renders.
