# Canvas Component

## Overview
The `Canvas` component (`src/components/Canvas.tsx`) manages the primary interactive drawing area of the DELTA circuit simulator. It bridges the HTML DOM with the core PIXI.js rendering engine and handles user interaction events.

## Technical Details

### DOM & Rendering Integration
- **HTML Canvas**: Renders a full-size HTML `<canvas>` element positioned absolutely within its container.
- **Rendering Hook**: Utilizes the custom hook `useCircuitCanvas(canvasRef)` to bind the physical DOM element to the PIXI engine.
- **Dynamic Cursors**: Computes appropriate CSS cursor classes based on the currently active tool from the state.

### Event Handling
- **Drag & Drop Integration**:
  - `onDragOver` & `onDrop`: Calculates the correct world-space coordinates where a sidebar component was dropped. It resolves the canvas bounding box, applies the `viewport` offset/scale inversion, and rounds the position to the `GRID` before invoking `addComponent`.
- **Timing Diagram Interference**: Includes layout logic to avoid rendering conflicts when the absolute-positioned `TimingDiagram` is active at the bottom of the screen.

### Subcomponents
- **ToolHint**: Renders a dynamic overlay showing contextual keyboard shortcuts. Responsively hides non-essential text on mobile devices to preserve viewing space.
