/**
 * App.tsx  – root layout
 * Placement: src/components/App.tsx
 *
 * Layout (split mode):
 *   ┌─────────────────────────────────┐
 *   │           Toolbar               │
 *   ├──────┬──────────────────────────┤
 *   │      │                          │
 *   │ Side │       Canvas             │
 *   │ bar  │                          │
 *   │      ├──────────────────────────┤
 *   │      │    Timing Diagram        │  ← split pane (resizable)
 *   └──────┴──────────────────────────┘
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Toolbar } from './Toolbar';
import { Sidebar } from './Sidebar';
import { Canvas } from './Canvas';
import { TimingDiagram, type PanelMode } from './TimingDiagram';
import { useSimulation } from '../hooks/useSimulation';

const MIN_PANEL_H = 120;
const MAX_PANEL_H = 600;
const DEFAULT_PANEL_H = 220;

export function App() {
  // Start the simulation engine (clock ticker etc.)
  useSimulation();

  const [panelMode, setPanelMode]   = useState<PanelMode>('collapsed');
  const [panelH,    setPanelH]      = useState(DEFAULT_PANEL_H);
  const draggingRef = useRef(false);
  const startYRef   = useRef(0);
  const startHRef   = useRef(DEFAULT_PANEL_H);

  // Expose panelMode setter upward so Toolbar can call it
  // We pass it via context-free prop drilling through Toolbar
  const [setPanelModeForToolbar] = useState<React.Dispatch<React.SetStateAction<PanelMode>>>(
    () => setPanelMode
  );

  // Drag-to-resize the split panel
  const onDragStart = useCallback((e: React.MouseEvent) => {
    draggingRef.current = true;
    startYRef.current   = e.clientY;
    startHRef.current   = panelH;
    e.preventDefault();
  }, [panelH]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      const delta = startYRef.current - e.clientY;
      setPanelH(Math.max(MIN_PANEL_H, Math.min(MAX_PANEL_H, startHRef.current + delta)));
    };
    const onUp = () => { draggingRef.current = false; };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup',   onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup',   onUp);
    };
  }, []);

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#0d0f14] text-slate-200 font-mono">
      {/* Pass panelMode state down into Toolbar via the dedicated export */}
      <Toolbar panelMode={panelMode} setPanelMode={setPanelMode} />

      <div className="flex flex-1 overflow-hidden">
        <Sidebar />

        {/* Right column: Canvas + optional split panel */}
        <div className="flex flex-col flex-1 overflow-hidden">
          {/* Canvas fills remaining space */}
          <div className="flex-1 overflow-hidden">
            <Canvas />
          </div>

          {/* Drag handle (only in split mode) */}
          {panelMode === 'split' && (
            <div
              onMouseDown={onDragStart}
              className="h-1.5 bg-[#1e2a3a] hover:bg-blue-600/40 cursor-row-resize flex-shrink-0 transition-colors"
              title="Drag to resize timing panel"
            />
          )}

          {/* Split-pane timing diagram */}
          {panelMode === 'split' && (
            <div style={{ height: panelH, flexShrink: 0 }} className="overflow-hidden">
              <TimingDiagram
                mode="split"
                onClose={() => setPanelMode('collapsed')}
              />
            </div>
          )}
        </div>
      </div>

      {/* Modal timing diagram (rendered outside layout flow) */}
      {panelMode === 'modal' && (
        <TimingDiagram
          mode="modal"
          onClose={() => setPanelMode('collapsed')}
        />
      )}
    </div>
  );
}
