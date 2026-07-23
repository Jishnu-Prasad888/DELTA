export type EdgeKind = 'rising' | 'falling' | 'level-high' | 'level-low';

export interface ComponentState {
  q?: number[];          // latched outputs (per-bit)
  prevClk?: number;      // previous clock sample
  counter?: number;      // for counters / shift regs
  fifo?: number[];       // for delay elements
}

export interface StateMap {
  [componentId: string]: ComponentState;
}

export const emptyState = (): StateMap => ({ });
