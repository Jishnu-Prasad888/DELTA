/**
 * TimingDiagram.tsx
 * Timing diagram panel.
 *
 * Changes from original:
 *   - Imports SignalTrace from bridge/wasm instead of simulation/simulation.
 *     The WASM SignalTrace uses `values: SigVal[]` (numbers 0|1|2) not 'X'.
 *   - Removed `history` dependency — traces now carry their own value arrays
 *     from the WASM ring buffer. totalTicks comes from traces[0].values.length.
 *   - SigVal 2 is the WASM "unknown" (was 'X' string in the JS engine).
 *     All comparisons updated from `=== 'X'` to `=== 2`.
 *   - Export functions updated the same way.
 *
 * Everything else (layout, SVG rendering, panel modes) is unchanged.
 *
 * Placement: src/components/TimingDiagram.tsx
 */

import React, {
  useRef, useState, useCallback, useMemo, useEffect,
} from 'react';
import { useSimStore } from '../store/simStore';
// ↓ Import the WASM-compatible type (SigVal is 0|1|2, not 0|1|'X')
import type { SignalTrace } from '../bridge/wasm';

// SigVal as used by WASM: 0=LOW, 1=HIGH, 2=UNKNOWN
type SigVal = 0 | 1 | 2;

// Augment the WASM SignalTrace locally to include our injected color.
type ColoredTrace = SignalTrace & { color?: string };

// ─── Layout constants ─────────────────────────────────────────────────────────
const LABEL_W   = 120;
const ROW_H     = 32;
const TICK_W    = 20;
const HEADER_H  = 24;

// ─── Colours ─────────────────────────────────────────────────────────────────
const SIG_COLOR: Record<string, string> = {
  clock:  '#06b6d4',
  input:  '#3b82f6',
  output: '#22c55e',
  wire:   '#8b5cf6',
};
const SIG_X = '#374151';

export type PanelMode = 'split' | 'modal' | 'collapsed';

interface Props {
  mode:    PanelMode;
  onClose: () => void;
}

export function TimingDiagram({ mode, onClose }: Props) {
  const traces = useSimStore(s => s.traces) as SignalTrace[];
  const tick   = useSimStore(s => s.tick);

  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to right on new ticks.
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
    }
  }, [tick]);

  // Total ticks = length of the first trace's values array.
  const totalTicks = traces[0]?.values.length ?? 0;
  const svgW       = Math.max(totalTicks * TICK_W, 400);
  const svgH       = HEADER_H + traces.length * ROW_H;

  const exportSVG = useCallback(() => {
    const full = buildFullSVG(traces, totalTicks);
    const blob = new Blob([full], { type: 'image/svg+xml' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = 'timing.svg'; a.click();
    URL.revokeObjectURL(url);
  }, [traces, totalTicks]);

  const exportMarkdown = useCallback(() => {
    const md = buildMarkdownTable(traces, totalTicks);
    const blob = new Blob([md], { type: 'text/markdown' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = 'timing.md'; a.click();
    URL.revokeObjectURL(url);
  }, [traces, totalTicks]);

  if (mode === 'collapsed') return null;

  const inner = (
    <div className="flex flex-col h-full">
      {/* Panel header */}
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
              <HeaderBtn onClick={exportSVG}      label="↓ SVG" title="Export as SVG" />
              <HeaderBtn onClick={exportMarkdown} label="↓ MD"  title="Export as Markdown table" />
            </>
          )}
          <HeaderBtn onClick={onClose} label="×" title="Close panel" />
        </div>
      </div>

      {/* Content */}
      {traces.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-[11px] font-mono text-slate-700">
          Run the simulation to see signals here.
        </div>
      ) : (
        <div ref={scrollRef} className="flex-1 overflow-auto bg-[#080b10] timing-scrollbar relative">
          <div className="flex min-w-max">
            {/* Sticky label column */}
            <div
              className="sticky left-0 z-10 bg-[#080b10] border-r border-[#1e2a3a] flex-shrink-0"
              style={{ width: LABEL_W }}
            >
              <div style={{ height: HEADER_H }} className="border-b border-[#1e2a3a] sticky top-0 bg-[#080b10] z-20" />
              {traces.map((tr) => (
                <div
                  key={tr.net_idx}
                  className="flex items-center px-2 gap-1.5 border-b border-[#1e2a3a] bg-[#080b10]"
                  style={{ height: ROW_H }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                    style={{ background: (tr as ColoredTrace).color ?? SIG_COLOR['wire'] }}
                  />
                  <span
                    className="text-[9px] font-mono truncate text-slate-400"
                    title={tr.label}
                  >
                    {tr.label}
                  </span>
                </div>
              ))}
            </div>

            {/* Waveform area */}
            <div className="flex-1">
              <svg
                width={svgW}
                height={svgH}
                style={{ display: 'block', minWidth: svgW }}
              >
                <WaveformContent traces={traces} totalTicks={totalTicks} svgW={svgW} />
              </svg>
            </div>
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

  return (
    <div className="flex flex-col h-full border-t border-[#1e2a3a] bg-[#080b10]">
      {inner}
    </div>
  );
}

// ─── Waveform SVG ─────────────────────────────────────────────────────────────

function WaveformContent({
  traces, totalTicks, svgW,
}: {
  traces: ColoredTrace[];
  totalTicks: number;
  svgW: number;
}) {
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

      {/* Tick header numbers */}
      {Array.from({ length: totalTicks }).map((_, ti) =>
        ti % 5 === 0 ? (
          <text
            key={ti}
            x={ti * TICK_W + 2} y={HEADER_H - 6}
            fill="#475569" fontSize={8} fontFamily="monospace"
          >
            {ti}
          </text>
        ) : null
      )}
      <line x1={0} y1={HEADER_H} x2={svgW} y2={HEADER_H} stroke="#1e2a3a" strokeWidth={1} />

      {/* Signal rows */}
      {traces.map((tr, ri) => {
        const y0 = HEADER_H + ri * ROW_H;
        return (
          <g key={tr.net_idx}>
            <rect
              x={0} y={y0} width={svgW} height={ROW_H}
              fill={ri % 2 === 0 ? '#09010e08' : 'transparent'}
            />
            <line x1={0} y1={y0 + ROW_H} x2={svgW} y2={y0 + ROW_H} stroke="#1e2a3a" strokeWidth={0.5} />
            <WaveRow trace={tr} y0={y0} />
          </g>
        );
      })}
    </>
  );
}

function WaveRow({ trace, y0 }: { trace: ColoredTrace; y0: number }) {
  const color = trace.color ?? SIG_COLOR['wire'];
  const hiY   = y0 + 4;
  const loY   = y0 + ROW_H - 4;
  const midY  = y0 + ROW_H / 2;

  const vals = trace.values as SigVal[];
  if (vals.length === 0) return null;

  const pathParts: string[] = [];
  let prevVal: SigVal | null = null;

  const fillRects: React.ReactNode[] = [];

  for (let i = 0; i < vals.length; i++) {
    const v  = vals[i];
    const x1 = i * TICK_W;
    const x2 = (i + 1) * TICK_W;
    // 0=LOW → loY, 1=HIGH → hiY, 2=UNKNOWN → midY (now rendered as LOW)
    const yV = v === 1 ? hiY : loY;

    if (prevVal !== null && prevVal !== v) {
      const prevY = prevVal === 1 ? hiY : prevVal === 0 ? loY : midY;
      pathParts.push(`L${x1},${prevY} L${x1},${yV}`);
    } else if (i === 0) {
      pathParts.push(`M${x1},${yV}`);
    }

    pathParts.push(`L${x2},${yV}`);

    if (v === 1) {
      fillRects.push(
        <rect key={i} x={x1} y={hiY} width={TICK_W} height={loY - hiY} fill={color} opacity={0.12} />
      );
    }

    prevVal = v;
  }

  return (
    <g>
      {fillRects}
      <path d={pathParts.join(' ')} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="miter" />
    </g>
  );
}

// ─── Export helpers ───────────────────────────────────────────────────────────

function buildFullSVG(traces: SignalTrace[], totalTicks: number): string {
  const W = LABEL_W + Math.max(totalTicks * TICK_W, 400);
  const H = HEADER_H + traces.length * ROW_H + 8;

  const lines: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" style="background:#080b10;font-family:monospace">`,
    `<rect x="0" y="0" width="${LABEL_W}" height="${H}" fill="#0d1117"/>`,
    `<line x1="${LABEL_W}" y1="0" x2="${LABEL_W}" y2="${H}" stroke="#1e2a3a" stroke-width="1"/>`,
    `<rect x="0" y="0" width="${W}" height="${HEADER_H}" fill="#0d1117"/>`,
    `<line x1="0" y1="${HEADER_H}" x2="${W}" y2="${HEADER_H}" stroke="#1e2a3a" stroke-width="1"/>`,
  ];

  for (let ti = 0; ti < totalTicks; ti += 5) {
    lines.push(`<text x="${LABEL_W + ti * TICK_W + 2}" y="${HEADER_H - 6}" fill="#475569" font-size="8">${ti}</text>`);
  }

  traces.forEach((tr, ri) => {
    const y0    = HEADER_H + ri * ROW_H;
    const color = (tr as ColoredTrace).color ?? SIG_COLOR['wire'];
    const hiY   = y0 + 4;
    const loY   = y0 + ROW_H - 4;
    const midY  = y0 + ROW_H / 2;

    lines.push(`<text x="4" y="${y0 + ROW_H / 2 + 4}" fill="${color}" font-size="9">${escapeXML(tr.label)}</text>`);
    lines.push(`<line x1="0" y1="${y0 + ROW_H}" x2="${W}" y2="${y0 + ROW_H}" stroke="#1e2a3a" stroke-width="0.5"/>`);

    const vals = tr.values as SigVal[];
    const pathParts: string[] = [];
    let prevVal: SigVal | null = null;

    for (let i = 0; i < vals.length; i++) {
      const v  = vals[i];
      const x1 = LABEL_W + i * TICK_W;
      const x2 = LABEL_W + (i + 1) * TICK_W;
      const yV = v === 1 ? hiY : loY;

      if (prevVal !== null && prevVal !== v) {
        const prevY = prevVal === 1 ? hiY : prevVal === 0 ? loY : midY;
        pathParts.push(`L${x1},${prevY} L${x1},${yV}`);
      } else if (i === 0) {
        pathParts.push(`M${x1},${yV}`);
      }

      if (v === 1) lines.push(`<rect x="${x1}" y="${hiY}" width="${TICK_W}" height="${loY - hiY}" fill="${color}" opacity="0.12"/>`);

      pathParts.push(`L${x2},${yV}`);
      prevVal = v;
    }

    if (pathParts.length > 0) {
      lines.push(`<path d="${pathParts.join(' ')}" fill="none" stroke="${color}" stroke-width="1.5"/>`);
    }

    for (let ti = 0; ti < totalTicks; ti++) {
      lines.push(`<line x1="${LABEL_W + ti * TICK_W}" y1="${HEADER_H}" x2="${LABEL_W + ti * TICK_W}" y2="${H}" stroke="#1e2a3a" stroke-width="${ti % 5 === 0 ? 0.8 : 0.3}"/>`);
    }
  });

  lines.push('</svg>');
  return lines.join('\n');
}

function buildMarkdownTable(traces: SignalTrace[], totalTicks: number): string {
  if (traces.length === 0 || totalTicks === 0) return '*(no data)*\n';

  const header = ['Tick', ...traces.map(t => t.label)];
  const sep    = header.map(() => '---');

  const rows = Array.from({ length: totalTicks }, (_, ti) =>
    [String(ti), ...traces.map(tr => {
      const v = (tr.values as SigVal[])[ti];
      return v === 2 ? 'X' : String(v);
    })]
  );

  const toRow = (cols: string[]) => `| ${cols.join(' | ')} |`;
  return [toRow(header), toRow(sep), ...rows.map(toRow)].join('\n') + '\n';
}

function escapeXML(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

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
