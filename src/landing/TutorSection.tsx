// A scripted exchange: pointing at a part name lights that part in the drawing,
// which is what the names in a real reply do.

import React, { useState } from 'react';
import { useInView } from './useInView';

const AGENTS = ['Claude Code', 'Codex', 'Cursor', 'OpenCode', 'Antigravity', 'Kiro'];

export function TutorSection() {
  const [ref, seen] = useInView<HTMLDivElement>(0.4);
  const [part, setPart] = useState<string | null>(null);
  const ref_ = (name: string) => (
    <button className="part" onPointerEnter={() => setPart(name)} onPointerLeave={() => setPart(null)} onFocus={() => setPart(name)} onBlur={() => setPart(null)}>{name}</button>
  );
  const lit = (name: string) => (part === name ? 'lit' : '');

  return (
    <section className="tutor" id="tutor">
      <div className="section-head">
        <h2>Ask why. It can see your circuit.</h2>
        <p>The tutor gets your wiring and the live signal values, so it answers about the thing in front of you. It can suggest a circuit; you decide whether it goes on the canvas.</p>
      </div>

      <div className={`talk ${seen ? 'play' : ''}`} ref={ref}>
        <svg viewBox="0 0 420 300" aria-hidden="true">
          <path className="w on" d="M60 70H204" /><path className="w on" d="M100 70V200H190" />
          <path className="w" d="M60 230H190" /><path className="w" d="M140 230V210a10 10 0 0 1 0-20V100H204" />
          <path className="w on" d="M290 85H350" /><path className="w" d="M290 215H350" />
          <g className={`g ${lit('XOR 1')}`}><path d="M184 45c28 0 28 80 0 80 55 0 90-14 106-40-16-26-51-40-106-40Z" /><path d="M170 45c28 26 28 54 0 80" /><text x="232" y="91">XOR 1</text></g>
          <g className={`g ${lit('AND 1')}`}><path d="M190 180h56c30 0 44 16 44 35s-14 35-44 35h-56Z" /><text x="232" y="221">AND 1</text></g>
          <g className={`t on ${lit('A')}`}><rect x="20" y="50" width="40" height="40" rx="10" /><text x="40" y="76">A</text></g>
          <g className={`t ${lit('B')}`}><rect x="20" y="210" width="40" height="40" rx="10" /><text x="40" y="236">B</text></g>
          <g className={`t on ${lit('Sum')}`}><circle cx="374" cy="85" r="24" /><text x="374" y="90">Sum</text></g>
          <g className={`t ${lit('Carry')}`}><circle cx="374" cy="215" r="24" /><text x="374" y="220">Carry</text></g>
        </svg>

        <div className="chat">
          <p className="me">Why is Carry off?</p>
          <p className="typing" aria-hidden="true"><i /><i /><i /></p>
          <div className="them">
            <p>{ref_('AND 1')} only turns on when both of its inputs are on. {ref_('A')} is 1, but {ref_('B')} is 0, so {ref_('Carry')} stays off.</p>
            <p>{ref_('XOR 1')} sees exactly one 1, which is why {ref_('Sum')} is lit.</p>
          </div>
        </div>
      </div>

      <div className="agents">
        <p>It runs on a coding agent you already have, through a small proxy on your own machine. DELTA holds no API keys.</p>
        <ul>{AGENTS.map((a) => <li key={a}>{a}</li>)}</ul>
      </div>
    </section>
  );
}
