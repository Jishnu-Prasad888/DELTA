/**
 * SimToolbar.tsx
 * Simulation controls: Run / Stop / Step / Reset + Clock controls + Input overrides.
 * Rendered inside Toolbar.tsx as a section after the wire-colour picker.
 *
 * Placement: src/components/SimToolbar.tsx
 */

import React, { useState, useCallback, useRef, useEffect, useMemo, useLayoutEffect } from 'react';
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

export function SimToolbar({ panelMode, setPanelMode, panelTab, setPanelTab }: Props) {
  const {
    running, tick, clockHz, clockState,
    start, stop, step, reset,
    manualClockPulse, setClockHz,
  } = useSimStore(s => ({
    running:           s.running,
    tick:              s.tick,
    clockHz:           s.clockHz,
    clockState:        s.clockState,
    start:             s.start,
    stop:              s.stop,
    step:              s.step,
    reset:             s.reset,
    manualClockPulse:  s.manualClockPulse,
    setClockHz:        s.setClockHz,
  }));

  const graph = useStore(s => s.graph);

  // Check if any CLOCK component is in the circuit
  const hasClock = Object.values(graph.components).some(c => c.kind === 'CLOCK');

  // Get INPUT components for manual toggle
  const inputComponents = Object.values(graph.components).filter(c => c.kind === 'INPUT');


  const [showClockMenu, setShowClockMenu] = useState(false);
  const [showInputs, setShowInputs]       = useState(false);
  const clockMenuRef = useRef<HTMLDivElement>(null);
  const inputsAnchorRef = useRef<HTMLDivElement>(null);

  const handleHzInput = useCallback((v: string) => {
    const n = parseFloat(v);
    if (!isNaN(n) && n > 0) setClockHz(n);
  }, [setClockHz]);

  const togglePanel = useCallback(() => {
    setPanelMode(panelMode === 'collapsed' ? 'split' : 'collapsed');
  }, [panelMode, setPanelMode]);

  const cyclePanelMode = useCallback(() => {
    const next: Record<PanelMode, PanelMode> = {
      split: 'modal', modal: 'collapsed', collapsed: 'split',
    };
    const target = next[panelMode];
    if (target !== 'collapsed') setPanelTab('timing');
    setPanelMode(target);
  }, [panelMode, setPanelMode, setPanelTab]);

  return (
    <div className="flex items-center gap-1 relative">

      {/* ── Separator ─────────────────────────────────────────────────────── */}
      <div className="w-px h-5 bg-[#1e2a3a] mx-0.5 sm:mx-1" />

      {/* ── Run / Stop ────────────────────────────────────────────────────── */}
      <button
        onClick={running ? stop : start}
        title={running ? 'Stop simulation' : 'Run simulation'}
        className={`clay-button h-10 px-3 sm:px-3.5 py-2 text-[11px] font-semibold ${
          running
            ? 'bg-gradient-to-r from-[#ffe0e8] to-[#ffd0d7] text-[var(--danger)]'
            : 'bg-gradient-to-r from-[#d7f7ec] to-[#e8ddff] text-[var(--accent-2)]'
        }`}
      >
        {running ? (
          <><Square size={14} /><span className="hidden sm:inline"> Stop</span></>
        ) : (
          <><Play size={14} /><span className="hidden sm:inline"> Run</span></>
        )}
      </button>

      {/* ── Step ──────────────────────────────────────────────────────────── */}
      <SimBtn
        onClick={step}
        title="Advance one tick"
        disabled={running}
      >
        <StepForward size={14} />
        <span className="hidden sm:inline">Step</span>
      </SimBtn>

      {/* ── Reset ─────────────────────────────────────────────────────────── */}
      <SimBtn
        onClick={reset}
        title="Reset simulation"
        danger
      >
        <RefreshCcw size={14} />
      </SimBtn>

      {/* ── Tick counter (hidden on xs) ────────────────────────────────────── */}
      <div
        className="hidden sm:block px-3 py-1 bg-[var(--panel)] border border-[var(--border)] rounded-full text-[11px] font-mono text-[var(--muted)] select-none shadow-[var(--shadow)]"
        title="Current tick"
      >
        t={tick}
      </div>

      {/* ── Clock controls (only when CLOCK present, hidden on xs) ─────────── */}
      {hasClock && (
        <>
          <div className="hidden sm:block w-px h-4 bg-[var(--border)]" />

          {/* CLK state indicator */}
          <div
            className={`hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-mono select-none shadow-[var(--shadow)] ${
              clockState === 1
                ? 'bg-gradient-to-r from-[#d7f7ec] to-[#e8ddff] border-[var(--border)] text-[var(--accent-2)]'
                : 'bg-[var(--panel)] border-[var(--border)] text-[var(--muted)]'
            }`}
            title="Current clock state"
          >
            <Clock3 size={14} /> CLK {clockState === 1 ? 'HI' : 'LO'}
          </div>

          {/* Manual pulse */}
          <div className="hidden sm:block">
            <SimBtn
              onClick={manualClockPulse}
              title="Manual clock pulse (one full cycle)"
              disabled={running}
            >
              <Zap size={14} />
              <span className="hidden md:inline">Pulse</span>
            </SimBtn>
          </div>

          {/* Hz picker */}
          <div className="hidden sm:block relative" ref={clockMenuRef}>
            <button
              onClick={() => setShowClockMenu(v => !v)}
              title="Clock frequency settings"
              className="clay-button h-10 px-3 py-2 text-[11px] font-mono text-[var(--muted)]"
            >
              <span>{clockHz < 1 ? clockHz.toFixed(1) : Math.round(clockHz)}Hz</span>
              <ChevronDown size={14} />
            </button>

            {showClockMenu && (
              <ClockMenu
                hz={clockHz}
                onChange={setClockHz}
                onClose={() => setShowClockMenu(false)}
              />
            )}
          </div>
        </>
      )}

      {/* ── Input overrides (hidden on xs) ────────────────────────────────── */}
      {inputComponents.length > 0 && (
        <>
          <div className="hidden sm:block w-px h-4 bg-[var(--border)]" />
          <div className="hidden sm:block relative z-[2000]" ref={inputsAnchorRef}>
            <button
              onClick={() => setShowInputs(v => !v)}
              title="Toggle input values"
              className={`clay-button h-10 px-3 py-2 text-[11px] font-mono ${
                showInputs
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--muted)]'
              }`}
            >
              <ToggleLeft size={14} />
              <span className="hidden md:inline">Inputs</span>
              <ChevronDown size={14} />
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
        </>
      )}

      {/* ── Timing panel toggle ───────────────────────────────────────────── */}
      <div className="w-px h-4 bg-[var(--border)]" />
      <button
        onClick={cyclePanelMode}
        title={`Timing diagram: ${panelMode} → cycle`}
        className={`clay-button h-10 px-3 py-2 text-[11px] font-mono ${
          panelMode !== 'collapsed'
            ? 'text-[var(--accent)]'
            : 'text-[var(--muted)]'
        }`}
      >
        <Waves size={14} />
        <span className="hidden sm:inline">
          {panelMode === 'split' ? 'Split' : panelMode === 'modal' ? 'Modal' : 'Timing'}
        </span>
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
          Open in split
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

// ─── Sub-button ───────────────────────────────────────────────────────────────
function SimBtn({
  onClick, title, disabled, danger, children,
}: {
  onClick: () => void;
  title?: string;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      disabled={disabled}
      className={`clay-button h-10 px-3 py-2 text-[11px] font-mono font-semibold ${
        danger ? 'text-[var(--danger)]' : 'text-[var(--muted)]'
      } ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
    >
      {children}
    </button>
  );
}
