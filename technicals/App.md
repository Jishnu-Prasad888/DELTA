# App Component

## Overview
The `App` component (`src/components/App.tsx`) serves as the primary layout wrapper and entry point for the DELTA (Digital Electronics Logic Toolkit and Analyzer) user interface.

## Technical Details

### Architecture & Layout
- **Container Structure**: Utilizes a full-screen CSS layout (`h-screen w-screen overflow-hidden`) to establish a desktop-like application experience within the browser.
- **Flexbox Layout**: 
  - Uses a column flex layout (`flex-col`) at the root level to stack the `Toolbar` at the top and the main content area below.
  - The main content area is a row-based flex container (`flex flex-1`) that places the `Sidebar` to the left and the `Canvas` taking up the remaining space.
- **Styling**: Relies on Tailwind CSS for layout, applying global styling tokens such as `bg-surface`, `text-slate-200`, and `font-ui`.

### Dependencies
- Composes the three primary UI blocks of the application:
  - `Toolbar`: Global application controls, file I/O, and status.
  - `Sidebar`: Tool selection and component palette.
  - `Canvas`: The interactive circuit drawing area.

### State Management
- `App` itself is a stateless layout component. It does not directly connect to the Zustand store, deferring state management and interaction logic to its child components.
