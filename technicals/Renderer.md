# Renderer Module

## Overview
The `Renderer` module (`src/renderer/Renderer.ts`) is responsible for taking the internal state (`CircuitGraph`, `interaction`, `selection`) and painting it efficiently onto the HTML `<canvas>` using the Canvas 2D API.

## Technical Details

### Architecture
- Operates as a class-based or stateful renderer to encapsulate the 2D context operations.
- Driven by a render loop (often `requestAnimationFrame` or triggered by state updates).
- Uses a world-to-screen coordinate transformation matrix based on the `viewport` state (pan/zoom).

### Drawing Operations
- **Grid**: Renders the background dot/line grid (`GRID` constant, typically 20px) which elements snap to.
- **Components**: Looks up the definitions from `COMPONENT_DEFS` to draw the bounding boxes and visual representations of the logic gates. Handles rotation and positioning.
- **Wires**: Iterates over the `wires` collection to draw lines between coordinates. Calculates dynamic hovering or active colors (reading the `color` property off individual wires).
- **Selection**: Highlights selected components and wires (often using glow effects or accent colors).
- **Transient State**: Renders active tool interactions, such as the dynamic wire being dragged by the user before committing the placement.

### Performance
- Uses early culling (skipping drawing objects outside the viewport) to maintain high frame rates on complex circuits.
