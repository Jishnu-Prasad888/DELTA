# Hooks Module

## Overview
The `hooks` module (`src/hooks/`) contains custom React hooks that abstract away complex integrations and lifecycle logic, keeping the React components clean and focused on layout.

## Technical Details

### `useCircuitCanvas.ts`
- **Purpose**: Bridges the gap between the reactive React lifecycle and the imperative `Renderer` class.
- **Canvas Binding**: Takes a `React.RefObject<HTMLCanvasElement>` and initializes the `Renderer` instance when the canvas mounts.
- **Resize Observer**: Utilizes a `ResizeObserver` to monitor the physical dimensions of the canvas container. Automatically updates the internal canvas `width` and `height` properties and notifies the `Renderer` to prevent stretching and distortion.

### `useSimulation.ts`
- **Purpose**: Synchronizes the raw Javascript logic simulation engine with React's component lifecycles.
- **Timing Loop**: Establishes a `setInterval` or `requestAnimationFrame` polling loop based on the `simStore` `clockHz` metric.
- **State Triggers**: When `simStore.tickMode` is `'play'`, this hook forcefully invokes `simulation.tick()` and commands the PIXI Renderer to paint the newly computed net values (`setNetValues`) without triggering a heavy React tree re-render.
