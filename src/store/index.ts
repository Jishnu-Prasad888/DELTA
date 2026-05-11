import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { persist } from 'zustand/middleware';
import { enableMapSet } from 'immer';

enableMapSet();

import {
  type CircuitGraph, type ComponentId, type PinId, type NetId,
  type WireId, type GateKind, type Vec2,
  emptyGraph, pinWorldPos,
} from '../model/types';
import {
  addComponent, removeComponent, connectPins,
  addWireToNet, splitWire as splitWireOp,
} from '../model/graph';
import { genNetId } from '../model/ids';

export type ToolMode = 'select' | 'wire' | 'pan';

export const WIRE_COLORS = [
  { label: 'Green',  hex: '#22c55e' },
  { label: 'Cyan',   hex: '#06b6d4' },
  { label: 'Blue',   hex: '#3b82f6' },
  { label: 'Violet', hex: '#8b5cf6' },
  { label: 'Pink',   hex: '#ec4899' },
  { label: 'Orange', hex: '#f97316' },
  { label: 'Yellow', hex: '#eab308' },
  { label: 'Red',    hex: '#ef4444' },
  { label: 'White',  hex: '#e2e8f0' },
] as const;

export type WireColorHex = typeof WIRE_COLORS[number]['hex'];

interface SelectionState {
  selectedComponentIds: Set<ComponentId>;
  selectedWireIds:      Set<WireId>;
  hoveredComponentId:   ComponentId | null;
  hoveredWireId:        WireId | null;
  hoveredPinId:         PinId | null;
}

interface WireDrawState {
  active:     boolean;
  netId:      NetId | null;
  startPin:   PinId | null;
  /** All committed anchor points (including the very first). Min 1 when active. */
  waypoints:  Vec2[];
  /** Current mouse cursor grid position */
  cursor:     Vec2;
}

interface InteractionState {
  tool:              ToolMode;
  wireDraw:          WireDrawState;
  dragComponentId:   ComponentId | null;
  dragOffset:        Vec2;
  /** Position before drag started – used for undo */
  dragStartPos:      Vec2 | null;
  selectionBox:      { start: Vec2; end: Vec2 } | null;
  viewport:          { x: number; y: number; scale: number };
}

interface CircuitStore {
  graph:       CircuitGraph;
  selection:   SelectionState;
  interaction: InteractionState;
  wireColor:   string;

  past:    CircuitGraph[];
  future:  CircuitGraph[];
  canUndo: boolean;
  canRedo: boolean;

  addComponent:        (kind: GateKind, position: Vec2) => ComponentId;
  removeSelected:      () => void;
  connectPins:         (pinA: PinId, pinB: PinId) => void;
  startWireDraw:       (from: Vec2, pinId?: PinId) => void;
  continueWire:        (to: Vec2) => void;
  addWireAnchor:       (at: Vec2) => void;
  removeLastWireAnchor:() => void;
  finishWire:          (to: Vec2, pinId?: PinId) => void;
  finishWireOnWire:    (wireId: WireId, at: Vec2) => void;
  cancelWire:          () => void;
  splitWire:           (wireId: WireId, at: Vec2) => void;
  selectComponent:     (id: ComponentId, additive?: boolean) => void;
  selectWire:          (id: WireId, additive?: boolean) => void;
  clearSelection:      () => void;
  setHover:            (componentId: ComponentId | null, wireId: WireId | null) => void;
  setHoveredPin:       (pinId: PinId | null) => void;
  setSelectionBox:     (box: { start: Vec2; end: Vec2 } | null) => void;
  applySelectionBox:   () => void;
  setTool:             (tool: ToolMode) => void;
  setViewport:         (vp: Partial<InteractionState['viewport']>) => void;
  startDrag:           (id: ComponentId, offset: Vec2) => void;
  updateDrag:          (pos: Vec2) => void;
  commitDrag:          () => void;
  endDrag:             () => void;
  loadGraph:           (graph: CircuitGraph) => void;
  resetGraph:          () => void;
  undo:                () => void;
  redo:                () => void;
  setWireColor:        (color: string) => void;
  theme:               'dark' | 'light';
  setTheme:            (theme: 'dark' | 'light') => void;
}

const emptyWireDraw = (): WireDrawState => ({
  active: false, netId: null, startPin: null,
  waypoints: [], cursor: { x: 0, y: 0 },
});

const defaultInteraction = (): InteractionState => ({
  tool: 'select',
  wireDraw: emptyWireDraw(),
  dragComponentId: null,
  dragOffset: { x: 0, y: 0 },
  dragStartPos: null,
  selectionBox: null,
  viewport: { x: 80, y: 80, scale: 1 },
});

const defaultSelection = (): SelectionState => ({
  selectedComponentIds: new Set(),
  selectedWireIds: new Set(),
  hoveredComponentId: null,
  hoveredWireId: null,
  hoveredPinId: null,
});

type SetFn = (fn: (s: CircuitStore) => void) => void;
type GetFn = () => CircuitStore;

const MAX_HISTORY = 50;

function pushHistory(s: CircuitStore, prev: CircuitGraph) {
  s.past = [...s.past.slice(-MAX_HISTORY + 1), prev];
  s.future = [];
  s.canUndo = true;
  s.canRedo = false;
}

export const useStore = create<CircuitStore>()(
  persist(
    immer((set: SetFn, get: GetFn) => ({
      graph: emptyGraph(),
      selection: defaultSelection(),
      interaction: defaultInteraction(),
      wireColor: '#22c55e',
      past:    [],
      future:  [],
      canUndo: false,
      canRedo: false,
      theme:   'dark',

      setTheme: (theme) => set(s => { s.theme = theme; }),

      // ── Components ──────────────────────────────────────────────────────────
      addComponent: (kind, position) => {
        const prev = get().graph;
        const result = addComponent(prev, kind, position);
        set(s => { pushHistory(s, prev); s.graph = result.graph; });
        return result.componentId;
      },

      removeSelected: () => {
        const prev = get().graph;
        set(s => {
          let g = s.graph;
          const hadSelection =
            s.selection.selectedComponentIds.size > 0 ||
            s.selection.selectedWireIds.size > 0;
          if (!hadSelection) return;

          for (const id of s.selection.selectedComponentIds) g = removeComponent(g, id);

          for (const wid of s.selection.selectedWireIds) {
            const wire = g.wires[wid];
            if (wire) {
              const net = g.nets[wire.netId];
              if (net) {
                const wireIds  = net.wireIds.filter(id => id !== wid);
                const newWires = { ...g.wires };
                delete (newWires as Record<string, unknown>)[wid];
                g = { ...g, wires: newWires, nets: { ...g.nets, [wire.netId]: { ...net, wireIds } } };
              }
            }
          }

          pushHistory(s, prev);
          s.graph = g;
          s.selection.selectedComponentIds = new Set();
          s.selection.selectedWireIds = new Set();
        });
      },

      connectPins: (pinA, pinB) => {
        const prev = get().graph;
        set(s => {
          pushHistory(s, prev);
          s.graph = connectPins(s.graph, pinA, pinB);
        });
      },

      // ── Wire drawing ────────────────────────────────────────────────────────
      startWireDraw: (from, pinId) => {
        let netId: NetId | null = null;
        if (pinId) {
          const pin = get().graph.pins[pinId];
          netId = pin?.netId ?? null;
        }
        if (!netId) netId = genNetId();
        set(s => {
          s.interaction.wireDraw = {
            active: true, netId, startPin: pinId ?? null,
            waypoints: [from], cursor: from,
          };
        });
      },

      continueWire: (to) => {
        set(s => { s.interaction.wireDraw.cursor = to; });
      },

      addWireAnchor: (at) => {
        set(s => {
          const wd = s.interaction.wireDraw;
          if (!wd.active) return;
          const last = wd.waypoints[wd.waypoints.length - 1];
          if (last && last.x === at.x && last.y === at.y) return;
          wd.waypoints.push(at);
          wd.cursor = at;
        });
      },

      removeLastWireAnchor: () => {
        set(s => {
          const wd = s.interaction.wireDraw;
          if (!wd.active || wd.waypoints.length <= 1) {
            // Only start point left → cancel
            s.interaction.wireDraw = emptyWireDraw();
            return;
          }
          wd.waypoints.pop();
          wd.cursor = wd.waypoints[wd.waypoints.length - 1];
        });
      },

      finishWire: (to, pinId) => {
        const wd = get().interaction.wireDraw;
        if (!wd.active || !wd.netId) return;

        const allPts = [...wd.waypoints];
        const last   = allPts[allPts.length - 1];
        if (!last || (last.x !== to.x || last.y !== to.y)) allPts.push(to);
        if (allPts.length < 2) return;

        let g = get().graph;

        // Ensure net exists
        if (!g.nets[wd.netId]) {
          g = {
            ...g,
            nets: {
              ...g.nets,
              [wd.netId]: { id: wd.netId, pinIds: [], wireIds: [], junctionIds: [], value: 'X' },
            },
          };
        }

        // One segment per consecutive pair
        for (let i = 0; i + 1 < allPts.length; i++) {
          const segFrom = allPts[i];
          const segTo   = allPts[i + 1];
          if (segFrom.x === segTo.x && segFrom.y === segTo.y) continue;
          const isFirst = i === 0;
          const isLast  = i === allPts.length - 2;
          const result  = addWireToNet(
            g, wd.netId, segFrom, segTo,
            isFirst ? (wd.startPin ?? undefined) : undefined,
            isLast  ? pinId : undefined,
            get().wireColor,
          );
          g = result.graph;
        }

        // Connect start pin
        if (wd.startPin) {
          const sp = g.pins[wd.startPin];
          if (sp && !sp.netId) {
            const net = g.nets[wd.netId];
            g = {
              ...g,
              nets: { ...g.nets, [wd.netId]: { ...net, pinIds: [...net.pinIds, wd.startPin] } },
              pins: { ...g.pins, [wd.startPin]: { ...sp, netId: wd.netId } },
            };
          }
        }

        // Connect end pin
        if (pinId) {
          const ep = g.pins[pinId];
          if (ep) {
            if (ep.netId && ep.netId !== wd.netId) {
              const anchorPin = wd.startPin ?? (g.nets[wd.netId]?.pinIds[0] as PinId);
              if (anchorPin) g = connectPins(g, anchorPin, pinId);
            } else if (!ep.netId) {
              const net = g.nets[wd.netId];
              if (net) {
                g = {
                  ...g,
                  nets: { ...g.nets, [wd.netId]: { ...net, pinIds: [...net.pinIds, pinId] } },
                  pins: { ...g.pins, [pinId]: { ...ep, netId: wd.netId } },
                };
              }
            }
          }
        }

        const netPins = g.nets[wd.netId]?.pinIds ?? [];
        const anchorPin = (wd.startPin ?? netPins[0]) as PinId | undefined;
        if (anchorPin) {
          const netWireIds = g.nets[wd.netId]?.wireIds ?? [];
          for (const wid of netWireIds) {
            const wire = g.wires[wid as WireId];
            if (!wire) continue;
            for (const endpoint of [wire.from, wire.to] as Vec2[]) {
              for (const pid in g.pins) {
                const pin = g.pins[pid as PinId];
                const pos = pinWorldPos(g, pid as PinId);
                if (!pos) continue;
                if (pos.x === endpoint.x && pos.y === endpoint.y && pin.netId !== wd.netId) {
                  g = connectPins(g, pid as PinId, anchorPin);
                  break;
                }
              }
            }
          }
        }

        const prevGraph = get().graph;
        set(s => {
          pushHistory(s, prevGraph);
          s.graph = g;
          s.interaction.wireDraw = emptyWireDraw();
        });
      },

      /** Finish a wire by connecting it to an existing wire (T-junction) */
      finishWireOnWire: (wireId, at) => {
        const wd = get().interaction.wireDraw;
        if (!wd.active || !wd.netId) return;

        // First split the target wire at 'at', then finish normally onto that junction
        let g = get().graph;
        const splitRes = splitWireOp(g, wireId, at);
        g = splitRes.graph;
        const jPinId = splitRes.junctionPinId;

        const allPts = [...wd.waypoints];
        const last   = allPts[allPts.length - 1];
        if (!last || (last.x !== at.x || last.y !== at.y)) allPts.push(at);
        if (allPts.length < 2) return;

        if (!g.nets[wd.netId]) {
          g = {
            ...g,
            nets: {
              ...g.nets,
              [wd.netId]: { id: wd.netId, pinIds: [], wireIds: [], junctionIds: [], value: 'X' },
            },
          };
        }

        for (let i = 0; i + 1 < allPts.length; i++) {
          const segFrom = allPts[i];
          const segTo   = allPts[i + 1];
          if (segFrom.x === segTo.x && segFrom.y === segTo.y) continue;
          const isFirst = i === 0;
          const isLast  = i === allPts.length - 2;
          const result  = addWireToNet(
            g, wd.netId, segFrom, segTo,
            isFirst ? (wd.startPin ?? undefined) : undefined,
            isLast  ? jPinId : undefined,
            get().wireColor,
          );
          g = result.graph;
        }

        if (wd.startPin) {
          const sp = g.pins[wd.startPin];
          if (sp && !sp.netId) {
            const net = g.nets[wd.netId];
            if (net) {
              g = {
                ...g,
                nets: { ...g.nets, [wd.netId]: { ...net, pinIds: [...net.pinIds, wd.startPin] } },
                pins: { ...g.pins, [wd.startPin]: { ...sp, netId: wd.netId } },
              };
            }
          }
        }

        const prevGraph = get().graph;
        set(s => {
          pushHistory(s, prevGraph);
          s.graph = g;
          s.interaction.wireDraw = emptyWireDraw();
        });
      },

      cancelWire: () => {
        set(s => { s.interaction.wireDraw = emptyWireDraw(); });
      },

      splitWire: (wireId, at) => {
        set(s => { s.graph = splitWireOp(s.graph, wireId, at).graph; });
      },

      // ── Selection ───────────────────────────────────────────────────────────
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

      setHoveredPin: (pinId) => {
        set(s => { s.selection.hoveredPinId = pinId; });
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
            if (comp.position.x >= minX && comp.position.x <= maxX &&
                comp.position.y >= minY && comp.position.y <= maxY) {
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
          if (tool !== 'wire') s.interaction.wireDraw = emptyWireDraw();
        });
      },

      setViewport: (vp) => {
        set(s => { Object.assign(s.interaction.viewport, vp); });
      },

      // ── Drag with undo ──────────────────────────────────────────────────────
      startDrag: (id, offset) => {
        const startPos = get().graph.components[id]?.position ?? null;
        set(s => {
          s.interaction.dragComponentId = id;
          s.interaction.dragOffset = offset;
          s.interaction.dragStartPos = startPos;
        });
      },

      updateDrag: (pos) => {
        set(s => {
          const id = s.interaction.dragComponentId;
          if (!id) return;
          const comp = s.graph.components[id];
          if (!comp) return;
          s.graph = {
            ...s.graph,
            components: { ...s.graph.components, [id]: { ...comp, position: pos } },
          };
        });
      },

      commitDrag: () => {
        const { dragComponentId, dragStartPos } = get().interaction;
        if (!dragComponentId || !dragStartPos) { get().endDrag(); return; }
        // The graph already has the new position from updateDrag.
        // We push the pre-drag graph (reconstructed from dragStartPos) to history.
        const current = get().graph;
        const comp = current.components[dragComponentId];
        if (!comp) { get().endDrag(); return; }
        // Build the pre-drag snapshot
        const preGraph: CircuitGraph = {
          ...current,
          components: {
            ...current.components,
            [dragComponentId]: { ...comp, position: dragStartPos },
          },
        };
        set(s => {
          pushHistory(s, preGraph);
          s.interaction.dragComponentId = null;
          s.interaction.dragStartPos = null;
        });
      },

      endDrag: () => {
        set(s => {
          s.interaction.dragComponentId = null;
          s.interaction.dragStartPos = null;
        });
      },

      // ── Load / Reset ────────────────────────────────────────────────────────
      loadGraph: (graph) => {
        const prev = get().graph;
        set(s => {
          pushHistory(s, prev);
          s.graph = graph;
          s.selection = defaultSelection();
          s.interaction = defaultInteraction();
        });
      },

      resetGraph: () => {
        const prev = get().graph;
        set(s => {
          pushHistory(s, prev);
          s.graph = emptyGraph();
          s.selection = defaultSelection();
          s.interaction = defaultInteraction();
        });
      },

      // ── Undo / Redo ─────────────────────────────────────────────────────────
      undo: () => {
        const { past, graph } = get();
        if (past.length === 0) return;
        const prev    = past[past.length - 1];
        const newPast = past.slice(0, -1);
        set(s => {
          s.future  = [graph, ...s.future.slice(0, MAX_HISTORY - 1)];
          s.past    = newPast;
          s.graph   = prev;
          s.canUndo = newPast.length > 0;
          s.canRedo = true;
          s.selection = defaultSelection();
        });
      },

      redo: () => {
        const { future, graph } = get();
        if (future.length === 0) return;
        const next      = future[0];
        const newFuture = future.slice(1);
        set(s => {
          s.past    = [...s.past.slice(-MAX_HISTORY + 1), graph];
          s.future  = newFuture;
          s.graph   = next;
          s.canUndo = true;
          s.canRedo = newFuture.length > 0;
          s.selection = defaultSelection();
        });
      },

      // ── Wire colour ─────────────────────────────────────────────────────────
      setWireColor: (color) => {
        const prev = get().graph;
        set(s => {
          s.wireColor = color;
          let changed = false;
          let g = s.graph;
          if (s.selection.selectedWireIds.size > 0) {
            for (const wid of s.selection.selectedWireIds) {
              const w = g.wires[wid];
              if (w && w.color !== color) {
                g = { ...g, wires: { ...g.wires, [wid]: { ...w, color } } };
                changed = true;
              }
            }
          }
          if (s.selection.selectedComponentIds.size > 0) {
            for (const cid of s.selection.selectedComponentIds) {
              const c = g.components[cid];
              if (c && c.kind === 'OUTPUT' && c.color !== color) {
                g = { ...g, components: { ...g.components, [cid]: { ...c, color } } };
                changed = true;
              }
            }
          }
          if (changed) { pushHistory(s, prev); s.graph = g; }
        });
      },
    })),
    {
      name: 'delta-circuit-storage-v2',
      partialize: (state) => ({
        graph:     state.graph,
        past:      state.past,
        future:    state.future,
        canUndo:   state.canUndo,
        canRedo:   state.canRedo,
        wireColor: state.wireColor,
        theme:     state.theme,
      }),
    },
  ),
);
