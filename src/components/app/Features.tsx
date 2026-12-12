// The additions to the DELTA interface: saved circuits, tutor, analysis and
// accounts. Everything here sits on top of the existing toolbar and canvas.

import React, { useState } from 'react';
import { Check, ChevronDown, CircleUser, FilePlus2, GraduationCap, Pencil, Plus, Table2, Trash2, X } from 'lucide-react';
import { Menu } from './Menu';
import { AccountDialog } from './AccountDialog';
import { TutorPanel } from './TutorPanel';
import { AnalyzePanel } from './AnalyzePanel';
import { useStore } from '../../store';
import { useUiStore, type DockTab } from '../../store/uiStore';
import { useProjectStore } from '../../store/projectStore';
import { useAccountStore } from '../../store/accountStore';
import { EXAMPLES } from '../../model/examples';
import { deserializeNetlist } from '../../model/netlist';

const TOOL_BUTTON = 'btn btn-outline';
const TABS: { id: DockTab; label: string; icon: React.ReactNode }[] = [
  { id: 'tutor', label: 'Tutor', icon: <GraduationCap size={15} /> },
  { id: 'analyze', label: 'Analyze', icon: <Table2 size={15} /> },
];

export function FeatureButtons() {
  const { dockOpen, dockTab, set } = useUiStore();
  const user = useAccountStore((s) => s.user);
  const [account, setAccount] = useState(false);

  return (
    <div className="clay-panel relative z-30 self-start shrink-0 flex items-center gap-1 mx-2 mb-2 p-1 max-w-[calc(100%-1rem)]">
      <ProjectMenu />
      {TABS.map((t) => {
        const active = dockOpen && dockTab === t.id;
        return (
          <button
            key={t.id}
            className={`${TOOL_BUTTON} ${active ? 'ring-2 ring-[var(--border-strong)]' : ''}`}
            aria-pressed={active}
            title={t.label}
            onClick={() => set({ dockOpen: !active, dockTab: t.id })}
          >
            {t.icon}
            <span className="hidden sm:inline">{t.label}</span>
          </button>
        );
      })}
      <button className={TOOL_BUTTON} title={user ? `Signed in as ${user.username}` : 'Sign in'} onClick={() => setAccount(true)}>
        <CircleUser size={15} />
        <span className="hidden xl:inline max-w-[100px] truncate">{user ? user.username : 'Sign in'}</span>
      </button>
      {account && <AccountDialog onClose={() => setAccount(false)} />}
    </div>
  );
}

/** Takes the code editor's column while it is open. */
export function FeaturePanel() {
  const { dockOpen, dockTab, set } = useUiStore();
  if (!dockOpen) return null;
  return (
    <aside aria-label="Tutor and analysis" className="clay-panel h-full flex flex-col overflow-hidden">
      <div className="flex items-center gap-1.5 p-2 border-b border-[var(--border)] shrink-0">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={dockTab === t.id} className={`btn flex-1 ${dockTab === t.id ? 'btn-active' : ''}`} onClick={() => set({ dockTab: t.id })}>
            {t.label}
          </button>
        ))}
        <button className="btn btn-icon" title="Close panel" onClick={() => set({ dockOpen: false })}><X size={15} /></button>
      </div>
      <div className="flex-1 min-h-0 text-[13px]">
        {dockTab === 'tutor' ? <TutorPanel /> : <AnalyzePanel />}
      </div>
    </aside>
  );
}

export function ImportBanner() {
  const { user, localItems, importLocal, dismissImport } = useAccountStore();
  const [error, setError] = useState<string | null>(null);
  if (!user || localItems === 0) return null;
  return (
    <div className="clay-subtle flex flex-wrap items-center gap-2 mx-3 mb-2 px-3 py-1.5 text-[12px]" role="status">
      <span>{localItems} saved item{localItems === 1 ? ' is' : 's are'} only in this browser.</span>
      <button className="btn btn-primary" onClick={() => importLocal().catch((e) => setError(e.message))}>Move into my account</button>
      <button className="btn" onClick={dismissImport}>Not now</button>
      {error && <span style={{ color: 'var(--danger)' }}>{error}</span>}
    </div>
  );
}

function ProjectMenu() {
  const { projects, currentId, name, saveState, error } = useProjectStore();
  const signedIn = useAccountStore((s) => !!s.user);
  const [renaming, setRenaming] = useState<string | null>(null);

  if (renaming !== null) {
    return (
      <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); void useProjectStore.getState().rename(renaming); setRenaming(null); }}>
        <input autoFocus aria-label="Circuit name" className="field !w-40" value={renaming} onChange={(e) => setRenaming(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)} />
        <button className="btn btn-icon" title="Save name"><Check size={15} /></button>
      </form>
    );
  }

  const status = saveState === 'error' ? error ?? 'Not saved' : saveState === 'saving' ? 'Saving…' : signedIn ? 'Saved to account' : 'Saved in browser';
  const create = (title: string, graph?: Parameters<ReturnType<typeof useProjectStore.getState>['create']>[1]) =>
    void useProjectStore.getState().create(title, graph);

  return (
    <Menu
      title={`Circuits: ${name} (${status})`}
      width={280}
      className={`${TOOL_BUTTON} ${saveState === 'error' ? 'text-[var(--danger)]' : ''}`}
      label={<><span className="truncate max-w-[110px]">{name}</span><ChevronDown size={14} className="shrink-0" /></>}
    >
      {(close) => (
        <>
          <p className="px-2 py-1 text-[11px] text-[var(--muted)]">{status}</p>
          <button className="menu-item" onClick={() => { close(); create(`Circuit ${projects.length + 1}`); }}><Plus size={14} /> New circuit</button>
          <button className="menu-item" onClick={() => { close(); setRenaming(name); }}><Pencil size={14} /> Rename this circuit</button>
          <button className="menu-item" onClick={() => { close(); create(`${name} copy`, useStore.getState().graph); }}><FilePlus2 size={14} /> Duplicate</button>
          <hr className="my-1 border-[var(--border)]" />
          <div className="max-h-48 overflow-y-auto">
            {projects.map((p) => (
              <div key={p.id} className="flex items-center gap-1">
                <button className="menu-item min-w-0" onClick={() => { close(); if (p.id !== currentId) void useProjectStore.getState().open(p.id); }}>
                  <Check size={14} className={p.id === currentId ? '' : 'invisible'} />
                  <span className="truncate">{p.name}</span>
                </button>
                <button className="btn btn-icon" title={`Delete ${p.name}`} onClick={() => { if (confirm(`Delete "${p.name}"? This can't be undone.`)) void useProjectStore.getState().remove(p.id); }}>
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
          <hr className="my-1 border-[var(--border)]" />
          <p className="px-2 py-1 text-[11px] text-[var(--muted)]">Start from an example</p>
          {EXAMPLES.map((example) => (
            <button key={example.title} className="menu-item" title={example.about} onClick={() => { close(); create(example.title, deserializeNetlist(JSON.stringify(example.circuit))); }}>
              {example.title}
            </button>
          ))}
        </>
      )}
    </Menu>
  );
}
