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

## Layout (`src/wire/layout.ts`)

`layoutWires(graph)` routes all wires together, in grid units, and is used both for drawing and hit testing. Each wire tries several orthogonal shapes and keeps the cheapest: running along or touching an unrelated wire, passing through a part or over a foreign pin are expensive; crossings, bends and length are cheap; wires of the same net are encouraged to share a trunk. Above 300 wires it falls back to the plain L-shape. Routes are not saved.

`netStrokes()` merges each net's wires into straight pieces and hops, and `branchPoints()` where to draw a dot. Pointing at or selecting a wire or pin highlights its whole net.
