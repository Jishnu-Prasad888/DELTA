// ─── src/model/example.ts ────────────────────────────────────────────────────
//
// EXAMPLE_CIRCUIT: the full internal representation (used by the legacy path).
// EXAMPLE_NETLIST:  the same circuit in the new human-readable netlist format.
//
// ─────────────────────────────────────────────────────────────────────────────

import type { SimpleCircuit } from './netlist';
import { mkUnknown } from './types';

/**
 * Example circuit:
 *   INPUT_A ──┬── AND ─── NOT ─── OUTPUT
 *   INPUT_B ──┘
 *
 * In the new netlist format this is just 11 lines.
 */
export const EXAMPLE_NETLIST: SimpleCircuit = {
  version: 2,
  name: "NAND Example",
  components: [
    { kind: "INPUT",  label: "A"    },
    { kind: "INPUT",  label: "B"    },
    { kind: "AND",    label: "AND1" },
    { kind: "NOT",    label: "NOT1" },
    { kind: "OUTPUT", label: "Q"    },
  ],
  connections: [
    ["A.Q",    "AND1.A"],
    ["B.Q",    "AND1.B"],
    ["AND1.Y", "NOT1.A"],
    ["NOT1.Y", "Q.D"   ],
  ],
};

/**
 * Legacy full-graph format (kept for backward compatibility with the import path
 * that uses deserializeGraph).
 */
export const EXAMPLE_CIRCUIT = {
  version: 1,
  name: "NAND Example",
  components: {
    "c_0001": {
      id: "c_0001", kind: "INPUT",
      position: { x: 2, y: 3 }, rotation: 0,
      label: "A",
      pinIds: ["p_0001"]
    },
    "c_0002": {
      id: "c_0002", kind: "INPUT",
      position: { x: 2, y: 8 }, rotation: 0,
      label: "B",
      pinIds: ["p_0002"]
    },
    "c_0003": {
      id: "c_0003", kind: "AND",
      position: { x: 8, y: 4 }, rotation: 0,
      label: "AND1",
      pinIds: ["p_0003", "p_0004", "p_0005"]
    },
    "c_0004": {
      id: "c_0004", kind: "NOT",
      position: { x: 16, y: 5 }, rotation: 0,
      label: "NOT1",
      pinIds: ["p_0006", "p_0007"]
    },
    "c_0005": {
      id: "c_0005", kind: "OUTPUT",
      position: { x: 23, y: 5 }, rotation: 0,
      label: "Q",
      pinIds: ["p_0008"]
    }
  },
  pins: {
    "p_0001": { id: "p_0001", componentId: "c_0001", name: "Q",   direction: "output", localOffset: { x: 2, y: 1 }, netId: "n_0001" },
    "p_0002": { id: "p_0002", componentId: "c_0002", name: "Q",   direction: "output", localOffset: { x: 2, y: 1 }, netId: "n_0002" },
    "p_0003": { id: "p_0003", componentId: "c_0003", name: "A",   direction: "input",  localOffset: { x: 0, y: 0.5 }, netId: "n_0001" },
    "p_0004": { id: "p_0004", componentId: "c_0003", name: "B",   direction: "input",  localOffset: { x: 0, y: 2.5 }, netId: "n_0002" },
    "p_0005": { id: "p_0005", componentId: "c_0003", name: "Y",   direction: "output", localOffset: { x: 4, y: 1.5 }, netId: "n_0003" },
    "p_0006": { id: "p_0006", componentId: "c_0004", name: "A",   direction: "input",  localOffset: { x: 0, y: 1   }, netId: "n_0003" },
    "p_0007": { id: "p_0007", componentId: "c_0004", name: "Y",   direction: "output", localOffset: { x: 3, y: 1   }, netId: "n_0004" },
    "p_0008": { id: "p_0008", componentId: "c_0005", name: "D",   direction: "input",  localOffset: { x: 0, y: 1   }, netId: "n_0004" }
  },
  nets: {
    "n_0001": { id: "n_0001", value: mkUnknown(1), pinIds: ["p_0001", "p_0003"], wireIds: ["w_0001"], junctionIds: [] },
    "n_0002": { id: "n_0002", value: mkUnknown(1), pinIds: ["p_0002", "p_0004"], wireIds: ["w_0003"], junctionIds: [] },
    "n_0003": { id: "n_0003", value: mkUnknown(1), pinIds: ["p_0005", "p_0006"], wireIds: ["w_0005"], junctionIds: [] },
    "n_0004": { id: "n_0004", value: mkUnknown(1), pinIds: ["p_0007", "p_0008"], wireIds: ["w_0006"], junctionIds: [] }
  },
  wires: {
    "w_0001": { id: "w_0001", netId: "n_0001", from: { x: 4,  y: 4  }, to: { x: 8,  y: 4.5 }, fromPin: "p_0001", toPin: "p_0003" },
    "w_0003": { id: "w_0003", netId: "n_0002", from: { x: 4,  y: 9  }, to: { x: 8,  y: 6.5 }, fromPin: "p_0002", toPin: "p_0004" },
    "w_0005": { id: "w_0005", netId: "n_0003", from: { x: 12, y: 5.5 }, to: { x: 16, y: 6   }, fromPin: "p_0005", toPin: "p_0006" },
    "w_0006": { id: "w_0006", netId: "n_0004", from: { x: 19, y: 6   }, to: { x: 23, y: 6   }, fromPin: "p_0007", toPin: "p_0008" }
  },
  junctions: {},
  componentOrder: ["c_0001", "c_0002", "c_0003", "c_0004", "c_0005"]
};
