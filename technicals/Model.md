# Model Module

## Overview
The `model` module (`src/model/`) defines the fundamental data structures, types, and operations for the circuit graph. It represents the "business logic" data layer of the DELTA simulator.

## Technical Details

### `types.ts`
- Defines branded types for identifiers (`ComponentId`, `WireId`, `PinId`, `NetId`) to prevent accidental mixing of IDs.
- Contains the core interfaces: `Component`, `Wire`, `Pin`, `Net`, and `Junction`.
- Defines `ComponentDef` and `COMPONENT_DEFS` which act as the blueprints (width, height, pin offsets) for each logic gate (`GateKind` like AND, OR, NOT).

### `graph.ts`
- Contains the purely functional logic to mutate the circuit graph (without React/Zustand bindings).
- Manages graph integrity: adding components, creating nets, routing wires, and managing pin connections.

### `ids.ts`
- Utility functions for generating unique identifiers (often using incrementing counters or UUIDs) when creating new graph entities.

### `serialization.ts`
- Responsible for transforming the in-memory `CircuitGraph` into a stable JSON format (`serializeGraph`) for exporting and saving.
- Handles parsing and validating incoming JSON (`deserializeGraph`) and safely reconstructing the internal references.

### `example.ts`
- Provides a hardcoded `EXAMPLE_CIRCUIT` used for initial demonstration and testing purposes.
