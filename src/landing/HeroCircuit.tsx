// A half adder that can be played with straight from the first screen.

import React, { useEffect, useState } from 'react';

const XOR = 'M300 62c30 0 30 96 0 96 58 0 96-16 120-48-24-32-62-48-120-48Z';
const AND = 'M306 242h54c38 0 60 22 60 48s-22 48-60 48h-54Z';

export function HeroCircuit() {
  const [a, setA] = useState(true);
  const [b, setB] = useState(false);
  const [touched, setTouched] = useState(false);

  // Counts 00, 01, 10, 11 by itself until someone takes over.
  useEffect(() => {
    if (touched || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let n = 2;
    const id = setInterval(() => { n = (n + 1) % 4; setA(n >= 2); setB(n % 2 === 1); }, 2200);
    return () => clearInterval(id);
  }, [touched]);

  const sum = a !== b;
  const carry = a && b;
  const wire = (d: string, on: boolean) => (
    <g>
      <path d={d} className={`wire ${on ? 'on' : ''}`} />
      {on && <path d={d} className="pulse" />}
    </g>
  );
  const flip = (set: typeof setA) => () => { setTouched(true); set((v) => !v); };
  const toggle = (label: string, value: boolean, y: number, set: typeof setA) => (
    <g
      className={`switch ${value ? 'on' : ''}`} role="switch" aria-checked={value} aria-label={`Input ${label}`} tabIndex={0}
      onClick={flip(set)} onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), flip(set)())}
    >
      <rect x="6" y={y - 26} width="92" height="52" rx="26" />
      <circle cx={value ? 72 : 32} cy={y} r="20" />
      <text x={value ? 32 : 72} y={y + 7}>{value ? 1 : 0}</text>
      <text x="52" y={y - 40} className="name">{label}</text>
    </g>
  );
  const lamp = (label: string, on: boolean, y: number) => (
    <g className={`lamp ${on ? 'on' : ''}`}>
      <circle cx="530" cy={y} r="30" />
      <text x="530" y={y + 7}>{on ? 1 : 0}</text>
      <text x="530" y={y - 42} className="name">{label}</text>
    </g>
  );

  return (
    <figure className="hero-circuit">
      <svg viewBox="0 0 580 390" aria-label={`Half adder: ${+a} plus ${+b} is ${+carry}${+sum} in binary`}>
        {wire('M98 90H322', a)}
        {wire('M160 90V268H306', a)}
        {wire('M98 310H306', b)}
        {wire('M210 310V280a12 12 0 0 1 0-24V130H322', b)}
        {wire('M420 110H500', sum)}
        {wire('M420 290H500', carry)}
        <circle cx="160" cy="90" r="6" className={`dot ${a ? 'on' : ''}`} />
        <circle cx="210" cy="310" r="6" className={`dot ${b ? 'on' : ''}`} />
        <path d={XOR} className={`gate ${sum ? 'on' : ''}`} />
        <path d="M284 62c30 26 30 70 0 96" className="gate-back" />
        <path d={AND} className={`gate ${carry ? 'on' : ''}`} />
        <text x="352" y="116" className="gate-name">XOR</text>
        <text x="356" y="296" className="gate-name">AND</text>
        {toggle('A', a, 90, setA)}
        {toggle('B', b, 310, setB)}
        {lamp('Sum', sum, 110)}
        {lamp('Carry', carry, 290)}
      </svg>
      <figcaption>
        <span className="equation"><b>{+a}</b> + <b>{+b}</b> = <b key={`${+carry}${+sum}`} className="result">{+carry}{+sum}</b></span>
        <span>{touched ? 'Binary, worked out by two gates.' : 'Flip A or B yourself.'}</span>
      </figcaption>
    </figure>
  );
}
