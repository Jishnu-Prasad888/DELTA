# Sidebar Component

## Overview
The `Sidebar` component (`src/components/Sidebar.tsx`) provides the primary interface for tool selection, built-in/custom component insertion, and logic component management.

## Technical Details

### Structure & Layout
The sidebar is structured vertically into independently collapsible sections:
1. **Tools**: Buttons for interaction modes (Select, Wire, Pan).
2. **Search Bar**: A text input to dynamically filter all components by name or kind.
3. **Dynamic Groups**: Dynamically generated groups containing both built-in and custom components.
4. **Action Area**: "New Component" button appended to the bottom.
5. **Shortcuts**: Hidden on very small screens, serves as a keyboard reference.

### Grouping and Search Logic
- **`groupedItems`**: Computes grouped palettes using `useMemo` based on the active search string and the `group` metadata attached to `ComponentDef`. 
- **Sort Priority**: Enforces `GROUP_ORDER` (`['Gates', 'I/O', 'Clock']`) to keep built-ins at the top, while sorting custom groups alphabetically.
- **Collapsibility**: Tracks expanded states for each individual group using a local `Record<string, boolean>` map.

### Component & Group Management
- **Add Component Modal**: Launches `AddComponentModal` to let users define custom components with custom pin counts, groups, and interactive truth tables.
- **Component Deletion**: Custom components can be deleted directly from their cards via an injected `onDelete` handler that calls `unregisterCustomComponent`.
- **Group Deletion**: Groups containing custom components feature a `DEL` button. To prevent accidental data loss, deleting a group iterates its contents and re-assigns them to the `'Ungrouped'` group rather than destroying the components themselves.

### Interactions
- Components utilize HTML5 drag-and-drop (`onDragStart`) holding the `GateKind` identifier.
- Mobile layout relies on a close button that triggers an `onClose` callback handed down by `App.tsx`.
