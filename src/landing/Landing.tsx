import React from 'react';
import { ArrowDown, ArrowRight, Github } from 'lucide-react';
import { Stage } from './Stage';
import { HeroCircuit } from './HeroCircuit';
import { BoardSection } from './BoardSection';
import { TutorSection } from './TutorSection';
import { CopyButton } from './CopyButton';
import { useInView } from './useInView';

const REPO = 'https://github.com/Jishnu-Prasad888/DELTA';
const INSTALL = `git clone ${REPO}.git\ncd DELTA\nnpm install\nnpm run dev`;

const INSIDE: [string, string][] = [
  ['Parts', 'Gates, multiplexers, decoders, adders, comparators, flip-flops, registers, counters and delays. Make your own from a truth table.'],
  ['Wiring', 'Click a pin, then another. Wires route themselves and hop over the ones they cross.'],
  ['Visualize', 'Flip a switch and watch the change travel through the circuit, gate by gate.'],
  ['Analyze', 'Truth table, the simplest Boolean expression and a Karnaugh map, worked out from what you built.'],
  ['Timing', 'Run the clock and read every signal on a timing diagram.'],
  ['Netlist', 'Every circuit is also a short piece of JSON you can edit, export and share.'],
];

const Mark = () => (
  <svg className="mark" viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M10 0l10 10-10 10L0 10z" /></svg>
);

function goToDemo(e: React.MouseEvent) {
  e.preventDefault();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.getElementById('try')!.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'end' });
}

export function Landing() {
  const [inside, seen] = useInView<HTMLElement>(0.15);
  return (
    <>
      <Stage>
        <nav className="nav">
          <a className="brand" href="#"><Mark /> DELTA</a>
          <div>
            <a href="#demo" onClick={goToDemo}>Demo</a>
            <a href="#board">Real boards</a>
            <a href="#tutor">Tutor</a>
            <a className="nav-git" href={REPO}><Github size={16} /> GitHub</a>
          </div>
        </nav>
        <div className="hero">
          <div className="hero-copy">
            <h1>Build a circuit.<br />Watch it think.</h1>
            <p>DELTA is a digital logic simulator in your browser. Wire up gates, see signals move, ask a tutor why, then flash the result onto an Arduino or ESP32.</p>
            <div className="actions">
              <a className="button primary" href="#demo" onClick={goToDemo}>Try the live demo <ArrowRight size={17} /></a>
              <a className="button" href={REPO}><Github size={17} /> Get it on GitHub</a>
            </div>
          </div>
          <HeroCircuit />
        </div>
        <a className="scroll-cue" href="#demo" onClick={goToDemo}><ArrowDown size={16} /> Scroll to open the app</a>
      </Stage>

      <main>
        <BoardSection />
        <TutorSection />

        <section className={`inside ${seen ? 'seen' : ''}`} ref={inside}>
          <h2>Everything you need to see how it works.</h2>
          <dl>
            {INSIDE.map(([name, text], i) => (
              <div key={name} style={{ '--i': i } as React.CSSProperties}>
                <dt>{name}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="close" id="run">
          <h2>Run it on your machine.</h2>
          <p>Free to learn from and change, not for commercial use (<a className="text-link" href={`${REPO}/blob/main/LICENSE.md`}>PolyForm Noncommercial</a>). You need Node.js 22.13 or newer; then open <code>localhost:5173</code>.</p>
          <div className="terminal">
            <div className="code-head"><span>Terminal</span><CopyButton text={INSTALL} /></div>
            <pre>{INSTALL}</pre>
          </div>
          <div className="actions">
            <a className="button primary" href={REPO}><Github size={17} /> Get it on GitHub</a>
            <a className="button" href="#demo" onClick={goToDemo}>Back to the demo</a>
          </div>
        </section>
      </main>
      <footer><span className="brand"><Mark /> DELTA</span><span>Digital Electronics Logic Toolkit and Analyzer</span></footer>
    </>
  );
}
