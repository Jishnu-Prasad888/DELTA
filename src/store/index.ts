import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { castDraft } from 'immer';
import {
  type CircuitGraph, type ComponentId, type PinId, type NetId,
  type WireId, type GateKind, type Vec2,
  emptyGraph,
} from '../model/types';
import {
  addComponent, removeComponent, connectPins,
  addWireToNet, splitWire as splitWireOp,
} from '../model/graph';
import { genNetId } from '../model/ids';

export type ToolMode = 'select' | 'wire' | 'pan';

interface SelectionState {
  selectedComponentIds: Set<ComponentId>;
  selectedWireIds: Set<WireId>;
  hoveredComponentId: ComponentId | null;
  hoveredWireId: WireId | null;
}

interface WireDrawState {
  active: boolean;
  netId: NetId | null;
  startPin: PinId | null;
  segments: Vec2[];
  cursor: Vec2;
}

interface InteractionState {
  tool: ToolMode;
  wireDraw: WireDrawState;
  dragComponentId: ComponentId | null;
  dragOffset: Vec2;
  selectionBox: { start: Vec2; end: Vec2 } | null;
  viewport: { x: number; y: number; scale: number };
}

interface CircuitStore {
  graph: CircuitGraph;
  selection: SelectionState;
  interaction: InteractionState;
  addComponent:   (kind: GateKind, position: Vec2) => ComponentId;
  removeSelected: () => void;
  connectPins:    (pinA: PinId, pinB: PinId) => void;
  startWireDraw:  (from: Vec2, pinId?: PinId) => void;
  continueWire:   (to: Vec2) => void;
  finishWire:     (to: Vec2, pinId?: PinId) => void;
  cancelWire:     () => void;
  splitWire:      (wireId: WireId, at: Vec2) => void;
  selectComponent:  (id: ComponentId, additive?: boolean) => void;
  selectWire:       (id: WireId, additive?: boolean) => void;
  clearSelection:   () => void;
  setHover:         (componentId: ComponentId | null, wireId: WireId | null) => void;
  setSelectionBox:  (box: { start: Vec2; end: Vec2 } | null) => void;
  applySelectionBox: () => void;
  setTool:          (tool: ToolMode) => void;
  setViewport:      (vp: Partial<InteractionState['viewport']>) => void;
  startDrag:        (id: ComponentId, offset: Vec2) => void;
  updateDrag:       (pos: Vec2) => void;
  endDrag:          () => void;
  loadGraph:        (graph: CircuitGraph) => void;
  resetGraph:       () => void;
}

const defaultInteraction = (): InteractionState => ({
  tool: 'select',
  wireDraw: { active: false, netId: null, startPin: null, segments: [], cursor: { x: 0, y: 0 } },
  dragComponentId: null,
  dragOffset: { x: 0, y: 0 },
  selectionBox: null,
  viewport: { x: 80, y: 80, scale: 1 },
});

const defaultSelection = (): SelectionState => ({
  selectedComponentIds: new Set(),
  selectedWireIds: new Set(),
  hoveredComponentId: null,
  hoveredWireId: null,
});

export const useStore = create<CircuitStore>()(immer((set, get) => ({
  graph: emptyGraph(),
  selection: defaultSelection(),
  interaction: defaultInteraction(),

  addComponent: (kind, position) => {
    const result = addComponent(get().graph, kind, position);
    set(s => { s.graph = castDraft(result.graph); });
    return result.componentId;
  },

  removeSelected: () => {
    set(s => {
      let g: CircuitGraph = s.graph as CircuitGraph;
      for (const id of s.selection.selectedComponentIds) {
        g = removeComponent(g, id);
      }
      for (const wid of s.selection.selectedWireIds) {
        const wire = g.wires[wid];
        if (wire) {
          const net = g.nets[wire.netId];
          if (net) {
            const wireIds = net.wireIds.filter(id => id !== wid);
            const newWires = { ...g.wires };
            delete (newWires as Record<string, unknown>)[wid];
            g = { ...g, wires: newWires, nets: { ...g.nets, [wire.netId]: { ...net, wireIds } } };
          }
        }
      }
      s.graph = castDraft(g);
      s.selection.selectedComponentIds = new Set();
      s.selection.selectedWireIds = new Set();
    });
  },

  connectPins: (pinA, pinB) => {
    set(s => { s.graph = castDraft(connectPins(s.graph as CircuitGraph, pinA, pinB)); });
  },

  startWireDraw: (from, pinId) => {
    let netId: NetId | null = null;
    if (pinId) {
      const pin = get().graph.pins[pinId];
      netId = pin?.netId ?? null;
    }
    if (!netId) netId = genNetId();
    set(s => {
      s.interaction.wireDraw = { active: true, netId, startPin: pinId ?? null, segments: [from], cursor: from };
    });
  },

  continueWire: (to) => {
    set(s => { s.interaction.wireDraw.cursor = to; });
  },

  finishWire: (to, pinId) => {
    const wd = get().interaction.wireDraw;
    if (!wd.active || !wd.netId) return;
    const from = wd.segments[wd.segments.length - 1];
    if (from.x === to.x && from.y === to.y) return;

    let g = get().graph;
    if (!g.nets[wd.netId]) {
      g = { ...g, nets: { ...g.nets, [wd.netId]: { id: wd.netId, pinIds: [], wireIds: [], junctionIds: [], value: 'X' } } };
    }

    const result = addWireToNet(g, wd.netId, from, to);
    g = result.graph;

    if (wd.startPin) {
      const sp = g.pins[wd.startPin];
      if (sp && !sp.netId) {
        const net = g.nets[wd.netId];
        g = { ...g, nets: { ...g.nets, [wd.netId]: { ...net, pinIds: [...net.pinIds, wd.startPin] } }, pins: { ...g.pins, [wd.startPin]: { ...sp, netId: wd.netId } } };
      }
    }
    if (pinId) {
      const ep = g.pins[pinId];
      if (ep && !ep.netId) {
        const net = g.nets[wd.netId];
        g = { ...g, nets: { ...g.nets, [wd.netId]: { ...net, pinIds: [...net.pinIds, pinId] } }, pins: { ...g.pins, [pinId]: { ...ep, netId: wd.netId } } };
      }
    }

    set(s => {
      s.graph = castDraft(g);
      s.interaction.wireDraw = { active: false, netId: null, startPin: null, segments: [], cursor: to };
    });
  },

  cancelWire: () => {
    set(s => { s.interaction.wireDraw = { active: false, netId: null, startPin: null, segments: [], cursor: { x: 0, y: 0 } }; });
  },

  splitWire: (wireId, at) => {
    set(s => { s.graph = castDraft(splitWireOp(s.graph as CircuitGraph, wireId, at)); });
  },

  selectComponent: (id, additive = false) => {
    set(s => {
      if (!additive) {
        s.selection.selectedComponentIds = new Set([id]);
        s.selection.selectedWireIds = new Set();
      } else {
        const next = new Set(s.selection.selectedComponentIds);
        next.has(id) ? next.delete(id) : next.add(id);
        s.selection.selectedComponentIds = next;
      }
    });
  },

  selectWire: (id, additive = false) => {
    set(s => {
      if (!additive) {
        s.selection.selectedWireIds = new Set([id]);
        s.selection.selectedComponentIds = new Set();
      } else {
        const next = new Set(s.selection.selectedWireIds);
        next.has(id) ? next.delete(id) : next.add(id);
        s.selection.selectedWireIds = next;
      }
    });
  },

  clearSelection: () => {
    set(s => {
      s.selection.selectedComponentIds = new Set();
      s.selection.selectedWireIds = new Set();
    });
  },

  setHover: (componentId, wireId) => {
    set(s => {
      s.selection.hoveredComponentId = componentId;
      s.selection.hoveredWireId = wireId;
    });
  },

  setSelectionBox: (box) => {
    set(s => { s.interaction.selectionBox = box; });
  },

  applySelectionBox: () => {
    set(s => {
      const box = s.interaction.selectionBox;
      if (!box) return;
      const minX = Math.min(box.start.x, box.end.x);
      const maxX = Math.max(box.start.x, box.end.x);
      const minY = Math.min(box.start.y, box.end.y);
      const maxY = Math.max(box.start.y, box.end.y);
      const selected = new Set<ComponentId>();
      for (const id in s.graph.components) {
        const comp = s.graph.components[id as ComponentId];
        if (comp.position.x >= minX && comp.position.x <= maxX && comp.position.y >= minY && comp.position.y <= maxY) {
          selected.add(id as ComponentId);
        }
      }
      s.selection.selectedComponentIds = selected;
      s.interaction.selectionBox = null;
    });
  },

  setTool: (tool) => {
    set(s => {
      s.interaction.tool = tool;
      if (tool !== 'wire') {
        s.interaction.wireDraw = { active: false, netId: null, startPin: null, segments: [], cursor: { x: 0, y: 0 } };
      }
    });
  },

  setViewport: (vp) => {
    set(s => { Object.assign(s.interaction.viewport, vp); });
  },

  startDrag: (id, offset) => {
    set(s => { s.interaction.dragComponentId = id; s.interaction.dragOffset = offset; });
  },

  updateDrag: (pos) => {
    set(s => {
      const id = s.interaction.dragComponentId;
      if (!id) return;
      const comp = s.graph.components[id];
      if (!comp) return;
      const newComponents = { ...s.graph.components, [id]: { ...comp, position: pos } };
      s.graph = castDraft({ ...s.graph, components: newComponents });
    });
  },

  endDrag: () => {
    set(s => { s.interaction.dragComponentId = null; });
  },

  loadGraph: (graph) => {
    set(s => { s.graph = castDraft(graph); s.selection = defaultSelection(); s.interaction = defaultInteraction(); });
  },

  resetGraph: () => {
    set(s => { s.graph = castDraft(emptyGraph()); s.selection = defaultSelection(); s.interaction = defaultInteraction(); });
  },
})));
