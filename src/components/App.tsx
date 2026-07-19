import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Toolbar } from './Toolbar';
import { Sidebar } from './Sidebar';
import { Canvas } from './Canvas';
import { TimingDiagram, type PanelMode, type PanelTab } from './TimingDiagram';
import { CodeEditorModal } from './CodeEditorModal';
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
  const [codeEditorMode, setCodeEditorMode] = useState<'closed' | 'modal' | 'split'>('split');
  const [codeSplitWidth, setCodeSplitWidth] = useState(520);
  const [codeMinWidth, setCodeMinWidth] = useState(360);
  const [collapsedPanel, setCollapsedPanel] = useState<'none' | 'canvas' | 'code'>('none');
  const [sidebarSide, setSidebarSide] = useState<'left' | 'right'>('left');
  const [dockPreview, setDockPreview] = useState<'left' | 'right' | null>(null);
  const [panelTab, setPanelTab] = useState<PanelTab>('timing');
  const draggingRef = useRef(false);
  const startYRef   = useRef(0);
  const startHRef   = useRef(DEFAULT_PANEL_H);
  const splitDraggingRef = useRef(false);
  const splitStartXRef   = useRef(0);
  const splitStartWRef   = useRef(520);
  const codeMinWidthRef  = useRef(360);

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

  // Drag-to-resize code split panel
  useEffect(() => {
    codeMinWidthRef.current = codeMinWidth;
    setCodeSplitWidth(w => Math.max(codeMinWidth, w));
  }, [codeMinWidth]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!splitDraggingRef.current) return;
      const delta = splitStartXRef.current - e.clientX;
      const next = Math.max(
        codeMinWidthRef.current,
        Math.min(
          Math.min(window.innerWidth - 260, 1100),
          splitStartWRef.current + delta
        ),
      );
      setCodeSplitWidth(next);
    };
    const onUp = () => { splitDraggingRef.current = false; };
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

  // Keyboard shortcut: Ctrl + ` opens split code editor
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        e.preventDefault();
        setCodeEditorMode('split');
        setCollapsedPanel('none');
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const handleSplitDragStart = useCallback((e: React.MouseEvent) => {
    splitDraggingRef.current = true;
    splitStartXRef.current   = e.clientX;
    splitStartWRef.current   = codeSplitWidth;
    e.preventDefault();
  }, [codeSplitWidth]);

  const toggleCollapse = useCallback((panel: 'canvas' | 'code') => {
    setCollapsedPanel(prev => (prev === panel ? 'none' : panel));
    if (panel === 'canvas') setCodeEditorMode('split');
  }, []);

  const openCodeSplit = useCallback(() => {
    setCodeEditorMode('split');
    setCollapsedPanel('none');
  }, []);

  const closeCodeEditor = useCallback(() => {
    setCodeEditorMode('closed');
  }, []);

  const showSplit = codeEditorMode === 'split';
  const canvasCollapsed = collapsedPanel === 'canvas';
  const codeCollapsed = collapsedPanel === 'code';

  return (
    <div className={`flex flex-col h-screen w-screen overflow-hidden text-[var(--text)] font-ui theme-${theme}`}>

      {/* Dock preview overlay */}
      {dockPreview && (
        <div
          className={`pointer-events-none fixed inset-y-0 ${dockPreview === 'left' ? 'left-0 w-24' : 'right-0 w-24'} bg-black/25 z-[2000] transition-all`}
        />
      )}
      {/* Pass panelMode state down into Toolbar via the dedicated export */}
      <Toolbar
        panelMode={panelMode}
        setPanelMode={setPanelMode}
        panelTab={panelTab}
        setPanelTab={setPanelTab}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen(v => !v)}
        onOpenCodeModal={openCodeSplit}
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
            <div className={`fixed inset-y-0 ${sidebarSide === 'left' ? 'left-0' : 'right-0'} top-10 z-30 md:hidden`}>
              <Sidebar
                onClose={() => setSidebarOpen(false)}
                onRequestDock={setSidebarSide}
                onDockHover={setDockPreview}
              />
            </div>
          </>
        )}

        {/* ── Desktop: sidebar as a normal in-flow flex column ──────────────── */}
        {sidebarSide === 'left' && (
        <div className="hidden md:flex flex-shrink-0 h-full order-0">
            <Sidebar onClose={() => setSidebarOpen(false)} onRequestDock={setSidebarSide} onDockHover={setDockPreview} />
          </div>
        )}

        {/* Main column: Canvas + optional split panel */}
        <div className="flex flex-col flex-1 min-h-0 overflow-hidden order-1">
          {/* Canvas / Code split area */}
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {showSplit ? (
              <div className="flex flex-1 min-h-0 overflow-hidden">
                <div
                  className="relative min-h-0"
                  style={{
                    flex: canvasCollapsed ? '0 0 52px' : '1 1 0%',
                    minWidth: canvasCollapsed ? 52 : 200,
                  }}
                >
                  {!canvasCollapsed && (
                    <div className="absolute top-2 right-2 z-20">
                      <button
                        onClick={() => toggleCollapse('canvas')}
                        className="clay-button px-2 py-1 text-[10px]"
                        title="Collapse canvas"
                      >
                        Collapse
                      </button>
                    </div>
                  )}
                  {!canvasCollapsed && <Canvas />}
                  {canvasCollapsed && (
                    <div className="h-full w-full flex items-center justify-center">
                      <button
                        onClick={() => toggleCollapse('canvas')}
                        className="clay-button px-2 py-1 text-[10px]"
                        style={{ writingMode: 'vertical-rl' }}
                        title="Expand canvas"
                      >
                        Expand Canvas
                      </button>
                    </div>
                  )}
                </div>

                {/* Split handle */}
                <div
                  onMouseDown={handleSplitDragStart}
                  className="w-1.5 cursor-col-resize bg-[var(--border)] hover:bg-[var(--border-strong)] transition-colors"
                  title="Drag to resize code editor"
                />

                <div
                  className="relative min-h-0"
                  style={{
                    flex: codeCollapsed ? '0 0 52px' : (canvasCollapsed ? '1 1 100%' : undefined),
                    width: codeCollapsed ? 52 : (canvasCollapsed ? '100%' as any : Math.max(codeMinWidth, codeSplitWidth)),
                    minWidth: codeCollapsed ? 52 : codeMinWidth,
                    maxWidth: codeCollapsed ? 52 : (canvasCollapsed ? '100%' : '70vw'),
                  }}
                >
                  <CodeEditorModal
                    mode="split"
                    isOpen={codeEditorMode === 'split'}
                    onClose={closeCodeEditor}
                    onRequestSplit={openCodeSplit}
                    collapsed={codeCollapsed}
                    onToggleCollapse={() => toggleCollapse('code')}
                    onMinWidthChange={setCodeMinWidth}
                  />
                </div>
              </div>
            ) : (
              <Canvas />
            )}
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
              />
            </div>
          )}
        </div>

        {sidebarSide === 'right' && (
          <div className="hidden md:flex flex-shrink-0 h-full order-2">
            <Sidebar onClose={() => setSidebarOpen(false)} onRequestDock={setSidebarSide} onDockHover={setDockPreview} />
          </div>
        )}
      </div>

      {/* Modal timing diagram (rendered outside layout flow) */}
      {panelMode === 'modal' && (
        <TimingDiagram
          mode="modal"
          panelTab={panelTab}
          setPanelTab={setPanelTab}
          onClose={() => setPanelMode('collapsed')}
        />
      )}

      {/* Modal code editor */}
      {/* Modal code editor removed; split is default */}
    </div>
  );
}
