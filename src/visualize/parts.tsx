// The parts as drawn in the Visualize view, in grid units. Each gate shows a
// switch that closes when its output goes high.

import React from 'react';
import { getComponentDef, type Component, type LogicBitX, type PinId } from '../model/types';

export const COLOR: Record<string, string> = { 1: 'var(--accent-2)', 0: 'var(--muted)', X: 'var(--amber)' };

interface Props {
  component: Component;
  value: (pin: PinId) => LogicBitX;
  onToggle?: () => void;
}

export function Part({ component, value, onToggle }: Props) {
  const def = getComponentDef(component.kind);
  if (!def || component.kind === 'JUNCTION') return null;
  const { x, y } = component.position;
  const inputs = component.pinIds.slice(0, def.inputs.length).map(value);
  const outputs = component.pinIds.slice(def.inputs.length).map(value);
  const label = component.label ?? component.kind;

  let body: React.ReactNode;
  if (component.kind === 'INPUT' || component.kind === 'CLOCK') {
    body = <Source kind={component.kind} label={label} on={outputs[0] === 1} onToggle={onToggle} />;
  } else if (component.kind === 'OUTPUT') {
    body = <Lamp label={label} value={inputs[0] ?? 'X'} />;
  } else if (GATES.has(component.kind)) {
    body = <Gate kind={component.kind} w={def.width} h={def.height} inputs={inputs} output={outputs[0] ?? 'X'} pins={def.inputs.map((p) => p.offsetY)} />;
  } else {
    body = (
      <>
        <rect x={0.25} y={-0.15} width={def.width - 0.5} height={def.height + 0.3} rx={0.25} className="vz-body" />
        <text x={def.width / 2} y={-0.65} className="vz-name">{label}</text>
        {[...def.inputs, ...def.outputs].map((pin, i) => {
          const left = i < def.inputs.length;
          const v = left ? inputs[i] : outputs[i - def.inputs.length];
          return (
            <g key={i}>
              <path d={`M ${left ? 0 : def.width - 0.25} ${pin.offsetY} h 0.25`} stroke={COLOR[v]} className="vz-line" />
              <text x={left ? 0.45 : def.width - 0.45} y={pin.offsetY} className="vz-pin" style={{ textAnchor: left ? 'start' : 'end', fill: COLOR[v] }}>{pin.name}</text>
            </g>
          );
        })}
      </>
    );
  }
  return <g transform={`translate(${x} ${y})`}>{body}</g>;
}

function Source({ kind, label, on, onToggle }: { kind: string; label: string; on: boolean; onToggle?: () => void }) {
  return (
    <g
      className="vz-switch"
      role="switch"
      tabIndex={0}
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        onToggle?.();
      }}
    >
      <rect x={0} y={0} width={2} height={2} rx={0.3} className="vz-body" style={on ? { stroke: COLOR[1] } : undefined} />
      {kind === 'CLOCK' ? (
        <path d="M 0.35 1.35 h 0.35 v -0.7 h 0.6 v 0.7 h 0.35" stroke={COLOR[on ? 1 : 0]} className="vz-line" />
      ) : (
        <Contact x={0.45} y={1} w={1.1} closed={on} color={COLOR[on ? 1 : 0]} />
      )}
      <text x={-0.35} y={1} className="vz-name" style={{ textAnchor: 'end' }}>{label}</text>
    </g>
  );
}

function Lamp({ label, value }: { label: string; value: LogicBitX }) {
  return (
    <>
      <path d="M 0 0.2 H 1.5 L 2.2 1 L 1.5 1.8 H 0 Z" className="vz-body" style={value === 1 ? { fill: COLOR[1], stroke: COLOR[1] } : { stroke: COLOR[value] }} />
      <text x={0.85} y={1} className="vz-digit" style={{ fill: value === 1 ? '#fff' : COLOR[value] }}>{value}</text>
      <text x={2.55} y={1} className="vz-name" style={{ textAnchor: 'start' }}>{label}</text>
    </>
  );
}

/** Two terminals and a lever that either touches both or lifts off. */
function Contact({ x, y, w, closed, color }: { x: number; y: number; w: number; closed: boolean; color: string }) {
  return (
    <g stroke={color} fill={color} className="vz-contact">
      <path d={`M ${x} ${y} L ${x + w} ${closed ? y : y - w * 0.55}`} />
      <circle cx={x} cy={y} r={0.09} />
      <circle cx={x + w} cy={y} r={0.09} />
    </g>
  );
}

const GATES = new Set(['AND', 'OR', 'NOT', 'BUFFER', 'NAND', 'NOR', 'XOR', 'XNOR']);
const INVERTING = new Set(['NOT', 'NAND', 'NOR', 'XNOR']);

function outline(kind: string, l: number, r: number, h: number): string {
  if (kind === 'AND' || kind === 'NAND') {
    return `M ${l} 0 H ${r - h / 2} A ${h / 2} ${h / 2} 0 0 1 ${r - h / 2} ${h} H ${l} Z`;
  }
  if (kind === 'NOT' || kind === 'BUFFER') return `M ${l} 0 L ${r} ${h / 2} L ${l} ${h} Z`;
  return `M ${l} 0 Q ${r - 0.8} 0 ${r} ${h / 2} Q ${r - 0.8} ${h} ${l} ${h} Q ${l + 0.8} ${h / 2} ${l} 0 Z`;
}

function Gate({ kind, w, h, inputs, output, pins }: { kind: string; w: number; h: number; inputs: LogicBitX[]; output: LogicBitX; pins: number[] }) {
  const inverting = INVERTING.has(kind);
  const l = 0.5;
  const r = w - (inverting ? 0.95 : 0.5);
  const end = inverting ? r + 0.44 : r;
  const narrow = kind === 'NOT' || kind === 'BUFFER';
  return (
    <>
      {pins.map((py, i) => <path key={i} d={`M 0 ${py} H ${l + 0.5}`} stroke={COLOR[inputs[i]]} className="vz-line" />)}
      <path d={`M ${end} ${h / 2} H ${w}`} stroke={COLOR[output]} className="vz-line" />
      <path d={outline(kind, l, r, h)} className="vz-body" style={{ stroke: COLOR[output] }} />
      {(kind === 'XOR' || kind === 'XNOR') && <path d={`M ${l - 0.3} 0 Q ${l + 0.5} ${h / 2} ${l - 0.3} ${h}`} className="vz-outline" stroke={COLOR[output]} />}
      {inverting && <circle cx={r + 0.22} cy={h / 2} r={0.2} className="vz-body" style={{ stroke: COLOR[output] }} />}
      {/* One switch per gate, closed while the output is 1. A triangle only has room near its wide end. */}
      <Contact x={l + (narrow ? 0.25 : 0.8)} y={h / 2} w={narrow ? 0.9 : 1.1} closed={output === 1} color={COLOR[output]} />
    </>
  );
}
