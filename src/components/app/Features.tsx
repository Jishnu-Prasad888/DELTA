// The saved-circuit switcher and the banner offering to move local work into
// an account.

import React, { useState } from 'react';
import { Check, ChevronDown, FilePlus2, Pencil, Plus, Trash2 } from 'lucide-react';
import { Menu } from './Menu';
import { useStore } from '../../store';
import { useProjectStore } from '../../store/projectStore';
import { useAccountStore } from '../../store/accountStore';
import { EXAMPLES } from '../../model/examples';
import { deserializeNetlist } from '../../model/netlist';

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

export function ProjectMenu() {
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
      className={`btn btn-outline ${saveState === 'error' ? 'text-[var(--danger)]' : ''}`}
      label={<><span className="truncate max-w-[28px] min-[400px]:max-w-[56px] md:max-w-[110px]">{name}</span><ChevronDown size={14} className="shrink-0" /></>}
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
