# Wire Module

## Overview
The `Wire` module (`src/wire/routing.ts`) contains specialized algorithms for routing, segmenting, and managing physical wire connections within the circuit graph.

## Technical Details

### Wire Routing Algorithms
- **Orthogonal Routing**: Calculates the intermediate coordinates required to connect point A to point B using only horizontal and vertical segments.
- **Anchoring**: Intermediate routing points are anchored to the grid, giving users rigid, LTspice-style control over wire paths before committing the segment.

### Wire Splitting and Joining
- **Intersection Detection**: Analyzes wire segments to see if a newly placed wire crosses or terminates on an existing wire.
- **Junction Instantiation**: `splitWire` detects intersections and automatically instantiates true `JUNCTION` components (rather than purely visual markers). It splices single wire segments into two halves terminating at the new junction component ID, updating net topology accordingly.
- **Net Propagation**: Ensures that when wires touch or connect to pins, they merge into the same electrical `Net`, sharing the same logical state (0, 1, or X). Maintains the `NetId` references across all connected `Wire`, `Pin`, and `Junction` entities.
