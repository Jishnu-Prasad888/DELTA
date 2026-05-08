# Toolbar Component

## Overview
The `Toolbar` component (`src/components/Toolbar.tsx`) provides the global application header and primary utility controls for the DELTA environment. It includes actions for file management, edit history, circuit properties, and statistical information.

## Technical Details

### Architecture & Layout
- A horizontal header bar mapped flex layout (`flex items-center`).
- Segmented into sections using flexbox gaps and vertical separators (`w-px h-5 bg-border`).

### State & Actions
- Subscribes to the global Zustand store to observe and manipulate the entire circuit graph.
- **Graph State**: Accesses `graph` to determine current statistics and serialize the layout.
- **History**: Uses `undo`, `redo`, `canUndo`, and `canRedo` to manage the circuit's temporal state.
- **Selection**: Queries `selection.selectedComponentIds` and `selection.selectedWireIds` to conditionally enable the "Delete" action (`removeSelected`).

### File Management (I/O)
- **Serialization & Export**: The `handleExport` callback transforms the current `graph` into a JSON string using `serializeGraph`. It injects this string into a Blob, creates an object URL, and automatically triggers an anchor click to download `circuit.json`.
- **Deserialization & Import**: The `handleImport` callback constructs a hidden file input. When triggered, it utilizes `FileReader` to ingest the text content, parses it via `deserializeGraph`, and commits the result to the store via `loadGraph`. Provides error catching to alert users on invalid file schemas.
- **Example Loading**: The `handleLoadExample` callback hydrates the canvas with `EXAMPLE_CIRCUIT` to demonstrate tool functionality.

### Wire Color Customization
- Iterates over the imported `WIRE_COLORS` array to render color selection chips.
- Allows the user to select the active routing color via `setWireColor`.
- Active styling is visually differentiated from idle colors.

### Subcomponents
- **ToolbarBtn**: A reusable internal functional component abstracting the styling for normal, disabled, and 'danger' styled toolbar actions.
