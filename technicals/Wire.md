# Wire Module

## Overview
The `Wire` module (`src/wire/routing.ts`) contains specialized algorithms for routing, segmenting, and managing physical wire connections within the circuit graph.

## Technical Details

### Wire Routing Algorithms
- **Orthogonal Routing**: Calculates the intermediate coordinates required to connect point A to point B using only horizontal and vertical segments.
- **Pathfinding (A*)**: May include grid-based pathfinding to route wires around existing components to avoid visual overlaps.

### Wire Splitting and Joining
- **Intersection Detection**: Analyzes wire segments to see if a newly placed wire crosses or terminates on an existing wire.
- **Junction Creation**: Automatically inserts `Junction` points (visual dots) and splits single wire segments into multiple segments when a T-junction or cross-connection is formed.
- **Net Propagation**: Ensures that when wires touch or connect to pins, they merge into the same electrical `Net`, sharing the same logical state (0, 1, or X). Maintains the `NetId` references across all connected `Wire` and `Pin` entities.
