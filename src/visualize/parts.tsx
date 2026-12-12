// The parts as drawn in the Visualize view, in grid units. Gates show the
// switches inside them, so it is visible why the output is what it is.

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
      {/* A triangle only has room near its wide end. */}
      <Switches kind={kind} left={l + (narrow ? 0.2 : 0.55)} right={r - (narrow ? 0.2 : 0.45)} mid={h / 2} a={inputs[0] ?? 'X'} b={inputs[1] ?? 'X'} />
    </>
  );
}

/** The switch circuit with the same behaviour as the gate, before any bubble. */
function Switches({ kind, left, right, mid, a, b }: { kind: string; left: number; right: number; mid: number; a: LogicBitX; b: LogicBitX }) {
  const span = right - left;
  const wire = (d: string, live: boolean) => <path d={d} stroke={COLOR[live ? 1 : 0]} className="vz-thin" />;
  const source = <circle cx={left} cy={mid} r={0.13} fill={COLOR[1]} />;

  if (kind === 'NOT' || kind === 'BUFFER') {
    const closed = kind === 'NOT' ? a === 0 : a === 1;
    const at = left + span * 0.2;
    return (
      <>
        {source}
        {wire(`M ${left} ${mid} H ${at}`, true)}
        <Contact x={at} y={mid} w={span * 0.5} closed={closed} color={COLOR[closed ? 1 : 0]} />
        {wire(`M ${at + span * 0.5} ${mid} H ${right}`, closed)}
      </>
    );
  }

  const c = span * 0.3;
  if (kind === 'AND' || kind === 'NAND') {
    const first = left + span * 0.12;
    const second = first + c + span * 0.16;
    return (
      <>
        {source}
        {wire(`M ${left} ${mid} H ${first}`, true)}
        <Contact x={first} y={mid} w={c} closed={a === 1} color={COLOR[a === 1 ? 1 : 0]} />
        {wire(`M ${first + c} ${mid} H ${second}`, a === 1)}
        <Contact x={second} y={mid} w={c} closed={b === 1} color={COLOR[a === 1 && b === 1 ? 1 : 0]} />
        {wire(`M ${second + c} ${mid} H ${right}`, a === 1 && b === 1)}
      </>
    );
  }

  if (kind === 'OR' || kind === 'NOR') {
    const x = left + span * 0.3;
    const either = a === 1 || b === 1;
    return (
      <>
        {source}
        {wire(`M ${left} ${mid} H ${left + span * 0.15} V ${mid - 0.3} H ${x}`, true)}
        {wire(`M ${left + span * 0.15} ${mid} V ${mid + 0.45} H ${x}`, true)}
        <Contact x={x} y={mid - 0.3} w={c} closed={a === 1} color={COLOR[a === 1 ? 1 : 0]} />
        <Contact x={x} y={mid + 0.45} w={c} closed={b === 1} color={COLOR[b === 1 ? 1 : 0]} />
        {wire(`M ${x + c} ${mid - 0.3} H ${right - span * 0.15} V ${mid} H ${right}`, either)}
        {wire(`M ${x + c} ${mid + 0.45} H ${right - span * 0.15} V ${mid}`, b === 1)}
      </>
    );
  }

  // XOR: two changeover switches, as on a stairway light. They connect when
  // exactly one input is high.
  const up = mid - 0.35;
  const down = mid + 0.35;
  const from = a === 1 ? up : down;
  const to = b === 1 ? down : up;
  const live = from === to && a !== 'X' && b !== 'X';
  const color = COLOR[live ? 1 : 0];
  return (
    <>
      {source}
      {wire(`M ${left + span * 0.3} ${up} H ${right - span * 0.3}`, a === 1)}
      {wire(`M ${left + span * 0.3} ${down} H ${right - span * 0.3}`, a === 0)}
      <path d={`M ${left} ${mid} L ${left + span * 0.3} ${from}`} stroke={COLOR[1]} className="vz-contact" />
      <path d={`M ${right} ${mid} L ${right - span * 0.3} ${to}`} stroke={color} className="vz-contact" />
      <circle cx={right} cy={mid} r={0.09} fill={color} />
    </>
  );
}
