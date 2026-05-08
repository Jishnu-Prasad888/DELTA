# Hooks Module

## Overview
The `hooks` module (`src/hooks/`) contains custom React hooks that abstract away complex integrations and lifecycle logic, keeping the React components clean and focused on layout.

## Technical Details

### `useCircuitCanvas.ts`
- **Purpose**: Bridges the gap between the reactive React lifecycle and the imperative `Renderer` class.
- **Canvas Binding**: Takes a `React.RefObject<HTMLCanvasElement>` and initializes the `Renderer` instance when the canvas mounts.
- **Resize Observer**: Utilizes a `ResizeObserver` to monitor the physical dimensions of the canvas container. Automatically updates the internal canvas `width` and `height` properties and notifies the `Renderer` to prevent stretching and distortion.
- **Event Forwarding**: Subscribes to the DOM events (pointer down, move, up, wheel, keydown) on the canvas element and forwards them to the Zustand store's `interaction` state handlers.
- **Cleanup**: Ensures proper disposal of the `Renderer`, event listeners, and `ResizeObserver` when the canvas component unmounts to prevent memory leaks.
