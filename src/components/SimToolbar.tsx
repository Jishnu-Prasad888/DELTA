/**
 * SimToolbar.tsx
 * Simulation controls: Run / Stop / Step / Reset + Clock controls + Input overrides.
 * Rendered inside Toolbar.tsx as a section after the wire-colour picker.
 *
 * Placement: src/components/SimToolbar.tsx
 */

import React, { useState, useCallback, useRef } from 'react';
import { useSimStore } from '../store/simStore';
import { useStore } from '../store';
import type { PanelMode } from './TimingDiagram';

interface Props {
  panelMode:    PanelMode;
  setPanelMode: (m: PanelMode) => void;
}

export function SimToolbar({ panelMode, setPanelMode }: Props) {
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
    setPanelMode(next[panelMode]);
  }, [panelMode, setPanelMode]);

  return (
    <div className="flex items-center gap-1 relative">

      {/* ── Separator ─────────────────────────────────────────────────────── */}
      <div className="w-px h-5 bg-[#1e2a3a] mx-0.5 sm:mx-1" />

      {/* ── Run / Stop ────────────────────────────────────────────────────── */}
      <button
        onClick={running ? stop : start}
        title={running ? 'Stop simulation' : 'Run simulation'}
        className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded text-[10px] font-mono font-semibold transition-all ${
          running
            ? 'bg-red-900/40 border border-red-700/50 text-red-400 hover:bg-red-800/50'
            : 'bg-green-900/40 border border-green-700/50 text-green-400 hover:bg-green-800/50'
        }`}
      >
        {running ? (
          <><StopIcon /><span className="hidden sm:inline"> Stop</span></>
        ) : (
          <><PlayIcon /><span className="hidden sm:inline"> Run</span></>
        )}
      </button>

      {/* ── Step ──────────────────────────────────────────────────────────── */}
      <SimBtn
        onClick={step}
        title="Advance one tick"
        disabled={running}
      >
        <StepIcon />
        <span className="hidden sm:inline">Step</span>
      </SimBtn>

      {/* ── Reset ─────────────────────────────────────────────────────────── */}
      <SimBtn
        onClick={reset}
        title="Reset simulation"
        danger
      >
        <ResetIcon />
      </SimBtn>

      {/* ── Tick counter (hidden on xs) ────────────────────────────────────── */}
      <div
        className="hidden sm:block px-2 py-0.5 bg-[#0a0d12] border border-[#1e2a3a] rounded text-[10px] font-mono text-slate-500 select-none"
        title="Current tick"
      >
        t={tick}
      </div>

      {/* ── Clock controls (only when CLOCK present, hidden on xs) ─────────── */}
      {hasClock && (
        <>
          <div className="hidden sm:block w-px h-4 bg-[#1e2a3a]" />

          {/* CLK state indicator */}
          <div
            className={`hidden sm:flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-mono select-none ${
              clockState === 1
                ? 'bg-cyan-900/30 border-cyan-700/40 text-cyan-400'
                : 'bg-[#0a0d12] border-[#1e2a3a] text-slate-600'
            }`}
            title="Current clock state"
          >
            <ClockIcon active={clockState === 1} />
            CLK {clockState === 1 ? 'HI' : 'LO'}
          </div>

          {/* Manual pulse */}
          <div className="hidden sm:block">
            <SimBtn
              onClick={manualClockPulse}
              title="Manual clock pulse (one full cycle)"
              disabled={running}
            >
              <PulseIcon />
              <span className="hidden md:inline">Pulse</span>
            </SimBtn>
          </div>

          {/* Hz picker */}
          <div className="hidden sm:block relative" ref={clockMenuRef}>
            <button
              onClick={() => setShowClockMenu(v => !v)}
              title="Clock frequency settings"
              className="flex items-center gap-1 px-2 py-0.5 rounded border border-[#1e2a3a] bg-[#0a0d12] text-[10px] font-mono text-slate-400 hover:text-slate-200 hover:border-cyan-700/50 transition-colors"
            >
              <span>{clockHz < 1 ? clockHz.toFixed(1) : Math.round(clockHz)}Hz</span>
              <ChevronIcon />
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
          <div className="hidden sm:block w-px h-4 bg-[#1e2a3a]" />
          <div className="hidden sm:block relative">
            <button
              onClick={() => setShowInputs(v => !v)}
              title="Toggle input values"
              className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-mono transition-colors ${
                showInputs
                  ? 'bg-blue-900/30 border-blue-700/50 text-blue-400'
                  : 'bg-[#0a0d12] border-[#1e2a3a] text-slate-400 hover:text-slate-200'
              }`}
            >
              <InputsIcon />
              <span className="hidden md:inline">Inputs</span>
              <ChevronIcon />
            </button>

            {showInputs && (
              <InputsMenu
                inputComponents={inputComponents}
                graph={graph}
                onClose={() => setShowInputs(false)}
              />
            )}
          </div>
        </>
      )}

      {/* ── Timing panel toggle ───────────────────────────────────────────── */}
      <div className="w-px h-4 bg-[#1e2a3a]" />
      <button
        onClick={cyclePanelMode}
        title={`Timing diagram: ${panelMode} → cycle`}
        className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-mono transition-colors ${
          panelMode !== 'collapsed'
            ? 'bg-violet-900/30 border-violet-700/50 text-violet-400'
            : 'bg-[#0a0d12] border-[#1e2a3a] text-slate-500 hover:text-slate-200'
        }`}
      >
        <WaveIcon />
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
      className="absolute top-full mt-1 right-0 z-50 bg-[#0d1117] border border-[#1e2a3a] rounded-lg shadow-xl p-3 w-52"
      onMouseLeave={onClose}
    >
      <p className="text-[9px] font-mono text-slate-600 uppercase tracking-widest mb-2">Clock Frequency</p>

      {/* Custom Hz input */}
      <div className="flex items-center gap-2 mb-3">
        <input
          type="number"
          min={0.1} max={1000} step={0.1}
          value={hz}
          onChange={e => onChange(parseFloat(e.target.value))}
          className="flex-1 bg-[#080b10] border border-[#1e2a3a] focus:border-cyan-600 rounded px-2 py-1 text-xs font-mono text-slate-200 outline-none"
        />
        <span className="text-[10px] font-mono text-slate-500">Hz</span>
      </div>

      {/* Slider */}
      <input
        type="range"
        min={0.1} max={100} step={0.1}
        value={Math.min(hz, 100)}
        onChange={e => onChange(parseFloat(e.target.value))}
        className="w-full accent-cyan-500 mb-3"
      />

      {/* Presets */}
      <div className="grid grid-cols-5 gap-1">
        {presets.map(p => (
          <button
            key={p}
            onClick={() => { onChange(p); onClose(); }}
            className={`py-0.5 rounded text-[9px] font-mono transition-colors ${
              Math.abs(hz - p) < 0.01
                ? 'bg-cyan-700 text-white'
                : 'bg-[#1e2a3a] text-slate-400 hover:bg-[#2a3a4a] hover:text-slate-200'
            }`}
          >
            {p >= 1 ? `${p}` : p.toFixed(1)}
          </button>
        ))}
      </div>

      <p className="text-[9px] font-mono text-slate-700 mt-2">
        Period: {(1000 / hz).toFixed(1)}ms · Half: {(500 / hz).toFixed(1)}ms
      </p>
    </div>
  );
}

// ─── Input toggles menu ───────────────────────────────────────────────────────
function InputsMenu({
  inputComponents, graph, onClose,
}: {
  inputComponents: any[];
  graph: any;
  onClose: () => void;
}) {
  const { inputOverrides, setInput } = useSimStore(s => ({
    inputOverrides: s.inputOverrides,
    setInput:       s.setInput,
  }));

  return (
    <div
      className="absolute top-full mt-1 right-0 z-50 bg-[#0d1117] border border-[#1e2a3a] rounded-lg shadow-xl p-3 w-48"
      onMouseLeave={onClose}
    >
      <p className="text-[9px] font-mono text-slate-600 uppercase tracking-widest mb-2">Manual Inputs</p>
      <div className="space-y-1.5">
        {inputComponents.map(comp => {
          const def = { inputs: [], outputs: [{ name: 'Q', offsetX: 2, offsetY: 1 }] };
          const pinId = comp.pinIds[0]; // output pin
          const pin   = graph.pins[pinId];
          const netId = pin?.netId;
          const val   = netId ? (inputOverrides[netId] ?? 0) : 0;

          return (
            <div key={comp.id} className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono text-slate-400 truncate flex-1">
                {comp.label || comp.kind}
              </span>
              <button
                onClick={() => netId && setInput(netId, val === 0 ? 1 : 0)}
                disabled={!netId}
                className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold transition-all border ${
                  val === 1
                    ? 'bg-green-800/50 border-green-600/50 text-green-300'
                    : 'bg-[#1e2a3a] border-[#2a3a4a] text-slate-500 hover:text-slate-300'
                }`}
              >
                {val === 1 ? 'HI' : 'LO'}
              </button>
            </div>
          );
        })}
      </div>
      <p className="text-[9px] font-mono text-slate-700 mt-2">Click to toggle</p>
    </div>
  );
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
      className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-mono transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
        danger
          ? 'border-[#1e2a3a] text-red-500 hover:bg-red-900/30 hover:text-red-300'
          : 'border-[#1e2a3a] text-slate-500 hover:bg-[#1e2a3a] hover:text-slate-200'
      }`}
    >
      {children}
    </button>
  );
}

// ─── Icons (inline SVG) ───────────────────────────────────────────────────────
const PlayIcon  = () => <svg className="w-2.5 h-2.5" viewBox="0 0 10 10" fill="currentColor"><polygon points="1,0 9,5 1,10"/></svg>;
const StopIcon  = () => <svg className="w-2.5 h-2.5" viewBox="0 0 10 10" fill="currentColor"><rect x="1" y="1" width="8" height="8"/></svg>;
const StepIcon  = () => <svg className="w-2.5 h-2.5" viewBox="0 0 10 10" fill="currentColor"><polygon points="0,0 6,5 0,10"/><rect x="7" y="0" width="3" height="10"/></svg>;
const ResetIcon = () => <svg className="w-2.5 h-2.5" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M9 5A4 4 0 1 1 5 1"/><polyline points="5,0 7,2 5,4"/></svg>;
const PulseIcon = () => <svg className="w-2.5 h-2.5" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="1.2"><polyline points="0,6 2,6 2,2 4,2 4,6 6,6 6,2 8,2 8,6 10,6"/></svg>;
const WaveIcon  = () => <svg className="w-2.5 h-2.5" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="1.2"><polyline points="0,5 2,5 2,2 5,2 5,5 7,5 7,2 10,2 10,5 12,5"/></svg>;
const InputsIcon = () => <svg className="w-2.5 h-2.5" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="0" y="2" width="7" height="6" rx="1.5"/><line x1="7" y1="5" x2="10" y2="5"/></svg>;
const ChevronIcon = () => <svg className="w-2 h-2" viewBox="0 0 6 6" fill="none" stroke="currentColor" strokeWidth="1.5"><polyline points="1,2 3,4 5,2"/></svg>;

function ClockIcon({ active }: { active: boolean }) {
  return (
    <svg className="w-2.5 h-2.5" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth={active ? 2 : 1.2}>
      <polyline points="0,6 2,6 2,2 4,2 4,6 6,6 6,2 8,2 8,6 10,6" />
    </svg>
  );
}
