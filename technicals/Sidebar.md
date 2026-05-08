# Sidebar Component

## Overview
The `Sidebar` component (`src/components/Sidebar.tsx`) provides the main interface for tool selection and component insertion. It renders a palette of available logic gates and elements, and allows the user to switch interaction modes.

## Technical Details

### Structure
The sidebar is divided into three main vertical sections:
1. **Tools**: Buttons to switch between primary interaction modes (Select, Wire, Pan).
2. **Components**: A draggable grid palette of available logic gates.
3. **Shortcuts**: A static reference list of keyboard shortcuts.

### State Connection
- Connected to the Zustand store via `useStore`.
- Reads `interaction.tool` to highlight the currently active tool.
- Actions: `setTool` to change modes, and `addComponent` for inserting elements via click instead of drag.

### Component Palette Mechanism
- Defined by a static configuration `PALETTE_ITEMS` which maps `GateKind` identifiers (e.g., 'AND', 'OR', 'INPUT') to user-friendly labels and SVG icons.
- **Drag & Drop**: Each `PaletteCard` implements HTML5 Drag and Drop (`draggable={true}`).
  - `onDragStart` sets the data transfer payload with the key `'component-kind'` and the respective `GateKind`. This is caught by the `Canvas` drop handler.
- **Click to Add**: Implements a fallback `onClick` handler on cards that directly dispatches `addComponent` with a default coordinate (`{x: 10, y: 10}`) into the canvas.

### Custom SVG Rendering
- Includes inline React components returning raw SVGs (`AndIcon`, `OrIcon`, `NotIcon`, `InputIcon`, `OutputIcon`, `ClockIcon`) for rendering high-fidelity, resolution-independent component representations within the UI buttons.
