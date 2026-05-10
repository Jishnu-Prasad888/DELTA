# Renderer Module

## Overview
The `Renderer` module (`src/renderer/Renderer.ts`) is an optimized WebGL/Canvas renderer leveraging **PIXI.js**. It drives the interactive canvas, visually representing the internal `CircuitGraph`, live simulation states, and transient UI selections.

## Technical Details

### PIXI.js Architecture
- Built around a PIXI `Application` spanning the entire canvas.
- Separates structural components into nested `PIXI.Container` and `PIXI.Graphics` nodes to aggressively optimize redraws.
- `markAllDirty()` is used to invalidate and rebuild structural graphics when the circuit topology changes, while `setNetValues()` bypasses the dirty cycle for high-speed value updates during live simulation.

### Specific Drawing Features
- **Junctions**: `drawJunctionGate` specifically targets `JUNCTION` components, rendering them as small centered circles (skipping label text logic entirely) while allowing them to inherit standard selection glow properties.
- **Per-Wire Colors**: During `drawWires`, each wire iterates through routing waypoints and references its distinct `color` property. If present, it overrides the global default, allowing customized tracing.
- **Theme Filtering**: Dark/light mode is handled via global CSS (`filter: invert(1) hue-rotate(180deg)`) on the root wrapper. The renderer inherently paints in "Dark Mode" colors, guaranteeing that inversion perfectly preserves logical hues (e.g., green for High, gray for Low) in light mode without manually redefining hexadecimal values.

### Interaction Handlers
- Utilizes an explicit `viewport` matrix (pan/zoom) mapped against standard `GRID` constants (24px) for perfect orthogonal snapping.
- Works in tandem with `interaction/tools.ts` to coordinate hit-testing, where functions dynamically scale their hit-radius for special geometries like `JUNCTION` nodes.
