import * as PIXI from 'pixi.js';
import type {
  CircuitGraph, Component, Wire, Junction, Net,
  ComponentId, WireId, Vec2, GateKind,
} from '../model/types';
import { COMPONENT_DEFS } from '../model/types';

export const GRID = 24; // pixels per grid unit

// ─── Color palette ─────────────────────────────────────────────────────────── 
const C = {
  grid:        0x1e2330,
  gridMajor:   0x2a3045,
  component:   0x1e2a3a,
  componentBorder: 0x3b82f6,
  componentSelected: 0xf59e0b,
  componentHover: 0x60a5fa,
  wire:        0x22c55e,
  wireSelected: 0xf59e0b,
  wireHover:   0x86efac,
  wireDrawing: 0x4ade80,
  pin:         0x64748b,
  pinConnected: 0x22c55e,
  junction:    0x22c55e,
  text:        0xe2e8f0,
  selBox:      0x3b82f6,
} as const;

// ─── Layer structure ──────────────────────────────────────────────────────────
interface Layers {
  grid:       PIXI.Graphics;
  wires:      PIXI.Container;
  components: PIXI.Container;
  overlay:    PIXI.Graphics; // selection box, wire-in-progress
  pins:       PIXI.Container;
}

// ─── Renderer ─────────────────────────────────────────────────────────────────
export class CircuitRenderer {
  private app: PIXI.Application;
  private layers!: Layers;
  private world!: PIXI.Container; // transform container for pan/zoom

  // Sprite caches for incremental updates
  private compGfx   = new Map<ComponentId, PIXI.Container>();
  private wireGfx   = new Map<WireId, PIXI.Graphics>();

  // Dirty flags
  private dirtyGrid       = true;
  private dirtyComponents = new Set<ComponentId>();
  private dirtyWires      = new Set<WireId>();
  private dirtyOverlay    = true;
  private dirtyAll        = false;

  // State snapshot (for rendering)
  private graph!: CircuitGraph;
  private selectedComponentIds = new Set<ComponentId>();
  private selectedWireIds      = new Set<WireId>();
  private hoveredComponentId: ComponentId | null = null;
  private hoveredWireId: WireId | null = null;
  private wireDrawCursor: Vec2 | null = null;
  private wireDrawSegments: Vec2[] = [];
  private wireDrawActive = false;
  private selectionBox: { start: Vec2; end: Vec2 } | null = null;
  private viewport = { x: 0, y: 0, scale: 1 };

  constructor(canvas: HTMLCanvasElement) {
    this.app = new PIXI.Application({
      view: canvas,
      resizeTo: canvas.parentElement!,
      backgroundColor: 0x0d0f14,
      antialias: true,
      autoDensity: true,
      resolution: window.devicePixelRatio || 1,
    });
    this.setupScene();
    this.app.ticker.add(() => this.renderFrame());
  }

  private setupScene() {
    this.world = new PIXI.Container();
    this.app.stage.addChild(this.world);

    const grid       = new PIXI.Graphics();
    const wires      = new PIXI.Container();
    const components = new PIXI.Container();
    const pins       = new PIXI.Container();
    const overlay    = new PIXI.Graphics();

    this.world.addChild(grid);
    this.world.addChild(wires);
    this.world.addChild(components);
    this.world.addChild(pins);
    this.world.addChild(overlay);

    this.layers = { grid, wires, components, overlay, pins };
  }

  // ─── Public interface ───────────────────────────────────────────────────────
  update(graph: CircuitGraph): void {
    // Diff against last known state
    if (!this.graph) { this.graph = graph; this.dirtyAll = true; return; }

    const prev = this.graph;
    this.graph = graph;

    // Find dirty components
    for (const id in graph.components) {
      const cid = id as ComponentId;
      if (graph.components[cid] !== prev.components[cid]) {
        this.dirtyComponents.add(cid);
      }
    }
    // Removed components
    for (const id in prev.components) {
      const cid = id as ComponentId;
      if (!graph.components[cid]) {
        this.removeComponentGfx(cid);
      }
    }

    // Find dirty wires
    for (const id in graph.wires) {
      const wid = id as WireId;
      if (graph.wires[wid] !== prev.wires[wid]) {
        this.dirtyWires.add(wid);
      }
    }
    // Removed wires
    for (const id in prev.wires) {
      const wid = id as WireId;
      if (!graph.wires[wid]) {
        this.removeWireGfx(wid);
      }
    }
  }

  setSelection(
    componentIds: Set<ComponentId>,
    wireIds: Set<WireId>,
  ): void {
    // Mark previously/newly selected as dirty
    for (const id of this.selectedComponentIds) this.dirtyComponents.add(id);
    for (const id of componentIds) this.dirtyComponents.add(id);
    for (const id of this.selectedWireIds) this.dirtyWires.add(id);
    for (const id of wireIds) this.dirtyWires.add(id);

    this.selectedComponentIds = componentIds;
    this.selectedWireIds = wireIds;
  }

  setHover(componentId: ComponentId | null, wireId: WireId | null): void {
    if (this.hoveredComponentId) this.dirtyComponents.add(this.hoveredComponentId);
    if (this.hoveredWireId) this.dirtyWires.add(this.hoveredWireId);
    if (componentId) this.dirtyComponents.add(componentId);
    if (wireId) this.dirtyWires.add(wireId);
    this.hoveredComponentId = componentId;
    this.hoveredWireId = wireId;
  }

  setViewport(x: number, y: number, scale: number): void {
    this.viewport = { x, y, scale };
    this.world.x = x;
    this.world.y = y;
    this.world.scale.set(scale);
    this.dirtyGrid = true;
  }

  setWireDraw(active: boolean, segments: Vec2[], cursor: Vec2): void {
    this.wireDrawActive = active;
    this.wireDrawSegments = segments;
    this.wireDrawCursor = cursor;
    this.dirtyOverlay = true;
  }

  setSelectionBox(box: { start: Vec2; end: Vec2 } | null): void {
    this.selectionBox = box;
    this.dirtyOverlay = true;
  }

  getApp(): PIXI.Application { return this.app; }

  screenToWorld(sx: number, sy: number): Vec2 {
    return {
      x: (sx - this.viewport.x) / this.viewport.scale,
      y: (sy - this.viewport.y) / this.viewport.scale,
    };
  }

  worldToGrid(wx: number, wy: number): Vec2 {
    return {
      x: Math.round(wx / GRID),
      y: Math.round(wy / GRID),
    };
  }

  // ─── Frame render ───────────────────────────────────────────────────────────
  private renderFrame(): void {
    if (!this.graph) return;

    if (this.dirtyAll) {
      this.renderGrid();
      this.renderAllComponents();
      this.renderAllWires();
      this.renderOverlay();
      this.dirtyAll = false;
      this.dirtyGrid = false;
      this.dirtyComponents.clear();
      this.dirtyWires.clear();
      this.dirtyOverlay = false;
      return;
    }

    if (this.dirtyGrid) {
      this.renderGrid();
      this.dirtyGrid = false;
    }

    for (const id of this.dirtyComponents) {
      this.renderComponent(id);
    }
    this.dirtyComponents.clear();

    for (const id of this.dirtyWires) {
      this.renderWire(id);
    }
    this.dirtyWires.clear();

    if (this.dirtyOverlay) {
      this.renderOverlay();
      this.dirtyOverlay = false;
    }
  }

  // ─── Grid rendering ─────────────────────────────────────────────────────────
  private renderGrid(): void {
    const g = this.layers.grid;
    g.clear();

    const screen = this.app.screen;
    const invScale = 1 / this.viewport.scale;
    const left   = -this.viewport.x * invScale;
    const top    = -this.viewport.y * invScale;
    const right  = left + screen.width * invScale;
    const bottom = top + screen.height * invScale;

    const startX = Math.floor(left / GRID) * GRID;
    const startY = Math.floor(top / GRID) * GRID;

    for (let x = startX; x <= right; x += GRID) {
      const major = (x / GRID) % 5 === 0;
      g.lineStyle(major ? 0.5 : 0.3, major ? C.gridMajor : C.grid, 1);
      g.moveTo(x, top);
      g.lineTo(x, bottom);
    }
    for (let y = startY; y <= bottom; y += GRID) {
      const major = (y / GRID) % 5 === 0;
      g.lineStyle(major ? 0.5 : 0.3, major ? C.gridMajor : C.grid, 1);
      g.moveTo(left, y);
      g.lineTo(right, y);
    }
  }

  // ─── Component rendering ─────────────────────────────────────────────────────
  private renderAllComponents(): void {
    this.layers.components.removeChildren();
    this.compGfx.clear();
    if (!this.graph) return;
    for (const id in this.graph.components) {
      this.renderComponent(id as ComponentId);
    }
  }

  private renderComponent(id: ComponentId): void {
    if (!this.graph) return;
    const comp = this.graph.components[id];
    if (!comp) return;

    // Remove old gfx
    const old = this.compGfx.get(id);
    if (old) { this.layers.components.removeChild(old); old.destroy({ children: true }); }

    const isSelected = this.selectedComponentIds.has(id);
    const isHovered  = this.hoveredComponentId === id;
    const container  = this.buildComponentGfx(comp, isSelected, isHovered);
    this.layers.components.addChild(container);
    this.compGfx.set(id, container);
  }

  private buildComponentGfx(comp: Component, selected: boolean, hovered: boolean): PIXI.Container {
    const container = new PIXI.Container();
    const def = COMPONENT_DEFS[comp.kind];
    const px = comp.position.x * GRID;
    const py = comp.position.y * GRID;
    const pw = def.width * GRID;
    const ph = def.height * GRID;

    container.x = px;
    container.y = py;
    container.eventMode = 'static';

    const g = new PIXI.Graphics();

    // Body
    const border = selected ? C.componentSelected : hovered ? C.componentHover : C.componentBorder;
    g.lineStyle(selected ? 2 : 1.5, border, 1);
    g.beginFill(C.component, 0.95);

    if (comp.kind === 'AND') {
      this.drawAndGate(g, pw, ph);
    } else if (comp.kind === 'OR') {
      this.drawOrGate(g, pw, ph);
    } else if (comp.kind === 'NOT') {
      this.drawNotGate(g, pw, ph);
    } else if (comp.kind === 'INPUT') {
      this.drawInputGate(g, pw, ph);
    } else if (comp.kind === 'OUTPUT') {
      this.drawOutputGate(g, pw, ph);
    } else if (comp.kind === 'CLOCK') {
      this.drawClockGate(g, pw, ph);
    } else {
      g.drawRoundedRect(0, 0, pw, ph, 4);
    }

    g.endFill();
    container.addChild(g);

    // Label
    const label = new PIXI.Text(comp.label ?? comp.kind, {
      fontFamily: 'JetBrains Mono',
      fontSize: 9,
      fill: C.text,
      align: 'center',
    });
    label.x = pw / 2 - label.width / 2;
    label.y = ph / 2 - label.height / 2;
    container.addChild(label);

    // Pins
    const allPins = [...def.inputs, ...def.outputs];
    for (const pinDef of allPins) {
      const pgfx = new PIXI.Graphics();
      const connected = comp.pinIds.some(pid => this.graph.pins[pid]?.netId);
      pgfx.beginFill(connected ? C.pinConnected : C.pin, 1);
      pgfx.drawCircle(pinDef.offsetX * GRID, pinDef.offsetY * GRID, 3.5);
      pgfx.endFill();
      container.addChild(pgfx);
    }

    return container;
  }

  // ─── Gate shapes ─────────────────────────────────────────────────────────────
  private drawAndGate(g: PIXI.Graphics, w: number, h: number) {
    const r = h / 2;
    g.moveTo(0, 0);
    g.lineTo(w - r, 0);
    g.arc(w - r, h / 2, r, -Math.PI / 2, Math.PI / 2);
    g.lineTo(0, h);
    g.closePath();
  }

  private drawOrGate(g: PIXI.Graphics, w: number, h: number) {
    const cp = w * 0.3;
    g.moveTo(0, 0);
    g.bezierCurveTo(cp, 0, w, h * 0.1, w, h / 2);
    g.bezierCurveTo(w, h * 0.9, cp, h, 0, h);
    g.bezierCurveTo(w * 0.15, h * 0.75, w * 0.15, h * 0.25, 0, 0);
  }

  private drawNotGate(g: PIXI.Graphics, w: number, h: number) {
    const bubbleR = 3;
    const bw = w - bubbleR * 2;
    g.moveTo(0, 0);
    g.lineTo(bw, h / 2);
    g.lineTo(0, h);
    g.closePath();
    g.endFill();
    g.lineStyle(1.5, C.componentBorder);
    g.beginFill(C.component);
    g.drawCircle(bw + bubbleR, h / 2, bubbleR);
  }

  private drawInputGate(g: PIXI.Graphics, w: number, h: number) {
    g.drawRoundedRect(0, 0, w, h, 4);
    const gInner = new PIXI.Graphics();
    gInner.beginFill(0x3b82f6, 0.3);
    gInner.drawRoundedRect(4, 4, w - 8, h - 8, 2);
  }

  private drawOutputGate(g: PIXI.Graphics, w: number, h: number) {
    g.drawCircle(w / 2, h / 2, Math.min(w, h) / 2 - 2);
  }

  private drawClockGate(g: PIXI.Graphics, w: number, h: number) {
    g.drawRoundedRect(0, 0, w, h, 4);
    // Clock waveform decoration
    g.lineStyle(1, 0x4ade80, 0.8);
    const y = h / 2;
    const s = w / 5;
    g.moveTo(s, y + 4);
    g.lineTo(s, y - 4);
    g.lineTo(s * 2, y - 4);
    g.lineTo(s * 2, y + 4);
    g.lineTo(s * 3, y + 4);
    g.lineTo(s * 3, y - 4);
    g.lineTo(s * 4, y - 4);
  }

  // ─── Wire rendering ─────────────────────────────────────────────────────────
  private renderAllWires(): void {
    this.layers.wires.removeChildren();
    this.wireGfx.clear();
    if (!this.graph) return;
    for (const id in this.graph.wires) {
      this.renderWire(id as WireId);
    }
  }

  private renderWire(id: WireId): void {
    if (!this.graph) return;
    const wire = this.graph.wires[id];

    const old = this.wireGfx.get(id);
    if (old) { this.layers.wires.removeChild(old); old.destroy(); }

    if (!wire) return;

    const isSelected = this.selectedWireIds.has(id);
    const isHovered  = this.hoveredWireId === id;
    const net        = this.graph.nets[wire.netId];

    const color = isSelected ? C.wireSelected : isHovered ? C.wireHover : C.wire;
    const width = isSelected || isHovered ? 3 : 2;

    const g = new PIXI.Graphics();
    g.lineStyle(width, color, 1);
    g.moveTo(wire.from.x * GRID, wire.from.y * GRID);
    g.lineTo(wire.to.x * GRID, wire.to.y * GRID);

    // Signal value decoration
    if (net?.value === 1) {
      g.lineStyle(width, 0x86efac, 1);
    } else if (net?.value === 0) {
      g.lineStyle(width, 0x166534, 1);
    }

    this.layers.wires.addChild(g);
    this.wireGfx.set(id, g);

    // Draw junctions belonging to this net
    if (net) {
      for (const jid of net.junctionIds) {
        const junc = this.graph.junctions[jid];
        if (!junc) continue;
        const jg = new PIXI.Graphics();
        jg.beginFill(C.junction, 1);
        jg.drawCircle(junc.position.x * GRID, junc.position.y * GRID, 4);
        jg.endFill();
        this.layers.wires.addChild(jg);
      }
    }
  }

  // ─── Overlay ─────────────────────────────────────────────────────────────────
  private renderOverlay(): void {
    const g = this.layers.overlay;
    g.clear();

    // Wire in progress
    if (this.wireDrawActive && this.wireDrawSegments.length > 0 && this.wireDrawCursor) {
      g.lineStyle(2, C.wireDrawing, 0.8);
      const last = this.wireDrawSegments[this.wireDrawSegments.length - 1];
      const cur = this.wireDrawCursor;

      g.moveTo(last.x * GRID, last.y * GRID);
      // Orthogonal routing: go horizontal then vertical
      const midX = cur.x;
      const midY = last.y;
      g.lineTo(midX * GRID, midY * GRID);
      g.lineTo(cur.x * GRID, cur.y * GRID);

      // Cursor dot
      g.lineStyle(0);
      g.beginFill(C.wireDrawing, 0.8);
      g.drawCircle(cur.x * GRID, cur.y * GRID, 4);
      g.endFill();
    }

    // Selection box
    if (this.selectionBox) {
      const { start, end } = this.selectionBox;
      const x = Math.min(start.x, end.x) * GRID;
      const y = Math.min(start.y, end.y) * GRID;
      const w = Math.abs(end.x - start.x) * GRID;
      const h = Math.abs(end.y - start.y) * GRID;
      g.lineStyle(1.5, C.selBox, 0.9);
      g.beginFill(C.selBox, 0.08);
      g.drawRect(x, y, w, h);
      g.endFill();
    }
  }

  private removeComponentGfx(id: ComponentId): void {
    const old = this.compGfx.get(id);
    if (old) { this.layers.components.removeChild(old); old.destroy({ children: true }); }
    this.compGfx.delete(id);
  }

  private removeWireGfx(id: WireId): void {
    const old = this.wireGfx.get(id);
    if (old) { this.layers.wires.removeChild(old); old.destroy(); }
    this.wireGfx.delete(id);
  }

  markAllDirty(): void { this.dirtyAll = true; }

  resize(): void {
    const view = this.app.view as HTMLCanvasElement;
    this.app.renderer.resize(
      view.parentElement!.clientWidth,
      view.parentElement!.clientHeight,
    );
    this.dirtyGrid = true;
  }

  destroy(): void {
    this.app.destroy(false, { children: true });
  }
}
