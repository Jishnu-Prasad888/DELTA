import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { persist } from 'zustand/middleware';
import { enableMapSet } from 'immer';

enableMapSet();
preloadCompositeComponents();

import {
  type CircuitGraph, type Component, type Pin, type Net, type Wire,
  type ComponentId, type PinId, type NetId,
  type WireId, type GateKind, type Vec2,
  emptyGraph, pinWorldPos, mkUnknown,
} from '../model/types';
import {
  addComponent, removeComponent, connectPins,
  addWireToNet, renameIoComponent as renameIoComponentOp, splitWire as splitWireOp,
} from '../model/graph';
import { preloadCompositeComponents } from '../model/library';
import { genNetId, genComponentId, genPinId, genWireId } from '../model/ids';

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
  dragSelection:     ComponentId[];
  dragStartPositions: Record<string, Vec2>;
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
  renameIoComponent:   (id: ComponentId, name: string) => string | null;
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
  /** `additive` keeps what was already selected (Shift+drag). */
  applySelectionBox:   (additive?: boolean) => void;
  setTool:             (tool: ToolMode) => void;
  setViewport:         (vp: Partial<InteractionState['viewport']>) => void;
  startDrag:           (id: ComponentId, offset: Vec2) => void;
  updateDrag:          (pos: Vec2) => void;
  commitDrag:          () => void;
  endDrag:             () => void;
  /** Puts dragged parts back where they started. */
  cancelDrag:          () => void;
  loadGraph:           (graph: CircuitGraph, options?: { preserveViewport?: boolean }) => void;
  resetGraph:          () => void;
  /** Switch to a different saved circuit: no undo back into the previous one. */
  openGraph:           (graph: CircuitGraph) => void;
  /** Bumped when a different circuit lands on the canvas, so it gets framed. */
  viewEpoch:           number;
  undo:                () => void;
  redo:                () => void;
  duplicateSelected:   () => void;
  selectAll:           () => void;
  /** Moves the selected parts by grid cells; `record` adds an undo step. */
  nudgeSelected:       (dx: number, dy: number, record: boolean) => void;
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
  dragSelection: [],
  dragStartPositions: {},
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
      viewEpoch: 0,
      canRedo: false,
      theme:   'light',

      setTheme: (theme) => set(s => { s.theme = theme; }),

      // ── Components ──────────────────────────────────────────────────────────
      addComponent: (kind, position) => {
        const prev = get().graph;
        const result = addComponent(prev, kind, position);
        set(s => { pushHistory(s, prev); s.graph = result.graph; });
        return result.componentId;
      },

      renameIoComponent: (id, name) => {
        const prev = get().graph;
        const result = renameIoComponentOp(prev, id, name);
        if (result.error) return result.error;
        if (result.graph === prev) return null;

        set(s => {
          pushHistory(s, prev);
          s.graph = result.graph;
        });
        return null;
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
              [wd.netId]: { id: wd.netId, pinIds: [], wireIds: [], junctionIds: [], value: mkUnknown(1) },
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
              [wd.netId]: { id: wd.netId, pinIds: [], wireIds: [], junctionIds: [], value: mkUnknown(1) },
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

      applySelectionBox: (additive = false) => {
        set(s => {
          const box = s.interaction.selectionBox;
          if (!box) return;
          const minX = Math.min(box.start.x, box.end.x);
          const maxX = Math.max(box.start.x, box.end.x);
          const minY = Math.min(box.start.y, box.end.y);
          const maxY = Math.max(box.start.y, box.end.y);
          const selected = new Set<ComponentId>(additive ? s.selection.selectedComponentIds : []);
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
          const selection = s.selection.selectedComponentIds.size > 0
            ? Array.from(s.selection.selectedComponentIds)
            : [id];

          const startPositions: Record<string, Vec2> = {};
          selection.forEach(cid => {
            const pos = s.graph.components[cid]?.position;
            if (pos) startPositions[cid] = { ...pos };
          });

          s.interaction.dragComponentId = id;
          s.interaction.dragOffset = offset;
          s.interaction.dragStartPos = startPos;
          s.interaction.dragSelection = selection as ComponentId[];
          s.interaction.dragStartPositions = startPositions;
        });
      },

      updateDrag: (pos) => {
        set(s => {
          const primaryId = s.interaction.dragComponentId;
          const startPrimary = s.interaction.dragStartPos;
          if (!primaryId || !startPrimary) return;
          const delta = { x: pos.x - startPrimary.x, y: pos.y - startPrimary.y };

          const updatedComponents: Record<ComponentId, Component> = {
            ...(s.graph.components as Record<ComponentId, Component>),
          };
          const targets = s.interaction.dragSelection.length > 0 ? s.interaction.dragSelection : [primaryId];
          targets.forEach(cid => {
            const start = s.interaction.dragStartPositions[cid];
            const comp = s.graph.components[cid];
            if (!start || !comp) return;
            updatedComponents[cid] = { ...comp, position: { x: start.x + delta.x, y: start.y + delta.y } } as any;
          });

          s.graph = { ...s.graph, components: updatedComponents };
        });
      },

      commitDrag: () => {
        const { dragComponentId, dragStartPos, dragSelection, dragStartPositions } = get().interaction;
        if (!dragComponentId || !dragStartPos) { get().endDrag(); return; }

        const current = get().graph;
          const preComponents: Record<ComponentId, Component> = {
            ...(current.components as Record<ComponentId, Component>),
          };
        const targets = dragSelection.length > 0 ? dragSelection : [dragComponentId];
        targets.forEach(cid => {
          const start = dragStartPositions[cid];
          const comp = preComponents[cid];
          if (start && comp) {
            preComponents[cid] = { ...comp, position: start } as any;
          }
        });

        const preGraph: CircuitGraph = { ...current, components: preComponents };
        set(s => {
          pushHistory(s, preGraph);
          s.interaction.dragComponentId = null;
          s.interaction.dragStartPos = null;
          s.interaction.dragSelection = [];
          s.interaction.dragStartPositions = {};
        });
      },

      cancelDrag: () => {
        const { dragStartPos } = get().interaction;
        if (dragStartPos) get().updateDrag(dragStartPos);
        get().endDrag();
      },

      endDrag: () => {
        set(s => {
          s.interaction.dragComponentId = null;
          s.interaction.dragStartPos = null;
          s.interaction.dragSelection = [];
          s.interaction.dragStartPositions = {};
        });
      },

      selectAll: () => {
        set(s => {
          s.selection.selectedComponentIds = new Set(Object.keys(s.graph.components) as ComponentId[]);
          s.selection.selectedWireIds = new Set(Object.keys(s.graph.wires) as WireId[]);
        });
      },

      nudgeSelected: (dx, dy, record) => {
        const prev = get().graph;
        const ids = get().selection.selectedComponentIds;
        if (ids.size === 0) return;
        const components: Record<ComponentId, Component> = {
          ...(prev.components as Record<ComponentId, Component>),
        };
        ids.forEach(id => {
          const comp = components[id];
          if (comp) components[id] = { ...comp, position: { x: comp.position.x + dx, y: comp.position.y + dy } } as Component;
        });
        set(s => {
          if (record) pushHistory(s, prev);
          s.graph = { ...prev, components };
        });
      },

      // ── Duplicate selection ────────────────────────────────────────────────
      duplicateSelected: () => {
        const selectedCompIds = Array.from(get().selection.selectedComponentIds);
        const selectedWireIds = Array.from(get().selection.selectedWireIds);
        if (selectedCompIds.length === 0 && selectedWireIds.length === 0) return;

        const SHIFT: Vec2 = { x: 1, y: 1 };
        const prev = get().graph;
        const g = get().graph;

        const compMap = new Map<ComponentId, ComponentId>();
        const pinMap  = new Map<PinId, PinId>();
        const netMap  = new Map<NetId, NetId>();

        const newComponents: Partial<Record<ComponentId, Component>> = {};
        const newPins: Partial<Record<PinId, Pin>> = {};
        const newWires: Partial<Record<WireId, Wire>> = {};
        const newNets: Partial<Record<NetId, Net>> = {};
        const newOrder: ComponentId[] = [];

        const nextLabelFor = (base: string): string => {
          const cleanBase = base.trim() || 'Comp';
          let max = 0;
          const consider = (c?: Component) => {
            if (!c?.label) return;
            if (c.label === cleanBase) { max = Math.max(max, 1); return; }
            if (c.label.startsWith(`${cleanBase} `)) {
              const n = parseInt(c.label.slice(cleanBase.length + 1), 10);
              if (!isNaN(n)) max = Math.max(max, n);
            }
          };
          Object.values(g.components).forEach(consider);
          Object.values(newComponents).forEach(consider);
          return `${cleanBase} ${max + 1}`;
        };

        const baseLabelFor = (comp: Component): string => {
          if (comp.label) {
            const stripped = comp.label.replace(/\s+\d+$/, '');
            if (stripped.trim().length > 0) return stripped.trim();
          }
          if (comp.kind === 'INPUT') return 'IN';
          if (comp.kind === 'OUTPUT') return 'OP';
          return typeof comp.kind === 'string' ? comp.kind : 'Comp';
        };

        // Duplicate components first
        for (const cid of selectedCompIds) {
          const comp = g.components[cid];
          if (!comp) continue;
          const newCid = genComponentId();
          compMap.set(cid, newCid);

          const newPinIds: PinId[] = [];
          for (const pid of comp.pinIds) {
            const pin = g.pins[pid];
            if (!pin) continue;
            const newPid = genPinId();
            pinMap.set(pid, newPid);
            newPinIds.push(newPid);
            newPins[newPid] = { ...pin, id: newPid, componentId: newCid, netId: null } as any;
          }

          newComponents[newCid] = {
            ...comp,
            id: newCid,
            position: { x: comp.position.x + SHIFT.x, y: comp.position.y + SHIFT.y },
            pinIds: newPinIds,
            label: nextLabelFor(baseLabelFor(comp)),
          } as any;
          newOrder.push(newCid);
        }

        // Determine wires to copy: selected wires + wires connecting two selected components
        const wiresToCopy = new Set<WireId>();
        for (const wid of selectedWireIds) wiresToCopy.add(wid);
        for (const wid in g.wires) {
          const w = g.wires[wid as WireId];
          if (!w) continue;
          const fromComp = w.fromPin ? g.pins[w.fromPin]?.componentId : null;
          const toComp   = w.toPin ? g.pins[w.toPin]?.componentId : null;
          if (fromComp && toComp && compMap.has(fromComp) && compMap.has(toComp)) {
            wiresToCopy.add(wid as WireId);
          }
        }

        const ensureNet = (oldNetId: NetId): NetId => {
          if (netMap.has(oldNetId)) return netMap.get(oldNetId)!;
          const newNetId = genNetId();
          netMap.set(oldNetId, newNetId);
          newNets[newNetId] = { id: newNetId, pinIds: [], wireIds: [], junctionIds: [], value: mkUnknown(1) } as Net;
          return newNetId;
        };

        const addPinToNewNet = (pinId: PinId, netId: NetId) => {
          const net = newNets[netId];
          if (!net) return;
          if (!net.pinIds.includes(pinId)) {
            newNets[netId] = { ...net, pinIds: [...net.pinIds, pinId] } as Net;
          }
          const pin = newPins[pinId];
          if (pin) newPins[pinId] = { ...pin, netId };
        };

        for (const wid of wiresToCopy) {
          const w = g.wires[wid];
          if (!w) continue;

          const newWid = genWireId();
          const newFromPin = w.fromPin ? pinMap.get(w.fromPin) ?? null : null;
          const newToPin   = w.toPin   ? pinMap.get(w.toPin)   ?? null : null;
          const newNetId   = ensureNet(w.netId);

          newWires[newWid] = {
            ...w,
            id: newWid,
            netId: newNetId,
            from: { x: w.from.x + SHIFT.x, y: w.from.y + SHIFT.y },
            to:   { x: w.to.x   + SHIFT.x, y: w.to.y   + SHIFT.y },
            fromPin: newFromPin,
            toPin:   newToPin,
          } as any;

          const targetNet = newNets[newNetId];
          if (targetNet) {
            newNets[newNetId] = { ...targetNet, wireIds: [...targetNet.wireIds, newWid] } as Net;
          }
          if (newFromPin) addPinToNewNet(newFromPin, newNetId);
          if (newToPin)   addPinToNewNet(newToPin, newNetId);
        }

        const nextGraph: CircuitGraph = {
          ...g,
          components: { ...g.components, ...newComponents } as CircuitGraph['components'],
          pins:       { ...g.pins,       ...newPins }       as CircuitGraph['pins'],
          wires:      { ...g.wires,      ...newWires }      as CircuitGraph['wires'],
          nets:       { ...g.nets,       ...newNets }       as CircuitGraph['nets'],
          componentOrder: [...g.componentOrder, ...newOrder],
        };

        set(s => {
          pushHistory(s, prev);
          s.graph = nextGraph;
          s.selection.selectedComponentIds = new Set(Object.keys(newComponents).map(id => id as ComponentId));
          s.selection.selectedWireIds      = new Set(Object.keys(newWires).map(id => id as WireId));
        });
      },

      // ── Load / Reset ────────────────────────────────────────────────────────
      loadGraph: (graph, options) => {
        const prev = get().graph;
        set(s => {
          const viewport = options?.preserveViewport ? { ...s.interaction.viewport } : null;
          pushHistory(s, prev);
          s.graph = graph;
          s.selection = defaultSelection();
          s.interaction = defaultInteraction();
          if (viewport) s.interaction.viewport = viewport;
          else s.viewEpoch += 1;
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

      openGraph: (graph) => {
        set(s => {
          s.viewEpoch += 1;
          s.graph = graph;
          s.past = [];
          s.future = [];
          s.canUndo = false;
          s.canRedo = false;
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
      merge: (persisted, current) => ({
        ...current,
        ...(persisted as Partial<CircuitStore>),
        interaction: defaultInteraction(),
        selection:   defaultSelection(),
      }),
    },
  ),
);
