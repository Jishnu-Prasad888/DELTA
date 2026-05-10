# Toolbar Component

## Overview
The `Toolbar` component (`src/components/Toolbar.tsx`) provides the global application header and primary utility controls for the DELTA environment. It includes actions for file management, edit history, circuit properties, and theme toggling.

## Technical Details

### Architecture & Layout
- A horizontal header bar mapped flex layout (`flex items-center`).
- Segmented into sections using flexbox gaps and vertical separators (`w-px h-5 bg-border`).
- Optimized for mobile environments; elements collapse or resize based on viewport width to maintain usability.

### State & Actions
- Subscribes to the global Zustand store to observe and manipulate the entire circuit graph.
- **History**: Uses `undo`, `redo`, `canUndo`, and `canRedo` to manage the circuit's temporal state.
- **Selection**: Queries `selection.selectedComponentIds` and `selection.selectedWireIds` to conditionally enable the "Delete" action (`removeSelected`).

### Features
- **File Management (I/O)**: 
  - `handleExport` transforms the `graph` into a JSON string using `serializeGraph`, injecting it into a Blob for local download.
  - `handleImport` parses uploaded `.json` files via `deserializeGraph` and commits them to the store.
- **Wire Color Customization**: Displays a visual palette to set active routing colors on a per-wire basis, prioritizing local color metadata over global defaults.
- **Theme Toggle**: A dedicated button toggles the global CSS `theme` state between "dark" and "light" modes, updating the `App` component container instantly.
