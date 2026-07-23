# Model Module

## Overview
The `model` module (`src/model/`) defines the fundamental data structures, types, and logic graph operations for the simulator. It serves as the immutable data backbone of the application.

## Technical Details

### `types.ts`
- Uses TypeScript branded types (`ComponentId`, `WireId`, `PinId`, `NetId`) to ensure strict compiler safety when referencing graph nodes.
- **`ComponentDef`**: The static blueprint for every component. It has been expanded to include:
  - `truthTable`: Pre-baked input/output mappings for custom logical definitions.
  - `group`: Categorical metadata utilized by the Sidebar to sort components.
  - `sequential`, `edge`, and `clockIndex`: State-transition metadata shared by both solver implementations.
- **Pin widths and signals**: Every `PinDef` declares a width. Current library pins use width 1, while `SignalValue` stores width, numeric value, and unknown state so buses can be introduced without replacing the signal model.
- **`JUNCTION`**: Registered as a true component type of 0.5x0.5 size. Unlike pure visual indicators, representing wire intersections as standard `Component` nodes enables uniform deletion, selection, and tracking logic.
- **`_customDefs`**: A mutable, session-local registry for custom component definitions created at runtime. Exposes getters and an `unregisterCustomComponent` hook.

### `graph.ts`
- Handles immutable graph mutations (e.g., `addComponent`, `addWireToNet`).
- **Wire Splitting**: `splitWire` detects intersections and automatically instantiates `JUNCTION` components, slicing a single wire into two and updating net topology accordingly.

### `serialization.ts`
- Responsible for deeply serializing the `CircuitGraph` into stable JSON format. 
- Fully compatible with the expanded `JUNCTION` component schema without requiring structural schema versioning.

### `example.ts`
- Provides `EXAMPLE_CIRCUIT` populated with functional examples utilizing the new timing diagram capable inputs.
