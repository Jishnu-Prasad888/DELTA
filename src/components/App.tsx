import React, { useState, useRef, useCallback, useEffect } from 'react';
import { TopBar } from './TopBar';
import { Sidebar } from './Sidebar';
import { Canvas } from './Canvas';
import { TimingDiagram, type PanelMode, type PanelTab } from './TimingDiagram';
import { useSimulation } from '../hooks/useSimulation';
import { useStore } from '../store';
import { ImportBanner } from './app/Features';
import { Dock, openCode } from './app/Dock';
import { useUiStore } from '../store/uiStore';
import { useAccountStore } from '../store/accountStore';

const MIN_PANEL_H = 120;
const MAX_PANEL_H = 600;
const DEFAULT_PANEL_H = 220;

/** Below this width the canvas and a right-hand pane can't both fit. */
const NARROW = '(max-width: 899px)';

function useNarrowScreen() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const query = window.matchMedia(NARROW);
    const update = () => setNarrow(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return narrow;
}

export function App() {
  // Start the simulation engine (clock ticker etc.)
  useSimulation();

  const [panelMode, setPanelMode]   = useState<PanelMode>('collapsed');
  const [panelH,    setPanelH]      = useState(DEFAULT_PANEL_H);
  const [dockPreview, setDockPreview] = useState<'left' | 'right' | null>(null);
  const [panelTab, setPanelTab] = useState<PanelTab>('timing');
  const draggingRef = useRef(false);
  const startYRef   = useRef(0);
  const startHRef   = useRef(DEFAULT_PANEL_H);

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

  // Restore the session, saved circuits and chats.
  useEffect(() => {
    void useAccountStore.getState().init();
  }, []);

  // The analysis panel can ask for the timing diagram.
  const wantsTiming = useUiStore(s => s.signalsOpen);
  useEffect(() => {
    if (!wantsTiming) return;
    setPanelTab('timing');
    setPanelMode('split');
    useUiStore.getState().set({ signalsOpen: false });
  }, [wantsTiming]);

  // Keyboard shortcut: Ctrl + ` opens the code editor
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        e.preventDefault();
        openCode();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const narrow = useNarrowScreen();
  const { libraryOpen, librarySide } = useUiStore();
  const closeLibraryIfNarrow = () => { if (narrow) useUiStore.getState().set({ libraryOpen: false }); };
  const library = (
    <Sidebar
      onClose={closeLibraryIfNarrow}
      onRequestDock={(side) => useUiStore.getState().set({ librarySide: side })}
      onDockHover={setDockPreview}
    />
  );

  return (
    <div className={`flex flex-col h-screen w-screen overflow-hidden text-[var(--text)] font-ui theme-${theme}`}>

      {/* Dock preview overlay */}
      {dockPreview && (
        <div
          className={`pointer-events-none fixed inset-y-0 ${dockPreview === 'left' ? 'left-0 w-24' : 'right-0 w-24'} bg-black/25 z-[2000] transition-all`}
        />
      )}
      <TopBar panelMode={panelMode} setPanelMode={setPanelMode} panelTab={panelTab} setPanelTab={setPanelTab} />

      <ImportBanner />

      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {libraryOpen && !narrow && librarySide === 'left' && <div className="flex shrink-0 h-full order-0">{library}</div>}
        {libraryOpen && narrow && (
          <>
            <div className="absolute inset-0 z-30 bg-black/40" onClick={closeLibraryIfNarrow} />
            <div className={`absolute inset-y-0 z-40 bg-[var(--bg)] ${librarySide === 'left' ? 'left-0' : 'right-0'}`}>{library}</div>
          </>
        )}

        {/* Main column: Canvas + optional split panel */}
        <div className="relative flex flex-col flex-1 min-h-0 overflow-hidden order-1">
          <div className="flex-1 relative flex min-h-0 overflow-hidden">
            <div className="relative flex-1 min-w-0 min-h-0">
              <Canvas />
            </div>
            <Dock narrow={narrow} />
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
                panelTab={panelTab}
                setPanelTab={setPanelTab}
                onClose={() => setPanelMode('collapsed')}
                onToggleExpand={() => setPanelMode('modal')}
              />
            </div>
          )}
        </div>

        {libraryOpen && !narrow && librarySide === 'right' && <div className="flex shrink-0 h-full order-2">{library}</div>}
      </div>

      {/* Modal timing diagram (rendered outside layout flow) */}
      {panelMode === 'modal' && (
        <TimingDiagram
          mode="modal"
          panelTab={panelTab}
          setPanelTab={setPanelTab}
          onClose={() => setPanelMode('collapsed')}
          onToggleExpand={() => setPanelMode('split')}
        />
      )}

    </div>
  );
}
