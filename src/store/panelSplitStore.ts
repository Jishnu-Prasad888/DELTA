import { create } from 'zustand';
import type { PanelTab } from '../types/panel';

interface PanelSplitState {
  splitTab: PanelTab | null;
  setSplitTab: (tab: PanelTab) => void;
  clearSplit: () => void;
}

export const usePanelSplitStore = create<PanelSplitState>((set, get) => ({
  splitTab: null,
  setSplitTab: (tab) => {
    if (get().splitTab) return; // allow only one split at a time
    set({ splitTab: tab });
  },
  clearSplit: () => set({ splitTab: null }),
}));
