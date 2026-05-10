# Interaction Module

## Overview
The `Interaction` module (`src/interaction/tools.ts`) handles the complex state machine for user inputs, mapping raw mouse and keyboard events to meaningful circuit modifications.

## Technical Details

### Tool Handlers
- **Pan Tool**: Computes cursor deltas to update the `viewport` offset. Handles mouse wheel events to scale (zoom) the view around the cursor position.
- **Select Tool**: 
  - Handles single-click object selection and multi-selection.
  - Manages dragging selected components around the grid, calculating grid-snapped offsets.
  - **Junction Interaction**: Seamlessly processes selection and movement of `JUNCTION` components, dynamically moving attached wire segments to maintain electrical topology.
- **Wire Tool**:
  - Implements the state machine for routing a wire: waiting for a start click (usually on a pin), tracking the mouse for orthogonal routing, and waiting for an end click.

### Event Processing
- Calculates hit-testing: determining if a world-space coordinate intersects with a Component's bounding box, a Pin's radius, or a Wire's line segment.
- Features custom radial hit-testing logic specific to `JUNCTION` components, utilizing `Math.hypot` to create an expanded, easily clickable circular hit-box (typically 8px) rather than relying on their logical 0.5x0.5 grid dimensions.
