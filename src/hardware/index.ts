// Turns a circuit into a sketch for a development board.

import { BOARDS, type BoardId } from './boards.ts';
import { readCircuit, type BoardCircuit } from './circuit.ts';
import { planPins, type PinOptions, type PinPlan } from './plan.ts';
import { generateSketch } from './sketch.ts';
import type { CircuitGraph } from '../model/types.ts';

export interface BoardOptions extends PinOptions {
  board: BoardId;
  clockHz: number;
}

export interface BoardBuild {
  circuit: BoardCircuit;
  plan: PinPlan;
  /** Empty when there are errors. */
  code: string;
  errors: string[];
  warnings: string[];
}

export function buildForBoard(graph: CircuitGraph, options: BoardOptions): BoardBuild {
  const board = BOARDS[options.board];
  const circuit = readCircuit(graph);
  const plan = planPins(circuit, board, options);
  const { code, errors } = generateSketch(circuit, plan, board, options);
  return { circuit, plan, code, errors: [...new Set(errors)], warnings: [...new Set([...circuit.warnings, ...plan.warnings])] };
}
