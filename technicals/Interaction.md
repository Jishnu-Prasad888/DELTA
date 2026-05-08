# Interaction Module

## Overview
The `Interaction` module (`src/interaction/tools.ts`) handles the complex state machine for user inputs, mapping raw mouse and keyboard events to meaningful circuit modifications.

## Technical Details

### Tool Handlers
- **Pan Tool**: Computes cursor deltas to update the `viewport` offset. Handles mouse wheel events to scale (zoom) the view around the cursor position.
- **Select Tool**: 
  - Handles single-click object selection and multi-selection (shift-click or bounding box drag).
  - Manages dragging selected components around the grid, calculating grid-snapped offsets.
- **Wire Tool**:
  - Implements the state machine for routing a wire: waiting for a start click (usually on a pin), tracking the mouse for orthogonal routing, and waiting for an end click (Enter key, or clicking another pin/wire).
  - Handles the "anchoring" of intermediate wire segments.

### Event Processing
- Receives events from the React `Canvas` component.
- Calculates hit-testing: determining if a world-space coordinate intersects with a Component's bounding box, a Pin's radius, or a Wire's line segment (within a certain tolerance).
