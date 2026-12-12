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
  /** Text waiting to be put in the tutor's input box. */
  draft: string;
  set(patch: Partial<Omit<UiStore, 'set' | 'askTutor'>>): void;
  askTutor(draft: string): void;
}

export const useUiStore = create<UiStore>()((set) => ({
  dockOpen: false,
  dockTab: 'tutor',
  signalsOpen: false,
  signalsTab: 'timing',
  draft: '',
  set: (patch) => set(patch),
  askTutor: (draft) => set({ dockOpen: true, dockTab: 'tutor', draft }),
}));
