// An optional full-window view that plays the circuit slowly: changes travel
// along the wires, and each gate reacts when they reach it.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize, Pause, Play, RotateCcw, StepForward, X } from 'lucide-react';
import { useStore } from '../store';
import { useSimStore } from '../store/simStore';
import { inputNet, toggleInput } from '../store/inputs';
import { getComponentDef, type CircuitGraph, type ComponentId, type LogicBitX, type Vec2 } from '../model/types';
import { wheelView, type Viewport } from '../interaction/wheel';
import { branchPoints } from '../wire/layout';
import { Flow, valueAt, type NetState } from './flow';
import { COLOR, Part } from './parts';
import './visualize.css';

/** Pause between a settled circuit and the next clock edge, in flow time. */
const CLOCK_GAP = 6;

/** A new run of the circuit, starting from what the canvas currently shows. */
function startFlow(graph: CircuitGraph): Flow {
  const { inputOverrides, netValues } = useSimStore.getState();
  const sources = new Map<ComponentId, 0 | 1>();
  for (const c of Object.values(graph.components)) {
    if (c.kind !== 'INPUT') continue;
    const net = inputNet(graph, c.id);
    if (net) sources.set(c.id, inputOverrides[net] ?? 0);
  }
  const known = new Map<string, LogicBitX>();
  for (const [net, v] of Object.entries(netValues)) if (v === 0 || v === 1) known.set(net, v);
  return new Flow(graph, sources, known);
}

function flipClocks(flow: Flow): boolean {
  let flipped = false;
  for (const c of Object.values(flow.graph.components)) {
    if (c.kind !== 'CLOCK') continue;
    flow.setSource(c.id, flow.pins.get(c.pinIds[0]) === 1 ? 0 : 1);
    flipped = true;
  }
  return flipped;
}

/** The area the drawing needs, with room for the labels beside it. */
function bounds(flow: Flow) {
  const points: Vec2[] = [...flow.nets.values()].flatMap((n) => n.edges.flatMap((e) => [e.a, e.b]));
  for (const c of Object.values(flow.graph.components)) {
    const def = getComponentDef(c.kind);
    points.push(c.position, { x: c.position.x + (def?.width ?? 4), y: c.position.y + (def?.height ?? 3) });
  }
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { left: Math.min(...xs) - 4, right: Math.max(...xs) + 5, top: Math.min(...ys) - 2, bottom: Math.max(...ys) + 2 };
}

export function VisualizeView({ onClose }: { onClose: () => void }) {
  const graph = useStore((s) => s.graph);
  const overrides = useSimStore((s) => s.inputOverrides);
  const [run, setRun] = useState(0);
  const flow = useMemo(() => startFlow(graph), [graph, run]);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(8);
  const [, setFrame] = useState(0);
  const redraw = () => setFrame((n) => n + 1);

  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  // Switches can be flipped here or anywhere else in the app.
  useEffect(() => {
    for (const c of Object.values(flow.graph.components)) {
      if (c.kind !== 'INPUT') continue;
      const net = inputNet(flow.graph, c.id);
      if (net) flow.setSource(c.id, overrides[net] ?? 0);
    }
    redraw();
  }, [flow, overrides]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    let idle = 0;
    const loop = (time: number) => {
      // A tab left in the background must not jump far ahead on return.
      const elapsed = (Math.min(100, time - last) / 1000) * speed;
      last = time;
      if (flow.busy) {
        idle = 0;
        flow.advance(flow.now + elapsed);
        redraw();
      } else if ((idle += elapsed) >= CLOCK_GAP && flipClocks(flow)) {
        idle = 0;
        redraw();
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [flow, playing, speed]);

  const step = () => {
    setPlaying(false);
    if (!flow.busy) flipClocks(flow);
    const before = flow.now;
    flow.step();
    // Nothing left to happen: let the last signals finish their journey.
    if (flow.now === before) flow.advance(flow.now + 10_000);
    redraw();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as Element).closest('button, input, [role="switch"]')) return;
    if (e.key === ' ') setPlaying((p) => !p);
    else if (e.key === 'ArrowRight') step();
    else return;
    e.preventDefault();
  };

  const empty = Object.keys(graph.components).length === 0;

  return (
    <dialog ref={dialog} className="vz clay-panel" aria-label="Visualize" onClose={onClose} onKeyDown={onKeyDown}>
      <header className="vz-bar">
        <span className="hidden sm:inline font-bold text-[15px] mr-2 select-none">Visualize</span>
        <button className="btn btn-primary" aria-label={playing ? 'Pause' : 'Play'} onClick={() => setPlaying(!playing)}>
          {playing ? <Pause size={14} /> : <Play size={14} />}<span className="hidden sm:inline">{playing ? 'Pause' : 'Play'}</span>
        </button>
        <button className="btn" title="Next thing that happens (→)" aria-label="Step" onClick={step}><StepForward size={14} /><span className="hidden sm:inline">Step</span></button>
        <button className="btn" title="Start again from the current switches" aria-label="Restart" onClick={() => setRun(run + 1)}><RotateCcw size={14} /><span className="hidden sm:inline">Restart</span></button>
        <label className="flex items-center gap-2 text-xs text-[var(--muted)]">
          <span className="hidden sm:inline">Speed</span>
          <input type="range" min={1} max={30} value={speed} aria-label="Speed" onChange={(e) => setSpeed(Number(e.target.value))} className="w-20 sm:w-32" />
        </label>
        <span className="flex-1" />
        <button className="btn btn-icon" title="Close (Esc)" aria-label="Close" onClick={() => dialog.current?.close()}><X size={16} /></button>
      </header>
      {empty ? (
        <p className="flex-1 grid place-content-center px-6 text-center text-sm text-[var(--muted)]">Put a switch, a gate and a lamp on the canvas, then open Visualize again.</p>
      ) : (
        <Stage flow={flow} />
      )}
      <footer className="px-3 py-1.5 text-[11px] text-[var(--muted)] border-t border-[var(--border)]">
        Click a switch and follow the change. Space plays or pauses, → steps, scroll zooms, drag to move.
      </footer>
    </dialog>
  );
}

function Stage({ flow }: { flow: Flow }) {
  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<Viewport | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const box = useMemo(() => bounds(flow), [flow]);
  const branches = useMemo(() => branchPoints(flow.graph), [flow]);

  const fit = () => {
    const el = svg.current;
    if (!el) return;
    const { clientWidth: w, clientHeight: h } = el;
    const scale = Math.max(6, Math.min(48, w / (box.right - box.left), h / (box.bottom - box.top)));
    setView({ scale, x: (w - (box.left + box.right) * scale) / 2, y: (h - (box.top + box.bottom) * scale) / 2 });
  };

  useEffect(() => {
    fit();
    const el = svg.current!;
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    // Added by hand because React's wheel listener cannot stop page zoom.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setView((v) => {
        if (!v) return v;
        // wheelView limits scale to 8; this view counts pixels per grid unit.
        const next = wheelView({ ...v, scale: v.scale / 24 }, e);
        return { ...next, scale: next.scale * 24 };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener('wheel', onWheel);
    };
  }, [box]);

  return (
    <div className="flex-1 min-h-0 relative">
      <svg
        ref={svg}
        className="vz-stage"
        onPointerDown={(e) => {
          if (e.button > 1 || (e.target as Element).closest('[role="switch"]')) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          const from = drag.current;
          if (!from) return;
          drag.current = { x: e.clientX, y: e.clientY };
          setView((v) => v && { ...v, x: v.x + e.clientX - from.x, y: v.y + e.clientY - from.y });
        }}
        onLostPointerCapture={() => { drag.current = null; }}
      >
        {view && (
          <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
            {[...flow.nets.values()].map((net) => <Wires key={net.net} net={net} now={flow.now} />)}
            {branches.map(({ net, point }) => {
              const state = flow.nets.get(net);
              const edge = state?.edges.find((e) => e.b.x === point.x && e.b.y === point.y);
              return state && <circle key={`${net}:${point.x},${point.y}`} cx={point.x} cy={point.y} r={0.18} fill={COLOR[valueAt(state, edge?.db ?? 0, flow.now)]} />;
            })}
            {Object.values(flow.graph.components).map((c) => (
              <Part key={c.id} component={c} value={(pin) => flow.pins.get(pin) ?? 'X'} onToggle={c.kind === 'INPUT' ? () => toggleInput(c.id) : undefined} />
            ))}
            {[...flow.nets.values()].map((net) => <Fronts key={net.net} net={net} now={flow.now} />)}
          </g>
        )}
      </svg>
      <button className="btn btn-icon absolute right-2 bottom-2" title="Fit to window" aria-label="Fit to window" onClick={fit}><Maximize size={14} /></button>
    </div>
  );
}

const along = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** A net in its old colour, painted over as far as each newer value has got. */
function Wires({ net, now }: { net: NetState; now: number }) {
  const line = (from: Vec2, to: Vec2, value: LogicBitX, id: string) => (
    <path key={id} d={`M ${from.x} ${from.y} L ${to.x} ${to.y}`} stroke={COLOR[value]} className="vz-line" />
  );
  return (
    <g>
      {net.edges.map((e, i) => line(e.a, e.b, net.base, `b${i}`))}
      {net.waves.flatMap((wave, w) =>
        net.edges.map((e, i) => {
          const reach = now - wave.start;
          if (reach <= e.da) return null;
          return line(e.a, along(e.a, e.b, Math.min(1, (reach - e.da) / (e.db - e.da))), wave.value, `${w}-${i}`);
        }),
      )}
    </g>
  );
}

/** The value being carried, shown at the leading edge of each change. */
function Fronts({ net, now }: { net: NetState; now: number }) {
  return (
    <>
      {net.waves.flatMap((wave, w) => {
        const reach = now - wave.start;
        const places = new Map<string, Vec2>();
        for (const e of net.edges) {
          if (reach < e.da || reach >= e.db) continue;
          const p = along(e.a, e.b, (reach - e.da) / (e.db - e.da));
          places.set(`${p.x.toFixed(2)},${p.y.toFixed(2)}`, p);
        }
        return [...places].map(([key, p]) => (
          <g key={`${w}:${key}`} transform={`translate(${p.x} ${p.y})`} className="vz-front">
            <rect x={-0.45} y={-0.45} width={0.9} height={0.9} rx={0.22} style={{ fill: wave.value === 1 ? COLOR[1] : 'var(--panel)', stroke: COLOR[wave.value] }} />
            <text className="vz-digit" style={{ fill: wave.value === 1 ? '#fff' : 'var(--text)' }}>{wave.value}</text>
          </g>
        ));
      })}
    </>
  );
}
