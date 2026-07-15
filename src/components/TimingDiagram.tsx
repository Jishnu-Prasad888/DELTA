/**
 * TimingDiagram.tsx
 * Timing diagram panel with:
 *   - Manual drag/drop reordering
 *   - Up/down move buttons
 *
 * Placement:
 *   src/components/TimingDiagram.tsx
 */

import React, {
  useRef,
  useState,
  useCallback,
  useMemo,
  useEffect,
} from "react";

import { useSimStore } from "../store/simStore";
import { useStore } from "../store";
import type { SignalTrace } from "../bridge/wasm";

// SigVal as used by WASM: 0=LOW, 1=HIGH, 2=UNKNOWN
type SigVal = 0 | 1 | 2;

// Augment the WASM SignalTrace locally to include our injected color.
type ColoredTrace = SignalTrace & { color?: string };

// ─── Layout constants ─────────────────────────────────────────────────────────
const LABEL_W = 120;
const ROW_H = 32;
const TICK_W = 20;
const HEADER_H = 24;

// ─── Colours ─────────────────────────────────────────────────────────────────
const SIG_COLOR: Record<string, string> = {
  clock: "#63c4ff",
  input: "#7b83ff",
  output: "#47b49d",
  wire: "#c07bff",
};
const SIG_X = "#c9c0e6";

export type PanelMode = "split" | "modal" | "collapsed";
export type PanelTab = 'timing' | 'inputs';

interface Props {
  mode: PanelMode;
  panelTab: PanelTab;
  setPanelTab: (t: PanelTab) => void;
  onClose: () => void;
}

export function TimingDiagram({ mode, panelTab, setPanelTab, onClose }: Props) {
  const traces = useSimStore((s) => s.traces) as SignalTrace[];
  const tick = useSimStore((s) => s.tick);
  const graph = useStore(s => s.graph);
  const inputOverrides = useSimStore(s => s.inputOverrides);
  const setInput = useSimStore(s => s.setInput);

  const inputComponents = useMemo(() => Object.values(graph.components).filter(c => c.kind === 'INPUT'), [graph.components]);
  const [inputSearch, setInputSearch] = useState('');
  const [dualView, setDualView] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);

  // ────────────────────────────────────────────────────────────────────────────
  // Manual ordering state
  // ────────────────────────────────────────────────────────────────────────────

  const [orderedIds, setOrderedIds] = useState<number[]>([]);

  useEffect(() => {
    setOrderedIds((prev) => {
      const current = traces.map((t) => t.net_idx);

      // Preserve existing ordering
      const preserved = prev.filter((id) => current.includes(id));

      // Add new traces
      const missing = current.filter((id) => !preserved.includes(id));

      return [...preserved, ...missing];
    });
  }, [traces]);

  const orderedTraces = useMemo(() => {
    const map = new Map(traces.map((t) => [t.net_idx, t]));

    return orderedIds
      .map((id) => map.get(id))
      .filter(Boolean) as ColoredTrace[];
  }, [traces, orderedIds]);

  // ────────────────────────────────────────────────────────────────────────────
  // Drag & drop
  // ────────────────────────────────────────────────────────────────────────────

  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const onDragStart = (index: number) => {
    setDragIndex(index);
  };

  const onDropRow = (dropIndex: number) => {
    if (dragIndex === null || dragIndex === dropIndex) return;

    setOrderedIds((prev) => {
      const next = [...prev];

      const [moved] = next.splice(dragIndex, 1);

      next.splice(dropIndex, 0, moved);

      return next;
    });

    setDragIndex(null);
  };

  // ────────────────────────────────────────────────────────────────────────────
  // Move buttons
  // ────────────────────────────────────────────────────────────────────────────

  const moveTrace = useCallback((index: number, dir: -1 | 1) => {
    setOrderedIds((prev) => {
      const next = [...prev];

      const target = index + dir;

      if (target < 0 || target >= next.length) return prev;

      [next[index], next[target]] = [next[target], next[index]];

      return next;
    });
  }, []);

  // ────────────────────────────────────────────────────────────────────────────
  // Auto-scroll
  // ────────────────────────────────────────────────────────────────────────────

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
    }
  }, [tick]);

  // Total ticks = length of the first trace's values array.
  const totalTicks = orderedTraces[0]?.values.length ?? 0;

  const svgW = Math.max(totalTicks * TICK_W, 400);
  const svgH = HEADER_H + orderedTraces.length * ROW_H;

  // ────────────────────────────────────────────────────────────────────────────
  // Export
  // ────────────────────────────────────────────────────────────────────────────

  const exportSVG = useCallback(() => {
    const full = buildFullSVG(orderedTraces, totalTicks);

    const blob = new Blob([full], { type: "image/svg+xml" });

    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");

    a.href = url;
    a.download = "timing.svg";

    a.click();

    URL.revokeObjectURL(url);
  }, [orderedTraces, totalTicks]);

  const exportMarkdown = useCallback(() => {
    const md = buildMarkdownTable(orderedTraces, totalTicks);

    const blob = new Blob([md], { type: "text/markdown" });

    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");

    a.href = url;
    a.download = "timing.md";

    a.click();

    URL.revokeObjectURL(url);
  }, [orderedTraces, totalTicks]);

  if (mode === "collapsed") return null;

  const renderTimingBody = () => (
    orderedTraces.length === 0 ? (
      <div className="flex-1 flex items-center justify-center text-[11px] font-mono text-slate-700">
        Run the simulation to see signals here.
      </div>
    ) : (
      <div
        ref={scrollRef}
        className="flex-1 overflow-auto bg-[var(--panel-soft)] timing-scrollbar relative"
      >
        <div className="flex min-w-max">
          {/* Sticky label column */}
          <div
            className="sticky left-0 z-10 bg-[var(--panel-soft)] border-r border-[var(--border)] flex-shrink-0"
            style={{ width: LABEL_W }}
          >
            <div
              style={{ height: HEADER_H }}
              className="border-b border-[var(--border)] sticky top-0 bg-[var(--panel-soft)] z-20"
            />

            {orderedTraces.map((tr, index) => (
              <div
                key={tr.net_idx}
                draggable
                onDragStart={() => onDragStart(index)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => onDropRow(index)}
                className="
                  flex items-center px-2 gap-1.5
                  border-b border-[var(--border)]
                  bg-[var(--panel-soft)]
                  cursor-move
                  hover:bg-[var(--panel)]
                  transition-colors
                "
                style={{ height: ROW_H }}
              >
                <div className="flex flex-col mr-1 text-[var(--muted)]">
                  <button
                    onClick={() => moveTrace(index, -1)}
                    className="
                      text-[8px]
                      leading-none
                      text-slate-600
                      hover:text-slate-200
                    "
                    title="Move up"
                  >
                    ▲
                  </button>

                  <button
                    onClick={() => moveTrace(index, 1)}
                    className="
                      text-[8px]
                      leading-none
                      text-slate-600
                      hover:text-slate-200
                    "
                    title="Move down"
                  >
                    ▼
                  </button>
                </div>

                <span
                  className="w-2 h-2 rounded-full flex-shrink-0 shadow-[0_0_0_4px_rgba(255,255,255,0.6)]"
                  style={{
                    background:
                      (tr as ColoredTrace).color ?? SIG_COLOR["wire"],
                  }}
                />

                <span
                  className="text-[11px] font-mono truncate text-[var(--text)]"
                  title={tr.label}
                >
                  {tr.label}
                </span>
              </div>
            ))}
          </div>

          <div className="flex-1">
            <svg
              width={svgW}
              height={svgH}
              style={{
                display: "block",
                minWidth: svgW,
              }}
            >
              <WaveformContent
                traces={orderedTraces}
                totalTicks={totalTicks}
                svgW={svgW}
              />
            </svg>
          </div>
        </div>
      </div>
    )
  );

  const timingContent = (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 px-4 py-2 bg-[var(--panel)] border-b border-[var(--border)] flex-shrink-0 select-none rounded-t-xl">
        <div className="flex items-center gap-2">
          <TabButton active={panelTab === 'timing'} onClick={() => setPanelTab('timing')}>Timing</TabButton>
          <TabButton active={panelTab === 'inputs'} onClick={() => setPanelTab('inputs')}>Inputs</TabButton>
        </div>

        {panelTab === 'timing' && (
          <span className="text-[11px] font-mono text-[var(--muted)] ml-3">
            {totalTicks} ticks · {orderedTraces.length} signals
          </span>
        )}

        <div className="ml-auto flex items-center gap-1">
          {panelTab === 'timing' && orderedTraces.length > 0 && (
            <>
              <HeaderBtn
                onClick={exportSVG}
                label="↓ SVG"
                title="Export as SVG"
              />

              <HeaderBtn
                onClick={exportMarkdown}
                label="↓ MD"
                title="Export as Markdown table"
              />
            </>
          )}

          <HeaderBtn
            onClick={() => setDualView(v => !v)}
            label={dualView ? 'Single view' : 'Split both'}
            title="Show Timing and Inputs side by side"
          />

          <HeaderBtn onClick={onClose} label="×" title="Close panel" />
        </div>
      </div>

      {dualView ? (
        <div className="flex flex-1 min-h-0 border-t border-[var(--border)]">
          <div className="flex-1 min-w-0 border-r border-[var(--border)] flex flex-col min-h-0">
            {renderTimingBody()}
          </div>
          <div className="flex-1 min-w-0 flex flex-col min-h-0">
            <InputsPanel
              search={inputSearch}
              setSearch={setInputSearch}
              components={inputComponents}
              pins={graph.pins as Record<string, any>}
              overrides={inputOverrides}
              setInput={setInput}
            />
          </div>
        </div>
      ) : panelTab === 'timing' ? (
        renderTimingBody()
      ) : (
        <InputsPanel
          search={inputSearch}
          setSearch={setInputSearch}
          components={inputComponents}
          pins={graph.pins as Record<string, any>}
          overrides={inputOverrides}
          setInput={setInput}
        />
      )}
    </div>
  );

  if (mode === "modal") {
    return (
      <div
        className="
          fixed inset-0 z-40
          flex items-end justify-center
          bg-black/30 backdrop-blur-sm sm:pb-4
        "
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="
            bg-[var(--panel)]
            border border-[var(--border)]
            rounded-2xl
            shadow-[var(--shadow)]
            w-full sm:w-[95vw] lg:w-[90vw]
            overflow-hidden
            flex flex-col
          "
          style={{
            height: "50vh",
            minHeight: 180,
          }}
        >
          {timingContent}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full border-t border-[var(--border)] bg-[var(--panel-soft)] rounded-t-2xl">
      {timingContent}
    </div>
  );
}

// ─── Waveform SVG ─────────────────────────────────────────────────────────────

function WaveformContent({
  traces,
  totalTicks,
  svgW,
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
          x1={ti * TICK_W}
          y1={0}
          x2={ti * TICK_W}
          y2={HEADER_H + traces.length * ROW_H}
          stroke="#e4dcff"
          strokeWidth={ti % 5 === 0 ? 0.8 : 0.4}
        />
      ))}

      {/* Tick header numbers */}
      {Array.from({ length: totalTicks }).map((_, ti) =>
        ti % 5 === 0 ? (
          <text
            key={ti}
            x={ti * TICK_W + 2}
            y={HEADER_H - 6}
            fill="#475569"
            fontSize={8}
            fontFamily="monospace"
          >
            {ti}
          </text>
        ) : null,
      )}

      <line
        x1={0}
        y1={HEADER_H}
        x2={svgW}
        y2={HEADER_H}
        stroke="#e4dcff"
        strokeWidth={1}
      />

      {/* Signal rows */}
      {traces.map((tr, ri) => {
        const y0 = HEADER_H + ri * ROW_H;

        return (
          <g key={tr.net_idx}>
            <rect
              x={0}
              y={y0}
              width={svgW}
              height={ROW_H}
              fill={ri % 2 === 0 ? "#f5f0ff66" : "transparent"}
            />

            <line
              x1={0}
              y1={y0 + ROW_H}
              x2={svgW}
              y2={y0 + ROW_H}
              stroke="#e4dcff"
              strokeWidth={0.5}
            />

            <WaveRow trace={tr} y0={y0} />
          </g>
        );
      })}
    </>
  );
}

function WaveRow({ trace, y0 }: { trace: ColoredTrace; y0: number }) {
  const color = trace.color ?? SIG_COLOR["wire"];

  const hiY = y0 + 4;
  const loY = y0 + ROW_H - 4;
  const midY = y0 + ROW_H / 2;

  const vals = trace.values as SigVal[];

  if (vals.length === 0) return null;

  const pathParts: string[] = [];

  let prevVal: SigVal | null = null;

  const fillRects: React.ReactNode[] = [];

  for (let i = 0; i < vals.length; i++) {
    const v = vals[i];

    const x1 = i * TICK_W;
    const x2 = (i + 1) * TICK_W;

    // 0=LOW → loY, 1=HIGH → hiY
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
        <rect
          key={i}
          x={x1}
          y={hiY}
          width={TICK_W}
          height={loY - hiY}
          fill={color}
          opacity={0.12}
        />,
      );
    }

    prevVal = v;
  }

  return (
    <g>
      {fillRects}

      <path
        d={pathParts.join(" ")}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinejoin="miter"
      />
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
    lines.push(
      `<text x="${
        LABEL_W + ti * TICK_W + 2
      }" y="${HEADER_H - 6}" fill="#475569" font-size="8">${ti}</text>`,
    );
  }

  traces.forEach((tr, ri) => {
    const y0 = HEADER_H + ri * ROW_H;

    const color = (tr as ColoredTrace).color ?? SIG_COLOR["wire"];

    const hiY = y0 + 4;
    const loY = y0 + ROW_H - 4;
    const midY = y0 + ROW_H / 2;

    lines.push(
      `<text x="4" y="${
        y0 + ROW_H / 2 + 4
      }" fill="${color}" font-size="9">${escapeXML(tr.label)}</text>`,
    );

    lines.push(
      `<line x1="0" y1="${y0 + ROW_H}" x2="${W}" y2="${
        y0 + ROW_H
      }" stroke="#1e2a3a" stroke-width="0.5"/>`,
    );

    const vals = tr.values as SigVal[];

    const pathParts: string[] = [];

    let prevVal: SigVal | null = null;

    for (let i = 0; i < vals.length; i++) {
      const v = vals[i];

      const x1 = LABEL_W + i * TICK_W;
      const x2 = LABEL_W + (i + 1) * TICK_W;

      const yV = v === 1 ? hiY : loY;

      if (prevVal !== null && prevVal !== v) {
        const prevY = prevVal === 1 ? hiY : prevVal === 0 ? loY : midY;

        pathParts.push(`L${x1},${prevY} L${x1},${yV}`);
      } else if (i === 0) {
        pathParts.push(`M${x1},${yV}`);
      }

      if (v === 1) {
        lines.push(
          `<rect x="${x1}" y="${hiY}" width="${TICK_W}" height="${
            loY - hiY
          }" fill="${color}" opacity="0.12"/>`,
        );
      }

      pathParts.push(`L${x2},${yV}`);

      prevVal = v;
    }

    if (pathParts.length > 0) {
      lines.push(
        `<path d="${pathParts.join(
          " ",
        )}" fill="none" stroke="${color}" stroke-width="1.5"/>`,
      );
    }

    for (let ti = 0; ti < totalTicks; ti++) {
      lines.push(
        `<line x1="${LABEL_W + ti * TICK_W}" y1="${HEADER_H}" x2="${
          LABEL_W + ti * TICK_W
        }" y2="${H}" stroke="#1e2a3a" stroke-width="${
          ti % 5 === 0 ? 0.8 : 0.3
        }"/>`,
      );
    }
  });

  lines.push("</svg>");

  return lines.join("\n");
}

function buildMarkdownTable(traces: SignalTrace[], totalTicks: number): string {
  if (traces.length === 0 || totalTicks === 0) {
    return "*(no data)*\n";
  }

  const header = ["Tick", ...traces.map((t) => t.label)];

  const sep = header.map(() => "---");

  const rows = Array.from({ length: totalTicks }, (_, ti) => [
    String(ti),

    ...traces.map((tr) => {
      const v = (tr.values as SigVal[])[ti];

      return v === 2 ? "X" : String(v);
    }),
  ]);

  const toRow = (cols: string[]) => `| ${cols.join(" | ")} |`;

  return [toRow(header), toRow(sep), ...rows.map(toRow)].join("\n") + "\n";
}

function escapeXML(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function HeaderBtn({
  onClick,
  label,
  title,
}: {
  onClick: () => void;
  label: string;
  title?: string;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="px-3 py-1 rounded-full text-[11px] font-mono text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)] transition-colors shadow-[var(--inset)]"
    >
      {label}
    </button>
  );
}

function TabButton({ active, children, onClick }: { active: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`px-3 py-1.5 text-[11px] font-mono rounded-full border ${active ? 'bg-[var(--panel-soft)] text-[var(--text)] border-[var(--border-strong)] shadow-[var(--shadow)]' : 'text-[var(--muted)] border-transparent hover:text-[var(--text)]'}`}
    >
      {children}
    </button>
  );
}

function InputsPanel({
  search,
  setSearch,
  components,
  pins,
  overrides,
  setInput,
}: {
  search: string;
  setSearch: (v: string) => void;
  components: any[];
  pins: Record<string, any>;
  overrides: Record<string, 0 | 1>;
  setInput: (netId: string, val: 0 | 1) => void;
}) {
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return components;
    return components.filter((c) => (c.label || c.kind || '').toLowerCase().includes(q));
  }, [components, search]);

  return (
    <div className="flex-1 flex flex-col bg-[var(--panel-soft)]">
      <div className="px-4 py-2 border-b border-[var(--border)] flex items-center gap-2 bg-[var(--panel)]">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search inputs..."
          className="w-full bg-[var(--panel-soft)] border border-[var(--border)] rounded-lg px-3 py-1.5 text-[12px] font-mono text-[var(--text)] outline-none focus:border-[var(--accent)] shadow-inner"
        />
        <span className="text-[11px] font-mono text-[var(--muted)]">{filtered.length} shown</span>
      </div>

      <div className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 overflow-auto">
        {filtered.map((comp) => {
          const pinId = comp.pinIds?.[0];
          const pin = pinId ? pins[pinId] : null;
          const netId = (pin?.netId as string | undefined) ?? null;
          const val = netId ? overrides[netId] ?? 0 : 0;

          return (
            <div key={comp.id} className="clay-panel p-3 flex flex-col gap-2">
              <div className="text-[11px] font-mono text-[var(--text)] truncate" title={comp.label || comp.kind}>
                {comp.label || comp.kind}
              </div>
              <button
                onClick={() => netId && setInput(netId, val === 0 ? 1 : 0)}
                disabled={!netId}
                className={`clay-button h-9 px-3 py-1 text-[11px] font-mono font-semibold ${
                  val === 1 ? 'text-[var(--accent-2)]' : 'text-[var(--muted)]'
                } ${!netId ? 'opacity-40 cursor-not-allowed' : ''}`}
              >
                {val === 1 ? 'HI' : 'LO'}
              </button>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="col-span-full text-center text-[11px] font-mono text-[var(--muted)]">No inputs match.</div>
        )}
      </div>
    </div>
  );
}
