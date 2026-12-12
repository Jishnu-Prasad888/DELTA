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

const MIN_PANEL_H = 130;
const MAX_PANEL_H = 600;
const DEFAULT_PANEL_H = Math.max(160, Math.min(240, Math.round(window.innerHeight * 0.32)));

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
  const [panelTab, setPanelTab] = useState<PanelTab>('timing');
  const draggingRef = useRef(false);
  const startYRef   = useRef(0);
  const startHRef   = useRef(DEFAULT_PANEL_H);

  // Drag-to-resize the signals drawer
  const onDragStart = useCallback((e: React.PointerEvent) => {
    draggingRef.current = true;
    startYRef.current   = e.clientY;
    // The drawer may be shorter than asked for on a small window.
    startHRef.current   = e.currentTarget.parentElement?.clientHeight ?? panelH;
    e.preventDefault();
  }, [panelH]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      const delta = startYRef.current - e.clientY;
      setPanelH(Math.max(MIN_PANEL_H, Math.min(MAX_PANEL_H, startHRef.current + delta)));
    };
    const onUp = () => { draggingRef.current = false; };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup',   onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup',   onUp);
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
  const library = <Sidebar side={librarySide} onPlaced={closeLibraryIfNarrow} />;

  return (
    <div className={`flex flex-col h-screen w-screen overflow-hidden text-[var(--text)] font-ui theme-${theme}`}>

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

        {/* The signals drawer takes height from the canvas only; the dock keeps its own. */}
        <div className="relative flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden order-1">
          <div className="relative flex-1 min-h-0">
            <Canvas />
          </div>

          {panelMode === 'split' && (
            <div className="flex flex-col shrink-0 px-3 pb-3" style={{ height: panelH, maxHeight: '65%' }}>
              <div onPointerDown={onDragStart} className="h-2 shrink-0 cursor-row-resize" title="Drag to resize the signals panel" />
              <div className="clay-panel flex-1 min-h-0 overflow-hidden">
                <TimingDiagram
                  mode="split"
                  panelTab={panelTab}
                  setPanelTab={setPanelTab}
                  onClose={() => setPanelMode('collapsed')}
                  onToggleExpand={() => setPanelMode('modal')}
                />
              </div>
            </div>
          )}
        </div>

        <div className="contents [&>aside]:order-1">
          <Dock narrow={narrow} />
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
