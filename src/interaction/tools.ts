import type { CircuitRenderer } from '../renderer/Renderer';
import type { useStore } from '../store';
import type { ComponentId, PinId, Vec2, WireId } from '../model/types';
import { getComponentDef } from '../model/types';
import { GRID } from '../renderer/Renderer';
import { pointToSegmentDist } from '../wire/routing';
import { layoutWires } from '../wire/layout';
import { toggleInput } from '../store/inputs';
import { useUiStore } from '../store/uiStore';
import { boundsOf } from '../model/group';
import { Gesture } from './gesture.ts';

type Store = ReturnType<typeof useStore.getState>;

// ─── Tool base ────────────────────────────────────────────────────────────────
export abstract class Tool {
  constructor(
    protected renderer: CircuitRenderer,
    protected getStore: () => Store,
  ) {}

  abstract onPointerDown(e: PointerEvent): void;
  abstract onPointerMove(e: PointerEvent): void;
  abstract onPointerUp(e: PointerEvent): void;

  protected canvasPoint(e: PointerEvent): Vec2 {
    return this.renderer.screenToWorld(e.offsetX, e.offsetY);
  }
  protected gridPoint(e: PointerEvent): Vec2 {
    const w = this.canvasPoint(e);
    return this.renderer.worldToGrid(w.x, w.y);
  }

  protected hitTestComponent(worldX: number, worldY: number): ComponentId | null {
    const { graph } = this.getStore();
    for (const cid in graph.components) {
      const comp = graph.components[cid as ComponentId];
      const def  = getComponentDef(comp.kind);
      if (!def) continue;
      const x1 = comp.position.x * GRID, y1 = comp.position.y * GRID;
      const x2 = x1 + def.width * GRID,  y2 = y1 + def.height * GRID;
      if (comp.kind === 'JUNCTION') {
        if (Math.hypot(worldX - x1, worldY - y1) <= 8) return cid as ComponentId;
      } else {
        if (worldX >= x1 && worldX <= x2 && worldY >= y1 && worldY <= y2) return cid as ComponentId;
      }
    }
    return null;
  }

  protected hitTestWire(worldX: number, worldY: number): WireId | null {
    const { graph, interaction } = this.getStore();
    const thresh = 8 / interaction.viewport.scale;
    for (const [wid, pts] of layoutWires(graph)) {
      for (let i = 0; i + 1 < pts.length; i++) {
        const dist = pointToSegmentDist(
          worldX, worldY,
          pts[i].x * GRID, pts[i].y * GRID,
          pts[i + 1].x * GRID, pts[i + 1].y * GRID,
        );
        if (dist < thresh) return wid;
      }
    }
    return null;
  }

  /**
   * Hit-test a pin. Returns the pin and its world-grid position.
   * Snap radius is larger when actively drawing a wire so it's easy to land on pins.
   */
  protected hitTestPin(
    worldX: number, worldY: number,
    snapRadiusMultiplier = 0.6,
  ): { pinId: PinId; gridPos: Vec2; worldPos: Vec2 } | null {
    const { graph } = this.getStore();
    const thresh = GRID * snapRadiusMultiplier;
    for (const cid in graph.components) {
      const comp = graph.components[cid as ComponentId];
      const def  = getComponentDef(comp.kind);
      if (!def) continue;
      const allPins = [...def.inputs, ...def.outputs];
      for (let i = 0; i < allPins.length; i++) {
        const pd = allPins[i];
        const px = (comp.position.x + pd.offsetX) * GRID;
        const py = (comp.position.y + pd.offsetY) * GRID;
        if (Math.hypot(worldX - px, worldY - py) < thresh) {
          return {
            pinId: comp.pinIds[i],
            gridPos: { x: comp.position.x + pd.offsetX, y: comp.position.y + pd.offsetY },
            worldPos: { x: px, y: py },
          };
        }
      }
    }
    return null;
  }
}

// ─── Select Tool ──────────────────────────────────────────────────────────────
/** A press has to travel this far, in screen pixels, before it moves a part. */
const DRAG_THRESHOLD = 4;

interface Press {
  id: ComponentId;
  x: number;
  y: number;
  offset: Vec2;
  from: Vec2;
  /** Shift, Ctrl or Cmd: add to or take from the selection. */
  additive: boolean;
  wasSelected: boolean;
  /** Pressed inside the group's frame, not on a part. */
  onFrame?: boolean;
}

const additive = (e: PointerEvent) => e.shiftKey || e.ctrlKey || e.metaKey;

export class SelectTool extends Tool {
  private press: Press | null = null;
  private dragging = false;
  private box: { start: Vec2; additive: boolean } | null = null;

  /** True inside the frame drawn around several selected parts. */
  private insideGroup(worldX: number, worldY: number): boolean {
    const { graph, selection } = this.getStore();
    if (selection.selectedComponentIds.size < 2) return false;
    const b = boundsOf(graph, selection.selectedComponentIds);
    if (!b) return false;
    const pad = GRID / 2;
    return worldX >= b.left * GRID - pad && worldX <= b.right * GRID + pad
      && worldY >= b.top * GRID - pad && worldY <= b.bottom * GRID + pad;
  }

  private pressOn(e: PointerEvent, id: ComponentId, wasSelected: boolean, onFrame = false): void {
    const grid = this.gridPoint(e);
    const from = this.getStore().graph.components[id].position;
    this.press = {
      id, x: e.clientX, y: e.clientY, from, wasSelected, onFrame, additive: additive(e),
      offset: { x: grid.x - from.x, y: grid.y - from.y },
    };
  }

  onPointerDown(e: PointerEvent): void {
    const world = this.canvasPoint(e);
    const grid  = this.gridPoint(e);
    const store = this.getStore();
    const adding = additive(e);

    const id = this.hitTestComponent(world.x, world.y);
    if (id) {
      const wasSelected = store.selection.selectedComponentIds.has(id);
      // Deselecting waits for the release, so a selected group can be dragged.
      if (!wasSelected) store.selectComponent(id, adding);
      this.pressOn(e, id, wasSelected);
      return;
    }

    const wireId = this.hitTestWire(world.x, world.y);
    if (wireId) { store.selectWire(wireId, adding); return; }

    // The space between the parts of a group drags the whole group.
    if (!adding && this.insideGroup(world.x, world.y)) {
      this.pressOn(e, [...store.selection.selectedComponentIds][0], true, true);
      return;
    }

    if (!adding) store.clearSelection();
    this.box = { start: grid, additive: adding };
    store.setSelectionBox({ start: grid, end: grid });
  }

  /** A right press picks what is under it, then offers what can be done. */
  openMenu(e: PointerEvent): void {
    const world = this.canvasPoint(e);
    const store = this.getStore();
    const id = this.hitTestComponent(world.x, world.y);
    const wireId = id ? null : this.hitTestWire(world.x, world.y);
    if (id) {
      if (!store.selection.selectedComponentIds.has(id)) store.selectComponent(id);
    } else if (wireId) {
      if (!store.selection.selectedWireIds.has(wireId)) store.selectWire(wireId);
    } else if (!this.insideGroup(world.x, world.y)) {
      store.clearSelection();
    }
    useUiStore.getState().set({ contextMenu: { x: e.clientX, y: e.clientY } });
  }

  onPointerMove(e: PointerEvent): void {
    const world = this.canvasPoint(e);
    const grid  = this.gridPoint(e);
    const store = this.getStore();

    const press = this.press;
    if (press) {
      if (!this.dragging) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_THRESHOLD) return;
        store.startDrag(press.id, press.offset);
        this.dragging = true;
      }
      const next = { x: grid.x - press.offset.x, y: grid.y - press.offset.y };
      const current = this.getStore().graph.components[press.id]?.position;
      if (current && (current.x !== next.x || current.y !== next.y)) store.updateDrag(next);
      return;
    }

    if (this.box) {
      store.setSelectionBox({ start: this.box.start, end: grid });
      return;
    }

    const compId = this.hitTestComponent(world.x, world.y);
    const wireId = compId ? null : this.hitTestWire(world.x, world.y);
    store.setHover(compId, wireId);

    // Show pin highlight near cursor in select mode too
    const pin = this.hitTestPin(world.x, world.y, 0.7);
    store.setHoveredPin(pin?.pinId ?? null);
  }

  onPointerUp(_e: PointerEvent): void {
    const store = this.getStore();
    const press = this.press;
    if (press && this.dragging) {
      const at = store.graph.components[press.id]?.position;
      // Dragging a part back where it started is not an edit.
      if (at && (at.x !== press.from.x || at.y !== press.from.y)) store.commitDrag();
      else store.endDrag();
    } else if (press?.onFrame) {
      store.clearSelection();
    } else if (press) {
      if (press.wasSelected) store.selectComponent(press.id, press.additive);
      if (!press.additive && store.graph.components[press.id]?.kind === 'INPUT') toggleInput(press.id);
    }
    if (this.box) store.applySelectionBox(this.box.additive);
    this.reset();
  }

  cancel(): void {
    const store = this.getStore();
    if (this.dragging) store.cancelDrag();
    if (this.box) store.setSelectionBox(null);
    this.reset();
  }

  private reset(): void {
    this.press = null;
    this.dragging = false;
    this.box = null;
  }
}

// ─── Wire Tool ────────────────────────────────────────────────────────────────
// Behaviour modelled after Logisim / KiCad:
//   • Click on a pin (or empty canvas) to START a wire
//   • Move mouse → live L-shaped preview routes automatically
//   • Click empty space → commit a bend-point and keep routing
//   • Click on a target pin or existing wire → FINISH and commit
//   • Right-click or Escape → cancel
//   • The wire always routes orthogonally (H first, then V)
export class WireTool extends Tool {
  /** Grid position where the mouse is right now, for snapping feedback */
  private cursorGridPos: Vec2 = { x: 0, y: 0 };
  private nearPin: { pinId: PinId; gridPos: Vec2 } | null = null;

  onPointerDown(e: PointerEvent): void {
    const world = this.canvasPoint(e);
    const store = this.getStore();
    const wd    = store.interaction.wireDraw;

    // Snap to a nearby pin first
    const pinHit = this.hitTestPin(world.x, world.y, 0.85);
    const gridPos = pinHit?.gridPos ?? this.gridPoint(e);

    if (!wd.active) {
      // ── START a new wire ──────────────────────────────────────────────────
      store.startWireDraw(gridPos, pinHit?.pinId);
      return;
    }

    // ── Already drawing ───────────────────────────────────────────────────
    // If we clicked on a pin → finish the wire there
    if (pinHit) {
      store.finishWire(pinHit.gridPos, pinHit.pinId);
      return;
    }

    // Clicked on an existing wire → split it and finish there (T-junction)
    const wireId = this.hitTestWire(world.x, world.y);
    if (wireId) {
      store.finishWireOnWire(wireId, gridPos);
      return;
    }

    // Clicked on same point as last waypoint → no-op
    const lastWp = wd.waypoints[wd.waypoints.length - 1];
    if (lastWp && lastWp.x === gridPos.x && lastWp.y === gridPos.y) return;

    // Otherwise commit an anchor point and continue routing
    store.addWireAnchor(gridPos);
  }

  onPointerMove(e: PointerEvent): void {
    const world = this.canvasPoint(e);
    const store = this.getStore();

    // Find the closest pin within snap radius and highlight it
    const pinHit = this.hitTestPin(world.x, world.y, 1);
    this.nearPin = pinHit ? { pinId: pinHit.pinId, gridPos: pinHit.gridPos } : null;
    store.setHoveredPin(pinHit?.pinId ?? null);

    // Snap cursor to pin if close, otherwise use grid
    const gridPos = pinHit?.gridPos ?? this.renderer.worldToGrid(world.x, world.y);
    this.cursorGridPos = gridPos;

    if (store.interaction.wireDraw.active) {
      store.continueWire(gridPos);
    }
  }

  onPointerUp(_e: PointerEvent): void {}
}

// ─── Tool Manager ─────────────────────────────────────────────────────────────
/**
 * Routes canvas pointer events. Only one gesture runs at a time: the middle
 * button (or Space, or the pan tool) pans, the left button uses the current
 * tool, the right button cancels, and every other button does nothing.
 */
export class ToolManager {
  private select: SelectTool;
  private wire: WireTool;
  private gesture = new Gesture();
  private last = { x: 0, y: 0 };
  private space = false;

  constructor(
    renderer: CircuitRenderer,
    private getStore: () => Store,
    private canvas: HTMLCanvasElement,
  ) {
    this.select = new SelectTool(renderer, getStore);
    this.wire = new WireTool(renderer, getStore);
  }

  private get current(): Tool | null {
    const { tool } = this.getStore().interaction;
    return tool === 'wire' ? this.wire : tool === 'select' ? this.select : null;
  }

  /** True while a button is held on the canvas. */
  get busy(): boolean {
    return this.gesture.kind !== null;
  }

  /** The wheel is being held down as a button. */
  get middleHeld(): boolean {
    return this.gesture.isMiddle;
  }

  setSpaceHeld(held: boolean): void {
    this.space = held;
    this.updateCursor();
  }

  /** True if a gesture started, so the caller should capture the pointer. */
  onPointerDown(e: PointerEvent): boolean {
    if (!e.isPrimary || this.busy) return false;
    const { tool, wireDraw } = this.getStore().interaction;

    if (e.button === 2) {
      // Mid-wire the right button only cancels.
      if (wireDraw.active) this.getStore().cancelWire();
      else this.select.openMenu(e);
      return false;
    }
    if (e.button !== 0 && e.button !== 1) return false;

    const pans = e.button === 1 || this.space || tool === 'pan';
    this.gesture.begin(pans ? 'pan' : 'tool', e);
    if (pans) {
      this.last = { x: e.clientX, y: e.clientY };
      this.updateCursor();
    } else {
      this.current?.onPointerDown(e);
    }
    return true;
  }

  onPointerMove(e: PointerEvent): void {
    const status = this.gesture.status(e);
    if (status === 'foreign') return;
    if (status === 'released') { this.finish(e); return; }

    if (this.gesture.kind === 'pan') {
      const { interaction, setViewport } = this.getStore();
      const { x, y } = interaction.viewport;
      setViewport({ x: x + e.clientX - this.last.x, y: y + e.clientY - this.last.y });
      this.last = { x: e.clientX, y: e.clientY };
      return;
    }
    this.current?.onPointerMove(e);
  }

  onPointerUp(e: PointerEvent): void {
    if (this.gesture.status(e) !== 'foreign') this.finish(e);
  }

  /** Abandons the gesture and undoes what it had not yet committed. */
  cancel(): void {
    if (this.gesture.end() === 'tool') this.select.cancel();
    this.updateCursor();
  }

  private finish(e: PointerEvent): void {
    if (this.gesture.end() === 'tool') this.current?.onPointerUp(e);
    this.updateCursor();
  }

  private updateCursor(): void {
    this.canvas.style.cursor = this.gesture.kind === 'pan' ? 'grabbing' : this.space ? 'grab' : '';
  }
}
