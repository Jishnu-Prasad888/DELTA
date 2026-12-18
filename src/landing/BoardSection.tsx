// The real code generator, run on a half adder as the visitor picks a board.

import React, { useMemo, useState } from 'react';
import { BOARDS, type BoardId } from '../hardware/boards';
import { buildForBoard } from '../hardware';
import { preloadCompositeComponents } from '../model/library';
import { deserializeNetlist } from '../model/netlist';
import { EXAMPLES } from '../model/examples';
import { CopyButton } from './CopyButton';

preloadCompositeComponents();
const halfAdder = deserializeNetlist(JSON.stringify(EXAMPLES[0].circuit));

export function BoardSection() {
  const [id, setId] = useState<BoardId>('uno');
  const [hover, setHover] = useState<string | null>(null);
  const board = BOARDS[id];
  const build = useMemo(() => buildForBoard(halfAdder, { board: id, inputMode: 'button', expanders: false, manual: {}, clockHz: 1 }), [id]);
  const used = new Map(build.circuit.signals.flatMap((s) => {
    const slot = build.plan.slots.get(s.id);
    return slot && 'pin' in slot ? [[slot.pin.name, s] as const] : [];
  }));

  return (
    <section className="board" id="board">
      <div className="section-head">
        <h2>Then make it real.</h2>
        <p>DELTA writes the Arduino sketch for the circuit on your canvas, assigns each switch and lamp to a safe pin, and tells you when you are short of pins. Pick a board.</p>
      </div>

      <div className="board-tabs" role="tablist" aria-label="Board">
        {Object.values(BOARDS).map((b) => (
          <button key={b.id} role="tab" aria-selected={b.id === id} onClick={() => setId(b.id)}>{b.name.replace(' (WROOM-32)', '')}</button>
        ))}
      </div>

      <div className="board-body">
        <div className="pins" key={`pins-${id}`}>
          <p>{board.volts} V logic. Lit pins carry this half adder.</p>
          <ul>
            {board.pins.map((pin, i) => {
              const signal = used.get(pin.name);
              return (
                <li
                  key={pin.name} style={{ '--i': i } as React.CSSProperties}
                  className={signal ? `used ${signal.role} ${hover === signal.label ? 'hot' : ''}` : ''}
                  onPointerEnter={() => signal && setHover(signal.label)} onPointerLeave={() => setHover(null)}
                >
                  <code>{pin.name.replace('GPIO', 'IO')}</code>
                  {signal && <span>{signal.label}</span>}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="code-panel">
          <div className="code-head">
            <span>delta_{id}.ino</span>
            <CopyButton text={build.code} />
          </div>
          <pre key={id} tabIndex={0} aria-label="Generated sketch">
            {build.code.split('\n').map((line, i) => (
              <span
                key={i} style={{ '--i': Math.min(i, 30) } as React.CSSProperties}
                className={`${line.startsWith('//') ? 'comment' : ''} ${hover && new RegExp(`PIN_(IN|OUT)_${hover.toUpperCase()}\\b|//\\s+${hover}\\s`).test(line) ? 'hot' : ''}`}
              >{line || ' '}</span>
            ))}
          </pre>
        </div>
      </div>
    </section>
  );
}
