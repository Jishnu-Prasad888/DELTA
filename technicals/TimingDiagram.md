# Timing Diagram

## Overview
The `TimingDiagram` component (`src/components/TimingDiagram.tsx`) is a visual analysis tool used to inspect the historical high/low logical states of inputs and outputs in real time.

## Technical Details

### Visual Layout
- Renders as an absolute-positioned floating drawer anchored to the bottom of the main `App` layout.
- Provides a resizable drag-handle on its top edge allowing vertical expansion.
- Incorporates a sticky left-column containing individual labels and color badges mapped to specific components.

### Data Synchronization
- Continuously polls the `timingTraces` array located within `simStore.ts`.
- Subscribes to the simulation's `timeStep` integer to ensure the rendering sweep remains locked to the simulation's update rate, even if framerates drop.
- Generates a fixed grid background with vertical demarcations representing clock boundaries.

### Trace Rendering
- Rather than standard `<canvas>` drawing, the traces are rendered dynamically via SVG `<polyline>` paths for crisp vector scaling.
- Evaluates the trace data array and connects points. 
  - `1` corresponds to the upper vertical bounds of the signal track.
  - `0` corresponds to the lower vertical bounds.
- Highlights trace lines based on the physical component color, maintaining visual parity between the canvas component color and its timing state representation.

### Optimization
- Utilizes `useMemo` extensively to prevent recalculating vector paths unless the `timeStep` or active `timingTraces` length fundamentally changes.
