import type { CircuitRenderer } from '../renderer/Renderer';
import type { useStore } from '../store';
import type { ComponentId, PinId, Vec2, WireId } from '../model/types';
import { COMPONENT_DEFS, wireEndpoints } from '../model/types';
import { GRID } from '../renderer/Renderer';
import { orthoWaypoints, pointToSegmentDist } from '../wire/routing';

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
      const def  = COMPONENT_DEFS[comp.kind];
      const x1 = comp.position.x * GRID, y1 = comp.position.y * GRID;
      const x2 = x1 + def.width * GRID,  y2 = y1 + def.height * GRID;
      if (worldX >= x1 && worldX <= x2 && worldY >= y1 && worldY <= y2) return cid as ComponentId;
    }
    return null;
  }

  /** Hit-test against the routed (potentially bent) wire path */
  protected hitTestWire(worldX: number, worldY: number): WireId | null {
    const { graph, interaction } = this.getStore();
    // Scale threshold inversely with zoom so wires remain clickable when zoomed out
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

  protected hitTestPin(worldX: number, worldY: number): { pinId: PinId; gridPos: Vec2 } | null {
    const { graph } = this.getStore();
    const thresh = GRID * 0.6;
    for (const cid in graph.components) {
      const comp = graph.components[cid as ComponentId];
      const def  = COMPONENT_DEFS[comp.kind];
      const allPins = [...def.inputs, ...def.outputs];
      for (let i = 0; i < allPins.length; i++) {
        const pd = allPins[i];
        const px = (comp.position.x + pd.offsetX) * GRID;
        const py = (comp.position.y + pd.offsetY) * GRID;
        if (Math.hypot(worldX - px, worldY - py) < thresh) {
          return {
            pinId: comp.pinIds[i],
            gridPos: { x: comp.position.x + pd.offsetX, y: comp.position.y + pd.offsetY },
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

  onPointerDown(e: PointerEvent): void {
    if (e.button === 1) return; // middle button handled by ToolManager
    const world = this.canvasPoint(e);
    const grid  = this.gridPoint(e);
    const store = this.getStore();

    const compId = this.hitTestComponent(world.x, world.y);
    if (compId) {
      const additive = e.shiftKey;
      if (!store.selection.selectedComponentIds.has(compId)) {
        store.selectComponent(compId, additive);
      }
      const comp   = store.graph.components[compId];
      const offset = { x: grid.x - comp.position.x, y: grid.y - comp.position.y };
      store.startDrag(compId, offset);
      this.dragging = true;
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
        // updateDrag also refreshes wires in renderer via dirty detection
        store.updateDrag({ x: grid.x - off.x, y: grid.y - off.y });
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
  }

  onPointerUp(_e: PointerEvent): void {
    const store = this.getStore();
    if (this.dragging) { store.endDrag(); this.dragging = false; }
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
export class WireTool extends Tool {
  onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;  // only left-click
    const world = this.canvasPoint(e);
    const grid  = this.gridPoint(e);
    const store = this.getStore();
    const pin   = this.hitTestPin(world.x, world.y);

    if (!store.interaction.wireDraw.active) {
      // Start a new wire from this point / pin
      store.startWireDraw(pin?.gridPos ?? grid, pin?.pinId);
      return;
    }

    // Already drawing — check if we landed on a pin → finish
    if (pin) {
      store.finishWire(pin.gridPos, pin.pinId);
      return;
    }

    // Otherwise add an anchor and keep going
    store.addWireAnchor(grid);
  }

  onPointerMove(e: PointerEvent): void {
    const grid  = this.gridPoint(e);
    const store = this.getStore();
    if (store.interaction.wireDraw.active) store.continueWire(grid);
  }

  onPointerUp(_e: PointerEvent): void {}

  onKeyDown(e: KeyboardEvent): void {
    const store = this.getStore();
    if (e.key === 'Escape') { store.cancelWire(); return; }
    if (e.key === 'Enter' || e.key === 'Return') {
      const wd = store.interaction.wireDraw;
      if (wd.active) {
        // Finish at the last cursor position
        store.finishWire(wd.cursor);
      }
    }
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
  const factor    = e.deltaY < 0 ? 1.1 : 0.9;
  const newScale  = Math.max(0.15, Math.min(6, viewport.scale * factor));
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

  // Middle-mouse pan state (works regardless of active tool)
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
      // Middle mouse → start pan regardless of tool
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
    if (e.button === 1) {
      this.mmPanning = false;
      return;
    }
    this.current.onPointerUp(e);
  }

  onKeyDown(e: KeyboardEvent): void { this.current.onKeyDown(e); }
}
