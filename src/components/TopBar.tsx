// The single application bar: circuit and menus on the left, simulation
// controls in the middle, panels and account on the right. It never wraps;
// labels drop away as the window narrows.

import React, { lazy, Suspense, useState } from 'react';
import { Check, CircleUser, Ellipsis, PanelLeft, Redo2, Undo2, Waypoints } from 'lucide-react';
import { useStore } from '../store';
import { useUiStore } from '../store/uiStore';
import { useSimStore } from '../store/simStore';
import { useProjectStore } from '../store/projectStore';
import { useAccountStore } from '../store/accountStore';
import { serializeGraph, deserializeGraph } from '../model/serialization';
import { serializeNetlist, deserializeNetlist, isNetlistFormat } from '../model/netlist';
import { EXAMPLE_CIRCUIT } from '../model/example';
import { Menu } from './app/Menu';
import { ProjectMenu } from './app/Features';
import { AccountDialog } from './app/AccountDialog';
import { DOCK_TABS, openCode } from './app/Dock';
import { AddComponentModal } from './AddComponentModal';
import { ShortcutsModal } from './ShortcutsModal';
import { SimControls } from './SimToolbar';
import { demo } from '../demo/mode';
import type { PanelMode, PanelTab } from './TimingDiagram';

// Optional, so it is only downloaded when first opened.
const VisualizeView = lazy(() => import('../visualize/VisualizeView').then((m) => ({ default: m.VisualizeView })));

interface Props {
  panelMode: PanelMode;
  setPanelMode: (m: PanelMode) => void;
  panelTab: PanelTab;
  setPanelTab: (t: PanelTab) => void;
}

export function TopBar(props: Props) {
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showAddComponent, setShowAddComponent] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [showVisualize, setShowVisualize] = useState(false);
  const user = useAccountStore((s) => s.user);
  const { dockOpen, dockTab, libraryOpen, set } = useUiStore();
  const canUndo = useStore((s) => s.canUndo);
  const canRedo = useStore((s) => s.canRedo);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);

  const menus = {
    file: (close: () => void) => <FileItems close={close} onNewComponent={() => setShowAddComponent(true)} />,
    edit: (close: () => void) => <EditItems close={close} />,
    view: (close: () => void) => <ViewItems close={close} onShortcuts={() => setShowShortcuts(true)} onVisualize={() => setShowVisualize(true)} />,
  };

  return (
    <header className="clay-panel relative z-50 flex items-center gap-1 sm:gap-2 mx-2 sm:mx-3 mt-2 sm:mt-3 mb-2 sm:mb-3 h-14 shrink-0 px-1 sm:px-2">
      <div className="flex items-center gap-1 min-w-0">
        <button className={`btn btn-icon ${libraryOpen ? 'btn-active' : ''}`} title="Parts library" aria-label="Parts library" aria-pressed={libraryOpen} onClick={() => set({ libraryOpen: !libraryOpen })}>
          <PanelLeft size={16} />
        </button>
        <span className="hidden md:block px-1 text-[15px] font-bold tracking-tight whitespace-nowrap select-none">◈ DELTA</span>
        <span className="bar-divider hidden md:block" />
        <ProjectMenu />
        <nav className="hidden lg:flex items-center">
          <Menu title="File" label={<>File</>} width={230}>{menus.file}</Menu>
          <Menu title="Edit" label={<>Edit</>} width={230}>{menus.edit}</Menu>
          <Menu title="View" label={<>View</>} width={230}>{menus.view}</Menu>
        </nav>
        <div className="lg:hidden">
          <Menu title="File, edit and view" className="btn btn-icon" label={<Ellipsis size={16} />} width={230}>
            {(close) => (
              <div className="max-h-[70vh] overflow-y-auto">
                {menus.file(close)}<hr className="menu-sep" />{menus.edit(close)}<hr className="menu-sep" />{menus.view(close)}
                <div className="sm:hidden">
                  <hr className="menu-sep" />
                  <Item label="Step one tick" onClick={() => { close(); useSimStore.getState().step(); }} />
                  <Item label="Reset simulation" onClick={() => { close(); useSimStore.getState().reset(); }} />
                  <Item label={user ? `Account (${user.username})` : 'Sign in'} onClick={() => { close(); setShowAccount(true); }} />
                </div>
              </div>
            )}
          </Menu>
        </div>
        <div className="hidden lg:flex items-center">
          <span className="bar-divider" />
          <button className="btn btn-icon" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} onClick={undo}><Undo2 size={16} /></button>
          <button className="btn btn-icon" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!canRedo} onClick={redo}><Redo2 size={16} /></button>
        </div>
      </div>

      <div className="flex-1 flex justify-center min-w-0">
        <SimControls {...props} />
      </div>

      <div className="flex items-center sm:gap-1 shrink-0">
        <button className="btn hidden lg:inline-flex" title="Visualize: watch signals travel" aria-label="Visualize" onClick={() => setShowVisualize(true)}>
          <Waypoints size={16} /><span className="hidden 2xl:inline">Visualize</span>
        </button>
        {DOCK_TABS.map((t) => {
          const active = dockOpen && dockTab === t.id;
          return (
            <button key={t.id} className={`btn px-1.5 min-[440px]:px-2.5 ${active ? 'btn-active' : ''}`} title={t.label} aria-label={t.label} aria-pressed={active} onClick={() => set({ dockOpen: !active, dockTab: t.id })}>
              {t.icon}<span className="hidden min-[1360px]:inline">{t.label}</span>
            </button>
          );
        })}
        {!demo() && <span className="bar-divider hidden sm:block" />}
        {!demo() && <button className="btn hidden sm:inline-flex" title={user ? `Signed in as ${user.username}` : 'Sign in'} aria-label={user ? 'Account' : 'Sign in'} onClick={() => setShowAccount(true)}>
          <CircleUser size={16} />
          <span className="hidden 2xl:inline max-w-[100px] truncate">{user ? user.username : 'Sign in'}</span>
        </button>}
      </div>

      {showAccount && <AccountDialog onClose={() => setShowAccount(false)} />}
      {showAddComponent && <AddComponentModal onClose={() => setShowAddComponent(false)} />}
      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}
      {showVisualize && (
        <Suspense fallback={null}>
          <VisualizeView onClose={() => setShowVisualize(false)} />
        </Suspense>
      )}
    </header>
  );
}

function Item({ label, hint, checked, danger, disabled, onClick }: { label: string; hint?: string; checked?: boolean; danger?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button className={`menu-item ${danger ? '!text-[var(--danger)]' : ''}`} disabled={disabled} onClick={onClick} {...(checked === undefined ? {} : { role: 'menuitemcheckbox', 'aria-checked': checked })}>
      <Check size={14} className={checked ? '' : 'invisible'} />
      <span className="flex-1">{label}</span>
      {hint && <span className="text-[10px] font-mono text-[var(--muted)]">{hint}</span>}
    </button>
  );
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

/** Asks for a .circuit or .json file and puts it on the canvas. */
function importFile() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,.circuit';
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file) return;
    void file.text().then((text) => {
      try {
        useStore.getState().loadGraph(isNetlistFormat(text) ? deserializeNetlist(text) : deserializeGraph(text));
      } catch (err) {
        alert('Invalid circuit file: ' + err);
      }
    });
  };
  input.click();
}

function FileItems({ close, onNewComponent }: { close: () => void; onNewComponent: () => void }) {
  const run = (fn: () => void) => () => { close(); fn(); };
  const graph = () => useStore.getState().graph;
  return (
    <>
      <Item label="New circuit" onClick={run(() => { const { projects, create } = useProjectStore.getState(); void create(`Circuit ${projects.length + 1}`); })} />
      <Item label="New component…" onClick={run(onNewComponent)} />
      <Item label="Load example" onClick={run(() => useStore.getState().loadGraph(deserializeGraph(JSON.stringify(EXAMPLE_CIRCUIT))))} />
      <hr className="menu-sep" />
      <Item label="Import…" onClick={run(importFile)} />
      <Item label="Export netlist" hint=".circuit" onClick={run(() => download('circuit.circuit', serializeNetlist(graph(), 'circuit')))} />
      <Item label="Export full JSON" hint=".json" onClick={run(() => download('circuit.json', serializeGraph(graph(), 'circuit')))} />
    </>
  );
}

function EditItems({ close }: { close: () => void }) {
  const run = (fn: () => void) => () => { close(); fn(); };
  const { canUndo, canRedo, undo, redo, removeSelected, duplicateSelected, resetGraph } = useStore.getState();
  const { selectedComponentIds, selectedWireIds } = useStore.getState().selection;
  const nothing = selectedComponentIds.size + selectedWireIds.size === 0;
  return (
    <>
      <Item label="Undo" hint="Ctrl+Z" disabled={!canUndo} onClick={run(undo)} />
      <Item label="Redo" hint="Ctrl+Y" disabled={!canRedo} onClick={run(redo)} />
      <hr className="menu-sep" />
      <Item label="Duplicate" hint="Ctrl+D" disabled={selectedComponentIds.size === 0} onClick={run(duplicateSelected)} />
      <Item label="Delete selected" hint="Del" disabled={nothing} onClick={run(removeSelected)} />
      <Item label="Find in code" hint="Ctrl+F" onClick={run(openCode)} />
      <hr className="menu-sep" />
      <Item label="Clear canvas" danger onClick={run(resetGraph)} />
    </>
  );
}

function ViewItems({ close, onShortcuts, onVisualize }: { close: () => void; onShortcuts: () => void; onVisualize: () => void }) {
  const theme = useStore((s) => s.theme);
  const { libraryOpen, librarySide, set } = useUiStore();
  return (
    <>
      <Item label="Visualize signal flow" onClick={() => { close(); onVisualize(); }} />
      <hr className="menu-sep" />
      <Item label="Parts library" checked={libraryOpen} onClick={() => set({ libraryOpen: !libraryOpen })} />
      <Item label="Library on the right" checked={librarySide === 'right'} onClick={() => set({ librarySide: librarySide === 'right' ? 'left' : 'right' })} />
      <Item label="Dark theme" checked={theme === 'dark'} onClick={() => useStore.getState().setTheme(theme === 'dark' ? 'light' : 'dark')} />
      <hr className="menu-sep" />
      <Item label="Keyboard shortcuts" onClick={() => { close(); onShortcuts(); }} />
    </>
  );
}
