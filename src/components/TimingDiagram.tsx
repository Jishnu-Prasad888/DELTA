/**
 * TimingDiagram.tsx
 * Timing diagram panel – can be:
 *   • Split pane below canvas (default)
 *   • Floating modal (user toggle)
 *   • Collapsed to a thin strip
 *
 * Placement: src/components/TimingDiagram.tsx
 */

import React, {
  useRef, useState, useCallback, useMemo, useEffect,
} from 'react';
import { useSimStore } from '../store/simStore';
import { useStore } from '../store';
import type { SignalTrace, SigVal } from '../simulation/simulation';

// ─── Layout constants ─────────────────────────────────────────────────────────
const LABEL_W   = 120;  // px – label column width
const ROW_H     = 32;   // px – height of each signal row
const TICK_W    = 20;   // px – width of each tick column
const HEADER_H  = 24;   // px – tick-number header height

// ─── Colours ─────────────────────────────────────────────────────────────────
const SIG_COLOR: Record<string, string> = {
  clock:  '#06b6d4',
  input:  '#3b82f6',
  output: '#22c55e',
  wire:   '#8b5cf6',
};
const SIG_HI  = '#4ade80';
const SIG_LO  = '#1e3a2a';
const SIG_X   = '#374151';

// ─── Public panel props ───────────────────────────────────────────────────────
export type PanelMode = 'split' | 'modal' | 'collapsed';

interface Props {
  mode:    PanelMode;
  onClose: () => void;
}

export function TimingDiagram({ mode, onClose }: Props) {
  const traces   = useSimStore(s => s.traces);
  const history  = useSimStore(s => s.history);
  const tick     = useSimStore(s => s.tick);

  const svgBodyRef   = useRef<SVGSVGElement>(null);
  const scrollRef    = useRef<HTMLDivElement>(null);

  // Auto-scroll to right on new ticks
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
    }
  }, [tick]);

  const totalTicks = history.length;
  const svgW       = Math.max(totalTicks * TICK_W, 400);
  const svgH       = HEADER_H + traces.length * ROW_H;

  // ── Export helpers ────────────────────────────────────────────────────────
  const exportSVG = useCallback(() => {
    const full = buildFullSVG(traces, history);
    const blob = new Blob([full], { type: 'image/svg+xml' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = 'timing.svg'; a.click();
    URL.revokeObjectURL(url);
  }, [traces, history]);

  const exportMarkdown = useCallback(() => {
    const md = buildMarkdownTable(traces, history);
    const blob = new Blob([md], { type: 'text/markdown' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = 'timing.md'; a.click();
    URL.revokeObjectURL(url);
  }, [traces, history]);

  if (mode === 'collapsed') return null;

  const inner = (
    <div className="flex flex-col h-full">
      {/* ── Panel header ─────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 px-3 py-1.5 bg-[#0d1117] border-b border-[#1e2a3a] flex-shrink-0 select-none">
        <span className="text-[10px] font-mono font-semibold text-slate-400 uppercase tracking-widest">
          ⚡ Timing Diagram
        </span>
        <span className="text-[10px] font-mono text-slate-600">
          {totalTicks} ticks · {traces.length} signals
        </span>
        <div className="ml-auto flex items-center gap-1">
          {traces.length > 0 && (
            <>
              <HeaderBtn onClick={exportSVG}      label="↓ SVG"      title="Export as SVG" />
              <HeaderBtn onClick={exportMarkdown} label="↓ MD"       title="Export as Markdown table" />
            </>
          )}
          <HeaderBtn onClick={onClose} label="×" title="Close panel" />
        </div>
      </div>

      {/* ── Content ──────────────────────────────────────────────────────── */}
      {traces.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-[11px] font-mono text-slate-700">
          Run the simulation to see signals here.
        </div>
      ) : (
        <div className="flex-1 flex overflow-hidden">
          {/* Sticky label column */}
          <div
            className="flex-shrink-0 bg-[#080b10] border-r border-[#1e2a3a] overflow-hidden"
            style={{ width: LABEL_W }}
          >
            {/* Spacer for header row */}
            <div style={{ height: HEADER_H }} className="border-b border-[#1e2a3a]" />
            {traces.map((tr, i) => (
              <div
                key={tr.netId}
                className="flex items-center px-2 gap-1.5 border-b border-[#1e2a3a]"
                style={{ height: ROW_H }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                  style={{ background: tr.color ?? SIG_COLOR[tr.kind] ?? '#64748b' }}
                />
                <span
                  className="text-[9px] font-mono truncate"
                  style={{ color: tr.color ?? SIG_COLOR[tr.kind] ?? '#94a3b8' }}
                  title={tr.label}
                >
                  {tr.label}
                </span>
              </div>
            ))}
          </div>

          {/* Scrollable waveform area */}
          <div ref={scrollRef} className="flex-1 overflow-x-auto overflow-y-hidden bg-[#080b10]">
            <svg
              ref={svgBodyRef}
              width={svgW}
              height={svgH}
              style={{ display: 'block', minWidth: svgW }}
            >
              <WaveformContent traces={traces} history={history} svgW={svgW} />
            </svg>
          </div>
        </div>
      )}
    </div>
  );

  if (mode === 'modal') {
    return (
      <div
        className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:pb-4"
        onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
      >
        <div
          className="bg-[#0d1117] border border-[#1e2a3a] rounded-xl shadow-2xl w-full sm:w-[95vw] lg:w-[90vw] overflow-hidden flex flex-col"
          style={{ height: '50vh', minHeight: 180 }}
        >
          {inner}
        </div>
      </div>
    );
  }

  // split mode — full flex height driven by App
  return (
    <div className="flex flex-col h-full border-t border-[#1e2a3a] bg-[#080b10]">
      {inner}
    </div>
  );
}

// ─── Waveform SVG content ─────────────────────────────────────────────────────
function WaveformContent({
  traces, history, svgW,
}: {
  traces: SignalTrace[];
  history: Array<{ tick: number; netValues: Record<string, SigVal> }>;
  svgW: number;
}) {
  const totalTicks = history.length;

  return (
    <>
      {/* Grid lines */}
      {Array.from({ length: totalTicks }).map((_, ti) => (
        <line
          key={ti}
          x1={ti * TICK_W} y1={0}
          x2={ti * TICK_W} y2={HEADER_H + traces.length * ROW_H}
          stroke="#1e2a3a" strokeWidth={ti % 5 === 0 ? 0.8 : 0.4}
        />
      ))}

      {/* Tick header */}
      {Array.from({ length: totalTicks }).map((_, ti) => (
        ti % 5 === 0 ? (
          <text
            key={ti}
            x={ti * TICK_W + 2} y={HEADER_H - 6}
            fill="#475569" fontSize={8} fontFamily="monospace"
          >
            {history[ti]?.tick ?? ti}
          </text>
        ) : null
      ))}
      <line x1={0} y1={HEADER_H} x2={svgW} y2={HEADER_H} stroke="#1e2a3a" strokeWidth={1} />

      {/* Signal rows */}
      {traces.map((tr, ri) => {
        const y0 = HEADER_H + ri * ROW_H;
        return (
          <g key={tr.netId}>
            {/* Row background (alternating) */}
            <rect
              x={0} y={y0} width={svgW} height={ROW_H}
              fill={ri % 2 === 0 ? '#09010e08' : 'transparent'}
            />
            {/* Row divider */}
            <line x1={0} y1={y0 + ROW_H} x2={svgW} y2={y0 + ROW_H} stroke="#1e2a3a" strokeWidth={0.5} />
            {/* Waveform */}
            <WaveRow trace={tr} y0={y0} />
          </g>
        );
      })}
    </>
  );
}

function WaveRow({ trace, y0 }: { trace: SignalTrace; y0: number }) {
  const color = trace.color ?? SIG_COLOR[trace.kind] ?? '#94a3b8';
  const hiY   = y0 + 4;
  const loY   = y0 + ROW_H - 4;
  const midY  = y0 + ROW_H / 2;

  const vals  = trace.values;
  if (vals.length === 0) return null;

  // Build SVG polyline path
  const pathParts: string[] = [];
  let prevVal: SigVal | null = null;
  let prevX = 0;

  for (let i = 0; i < vals.length; i++) {
    const v = vals[i];
    const x1 = i * TICK_W;
    const x2 = (i + 1) * TICK_W;
    const yV = v === 1 ? hiY : v === 0 ? loY : midY;

    if (prevVal !== null && prevVal !== v) {
      // Vertical transition
      const prevY = prevVal === 1 ? hiY : prevVal === 0 ? loY : midY;
      pathParts.push(`L${x1},${prevY} L${x1},${yV}`);
    } else if (i === 0) {
      pathParts.push(`M${x1},${yV}`);
    }

    pathParts.push(`L${x2},${yV}`);
    prevVal = v;
    prevX   = x2;
  }

  // Fill rectangles for HIGH segments
  const fillRects: React.ReactNode[] = [];
  for (let i = 0; i < vals.length; i++) {
    if (vals[i] === 1) {
      fillRects.push(
        <rect
          key={i}
          x={i * TICK_W} y={hiY}
          width={TICK_W} height={loY - hiY}
          fill={color} opacity={0.12}
        />
      );
    } else if (vals[i] === 'X') {
      fillRects.push(
        <rect
          key={i}
          x={i * TICK_W} y={hiY}
          width={TICK_W} height={loY - hiY}
          fill={SIG_X} opacity={0.4}
        />
      );
    }
  }

  return (
    <g>
      {fillRects}
      <path
        d={pathParts.join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinejoin="miter"
      />
    </g>
  );
}

// ─── Full SVG export ──────────────────────────────────────────────────────────
function buildFullSVG(
  traces: SignalTrace[],
  history: Array<{ tick: number; netValues: Record<string, SigVal> }>,
): string {
  const totalTicks = history.length;
  const W = LABEL_W + Math.max(totalTicks * TICK_W, 400);
  const H = HEADER_H + traces.length * ROW_H + 8;

  const lines: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" style="background:#080b10;font-family:monospace">`,
    // Label column background
    `<rect x="0" y="0" width="${LABEL_W}" height="${H}" fill="#0d1117"/>`,
    `<line x1="${LABEL_W}" y1="0" x2="${LABEL_W}" y2="${H}" stroke="#1e2a3a" stroke-width="1"/>`,
  ];

  // Header row
  lines.push(`<rect x="0" y="0" width="${W}" height="${HEADER_H}" fill="#0d1117"/>`);
  lines.push(`<line x1="0" y1="${HEADER_H}" x2="${W}" y2="${HEADER_H}" stroke="#1e2a3a" stroke-width="1"/>`);

  // Tick labels
  for (let ti = 0; ti < totalTicks; ti += 5) {
    lines.push(
      `<text x="${LABEL_W + ti * TICK_W + 2}" y="${HEADER_H - 6}" fill="#475569" font-size="8">${history[ti]?.tick ?? ti}</text>`
    );
  }

  // Signal rows
  traces.forEach((tr, ri) => {
    const y0    = HEADER_H + ri * ROW_H;
    const color = tr.color ?? SIG_COLOR[tr.kind] ?? '#94a3b8';
    const hiY   = y0 + 4;
    const loY   = y0 + ROW_H - 4;
    const midY  = y0 + ROW_H / 2;

    // Label
    lines.push(
      `<text x="4" y="${y0 + ROW_H / 2 + 4}" fill="${color}" font-size="9" font-family="monospace">${escapeXML(tr.label)}</text>`
    );
    lines.push(`<line x1="0" y1="${y0 + ROW_H}" x2="${W}" y2="${y0 + ROW_H}" stroke="#1e2a3a" stroke-width="0.5"/>`);

    // Waveform
    const vals = tr.values;
    const pathParts: string[] = [];
    let prevVal: SigVal | null = null;

    for (let i = 0; i < vals.length; i++) {
      const v = vals[i];
      const x1 = LABEL_W + i * TICK_W;
      const x2 = LABEL_W + (i + 1) * TICK_W;
      const yV = v === 1 ? hiY : v === 0 ? loY : midY;

      if (prevVal !== null && prevVal !== v) {
        const prevY = prevVal === 1 ? hiY : prevVal === 0 ? loY : midY;
        pathParts.push(`L${x1},${prevY} L${x1},${yV}`);
      } else if (i === 0) {
        pathParts.push(`M${x1},${yV}`);
      }

      if (v === 1) {
        lines.push(`<rect x="${x1}" y="${hiY}" width="${TICK_W}" height="${loY - hiY}" fill="${color}" opacity="0.12"/>`);
      } else if (v === 'X') {
        lines.push(`<rect x="${x1}" y="${hiY}" width="${TICK_W}" height="${loY - hiY}" fill="${SIG_X}" opacity="0.4"/>`);
      }
      pathParts.push(`L${x2},${yV}`);
      prevVal = v;
    }

    if (pathParts.length > 0) {
      lines.push(`<path d="${pathParts.join(' ')}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linejoin="miter"/>`);
    }

    // Grid lines
    for (let ti = 0; ti < totalTicks; ti++) {
      lines.push(
        `<line x1="${LABEL_W + ti * TICK_W}" y1="${HEADER_H}" x2="${LABEL_W + ti * TICK_W}" y2="${H}" stroke="#1e2a3a" stroke-width="${ti % 5 === 0 ? 0.8 : 0.3}"/>`
      );
    }
  });

  lines.push('</svg>');
  return lines.join('\n');
}

// ─── Markdown table export ────────────────────────────────────────────────────
function buildMarkdownTable(
  traces: SignalTrace[],
  history: Array<{ tick: number; netValues: Record<string, SigVal> }>,
): string {
  if (traces.length === 0 || history.length === 0) return '*(no data)*\n';

  const header = ['Tick', ...traces.map(t => t.label)];
  const sep    = header.map(() => '---');

  const rows = history.map((snap, ti) =>
    [String(snap.tick), ...traces.map(tr => {
      const v = tr.values[ti];
      return v === 'X' ? 'X' : String(v);
    })]
  );

  const toRow = (cols: string[]) => `| ${cols.join(' | ')} |`;
  return [toRow(header), toRow(sep), ...rows.map(toRow)].join('\n') + '\n';
}

function escapeXML(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ─── Small header button ──────────────────────────────────────────────────────
function HeaderBtn({ onClick, label, title }: { onClick: () => void; label: string; title?: string }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="px-2 py-0.5 rounded text-[10px] font-mono text-slate-500 hover:text-slate-200 hover:bg-[#1e2a3a] transition-colors"
    >
      {label}
    </button>
  );
}
