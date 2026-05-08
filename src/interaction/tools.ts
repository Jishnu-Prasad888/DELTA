import type { CircuitRenderer } from '../renderer/Renderer';
import type { useStore } from '../store';
import type { ComponentId, PinId, Vec2, WireId } from '../model/types';
import { COMPONENT_DEFS } from '../model/types';
import { GRID } from '../renderer/Renderer';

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
      const x1   = comp.position.x * GRID;
      const y1   = comp.position.y * GRID;
      const x2   = x1 + def.width  * GRID;
      const y2   = y1 + def.height * GRID;
      if (worldX >= x1 && worldX <= x2 && worldY >= y1 && worldY <= y2) {
        return cid as ComponentId;
      }
    }
    return null;
  }

  protected hitTestWire(worldX: number, worldY: number): WireId | null {
    const { graph } = this.getStore();
    const thresh = 5;
    for (const wid in graph.wires) {
      const w = graph.wires[wid as WireId];
      const x1 = w.from.x * GRID, y1 = w.from.y * GRID;
      const x2 = w.to.x   * GRID, y2 = w.to.y   * GRID;
      const dist = pointToSegmentDist(worldX, worldY, x1, y1, x2, y2);
      if (dist < thresh) return wid as WireId;
    }
    return null;
  }

  protected hitTestPin(worldX: number, worldY: number): { pinId: PinId; worldPos: Vec2 } | null {
    const { graph } = this.getStore();
    const thresh = GRID * 0.5;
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
            pinId: graph.components[cid as ComponentId].pinIds[i],
            worldPos: { x: pd.offsetX + comp.position.x, y: pd.offsetY + comp.position.y },
          };
        }
      }
    }
    return null;
  }
}

// ─── Select Tool ──────────────────────────────────────────────────────────────
export class SelectTool extends Tool {
  private dragging = false;
  private boxSelecting = false;
  private boxStart: Vec2 | null = null;
  private dragStart: Vec2 | null = null;

  onPointerDown(e: PointerEvent): void {
    const world = this.canvasPoint(e);
    const grid  = this.gridPoint(e);
    const store = this.getStore();

    const compId = this.hitTestComponent(world.x, world.y);

    if (compId) {
      const additive = e.shiftKey;
      if (!store.selection.selectedComponentIds.has(compId)) {
        store.selectComponent(compId, additive);
      }
      const comp = store.graph.components[compId];
      const offset = {
        x: grid.x - comp.position.x,
        y: grid.y - comp.position.y,
      };
      store.startDrag(compId, offset);
      this.dragging = true;
      this.dragStart = grid;
      return;
    }

    const wireId = this.hitTestWire(world.x, world.y);
    if (wireId) {
      store.selectWire(wireId, e.shiftKey);
      return;
    }

    // Begin box select
    store.clearSelection();
    this.boxSelecting = true;
    this.boxStart = grid;
    store.setSelectionBox({ start: grid, end: grid });
  }

  onPointerMove(e: PointerEvent): void {
    const world = this.canvasPoint(e);
    const grid  = this.gridPoint(e);
    const store = this.getStore();

    if (this.dragging) {
      const id = store.interaction.dragComponentId;
      if (id) {
        const offset = store.interaction.dragOffset;
        store.updateDrag({ x: grid.x - offset.x, y: grid.y - offset.y });
      }
      return;
    }

    if (this.boxSelecting && this.boxStart) {
      store.setSelectionBox({ start: this.boxStart, end: grid });
      return;
    }

    // Hover detection
    const compId = this.hitTestComponent(world.x, world.y);
    const wireId = compId ? null : this.hitTestWire(world.x, world.y);
    store.setHover(compId, wireId);
  }

  onPointerUp(_e: PointerEvent): void {
    const store = this.getStore();
    if (this.dragging) {
      store.endDrag();
      this.dragging = false;
      this.dragStart = null;
    }
    if (this.boxSelecting) {
      store.applySelectionBox();
      this.boxSelecting = false;
      this.boxStart = null;
    }
  }

  onKeyDown(e: KeyboardEvent): void {
    const store = this.getStore();
    if (e.key === 'Delete' || e.key === 'Backspace') {
      store.removeSelected();
    }
    if (e.key === 'Escape') {
      store.clearSelection();
    }
  }
}

// ─── Wire Tool ────────────────────────────────────────────────────────────────
export class WireTool extends Tool {
  onPointerDown(e: PointerEvent): void {
    const world = this.canvasPoint(e);
    const grid  = this.gridPoint(e);
    const store = this.getStore();

    const pin = this.hitTestPin(world.x, world.y);

    if (store.interaction.wireDraw.active) {
      // Finish wire
      const endPin = this.hitTestPin(world.x, world.y);
      store.finishWire(endPin?.worldPos ?? grid, endPin?.pinId);
    } else {
      // Start wire from pin or empty space
      store.startWireDraw(pin?.worldPos ?? grid, pin?.pinId);
    }
  }

  onPointerMove(e: PointerEvent): void {
    const grid  = this.gridPoint(e);
    const store = this.getStore();
    if (store.interaction.wireDraw.active) {
      store.continueWire(grid);
    }
  }

  onPointerUp(_e: PointerEvent): void {}

  onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      this.getStore().cancelWire();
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
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  }

  onPointerMove(e: PointerEvent): void {
    if (!this.panning) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    const { viewport } = this.getStore().interaction;
    this.getStore().setViewport({ x: viewport.x + dx, y: viewport.y + dy });
  }

  onPointerUp(_e: PointerEvent): void {
    this.panning = false;
  }
}

// ─── Zoom handling (shared) ───────────────────────────────────────────────────
export function handleWheel(e: WheelEvent, store: Store): void {
  e.preventDefault();
  const { viewport } = store.interaction;
  const factor = e.deltaY < 0 ? 1.1 : 0.9;
  const newScale = Math.max(0.2, Math.min(5, viewport.scale * factor));
  // Zoom towards mouse position
  const mouseX = (e as any).offsetX as number;
  const mouseY = (e as any).offsetY as number;
  const newX = mouseX - (mouseX - viewport.x) * (newScale / viewport.scale);
  const newY = mouseY - (mouseY - viewport.y) * (newScale / viewport.scale);
  store.setViewport({ x: newX, y: newY, scale: newScale });
}

// ─── Geometry helpers ─────────────────────────────────────────────────────────
function pointToSegmentDist(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number,
): number {
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// ─── Tool manager ─────────────────────────────────────────────────────────────
export class ToolManager {
  private tools: Record<string, Tool>;
  private current: Tool;

  constructor(renderer: CircuitRenderer, getStore: () => Store) {
    this.tools = {
      select: new SelectTool(renderer, getStore),
      wire:   new WireTool(renderer, getStore),
      pan:    new PanTool(renderer, getStore),
    };
    this.current = this.tools.select;
  }

  setTool(name: string): void {
    this.current = this.tools[name] ?? this.tools.select;
  }

  onPointerDown(e: PointerEvent): void { this.current.onPointerDown(e); }
  onPointerMove(e: PointerEvent): void { this.current.onPointerMove(e); }
  onPointerUp(e: PointerEvent):   void { this.current.onPointerUp(e); }
  onKeyDown(e: KeyboardEvent):    void { this.current.onKeyDown(e); }
}
