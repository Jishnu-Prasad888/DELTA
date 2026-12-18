import React from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { App } from '../components/App';
import { preloadCompositeComponents } from '../model/library';
import { deserializeNetlist } from '../model/netlist';
import { EXAMPLES } from '../model/examples';
import { useStore } from '../store';
import { useUiStore } from '../store/uiStore';
import { SCRIPTS } from './script';
import type { Demo } from './mode';

(window as { deltaDemo?: Demo }).deltaDemo = {
  questions: SCRIPTS.map((s) => s.question),
  answer(question) {
    const labels = new Set(Object.values(useStore.getState().graph.components).map((c) => c.label ?? ''));
    return SCRIPTS.find((s) => s.question === question)?.answer(labels)
      ?? 'This demo only knows its listed questions. Run DELTA yourself to ask anything.';
  },
};

preloadCompositeComponents();
useStore.getState().loadGraph(deserializeNetlist(JSON.stringify(EXAMPLES[0].circuit)));
useUiStore.getState().set({ dockOpen: window.innerWidth >= 1100, dockTab: 'tutor', libraryOpen: window.innerWidth >= 900, signalsOpen: true });

createRoot(document.getElementById('root')!).render(<App />);
