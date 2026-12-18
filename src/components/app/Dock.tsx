// The one right-hand panel: netlist code, AI tutor, analysis and board code. The canvas
// keeps the rest of the width, so none of them ever covers another.

import React, { useCallback, useEffect, useState } from 'react';
import { dragResize } from '../../interaction/dragResize';
import { Code2, Cpu, GraduationCap, Table2, X } from 'lucide-react';
import { CodeEditorModal } from '../CodeEditorModal';
import { TutorPanel } from './TutorPanel';
import { AnalyzePanel } from './AnalyzePanel';
import { BoardPanel } from './BoardPanel';
import { useUiStore, type DockTab } from '../../store/uiStore';
import { useProjectStore } from '../../store/projectStore';

export const DOCK_TABS: { id: DockTab; label: string; icon: React.ReactNode }[] = [
  { id: 'code', label: 'Code', icon: <Code2 size={15} /> },
  { id: 'tutor', label: 'Tutor', icon: <GraduationCap size={15} /> },
  { id: 'analyze', label: 'Analyze', icon: <Table2 size={15} /> },
  { id: 'board', label: 'Board', icon: <Cpu size={15} /> },
];

const MIN_WIDTH = 340;
const DEFAULT_WIDTH = 440;
/** Width the canvas column keeps however wide the dock is dragged. */
const CANVAS_ROOM = 520;

export function openCode() {
  useUiStore.getState().set({ dockOpen: true, dockTab: 'code' });
}

export function Dock({ narrow }: { narrow: boolean }) {
  const { dockOpen, dockTab, set } = useUiStore();
  const projectId = useProjectStore((s) => s.currentId);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [codeMin, setCodeMin] = useState(MIN_WIDTH);
  // Mounted on first use, then only hidden, so unsaved edits survive.
  const [codeUsed, setCodeUsed] = useState(false);
  useEffect(() => {
    if (dockOpen && dockTab === 'code') setCodeUsed(true);
  }, [dockOpen, dockTab]);

  const min = dockTab === 'code' ? Math.max(MIN_WIDTH, codeMin) : MIN_WIDTH;
  const shown = Math.max(min, width);

  const startDrag = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    dragResize(e, 'col-resize', (dx) => setWidth(Math.max(MIN_WIDTH, shown - dx)));
  }, [shown]);

  if (!dockOpen && !codeUsed) return null;

  return (
    <aside
      aria-label="Code, tutor, analysis and board code"
      className={`${dockOpen ? 'flex' : 'hidden'} min-h-0 ${narrow ? 'absolute inset-0 z-30 p-2' : 'relative shrink-0 pr-3 pb-3'}`}
      style={narrow ? undefined : { width: shown, maxWidth: `max(${MIN_WIDTH}px, calc(100vw - ${CANVAS_ROOM}px))` }}
    >
      {!narrow && (
        <div onPointerDown={startDrag} className="w-2 shrink-0 cursor-col-resize" title="Drag to resize" />
      )}
      <div className="clay-panel flex-1 min-w-0 flex flex-col overflow-hidden">
        <div className="flex items-center gap-1 p-1.5 border-b border-[var(--border)] shrink-0" role="tablist">
          {DOCK_TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={dockTab === t.id} className={`btn flex-1 ${dockTab === t.id ? 'btn-active' : ''}`} onClick={() => set({ dockTab: t.id })}>
              <span className="hidden min-[420px]:contents">{t.icon}</span> {t.label}
            </button>
          ))}
          <button className="btn btn-icon" title="Close panel" aria-label="Close panel" onClick={() => set({ dockOpen: false })}><X size={15} /></button>
        </div>
        <div className="flex-1 min-h-0 text-[13px]">
          {codeUsed && (
            <div className={dockTab === 'code' ? 'h-full overflow-x-auto' : 'hidden'}>
              <CodeEditorModal key={projectId ?? 'none'} mode="split" isOpen embedded onClose={() => set({ dockOpen: false })} onMinWidthChange={setCodeMin} />
            </div>
          )}
          {dockTab === 'tutor' && <TutorPanel />}
          {dockTab === 'analyze' && <AnalyzePanel />}
          {dockTab === 'board' && <BoardPanel />}
        </div>
      </div>
    </aside>
  );
}
