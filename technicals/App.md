# App Component

## Overview
The `App` component (`src/components/App.tsx`) serves as the primary layout wrapper and entry point for the DELTA (Digital Electronics Logic Toolkit and Analyzer) user interface. It has been extensively updated to support responsive design and high-frequency simulation UI panels.

## Technical Details

### Architecture & Layout
- **Container Structure**: Utilizes a full-screen CSS layout (`h-screen w-screen overflow-hidden`) to establish a desktop-like application experience within the browser.
- **Flexbox Layout**: 
  - Employs a root column layout stacked with `Toolbar`, the core application area, and `SimToolbar`.
  - The main content area is a responsive row container. On desktop, it splits into `Sidebar` and `Canvas`. On mobile, `Sidebar` operates as a hidden fixed drawer activated by a state toggle.
  - Features an overlapping absolute-positioned bottom panel for the `TimingDiagram` that can be toggled on and resized via a drag handle.
- **Theming**: Integrated with the Zustand store's `theme` variable. It appends `.light-mode` to the root container to engage a global CSS filter-based inversion technique.

### Dependencies
- Composes the primary UI blocks of the application:
  - `Toolbar`: Global application controls, theme toggle, undo/redo, file I/O.
  - `SimToolbar`: Playback controls for the live logic simulation.
  - `Sidebar`: Tool selection, grouped component palettes, and search interface.
  - `Canvas`: The interactive PIXI.js powered circuit drawing area.
  - `TimingDiagram`: Live scrolling signal traces representing high/low states.

### State Management
- Connects to `useStore` specifically for theme and sidebar toggles. It efficiently delegates deep state management for circuit components down into their respective specialized views.
