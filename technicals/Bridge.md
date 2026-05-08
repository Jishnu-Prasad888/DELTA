# Bridge Module

## Overview
The `bridge` module (`src/bridge/` or similar IPC implementations) contains the Inter-Process Communication (IPC) logic required for the application to function within the Electron desktop environment.

## Technical Details

### Preload Script (`preload.ts`)
- Utilizes Electron's `contextBridge` to securely expose specific, controlled APIs to the renderer process (the React frontend).
- Exposes a `window.folio` object (or similar naming convention) which provides typed asynchronous functions for main-process operations.

### Exposed APIs
- **File System Operations**: Reading/writing circuit files (`.json`) directly to the user's filesystem, bypassing standard browser security constraints for a native desktop feel.
- **Window Management**: IPC calls to trigger window controls (Minimize, Maximize/Restore, Close).
- **Settings Store**: Integration with `electron-store` to persist user preferences (like recently opened files or UI theme) across application restarts.

### IPC Handlers (`main` process)
- Listens for the corresponding events triggered by the preload script.
- Executes Node.js native modules (`fs`, `path`) and Electron `BrowserWindow` methods.
