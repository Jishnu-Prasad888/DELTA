/**
 * Example circuit:
 *   INPUT_A ──┬── AND ─── NOT ─── OUTPUT
 *   INPUT_B ──┘
 *
 * Net structure:
 *   net_a: INPUT_A.Q → AND.A
 *   net_b: INPUT_B.Q → AND.B
 *   net_c: AND.Y → NOT.A
 *   net_d: NOT.Y → OUTPUT.D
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
      label: "AND",
      pinIds: ["p_0003", "p_0004", "p_0005"]
    },
    "c_0004": {
      id: "c_0004", kind: "NOT",
      position: { x: 16, y: 5 }, rotation: 0,
      label: "NOT",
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
    "n_0001": {
      id: "n_0001", value: "X",
      pinIds: ["p_0001", "p_0003"],
      wireIds: ["w_0001", "w_0002"],
      junctionIds: []
    },
    "n_0002": {
      id: "n_0002", value: "X",
      pinIds: ["p_0002", "p_0004"],
      wireIds: ["w_0003", "w_0004"],
      junctionIds: []
    },
    "n_0003": {
      id: "n_0003", value: "X",
      pinIds: ["p_0005", "p_0006"],
      wireIds: ["w_0005"],
      junctionIds: []
    },
    "n_0004": {
      id: "n_0004", value: "X",
      pinIds: ["p_0007", "p_0008"],
      wireIds: ["w_0006"],
      junctionIds: []
    }
  },
  wires: {
    "w_0001": { id: "w_0001", netId: "n_0001", from: { x: 4,  y: 4  }, to: { x: 8, y: 4  } },
    "w_0002": { id: "w_0002", netId: "n_0001", from: { x: 4,  y: 4  }, to: { x: 4, y: 4.5 } },
    "w_0003": { id: "w_0003", netId: "n_0002", from: { x: 4,  y: 9  }, to: { x: 8, y: 9  } },
    "w_0004": { id: "w_0004", netId: "n_0002", from: { x: 8,  y: 9  }, to: { x: 8, y: 6.5 } },
    "w_0005": { id: "w_0005", netId: "n_0003", from: { x: 12, y: 5.5 }, to: { x: 16, y: 6 } },
    "w_0006": { id: "w_0006", netId: "n_0004", from: { x: 19, y: 6  }, to: { x: 23, y: 6 } }
  },
  junctions: {},
  componentOrder: ["c_0001", "c_0002", "c_0003", "c_0004", "c_0005"]
};
