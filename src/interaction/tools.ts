import type { CircuitRenderer } from '../renderer/Renderer';
import type { useStore } from '../store';
import type { ComponentId, PinId, Vec2, WireId } from '../model/types';
import { getComponentDef, wireEndpoints } from '../model/types';
import { GRID } from '../renderer/Renderer';
import { orthoWaypoints, pointToSegmentDist } from '../wire/routing';
import { toggleInput } from '../store/inputs';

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
  onKeyDown(_e: KeyboardEvent): void {}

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
    for (const wid in graph.wires) {
      const wire = graph.wires[wid as WireId];
      const { from, to } = wireEndpoints(graph, wire);
      const pts = orthoWaypoints(from, to);
      for (let i = 0; i + 1 < pts.length; i++) {
        const dist = pointToSegmentDist(
          worldX, worldY,
          pts[i].x * GRID, pts[i].y * GRID,
          pts[i + 1].x * GRID, pts[i + 1].y * GRID,
        );
        if (dist < thresh) return wid as WireId;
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
export class SelectTool extends Tool {
  private dragging     = false;
  private boxSelecting = false;
  private boxStart: Vec2 | null = null;
  private dragMoved    = false;
  /** Input switch under a plain click; toggled on release if it wasn't dragged. */
  private clickedInput: ComponentId | null = null;

  onPointerDown(e: PointerEvent): void {
    if (e.button === 1) return;
    const world = this.canvasPoint(e);
    const grid  = this.gridPoint(e);
    const store = this.getStore();

    const compId = this.hitTestComponent(world.x, world.y);
    if (compId) {
      const additive = e.shiftKey;
      this.clickedInput = !additive && store.graph.components[compId].kind === 'INPUT' ? compId : null;
      if (!store.selection.selectedComponentIds.has(compId)) {
        store.selectComponent(compId, additive);
      }
      const comp   = store.graph.components[compId];
      const offset = { x: grid.x - comp.position.x, y: grid.y - comp.position.y };
      store.startDrag(compId, offset);
      this.dragging   = true;
      this.dragMoved  = false;
      return;
    }

    const wireId = this.hitTestWire(world.x, world.y);
    if (wireId) { store.selectWire(wireId, e.shiftKey); return; }

    store.clearSelection();
    this.boxSelecting = true;
    this.boxStart     = grid;
    store.setSelectionBox({ start: grid, end: grid });
  }

  onPointerMove(e: PointerEvent): void {
    const world = this.canvasPoint(e);
    const grid  = this.gridPoint(e);
    const store = this.getStore();

    if (this.dragging) {
      const id = store.interaction.dragComponentId;
      if (id) {
        const off = store.interaction.dragOffset;
        const newPos = { x: grid.x - off.x, y: grid.y - off.y };
        const curr = store.graph.components[id]?.position;
        if (curr && (curr.x !== newPos.x || curr.y !== newPos.y)) this.dragMoved = true;
        store.updateDrag(newPos);
      }
      return;
    }

    if (this.boxSelecting && this.boxStart) {
      store.setSelectionBox({ start: this.boxStart, end: grid });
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
    if (this.dragging) {
      if (this.dragMoved) store.commitDrag();
      else {
        store.endDrag();
        if (this.clickedInput) toggleInput(this.clickedInput);
      }
      this.clickedInput = null;
      this.dragging = false;
    }
    if (this.boxSelecting) {
      store.applySelectionBox();
      this.boxSelecting = false;
      this.boxStart = null;
    }
  }

  onKeyDown(e: KeyboardEvent): void {
    const store = this.getStore();
    if (e.key === 'Delete' || e.key === 'Backspace') store.removeSelected();
    if (e.key === 'Escape') store.clearSelection();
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
    if (e.button === 2) { this.cancelAndReset(); return; }
    if (e.button !== 0) return;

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

  onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') { this.cancelAndReset(); return; }
    if (e.key === 'Backspace') {
      // Remove last anchor
      this.getStore().removeLastWireAnchor();
    }
  }

  private cancelAndReset(): void {
    const store = this.getStore();
    store.cancelWire();
    store.setHoveredPin(null);
  }
}

// ─── Pan Tool ─────────────────────────────────────────────────────────────────
export class PanTool extends Tool {
  private panning = false;
  private lastX = 0;
  private lastY = 0;

  onPointerDown(e: PointerEvent): void {
    this.panning = true;
    this.lastX = e.clientX; this.lastY = e.clientY;
  }
  onPointerMove(e: PointerEvent): void {
    if (!this.panning) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX; this.lastY = e.clientY;
    const { viewport } = this.getStore().interaction;
    this.getStore().setViewport({ x: viewport.x + dx, y: viewport.y + dy });
  }
  onPointerUp(_e: PointerEvent): void { this.panning = false; }
}

// ─── Zoom ─────────────────────────────────────────────────────────────────────
export function handleWheel(e: WheelEvent, store: Store): void {
  e.preventDefault();
  const { viewport } = store.interaction;
  const factor    = e.deltaY < 0 ? 1.12 : 0.9;
  const newScale  = Math.max(0.1, Math.min(8, viewport.scale * factor));
  const mouseX    = (e as any).offsetX as number;
  const mouseY    = (e as any).offsetY as number;
  const newX = mouseX - (mouseX - viewport.x) * (newScale / viewport.scale);
  const newY = mouseY - (mouseY - viewport.y) * (newScale / viewport.scale);
  store.setViewport({ x: newX, y: newY, scale: newScale });
}

// ─── Tool Manager ─────────────────────────────────────────────────────────────
export class ToolManager {
  private tools: Record<string, Tool>;
  private current: Tool;

  private mmPanning = false;
  private mmLastX   = 0;
  private mmLastY   = 0;

  constructor(renderer: CircuitRenderer, getStore: () => Store) {
    this.tools = {
      select: new SelectTool(renderer, getStore),
      wire:   new WireTool(renderer, getStore),
      pan:    new PanTool(renderer, getStore),
    };
    this.current = this.tools.select;
    this.getStore = getStore;
  }

  private getStore: () => Store;

  setTool(name: string): void {
    this.current = this.tools[name] ?? this.tools.select;
  }

  onPointerDown(e: PointerEvent): void {
    if (e.button === 1) {
      e.preventDefault();
      this.mmPanning = true;
      this.mmLastX   = e.clientX;
      this.mmLastY   = e.clientY;
      return;
    }
    this.current.onPointerDown(e);
  }

  onPointerMove(e: PointerEvent): void {
    if (this.mmPanning) {
      const dx = e.clientX - this.mmLastX;
      const dy = e.clientY - this.mmLastY;
      this.mmLastX = e.clientX;
      this.mmLastY = e.clientY;
      const { viewport } = this.getStore().interaction;
      this.getStore().setViewport({ x: viewport.x + dx, y: viewport.y + dy });
      return;
    }
    this.current.onPointerMove(e);
  }

  onPointerUp(e: PointerEvent): void {
    if (e.button === 1) { this.mmPanning = false; return; }
    this.current.onPointerUp(e);
  }

  onKeyDown(e: KeyboardEvent): void { this.current.onKeyDown(e); }
}
