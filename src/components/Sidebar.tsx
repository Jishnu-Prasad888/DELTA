import React, { useState, useCallback } from 'react';
import type { GateKind } from '../model/types';
import { getCustomComponentDefs, BUILTIN_COMPONENT_DEFS } from '../model/types';
import { useStore } from '../store';
import { AddComponentModal } from './AddComponentModal';

interface PaletteItem {
  kind: GateKind;
  label: string;
  icon: React.ReactNode;
  custom?: boolean;
}

const BUILTIN_PALETTE: PaletteItem[] = [
  { kind: 'INPUT',  label: 'Input',  icon: <InputIcon /> },
  { kind: 'OUTPUT', label: 'Output', icon: <OutputIcon /> },
  { kind: 'CLOCK',  label: 'Clock',  icon: <ClockIcon /> },
  { kind: 'AND',    label: 'AND',    icon: <AndIcon /> },
  { kind: 'OR',     label: 'OR',     icon: <OrIcon /> },
  { kind: 'NOT',    label: 'NOT',    icon: <NotIcon /> },
];

interface SidebarProps {
  onClose?: () => void;
}

export function Sidebar({ onClose }: SidebarProps) {
  const { setTool, interaction } = useStore(s => ({
    setTool: s.setTool,
    interaction: s.interaction,
  }));
  const addComponent = useStore(s => s.addComponent);

  const [showAddModal, setShowAddModal]   = useState(false);
  const [customItems, setCustomItems]     = useState<PaletteItem[]>([]);
  const [expandCustom, setExpandCustom]   = useState(true);
  const [expandTools, setExpandTools]     = useState(true);
  const [expandBuiltin, setExpandBuiltin] = useState(true);
  const [expandShortcuts, setExpandShortcuts] = useState(true);

  const [sidebarWidth, setSidebarWidth] = useState(208);
  const draggingRef = React.useRef(false);
  const startXRef   = React.useRef(0);
  const startWRef   = React.useRef(208);

  const onDragStart = useCallback((e: React.MouseEvent) => {
    draggingRef.current = true;
    startXRef.current   = e.clientX;
    startWRef.current   = sidebarWidth;
    e.preventDefault();
  }, [sidebarWidth]);

  React.useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      const delta = e.clientX - startXRef.current;
      setSidebarWidth(Math.max(140, Math.min(400, startWRef.current + delta)));
    };
    const onUp = () => { draggingRef.current = false; };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup',   onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup',   onUp);
    };
  }, []);

  const handleDragStart = useCallback((e: React.DragEvent, kind: GateKind) => {
    e.dataTransfer.setData('application/x-logisim-component', kind);
    e.dataTransfer.setData('text/plain', kind);
    e.dataTransfer.effectAllowed = 'copy';
  }, []);

  const handleModalClose = useCallback(() => {
    setShowAddModal(false);
    // Refresh custom palette from registry
    const defs = getCustomComponentDefs();
    setCustomItems(
      Object.values(defs).map(def => ({
        kind: def.kind,
        label: def.kind,
        icon: <CustomIcon label={def.kind} inputs={def.inputs.length} outputs={def.outputs.length} />,
        custom: true,
      }))
    );
    setExpandCustom(true);
  }, []);

  const handleToolClick = useCallback((toolId: 'select' | 'wire' | 'pan') => {
    setTool(toolId);
    onClose?.();
  }, [setTool, onClose]);

  const activeTool = interaction.tool;

  return (
    <>
      <aside 
        style={{ width: sidebarWidth }}
        className="flex flex-col h-full bg-[#0d1117] border-r border-[#1e2a3a] flex-shrink-0 select-none overflow-y-auto relative"
      >
        <div
          onMouseDown={onDragStart}
          className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-blue-600/40 z-10 transition-colors hidden md:block"
        />

        {/* ── Mobile close button ───────────────────────────────────────────── */}
        <div className="md:hidden flex items-center justify-between px-3 py-2 border-b border-[#1e2a3a]">
          <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Panel</span>
          <button
            onClick={onClose}
            className="w-6 h-6 flex items-center justify-center rounded text-slate-500 hover:text-slate-200 hover:bg-[#1e2a3a] transition-colors"
          >
            ×
          </button>
        </div>

        {/* ── Tool buttons ─────────────────────────────────────────────────── */}
        <div className="p-3 border-b border-[#1e2a3a]">
          <button
            onClick={() => setExpandTools(v => !v)}
            className="flex w-full items-center justify-between text-[10px] font-mono text-slate-600 hover:text-slate-400 uppercase tracking-widest mb-2 transition-colors"
          >
            <span>Tools</span>
            <span>{expandTools ? '▾' : '▸'}</span>
          </button>
          {expandTools && (
            <div className="flex gap-1">
              {([
                { id: 'select', label: '↖ Select', key: 'V' },
                { id: 'wire',   label: '⌇ Wire',   key: 'W' },
                { id: 'pan',    label: '✥ Pan',    key: 'H' },
              ] as const).map(tool => (
                <button
                  key={tool.id}
                  title={`${tool.id} (${tool.key})`}
                  onClick={() => handleToolClick(tool.id)}
                  className={`flex-1 py-1.5 rounded text-[10px] font-mono capitalize transition-all ${
                    activeTool === tool.id
                      ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/30'
                      : 'bg-[#0a0d12] text-slate-500 hover:text-slate-200 hover:bg-[#1e2a3a]'
                  }`}
                >
                  {tool.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ── Built-in component palette ────────────────────────────────────── */}
        <div className="p-3 border-b border-[#1e2a3a]">
          <button
            onClick={() => setExpandBuiltin(v => !v)}
            className="flex w-full items-center justify-between text-[10px] font-mono text-slate-600 hover:text-slate-400 uppercase tracking-widest mb-2 transition-colors"
          >
            <span>Built-in</span>
            <span>{expandBuiltin ? '▾' : '▸'}</span>
          </button>
          {expandBuiltin && (
            <div className="grid grid-cols-2 gap-1.5">
              {BUILTIN_PALETTE.map(item => (
                <PaletteCard
                  key={item.kind}
                  item={item}
                  onDragStart={handleDragStart}
                  onClick={() => {
                    addComponent(item.kind, { x: 10, y: 10 });
                    onClose?.();
                  }}
                />
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 min-h-[1rem]" />

        {/* ── Custom components ────────────────────────────────────────────── */}
        <div className="border-t border-[#1e2a3a]">
          <div className="p-3">
            <div className="flex items-center justify-between mb-2">
              <button
                onClick={() => setExpandCustom(v => !v)}
                className="flex w-full items-center justify-between text-[10px] font-mono text-slate-600 hover:text-slate-400 uppercase tracking-widest transition-colors"
              >
                <span>Custom ({customItems.length})</span>
                <span>{expandCustom ? '▾' : '▸'}</span>
              </button>
            </div>

            {expandCustom && (
              <>
                {customItems.length > 0 && (
                  <div className="grid grid-cols-2 gap-1.5 mb-2">
                    {customItems.map(item => (
                      <PaletteCard
                        key={item.kind}
                        item={item}
                        onDragStart={handleDragStart}
                        onClick={() => addComponent(item.kind, { x: 10, y: 10 })}
                      />
                    ))}
                  </div>
                )}

                {customItems.length === 0 && (
                  <p className="text-[10px] font-mono text-slate-700 italic mb-2">
                    No custom components yet.
                  </p>
                )}

                {/* Add component button */}
                <button
                  onClick={() => setShowAddModal(true)}
                  className="w-full py-2 rounded border border-dashed border-[#2a3a4a] hover:border-blue-500/50 hover:bg-blue-950/20 text-[10px] font-mono text-slate-600 hover:text-blue-400 transition-all flex items-center justify-center gap-1.5"
                >
                  <span className="text-sm leading-none">+</span>
                  <span>New Component</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* ── Keyboard shortcuts (hidden on very small heights) ─────────────── */}
        <div className="p-3 border-t border-[#1e2a3a] hidden sm:block">
          <button
            onClick={() => setExpandShortcuts(v => !v)}
            className="flex w-full items-center justify-between text-[10px] font-mono text-slate-600 hover:text-slate-400 uppercase tracking-widest mb-2 transition-colors"
          >
            <span>Shortcuts</span>
            <span>{expandShortcuts ? '▾' : '▸'}</span>
          </button>
          {expandShortcuts && (
            <div className="space-y-1 text-[10px] font-mono text-slate-600">
              {[
                ['Select', 'V'], ['Wire', 'W'], ['Pan', 'H'],
                ['Delete', 'Del'], ['Cancel / Esc', 'Esc'],
                ['Undo', '⌘Z'], ['Redo', '⌘Y'],
                ['Backspace (wire)', '←'],
              ].map(([action, key]) => (
                <div key={action} className="flex justify-between items-center">
                  <span>{action}</span>
                  <kbd className="bg-[#0a0d12] px-1.5 py-0.5 rounded border border-[#1e2a3a] text-slate-500">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>

      {showAddModal && <AddComponentModal onClose={handleModalClose} />}
    </>
  );
}

// ─── Palette card ─────────────────────────────────────────────────────────────
interface PaletteCardProps {
  item: PaletteItem;
  onDragStart: (e: React.DragEvent, kind: GateKind) => void;
  onClick: () => void;
}

function PaletteCard({ item, onDragStart, onClick }: PaletteCardProps) {
  return (
    <button
      draggable
      onDragStart={e => onDragStart(e, item.kind)}
      onClick={onClick}
      title={`${item.label} — drag to canvas or click to place`}
      className="flex flex-col items-center gap-1 p-2 rounded bg-[#0a0d12] hover:bg-[#1e2a3a] border border-[#1e2a3a] hover:border-blue-500/40 transition-all group cursor-grab active:cursor-grabbing"
    >
      <div className="w-8 h-8 flex items-center justify-center text-blue-400 group-hover:scale-110 transition-transform">
        {item.icon}
      </div>
      <span className="text-[9px] font-mono text-slate-500 group-hover:text-slate-200 truncate w-full text-center">
        {item.label}
      </span>
    </button>
  );
}

// ─── SVG icons ───────────────────────────────────────────────────────────────
function AndIcon() {
  return (
    <svg viewBox="0 0 24 16" className="w-8 h-6 fill-none stroke-current stroke-[1.5]">
      <path d="M4 2 H12 A8 8 0 0 1 12 14 H4 Z" />
      <line x1="0" y1="5"  x2="4" y2="5" />
      <line x1="0" y1="11" x2="4" y2="11" />
      <line x1="20" y1="8" x2="24" y2="8" />
    </svg>
  );
}
function OrIcon() {
  return (
    <svg viewBox="0 0 24 16" className="w-8 h-6 fill-none stroke-current stroke-[1.5]">
      <path d="M4 2 Q8 2 16 8 Q8 14 4 14 Q7 8 4 2 Z" />
      <line x1="0" y1="5"  x2="6" y2="5" />
      <line x1="0" y1="11" x2="6" y2="11" />
      <line x1="16" y1="8" x2="24" y2="8" />
    </svg>
  );
}
function NotIcon() {
  return (
    <svg viewBox="0 0 24 16" className="w-8 h-6 fill-none stroke-current stroke-[1.5]">
      <path d="M4 2 L16 8 L4 14 Z" />
      <circle cx="18" cy="8" r="2" />
      <line x1="0" y1="8"  x2="4" y2="8" />
      <line x1="20" y1="8" x2="24" y2="8" />
    </svg>
  );
}
function InputIcon() {
  return (
    <svg viewBox="0 0 24 16" className="w-8 h-6 fill-none stroke-current stroke-[1.5]">
      <rect x="2" y="3" width="16" height="10" rx="2" />
      <line x1="18" y1="8" x2="24" y2="8" />
    </svg>
  );
}
function OutputIcon() {
  return (
    <svg viewBox="0 0 24 16" className="w-8 h-6 fill-none stroke-current stroke-[1.5]">
      <circle cx="12" cy="8" r="6" />
      <circle cx="12" cy="8" r="3" className="fill-current opacity-30" />
      <line x1="0" y1="8" x2="6" y2="8" />
    </svg>
  );
}
function ClockIcon() {
  return (
    <svg viewBox="0 0 24 16" className="w-8 h-6 fill-none stroke-current stroke-[1.5]">
      <rect x="2" y="3" width="16" height="10" rx="2" />
      <polyline points="5,10 5,6 8,6 8,10 11,10 11,6 14,6 14,10" strokeLinejoin="round" />
      <line x1="18" y1="8" x2="24" y2="8" />
    </svg>
  );
}
function CustomIcon({ label, inputs, outputs }: { label: string; inputs: number; outputs: number }) {
  return (
    <svg viewBox="0 0 28 20" className="w-8 h-6 fill-none stroke-current stroke-[1.5]">
      <rect x="6" y="2" width="16" height="16" rx="3" />
      {Array.from({ length: inputs }).map((_, i) => (
        <line key={i} x1="0" y1={4 + (12 / (inputs + 1)) * (i + 1)}
          x2="6" y2={4 + (12 / (inputs + 1)) * (i + 1)} />
      ))}
      {Array.from({ length: outputs }).map((_, i) => (
        <line key={i} x1="22" y1={4 + (12 / (outputs + 1)) * (i + 1)}
          x2="28" y2={4 + (12 / (outputs + 1)) * (i + 1)} />
      ))}
    </svg>
  );
}
