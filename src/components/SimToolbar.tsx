/**
 * SimToolbar.tsx
 * Simulation controls: Run / Stop / Step / Reset + Clock controls + Input overrides.
 * Rendered in the middle of TopBar.tsx.
 *
 * Placement: src/components/SimToolbar.tsx
 */

import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { Play, Square, StepForward, RefreshCcw, Zap, Waves, ToggleLeft, ChevronDown, Clock3 } from 'lucide-react';
import { useSimStore } from '../store/simStore';
import { useStore } from '../store';
import type { PanelMode, PanelTab } from './TimingDiagram';

interface Props {
  panelMode:    PanelMode;
  setPanelMode: (m: PanelMode) => void;
  panelTab:     PanelTab;
  setPanelTab:  (t: PanelTab) => void;
}

export function SimControls({ panelMode, setPanelMode, panelTab, setPanelTab }: Props) {
  const { running, tick, clockHz, clockState, start, stop, step, reset, manualClockPulse, setClockHz } = useSimStore();
  const graph = useStore(s => s.graph);
  const hasClock = Object.values(graph.components).some(c => c.kind === 'CLOCK');
  const inputComponents = Object.values(graph.components).filter(c => c.kind === 'INPUT');

  const [showClockMenu, setShowClockMenu] = useState(false);
  const [showInputs, setShowInputs] = useState(false);
  const inputsAnchorRef = useRef<HTMLDivElement>(null);
  const signalsOn = panelMode !== 'collapsed';

  return (
    <div className="flex items-center gap-1">
      <button
        onClick={running ? stop : start}
        title={running ? 'Stop simulation' : 'Run simulation'}
        aria-label={running ? 'Stop' : 'Run'}
        className={`btn w-8 px-0 sm:w-auto sm:min-w-[72px] sm:px-2.5 ${running ? 'btn-stop' : 'btn-primary'}`}
      >
        {running ? <Square size={14} /> : <Play size={14} />}
        <span className="hidden sm:inline">{running ? 'Stop' : 'Run'}</span>
      </button>
      <button className="btn btn-icon hidden sm:inline-flex" title="Advance one tick" aria-label="Step" disabled={running} onClick={step}>
        <StepForward size={16} />
      </button>
      <button className="btn btn-icon hidden sm:inline-flex" title="Reset simulation" aria-label="Reset" onClick={reset}>
        <RefreshCcw size={15} />
      </button>
      <span className="hidden md:inline w-12 text-[11px] font-mono tabular-nums text-[var(--muted)] select-none" title="Current tick">
        t={tick}
      </span>

      {hasClock && (
        <div className="hidden xl:flex items-center gap-1">
          <span className="bar-divider" />
          <span className={`text-[11px] font-mono w-12 ${clockState === 1 ? 'text-[var(--accent-2)]' : 'text-[var(--muted)]'}`} title="Current clock state">
            CLK {clockState === 1 ? 'HI' : 'LO'}
          </span>
          <button className="btn btn-icon" title="Manual clock pulse (one full cycle)" aria-label="Pulse the clock" disabled={running} onClick={manualClockPulse}>
            <Zap size={15} />
          </button>
          <div className="relative">
            <button className="btn font-mono" title="Clock frequency" aria-expanded={showClockMenu} onClick={() => setShowClockMenu(v => !v)}>
              {clockHz < 1 ? clockHz.toFixed(1) : Math.round(clockHz)} Hz <ChevronDown size={13} />
            </button>
            {showClockMenu && <ClockMenu hz={clockHz} onChange={setClockHz} onClose={() => setShowClockMenu(false)} />}
          </div>
        </div>
      )}

      <span className="bar-divider hidden lg:block" />

      {inputComponents.length > 0 && (
        <div className="hidden lg:block" ref={inputsAnchorRef}>
          <button className={`btn ${showInputs ? 'btn-active' : ''}`} title="Toggle input values" aria-label="Inputs" aria-expanded={showInputs} onClick={() => setShowInputs(v => !v)}>
            <ToggleLeft size={16} /><span className="hidden 2xl:inline">Inputs</span>
          </button>
          {showInputs && (
            <InputsMenu
              inputComponents={inputComponents}
              graph={graph}
              anchorRef={inputsAnchorRef}
              onSplit={() => { setShowInputs(false); setPanelTab('inputs'); setPanelMode('split'); }}
              onClose={() => setShowInputs(false)}
            />
          )}
        </div>
      )}

      <button
        className={`btn ${signalsOn ? 'btn-active' : ''}`}
        title="Timing diagram, inputs and debug"
        aria-label="Signals"
        aria-pressed={signalsOn}
        onClick={() => { if (!signalsOn) setPanelTab(panelTab); setPanelMode(signalsOn ? 'collapsed' : 'split'); }}
      >
        <Waves size={16} /><span className="hidden xl:inline">Signals</span>
      </button>
    </div>
  );
}

// ─── Clock frequency menu ─────────────────────────────────────────────────────
function ClockMenu({
  hz, onChange, onClose,
}: { hz: number; onChange: (v: number) => void; onClose: () => void }) {
  const presets = [0.5, 1, 2, 5, 10, 20, 50, 100, 500, 1000];

  return (
    <div
      className="absolute top-full mt-2 right-0 z-[9999] clay-panel p-3 w-60"
      onMouseLeave={onClose}
    >
      <p className="text-[11px] font-mono text-[var(--muted)] uppercase tracking-widest mb-2">Clock Frequency</p>

      {/* Custom Hz input */}
      <div className="flex items-center gap-2 mb-3">
        <input
          type="number"
          min={0.1} max={1000} step={0.1}
          value={hz}
          onChange={e => onChange(parseFloat(e.target.value))}
          className="flex-1 bg-[var(--panel-soft)] border border-[var(--border)] focus:border-[var(--accent)] rounded px-2 py-2 text-xs font-mono text-[var(--text)] outline-none shadow-inner"
        />
        <span className="text-[11px] font-mono text-[var(--muted)]">Hz</span>
      </div>

      {/* Slider */}
      <input
        type="range"
        min={0.1} max={100} step={0.1}
        value={Math.min(hz, 100)}
        onChange={e => onChange(parseFloat(e.target.value))}
        className="w-full accent-[var(--accent)] mb-3"
      />

      {/* Presets */}
      <div className="grid grid-cols-5 gap-1">
        {presets.map(p => (
          <button
            key={p}
            onClick={() => { onChange(p); onClose(); }}
            className={`py-1 rounded-lg text-[11px] font-mono transition-colors ${
              Math.abs(hz - p) < 0.01
                ? 'bg-gradient-to-r from-[#d7f7ec] to-[#e8ddff] text-[var(--text)] shadow-[var(--shadow)]'
                : 'bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {p >= 1 ? `${p}` : p.toFixed(1)}
          </button>
        ))}
      </div>

      <p className="text-[11px] font-mono text-[var(--muted)] mt-2">
        Period: {(1000 / hz).toFixed(1)}ms · Half: {(500 / hz).toFixed(1)}ms
      </p>
    </div>
  );
}

// ─── Input toggles menu ───────────────────────────────────────────────────────
function InputsMenu({
  inputComponents, graph, anchorRef, onSplit, onClose,
}: {
  inputComponents: any[];
  graph: any;
  anchorRef: React.RefObject<HTMLDivElement>;
  onSplit: () => void;
  onClose: () => void;
}) {
  const { inputOverrides, setInput } = useSimStore(s => ({
    inputOverrides: s.inputOverrides,
    setInput:       s.setInput,
  }));

  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [posReady, setPosReady] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const update = () => {
      const el = anchorRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const width = 224; // w-56
      const margin = 8;
      const left = Math.min(window.innerWidth - width - margin, Math.max(margin, rect.right - width));
      const top  = rect.bottom + margin;
      setPos({ top, left });
      setPosReady(true);
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [anchorRef]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const menuEl = menuRef.current;
      const anchorEl = anchorRef.current;
      if (!menuEl) return;
      if (menuEl.contains(e.target as Node)) return;
      if (anchorEl && anchorEl.contains(e.target as Node)) return;
      onClose();
    };
    document.addEventListener('mousedown', handleClick, true);
    return () => document.removeEventListener('mousedown', handleClick, true);
  }, [anchorRef, onClose]);

  const menu = (
    <div
      ref={menuRef}
      className="fixed z-[12000] clay-panel p-3 w-56"
      style={{ top: pos.top, left: pos.left, visibility: posReady ? 'visible' : 'hidden' }}
    >
      <p className="text-[11px] font-mono text-[var(--muted)] uppercase tracking-widest mb-2">Manual Inputs</p>
      <div className="flex items-center justify-between mb-2">
        <button
          onClick={onSplit}
          className="clay-button h-8 px-2 py-1 text-[11px] font-mono"
        >
          Open in signals panel
        </button>
      </div>
      <div className="space-y-1.5">
        {inputComponents.map(comp => {
          const def = { inputs: [], outputs: [{ name: 'Q', offsetX: 2, offsetY: 1 }] };
          const pinId = comp.pinIds[0]; // output pin
          const pin   = graph.pins[pinId];
          const netId = pin?.netId;
          const val   = netId ? (inputOverrides[netId] ?? 0) : 0;

          return (
            <div key={comp.id} className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono text-[var(--muted)] truncate flex-1">
                {comp.label || comp.kind}
              </span>
              <button
                onClick={() => netId && setInput(netId, val === 0 ? 1 : 0)}
                disabled={!netId}
                className={`clay-button h-9 px-3 py-1 text-[11px] font-mono font-semibold ${
                  val === 1
                    ? 'text-[var(--accent-2)]'
                    : 'text-[var(--muted)]'
                }`}
              >
                {val === 1 ? 'HI' : 'LO'}
              </button>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] font-mono text-[var(--muted)] mt-2">Click to toggle</p>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(menu, document.body) : menu;
}
