import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Toolbar } from './Toolbar';
import { Sidebar } from './Sidebar';
import { Canvas } from './Canvas';
import { TimingDiagram, type PanelMode } from './TimingDiagram';
import { useSimulation } from '../hooks/useSimulation';
import { useStore } from '../store';

const MIN_PANEL_H = 120;
const MAX_PANEL_H = 600;
const DEFAULT_PANEL_H = 220;

export function App() {
  // Start the simulation engine (clock ticker etc.)
  useSimulation();

  const [panelMode, setPanelMode]   = useState<PanelMode>('collapsed');
  const [panelH,    setPanelH]      = useState(DEFAULT_PANEL_H);
  const [sidebarOpen, setSidebarOpen] = useState(false);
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

  const theme = useStore(s => s.theme);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('theme-light', 'theme-dark');
    root.classList.add(`theme-${theme}`);
  }, [theme]);

  return (
    <div className={`flex flex-col h-screen w-screen overflow-hidden text-[var(--text)] font-ui theme-${theme}`}>
      {/* Pass panelMode state down into Toolbar via the dedicated export */}
      <Toolbar
        panelMode={panelMode}
        setPanelMode={setPanelMode}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen(v => !v)}
      />

      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {/* ── Mobile: sidebar as a fixed overlay drawer ─────────────────────── */}
        {sidebarOpen && (
          <>
            {/* Backdrop */}
            <div
              className="fixed inset-0 z-20 bg-black/60 backdrop-blur-sm md:hidden"
              onClick={() => setSidebarOpen(false)}
            />
            {/* Drawer panel — only rendered/visible on mobile when open */}
            <div className="fixed inset-y-0 left-0 top-10 z-30 md:hidden">
              <Sidebar onClose={() => setSidebarOpen(false)} />
            </div>
          </>
        )}

        {/* ── Desktop: sidebar as a normal in-flow flex column ──────────────── */}
        <div className="hidden md:flex flex-shrink-0 h-full">
          <Sidebar onClose={() => setSidebarOpen(false)} />
        </div>

        {/* Right column: Canvas + optional split panel */}
        <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Canvas fills remaining space */}
          <div className="flex-1 flex min-h-0 overflow-hidden">
            <Canvas />
          </div>

          {/* Drag handle (only in split mode) */}
          {panelMode === 'split' && (
            <div
              onMouseDown={onDragStart}
              className="h-2 bg-gradient-to-r from-[#d9cef7] via-[#f7f1ff] to-[#c8f1e4] cursor-row-resize flex-shrink-0 transition-all shadow-[0_6px_18px_rgba(80,60,140,0.18)_inset,0_1px_0_rgba(255,255,255,0.8)]"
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
