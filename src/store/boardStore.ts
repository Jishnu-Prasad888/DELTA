// What the Board tab is set to. Kept between visits, because the wires on a
// real board stay where they were put.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { BoardId } from '../hardware/boards';
import type { BoardOptions } from '../hardware';

interface BoardStore extends BoardOptions {
  set(patch: Partial<BoardOptions>): void;
  /** Pick a pin for one signal by hand, or pass '' to choose it automatically. */
  assign(signalId: string, choice: string): void;
  setBoard(board: BoardId): void;
}

export const useBoardStore = create<BoardStore>()(persist((set) => ({
  board: 'uno',
  inputMode: 'button',
  expanders: false,
  manual: {},
  clockHz: 1,
  set: (patch) => set(patch),
  assign: (signalId, choice) => set((s) => {
    const manual = { ...s.manual };
    if (choice) manual[signalId] = choice;
    else delete manual[signalId];
    return { manual };
  }),
  // Pin names differ between boards.
  setBoard: (board) => set({ board, manual: {} }),
}), { name: 'delta-board' }));
