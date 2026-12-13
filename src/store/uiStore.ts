// State of the right-hand dock (code, tutor, analyze).

import { create } from 'zustand';
import type { PanelTab } from '../components/TimingDiagram';

export type DockTab = 'code' | 'tutor' | 'analyze';

interface UiStore {
  dockOpen: boolean;
  dockTab: DockTab;
  /** Set to ask the app to show the timing diagram. */
  signalsOpen: boolean;
  signalsTab: PanelTab;
  libraryOpen: boolean;
  librarySide: 'left' | 'right';
  /** Text waiting to be put in the tutor's input box. */
  draft: string;
  /** Where the canvas's right-click menu is open, in window pixels. */
  contextMenu: { x: number; y: number } | null;
  set(patch: Partial<Omit<UiStore, 'set' | 'askTutor'>>): void;
  askTutor(draft: string): void;
}

export const useUiStore = create<UiStore>()((set) => ({
  dockOpen: false,
  dockTab: 'tutor',
  signalsOpen: false,
  signalsTab: 'timing',
  draft: '',
  contextMenu: null,
  libraryOpen: window.innerWidth >= 900,
  librarySide: 'left',
  set: (patch) => set(patch),
  askTutor: (draft) => set({ dockOpen: true, dockTab: 'tutor', draft }),
}));
