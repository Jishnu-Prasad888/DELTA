import React from 'react';
import type { GateKind } from '../model/types';
import { useStore } from '../store';

interface PaletteItem {
  kind: GateKind;
  label: string;
  icon: React.ReactNode;
  shortcut?: string;
}

const PALETTE_ITEMS: PaletteItem[] = [
  { kind: 'INPUT',  label: 'Input',  icon: <InputIcon />,  shortcut: 'I' },
  { kind: 'OUTPUT', label: 'Output', icon: <OutputIcon />, shortcut: 'O' },
  { kind: 'CLOCK',  label: 'Clock',  icon: <ClockIcon /> },
  { kind: 'AND',    label: 'AND',    icon: <AndIcon /> },
  { kind: 'OR',     label: 'OR',     icon: <OrIcon /> },
  { kind: 'NOT',    label: 'NOT',    icon: <NotIcon /> },
];

export function Sidebar() {
  const { setTool, interaction } = useStore(s => ({
    setTool: s.setTool,
    interaction: s.interaction,
  }));
  const addComponent = useStore(s => s.addComponent);

  const handleDragStart = (e: React.DragEvent, kind: GateKind) => {
    e.dataTransfer.setData('component-kind', kind);
  };

  const activeTool = interaction.tool;

  return (
    <aside className="flex flex-col h-full bg-panel border-r border-border w-52 flex-shrink-0">
      {/* Tools */}
      <div className="p-3 border-b border-border">
        <p className="text-xs font-mono text-slate-500 uppercase tracking-widest mb-2">Tools</p>
        <div className="flex gap-1.5">
          {(['select', 'wire', 'pan'] as const).map(tool => (
            <button
              key={tool}
              onClick={() => setTool(tool)}
              className={`flex-1 py-1.5 rounded text-xs font-mono capitalize transition-colors ${
                activeTool === tool
                  ? 'bg-accent text-white'
                  : 'bg-surface text-slate-400 hover:text-slate-200 hover:bg-border'
              }`}
            >
              {tool === 'select' ? '↖ V' : tool === 'wire' ? '⌇ W' : '✥ H'}
            </button>
          ))}
        </div>
      </div>

      {/* Component palette */}
      <div className="p-3 flex-1 overflow-y-auto">
        <p className="text-xs font-mono text-slate-500 uppercase tracking-widest mb-2">Components</p>
        <div className="grid grid-cols-2 gap-1.5">
          {PALETTE_ITEMS.map(item => (
            <PaletteCard
              key={item.kind}
              item={item}
              onDragStart={handleDragStart}
              onClick={() => {
                // Place at default position (center-ish of canvas)
                addComponent(item.kind, { x: 10, y: 10 });
              }}
            />
          ))}
        </div>
      </div>

      {/* Keyboard shortcuts */}
      <div className="p-3 border-t border-border">
        <p className="text-xs font-mono text-slate-500 uppercase tracking-widest mb-1.5">Shortcuts</p>
        <div className="space-y-0.5 text-xs font-mono text-slate-500">
          <div className="flex justify-between"><span>Select</span><kbd className="bg-surface px-1 rounded">V</kbd></div>
          <div className="flex justify-between"><span>Wire</span><kbd className="bg-surface px-1 rounded">W</kbd></div>
          <div className="flex justify-between"><span>Pan</span><kbd className="bg-surface px-1 rounded">H</kbd></div>
          <div className="flex justify-between"><span>Delete</span><kbd className="bg-surface px-1 rounded">Del</kbd></div>
          <div className="flex justify-between"><span>Escape</span><kbd className="bg-surface px-1 rounded">Esc</kbd></div>
        </div>
      </div>
    </aside>
  );
}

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
      className="flex flex-col items-center gap-1 p-2 rounded bg-surface hover:bg-border border border-border hover:border-accent/50 transition-all group cursor-pointer"
    >
      <div className="w-8 h-8 flex items-center justify-center text-accent group-hover:scale-110 transition-transform">
        {item.icon}
      </div>
      <span className="text-xs font-mono text-slate-400 group-hover:text-slate-200">{item.label}</span>
    </button>
  );
}

// ─── SVG icons for each gate ──────────────────────────────────────────────────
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
