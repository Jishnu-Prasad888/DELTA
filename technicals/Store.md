# Store Module

## Overview
The `store` module (`src/store/index.ts`) is the central state management hub for the DELTA application, built using **Zustand** combined with **Immer**. It manages the state of the circuit graph, the active tools, user selection, and the undo/redo history stack.

## Technical Details

### State Shape
- **`graph`**: Holds the current `CircuitGraph` (components, wires, pins, nets, junctions).
- **`interaction`**: Manages the current interaction state, such as the active `tool` ('select', 'wire', 'pan'), the camera `viewport` (pan offset and zoom scale), and transient tool state (like the current wire segment being drawn).
- **`selection`**: Keeps track of selected elements using Immers' plugin-enabled `Set` objects (`selectedComponentIds`, `selectedWireIds`).
- **History**: Uses `history` and `historyIndex` to implement a linear undo/redo stack for the graph state.

### Immutability & Mutations
- Uses `immer` middleware. This allows writing state updates as if they were mutable (e.g., `draft.graph.components[id] = ...`) while preserving React's required immutability.
- `enableMapSet()` is initialized to support Javascript `Set` objects in the Immer draft state.

### Actions
- **Graph Modification**: Provides actions like `addComponent`, `removeSelected`, `setWireColor`, `resetGraph`, and `loadGraph`.
- **History Management**: Automatically pushes the current graph onto the history stack upon changes, exposing `undo()` and `redo()` actions.
- **Persistence**: Implements logic to save the `CircuitGraph` to `localStorage` (or sync via other mechanisms) to persist state across reloads.
