import * as PIXI from 'pixi.js';
import type {
  CircuitGraph, Component, Wire,
  ComponentId, WireId, Vec2,
} from '../model/types';
import { COMPONENT_DEFS, wireEndpoints } from '../model/types';
import { orthoWaypoints } from '../wire/routing';

export const GRID = 24;

const C = {
  grid:              0x1e2330,
  gridMajor:         0x2a3045,
  component:         0x1e2a3a,
  componentBorder:   0x3b82f6,
  componentSelected: 0xf59e0b,
  componentHover:    0x60a5fa,
  wire:              0x22c55e,
  wireSelected:      0xf59e0b,
  wireHover:         0x86efac,
  wireDrawing:       0x4ade80,
  pin:               0x64748b,
  pinConnected:      0x22c55e,
  junction:          0x22c55e,
  text:              0xe2e8f0,
  selBox:            0x3b82f6,
} as const;

interface Layers {
  grid:       PIXI.Graphics;
  wires:      PIXI.Container;
  components: PIXI.Container;
  overlay:    PIXI.Graphics;
}

export class CircuitRenderer {
  private app: PIXI.Application;
  private layers!: Layers;
  private world!: PIXI.Container;

  private compGfx = new Map<ComponentId, PIXI.Container>();
  private wireGfx = new Map<WireId, PIXI.Graphics>();

  private dirtyGrid       = true;
  private dirtyComponents = new Set<ComponentId>();
  private dirtyWires      = new Set<WireId>();
  private dirtyOverlay    = true;
  private dirtyAll        = false;

  private graph!: CircuitGraph;
  private selectedComponentIds = new Set<ComponentId>();
  private selectedWireIds      = new Set<WireId>();
  private hoveredComponentId: ComponentId | null = null;
  private hoveredWireId: WireId | null = null;
  private wireDrawCursor: Vec2 | null = null;
  private wireDrawWaypoints: Vec2[] = [];
  private wireDrawActive = false;
  private selectionBox: { start: Vec2; end: Vec2 } | null = null;
  private viewport = { x: 0, y: 0, scale: 1 };
  /** Current wire colour as a 0xRRGGBB number */
  private wireColorNum: number = 0x22c55e;
  /** Slightly brighter version of wireColorNum used for hover */
  private wireColorHover: number = 0x86efac;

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
    const overlay    = new PIXI.Graphics();
    this.world.addChild(grid);
    this.world.addChild(wires);
    this.world.addChild(components);
    this.world.addChild(overlay);
    this.layers = { grid, wires, components, overlay };
  }

  // ─── Public API ────────────────────────────────────────────────────────────
  update(graph: CircuitGraph): void {
    if (!this.graph) { this.graph = graph; this.dirtyAll = true; return; }

    const prev = this.graph;
    this.graph = graph;

    for (const id in graph.components) {
      const cid = id as ComponentId;
      if (graph.components[cid] !== prev.components[cid]) {
        this.dirtyComponents.add(cid);
        // Any wire whose fromPin/toPin belongs to this component also needs redraw
        for (const wid in graph.wires) {
          const w = graph.wires[wid as WireId];
          const fp = w.fromPin ? graph.pins[w.fromPin] : null;
          const tp = w.toPin   ? graph.pins[w.toPin]   : null;
          if (fp?.componentId === cid || tp?.componentId === cid) {
            this.dirtyWires.add(wid as WireId);
          }
        }
      }
    }
    for (const id in prev.components) {
      const cid = id as ComponentId;
      if (!graph.components[cid]) this.removeComponentGfx(cid);
    }

    for (const id in graph.wires) {
      const wid = id as WireId;
      if (graph.wires[wid] !== prev.wires[wid]) this.dirtyWires.add(wid);
    }
    for (const id in prev.wires) {
      const wid = id as WireId;
      if (!graph.wires[wid]) this.removeWireGfx(wid);
    }
  }

  setSelection(componentIds: Set<ComponentId>, wireIds: Set<WireId>): void {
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

  setWireDraw(active: boolean, waypoints: Vec2[], cursor: Vec2): void {
    this.wireDrawActive    = active;
    this.wireDrawWaypoints = waypoints;
    this.wireDrawCursor    = cursor;
    this.dirtyOverlay = true;
  }

  setSelectionBox(box: { start: Vec2; end: Vec2 } | null): void {
    this.selectionBox = box;
    this.dirtyOverlay = true;
  }

  setWireColor(hex: string): void {
    this.wireColorNum   = hexToNum(hex);
    this.wireColorHover = lighten(this.wireColorNum);
    // All wires need a repaint
    for (const id in this.graph?.wires ?? {}) this.dirtyWires.add(id as WireId);
    this.dirtyOverlay = true;
  }

  screenToWorld(sx: number, sy: number): Vec2 {
    return {
      x: (sx - this.viewport.x) / this.viewport.scale,
      y: (sy - this.viewport.y) / this.viewport.scale,
    };
  }

  worldToGrid(wx: number, wy: number): Vec2 {
    return { x: Math.round(wx / GRID), y: Math.round(wy / GRID) };
  }

  // ─── Frame ─────────────────────────────────────────────────────────────────
  private renderFrame(): void {
    if (!this.graph) return;

    if (this.dirtyAll) {
      this.renderGrid();
      this.renderAllComponents();
      this.renderAllWires();
      this.renderOverlay();
      this.dirtyAll = false; this.dirtyGrid = false;
      this.dirtyComponents.clear(); this.dirtyWires.clear(); this.dirtyOverlay = false;
      return;
    }

    if (this.dirtyGrid) { this.renderGrid(); this.dirtyGrid = false; }
    for (const id of this.dirtyComponents) this.renderComponent(id);
    this.dirtyComponents.clear();
    for (const id of this.dirtyWires) this.renderWire(id);
    this.dirtyWires.clear();
    if (this.dirtyOverlay) { this.renderOverlay(); this.dirtyOverlay = false; }
  }

  // ─── Grid ──────────────────────────────────────────────────────────────────
  private renderGrid(): void {
    const g = this.layers.grid;
    g.clear();
    const screen = this.app.screen;
    const inv = 1 / this.viewport.scale;
    const left   = -this.viewport.x * inv;
    const top    = -this.viewport.y * inv;
    const right  = left + screen.width  * inv;
    const bottom = top  + screen.height * inv;
    const sx = Math.floor(left / GRID) * GRID;
    const sy = Math.floor(top  / GRID) * GRID;

    for (let x = sx; x <= right; x += GRID) {
      const major = (x / GRID) % 5 === 0;
      g.lineStyle(major ? 0.5 : 0.3, major ? C.gridMajor : C.grid, 1);
      g.moveTo(x, top); g.lineTo(x, bottom);
    }
    for (let y = sy; y <= bottom; y += GRID) {
      const major = (y / GRID) % 5 === 0;
      g.lineStyle(major ? 0.5 : 0.3, major ? C.gridMajor : C.grid, 1);
      g.moveTo(left, y); g.lineTo(right, y);
    }
  }

  // ─── Components ────────────────────────────────────────────────────────────
  private renderAllComponents(): void {
    this.layers.components.removeChildren();
    this.compGfx.clear();
    if (!this.graph) return;
    for (const id in this.graph.components) this.renderComponent(id as ComponentId);
  }

  private renderComponent(id: ComponentId): void {
    if (!this.graph) return;
    const comp = this.graph.components[id];
    const old  = this.compGfx.get(id);
    if (old) { this.layers.components.removeChild(old); old.destroy({ children: true }); }
    if (!comp) return;

    const isSelected = this.selectedComponentIds.has(id);
    const isHovered  = this.hoveredComponentId === id;
    const container  = this.buildComponentGfx(comp, isSelected, isHovered);
    this.layers.components.addChild(container);
    this.compGfx.set(id, container);
  }

  private buildComponentGfx(comp: Component, selected: boolean, hovered: boolean): PIXI.Container {
    const container = new PIXI.Container();
    const def = COMPONENT_DEFS[comp.kind];
    const pw = def.width  * GRID;
    const ph = def.height * GRID;
    container.x = comp.position.x * GRID;
    container.y = comp.position.y * GRID;
    container.eventMode = 'static';

    const g = new PIXI.Graphics();
    const border = selected ? C.componentSelected : hovered ? C.componentHover : C.componentBorder;
    g.lineStyle(selected ? 2.5 : 1.5, border, 1);
    g.beginFill(C.component, 0.95);

    switch (comp.kind) {
      case 'AND':    this.drawAndGate(g, pw, ph);    break;
      case 'OR':     this.drawOrGate(g, pw, ph);     break;
      case 'NOT':    this.drawNotGate(g, pw, ph);    break;
      case 'INPUT':  this.drawInputGate(g, pw, ph);  break;
      case 'OUTPUT': this.drawOutputGate(g, pw, ph); break;
      case 'CLOCK':  this.drawClockGate(g, pw, ph);  break;
      default:       g.drawRoundedRect(0, 0, pw, ph, 4);
    }
    g.endFill();
    container.addChild(g);

    // Label
    const label = new PIXI.Text(comp.label ?? comp.kind, {
      fontFamily: 'JetBrains Mono', fontSize: 9, fill: C.text, align: 'center',
    });
    label.x = pw / 2 - label.width / 2;
    label.y = ph / 2 - label.height / 2;
    container.addChild(label);

    // Pin dots
    const allPins = [...def.inputs, ...def.outputs];
    for (let i = 0; i < allPins.length; i++) {
      const pd  = allPins[i];
      const pid = comp.pinIds[i];
      const connected = pid ? !!this.graph.pins[pid]?.netId : false;
      const pg = new PIXI.Graphics();
      pg.beginFill(connected ? C.pinConnected : C.pin, 1);
      pg.drawCircle(pd.offsetX * GRID, pd.offsetY * GRID, 3.5);
      pg.endFill();
      container.addChild(pg);
    }

    return container;
  }

  // ─── Gate shapes ──────────────────────────────────────────────────────────
  private drawAndGate(g: PIXI.Graphics, w: number, h: number) {
    const r = h / 2;
    g.moveTo(0, 0); g.lineTo(w - r, 0);
    g.arc(w - r, h / 2, r, -Math.PI / 2, Math.PI / 2);
    g.lineTo(0, h); g.closePath();
  }
  private drawOrGate(g: PIXI.Graphics, w: number, h: number) {
    const cp = w * 0.3;
    g.moveTo(0, 0);
    g.bezierCurveTo(cp, 0, w, h * 0.1, w, h / 2);
    g.bezierCurveTo(w, h * 0.9, cp, h, 0, h);
    g.bezierCurveTo(w * 0.15, h * 0.75, w * 0.15, h * 0.25, 0, 0);
  }
  private drawNotGate(g: PIXI.Graphics, w: number, h: number) {
    const br = 3; const bw = w - br * 2;
    g.moveTo(0, 0); g.lineTo(bw, h / 2); g.lineTo(0, h); g.closePath(); g.endFill();
    g.lineStyle(1.5, C.componentBorder); g.beginFill(C.component);
    g.drawCircle(bw + br, h / 2, br);
  }
  private drawInputGate(g: PIXI.Graphics, w: number, h: number) {
    g.drawRoundedRect(0, 0, w, h, 4);
  }
  private drawOutputGate(g: PIXI.Graphics, w: number, h: number) {
    g.drawCircle(w / 2, h / 2, Math.min(w, h) / 2 - 2);
  }
  private drawClockGate(g: PIXI.Graphics, w: number, h: number) {
    g.drawRoundedRect(0, 0, w, h, 4);
    g.lineStyle(1, 0x4ade80, 0.8);
    const cy = h / 2; const s = w / 5;
    g.moveTo(s, cy + 4); g.lineTo(s, cy - 4);
    g.lineTo(s * 2, cy - 4); g.lineTo(s * 2, cy + 4);
    g.lineTo(s * 3, cy + 4); g.lineTo(s * 3, cy - 4);
    g.lineTo(s * 4, cy - 4);
  }

  // ─── Wires ─────────────────────────────────────────────────────────────────
  private renderAllWires(): void {
    this.layers.wires.removeChildren();
    this.wireGfx.clear();
    if (!this.graph) return;
    for (const id in this.graph.wires) this.renderWire(id as WireId);
  }

  private renderWire(id: WireId): void {
    if (!this.graph) return;
    const old = this.wireGfx.get(id);
    if (old) { this.layers.wires.removeChild(old); old.destroy(); }

    const wire = this.graph.wires[id];
    if (!wire) return;

    // Resolve actual endpoints (sticky pins live here)
    const { from, to } = wireEndpoints(this.graph, wire);

    const isSelected = this.selectedWireIds.has(id);
    const isHovered  = this.hoveredWireId === id;
    const net        = this.graph.nets[wire.netId];
    
    const wireBaseColorNum = wire.color ? hexToNum(wire.color) : C.wire;
    const wireHoverColorNum = wire.color ? lighten(wireBaseColorNum) : C.wireHover;
    const color      = isSelected ? C.wireSelected : isHovered ? wireHoverColorNum : wireBaseColorNum;
    const lw         = isSelected || isHovered ? 3 : 2;

    const g = new PIXI.Graphics();
    g.lineStyle(lw, color, 1);

    // Build orthogonal waypoints and draw each segment
    const pts = orthoWaypoints(from, to);
    g.moveTo(pts[0].x * GRID, pts[0].y * GRID);
    for (let i = 1; i < pts.length; i++) {
      g.lineTo(pts[i].x * GRID, pts[i].y * GRID);
    }

    this.layers.wires.addChild(g);
    this.wireGfx.set(id, g);

    // Junctions on this net
    if (net) {
      for (const jid of net.junctionIds) {
        const junc = this.graph.junctions[jid];
        if (!junc) continue;
        const jg = new PIXI.Graphics();
        jg.beginFill(C.junction, 1);
        jg.drawCircle(junc.position.x * GRID, junc.position.y * GRID, 4.5);
        jg.endFill();
        this.layers.wires.addChild(jg);
      }
    }
  }

  // ─── Overlay ───────────────────────────────────────────────────────────────
  private renderOverlay(): void {
    const g = this.layers.overlay;
    g.clear();

    // Live wire preview
    if (this.wireDrawActive && this.wireDrawWaypoints.length > 0 && this.wireDrawCursor) {
      const pts    = this.wireDrawWaypoints;
      const cursor = this.wireDrawCursor;

      g.lineStyle(2, this.wireColorNum, 0.85);

      // ── Draw each committed segment (waypoint[i] → waypoint[i+1]) ────────
      for (let i = 0; i + 1 < pts.length; i++) {
        const segs = orthoWaypoints(pts[i], pts[i + 1]);
        g.moveTo(segs[0].x * GRID, segs[0].y * GRID);
        for (let k = 1; k < segs.length; k++) {
          g.lineTo(segs[k].x * GRID, segs[k].y * GRID);
        }
      }

      // ── Live segment from last waypoint to cursor ─────────────────────────
      const lastPt = pts[pts.length - 1];
      const livePts = orthoWaypoints(lastPt, cursor);
      g.moveTo(livePts[0].x * GRID, livePts[0].y * GRID);
      for (let i = 1; i < livePts.length; i++) {
        g.lineTo(livePts[i].x * GRID, livePts[i].y * GRID);
      }

      // Corner dot at live knee
      if (livePts.length === 3) {
        g.lineStyle(0);
        g.beginFill(this.wireColorNum, 0.6);
        g.drawCircle(livePts[1].x * GRID, livePts[1].y * GRID, 3);
        g.endFill();
        g.lineStyle(2, this.wireColorNum, 0.85);
      }

      // ── Anchor dots at each committed waypoint ────────────────────────────
      g.lineStyle(0);
      for (let i = 0; i < pts.length; i++) {
        const r = i === 0 ? 4.5 : 4;  // slightly larger dot at origin
        g.beginFill(this.wireColorNum, 1);
        g.drawCircle(pts[i].x * GRID, pts[i].y * GRID, r);
        g.endFill();
      }

      // Cursor dot
      g.beginFill(this.wireColorNum, 0.9);
      g.drawCircle(cursor.x * GRID, cursor.y * GRID, 4);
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
    this.app.renderer.resize(view.parentElement!.clientWidth, view.parentElement!.clientHeight);
    this.dirtyGrid = true;
  }

  destroy(): void { this.app.destroy(false, { children: true }); }
}

// ─── Colour helpers ─────────────────────────────────────────────────────────
function hexToNum(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

/** Make a colour about 40% lighter/brighter (used for hover state) */
function lighten(num: number): number {
  const r = Math.min(255, ((num >> 16) & 0xff) + 100);
  const g = Math.min(255, ((num >>  8) & 0xff) + 100);
  const b = Math.min(255,  (num        & 0xff)  + 100);
  return (r << 16) | (g << 8) | b;
}
