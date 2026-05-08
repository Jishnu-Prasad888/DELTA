# Canvas Component

## Overview
The `Canvas` component (`src/components/Canvas.tsx`) manages the interactive drawing area of the DELTA circuit simulator. It integrates the HTML `<canvas>` element with the core rendering engine and handles user interaction events (drag-and-drop, mouse events).

## Technical Details

### DOM & Rendering Integration
- **HTML Canvas**: Renders a full-size HTML `<canvas>` element positioned absolutely within its container.
- **Rendering Hook**: Utilizes the custom hook `useCircuitCanvas(canvasRef)` to bind the physical DOM element to the `Renderer` engine (located in `src/renderer`).
- **Dynamic Cursors**: Computes appropriate CSS cursor classes based on the currently active tool from the state (e.g., `cursor-grab` for 'pan', `cursor-crosshair` for 'wire').

### State Management Connection
- Subscribes to the Zustand store via `useStore` to access:
  - `tool`: The currently active tool ('select', 'pan', 'wire').
  - `viewport`: The current camera view state (pan x/y offsets, scale).
  - `addComponent`: Action to place new logic components into the circuit graph.

### Event Handling
- **Drag & Drop Integration**:
  - `onDragOver`: Intercepts native HTML drag events, setting the drop effect to 'copy' to permit component dropping.
  - `onDrop`: Calculates the correct world-space coordinates where a component was dropped. It resolves the canvas bounding box, applies the `viewport` offset/scale inversion, and rounds the position to the `GRID` before invoking `addComponent`.
- **Mouse Constraints**: Intercepts `onMouseDown` to `preventDefault()` for the middle mouse button (button 1) to suppress the browser's native autoscroll feature during panning operations.

### Subcomponents
- **ToolHint**: Renders a dynamic, semi-transparent overlay at the bottom of the canvas showing contextual keyboard shortcuts and instructions based on the active `tool`.
