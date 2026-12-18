// The first screen tips away, hinged along its top edge, while the app comes
// forward from behind it. Scroll position drives both, in either direction.

import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUpRight, MousePointerClick } from 'lucide-react';

// Relative on GitHub Pages, which serves the site from a sub-folder.
const DEMO_URL = `${import.meta.env.BASE_URL}demo.html`;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number, from: number, to: number) => {
  const t = clamp((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

export function Stage({ children }: { children: React.ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const screen = useRef<HTMLElement>(null);
  const [load, setLoad] = useState(false);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(false);
  const [landed, setLanded] = useState(false);

  // Let the first screen paint before the app starts loading behind it.
  useEffect(() => {
    const id = setTimeout(() => setLoad(true), 700);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    const el = stage.current!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let shown = -1;
    let raf = 0;
    let wasLanded = false;
    const target = () => clamp(-el.getBoundingClientRect().top / (el.offsetHeight - window.innerHeight));
    const draw = () => {
      const goal = target();
      // Ease towards the scroll position, so wheel steps don't show.
      shown = shown < 0 || reduced.matches || Math.abs(goal - shown) < 0.001 ? goal : shown + (goal - shown) * 0.16;
      const away = smooth(shown, 0, 0.72);
      const near = smooth(shown, 0.2, 0.94);
      el.style.setProperty('--away', away.toFixed(4));
      el.style.setProperty('--near', near.toFixed(4));
      const down = near > 0.995;
      el.classList.toggle('landed', down);
      el.classList.toggle('leaving', away > 0.45);
      if (down !== wasLanded) {
        wasLanded = down;
        setLanded(down);
        if (!down) setActive(false);
      }
      raf = shown === goal ? 0 : requestAnimationFrame(draw);
    };
    const wake = () => { raf ||= requestAnimationFrame(draw); };
    draw();
    window.addEventListener('scroll', wake, { passive: true });
    window.addEventListener('resize', wake);
    return () => {
      window.removeEventListener('scroll', wake);
      window.removeEventListener('resize', wake);
      cancelAnimationFrame(raf);
    };
  }, []);

  // Escape hands scrolling back to the page, from inside the demo or outside it.
  useEffect(() => {
    if (!active) return;
    const inner = frame.current?.contentWindow;
    const release = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !inner?.document.querySelector('dialog[open], [role="dialog"], [role="menu"]')) {
        setActive(false);
        window.focus();
      }
    };
    window.addEventListener('keydown', release);
    inner?.addEventListener('keydown', release);
    return () => {
      window.removeEventListener('keydown', release);
      inner?.removeEventListener('keydown', release);
    };
  }, [active]);

  // Out of reach until it has arrived.
  useEffect(() => {
    screen.current!.toggleAttribute('inert', !landed);
  }, [landed]);

  const enter = () => {
    setActive(true);
    requestAnimationFrame(() => frame.current?.contentWindow?.focus());
  };

  return (
    <div className="stage" ref={stage}>
      <div className="stage-view">
        <div className="screen screen-hero">{children}</div>

        <section className="screen screen-demo" id="demo" aria-label="Live demo of DELTA" ref={screen}>
          <header className="demo-bar">
            <p><span className="live-dot" /> <span className="long">This is the whole app, running here. Nothing is saved.</span><span className="short">Live demo</span></p>
            <div>
              {active && <button className="bar-link" onClick={() => setActive(false)}>Release scroll <kbd>Esc</kbd></button>}
              <a className="bar-link" href={DEMO_URL} target="_blank" rel="noreferrer">Full screen <ArrowUpRight size={14} /></a>
              <a className="bar-link" href="#board">Keep reading <ArrowDown size={14} /></a>
            </div>
          </header>
          <div className={`demo-window ${active ? 'active' : ''}`}>
            {!ready && <div className="demo-loading" role="status"><span /><span /><span /> Starting the simulator</div>}
            {load && <iframe ref={frame} src={DEMO_URL} title="DELTA, the live demo" tabIndex={active ? 0 : -1} onLoad={() => setReady(true)} />}
            {!active && ready && (
              <button className="demo-veil" onClick={enter}>
                <span><MousePointerClick size={20} /> <span><b className="mouse">Click</b><b className="touch">Tap</b> to use the demo</span></span>
              </button>
            )}
          </div>
        </section>
      </div>
      <div className="demo-anchor" id="try" />
    </div>
  );
}
