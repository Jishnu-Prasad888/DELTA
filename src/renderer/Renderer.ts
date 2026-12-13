import * as PIXI from 'pixi.js';
import type {
  CircuitGraph, Component, Wire,
  ComponentId, WireId, PinId, NetId, Vec2,
} from '../model/types';
import { getComponentDef, wireEndpoints } from '../model/types';
import { orthoWaypoints } from '../wire/routing';
import { branchPoints, netStrokes, HOP, type Stroke } from '../wire/layout';

import { boundsOf } from '../model/group';
export const GRID = 24;

const CANVAS_THEMES = {
  dark: {
    grid:              0x1e2330,
    gridMajor:         0x2a3045,
    component:         0x1a2235,
    componentBorder:   0x3b82f6,
    componentSelected: 0xf59e0b,
    componentHover:    0x60a5fa,
    wire:              0x22c55e,
    wireSelected:      0xf59e0b,
    wireHover:         0x86efac,
    wireDrawing:       0x4ade80,
    pin:               0x475569,
    pinConnected:      0x22c55e,
    pinHover:          0xfbbf24,   // gold – shown when wire tool near a pin
    pinSnap:           0xfde68a,   // bright snap ring
    junction:          0x22c55e,
    text:              0xe2e8f0,
    selBox:            0x3b82f6,
    bg:                0x0d0f14,
  },
  light: {
    grid:              0xe2e8f0,
    gridMajor:         0xcbd5e1,
    component:         0xffffff,
    componentBorder:   0x6366f1,
    componentSelected: 0xf59e0b,
    componentHover:    0x4f46e5,
    wire:              0x22c55e,
    wireSelected:      0xf59e0b,
    wireHover:         0x34d399,
    wireDrawing:       0x4ade80,
    pin:               0x94a3b8,
    pinConnected:      0x22c55e,
    pinHover:          0xf59e0b,
    pinSnap:           0xf59e0b,
    junction:          0x22c55e,
    text:              0x1f2937,
    selBox:            0x3b82f6,
    bg:                0xf8fafc,
  },
} as const;

type CanvasTheme = (typeof CANVAS_THEMES)[keyof typeof CANVAS_THEMES];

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
  private colors: CanvasTheme;

  private compGfx = new Map<ComponentId, PIXI.Container>();

  private dirtyGrid       = true;
  private dirtyComponents = new Set<ComponentId>();
  /** Routes depend on each other, so wires are always redrawn together. */
  private dirtyWires      = false;
  private dirtyOverlay    = true;
  private dirtyAll        = false;

  private graph!: CircuitGraph;
  private selectedComponentIds = new Set<ComponentId>();
  private selectedWireIds      = new Set<WireId>();
  private hoveredComponentId: ComponentId | null = null;
  private hoveredWireId:      WireId | null = null;
  private hoveredPinId:       PinId | null = null;
  private wireDrawCursor:     Vec2 | null = null;
  private wireDrawWaypoints:  Vec2[] = [];
  private wireDrawActive = false;
  private selectionBox: { start: Vec2; end: Vec2 } | null = null;
  private viewport = { x: 0, y: 0, scale: 1 };
  private wireColorNum:  number = 0x22c55e;
  private wireColorHover: number = 0x86efac;
  private netValues: Record<string, import('../bridge/wasm').SigVal> = {};
  private inputOverrides: Record<string, 0 | 1> = {};

  constructor(canvas: HTMLCanvasElement, theme: 'dark' | 'light') {
    this.colors = CANVAS_THEMES[theme];

    const parent = canvas.parentElement!;
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));

    this.app = new PIXI.Application({
      view: canvas,
      width: parent.clientWidth,
      height: parent.clientHeight,
      backgroundColor: this.colors.bg,
      antialias: true,
      autoDensity: true,
      resolution: dpr,
    });
    // Ensure the canvas fills the parent via CSS (not PIXI's resizeTo)
    canvas.style.width  = '100%';
    canvas.style.height = '100%';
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

    this.world.sortableChildren = true;
    grid.zIndex = 0;
    wires.zIndex = 1;
    components.zIndex = 2;
    overlay.zIndex = 3;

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
      }
    }
    for (const id in prev.components) {
      const cid = id as ComponentId;
      if (!graph.components[cid]) this.removeComponentGfx(cid);
    }

    if (graph !== prev) {
      this.dirtyWires = true;
      this.dirtyOverlay = true;
    }
  }

  setSelection(componentIds: Set<ComponentId>, wireIds: Set<WireId>): void {
    for (const id of this.selectedComponentIds) this.dirtyComponents.add(id);
    for (const id of componentIds) this.dirtyComponents.add(id);
    this.dirtyWires = true;
    this.selectedComponentIds = componentIds;
    this.selectedWireIds = wireIds;
    this.dirtyOverlay = true; // the group frame
  }

  setHover(componentId: ComponentId | null, wireId: WireId | null): void {
    if (this.hoveredComponentId) this.dirtyComponents.add(this.hoveredComponentId);
    if (this.hoveredWireId !== wireId) this.dirtyWires = true;
    if (componentId) this.dirtyComponents.add(componentId);
    this.hoveredComponentId = componentId;
    this.hoveredWireId = wireId;
  }

  setHoveredPin(pinId: PinId | null): void {
    if (this.hoveredPinId !== pinId) {
      this.hoveredPinId = pinId;
      this.dirtyOverlay = true;
      this.dirtyWires = true;
    }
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
    this.dirtyWires = true;
    // Also re-render selected components to reflect new color immediately
    for (const id of this.selectedComponentIds) this.dirtyComponents.add(id);
    this.dirtyOverlay = true;
  }

  setNetValues(vals: Record<string, import('../bridge/wasm').SigVal>): void {
    this.netValues = vals;
    for (const id in this.graph?.components ?? {}) {
      const c = this.graph.components[id as ComponentId];
      if (c.kind === 'OUTPUT' || c.kind === 'INPUT') this.dirtyComponents.add(id as ComponentId);
    }
  }

  setInputOverrides(overrides: Record<string, 0 | 1>): void {
    this.inputOverrides = overrides;
    for (const id in this.graph?.components ?? {}) {
      const c = this.graph.components[id as ComponentId];
      if (c.kind === 'INPUT') this.dirtyComponents.add(id as ComponentId);
    }
  }

  setTheme(theme: 'dark' | 'light'): void {
    const next = CANVAS_THEMES[theme];
    if (this.colors === next) return;
    this.colors = next;
    this.app.renderer.background.color = next.bg;
    this.dirtyAll = true;
    this.dirtyGrid = true;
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
      this.dirtyComponents.clear(); this.dirtyWires = false; this.dirtyOverlay = false;
      return;
    }

    if (this.dirtyGrid) { this.renderGrid(); this.dirtyGrid = false; }
    for (const id of this.dirtyComponents) this.renderComponent(id);
    this.dirtyComponents.clear();
    if (this.dirtyWires) { this.renderAllWires(); this.dirtyWires = false; }
    if (this.dirtyOverlay) { this.renderOverlay(); this.dirtyOverlay = false; }
  }

  // ─── Grid ──────────────────────────────────────────────────────────────────
  private renderGrid(): void {
    const g = this.layers.grid;
    g.clear();
    const screen = this.app.screen;
    const inv    = 1 / this.viewport.scale;
    const left   = -this.viewport.x * inv;
    const top    = -this.viewport.y * inv;
    const right  = left + screen.width  * inv;
    const bottom = top  + screen.height * inv;
    const sx = Math.floor(left / GRID) * GRID;
    const sy = Math.floor(top  / GRID) * GRID;

    for (let x = sx; x <= right; x += GRID) {
      const major = (x / GRID) % 5 === 0;
      g.lineStyle(major ? 0.5 : 0.25, major ? this.colors.gridMajor : this.colors.grid, 1);
      g.moveTo(x, top); g.lineTo(x, bottom);
    }
    for (let y = sy; y <= bottom; y += GRID) {
      const major = (y / GRID) % 5 === 0;
      g.lineStyle(major ? 0.5 : 0.25, major ? this.colors.gridMajor : this.colors.grid, 1);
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
    const def = getComponentDef(comp.kind);
    if (!def) return container;

    const pw = def.width  * GRID;
    const ph = def.height * GRID;
    container.x = comp.position.x * GRID;
    container.y = comp.position.y * GRID;
    container.eventMode = 'static';

    const g = new PIXI.Graphics();
    const border = selected ? this.colors.componentSelected : hovered ? this.colors.componentHover : this.colors.componentBorder;
    g.lineStyle(selected ? 2.5 : 1.5, border, 1);
    
    let fillColor: number = this.colors.component;
    let fillAlpha = 0.97;
    /** A switch or lamp that is on: the label sits on its solid colour. */
    let filled = false;

    if (comp.kind === 'OUTPUT' || comp.kind === 'INPUT') {
      const pinId = comp.pinIds[0];
      const pin = this.graph.pins[pinId];
      let val: number | 'X' = 'X';
      if (comp.kind === 'INPUT') {
        val = pin?.netId ? (this.inputOverrides[pin.netId] ?? 0) : 0;
      } else {
        val = pin?.netId ? (this.netValues[pin.netId] ?? 'X') : 'X';
      }
      
      const compColor = comp.color ? hexToNum(comp.color) : (comp.kind === 'OUTPUT' ? 0x22c55e : 0x3b82f6);
      
      // High is solid; low (and unknown) is a pale tint, so the name stays readable.
      fillColor = compColor;
      if (val === 1) {
        fillAlpha = 1.0;
        g.lineStyle(selected ? 3 : 2, compColor, 1);
        filled = true;
      } else {
        fillAlpha = 0.16;
      }
    }

    g.beginFill(fillColor, fillAlpha);

    switch (comp.kind) {
      case 'AND':    this.drawAndGate(g, pw, ph);    break;
      case 'OR':     this.drawOrGate(g, pw, ph);     break;
      case 'NOT':    this.drawNotGate(g, pw, ph);    break;
      case 'INPUT':  this.drawInputGate(g, pw, ph);  break;
      case 'OUTPUT': this.drawOutputGate(g, pw, ph); break;
      case 'CLOCK':  this.drawClockGate(g, pw, ph);  break;
      case 'JUNCTION': this.drawJunctionGate(g, pw, ph); break;
      default:       this.drawCustomGate(g, pw, ph, def.inputs.length, def.outputs.length); break;
    }
    g.endFill();
    container.addChild(g);

    if (comp.kind !== 'JUNCTION') {
      // Label
      const labelText = comp.label ?? comp.kind;
      const fontSize  = Math.min(10, Math.max(7, pw / (labelText.length * 0.75)));
      const label = new PIXI.Text(labelText, {
        fontFamily: 'JetBrains Mono, monospace',
        fontSize,
        fill: filled ? 0xffffff : this.colors.text,
        align: 'center',
      });
      label.x = pw / 2 - label.width / 2;
      label.y = ph / 2 - label.height / 2;
      container.addChild(label);
    }

    // Pin dots + pin name labels
    const allPins = [...def.inputs, ...def.outputs];
    for (let i = 0; i < allPins.length; i++) {
      const pd  = allPins[i];
      const pid = comp.pinIds[i];
      const connected = pid ? !!this.graph.pins[pid]?.netId : false;
      const isHovPin  = pid === this.hoveredPinId;

      const pg = new PIXI.Graphics();

      if (isHovPin) {
        // Snap ring
        pg.lineStyle(2, this.colors.pinSnap, 0.9);
        pg.beginFill(this.colors.pinHover, 1);
        pg.drawCircle(pd.offsetX * GRID, pd.offsetY * GRID, 5.5);
        pg.endFill();
      } else {
        pg.beginFill(connected ? this.colors.pinConnected : this.colors.pin, 1);
        pg.drawCircle(pd.offsetX * GRID, pd.offsetY * GRID, connected ? 4 : 3.5);
        pg.endFill();
      }
      container.addChild(pg);

      // Pin name (small, near the dot)
      const pinLabel = new PIXI.Text(pd.name, {
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 7,
        fill: 0x64748b,
      });
      const isOutput = i >= def.inputs.length;
      pinLabel.x = isOutput
        ? pd.offsetX * GRID - pinLabel.width - 3
        : pd.offsetX * GRID + 5;
      pinLabel.y = pd.offsetY * GRID - pinLabel.height / 2;
      container.addChild(pinLabel);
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
    g.lineStyle(1.5, this.colors.componentBorder); g.beginFill(this.colors.component);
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
  private drawJunctionGate(g: PIXI.Graphics, w: number, h: number) {
    g.lineStyle(0);
    g.beginFill(this.colors.junction, 1);
    g.drawCircle(0, 0, 5);
  }
  private drawCustomGate(g: PIXI.Graphics, w: number, h: number, numIn: number, numOut: number) {
    g.drawRoundedRect(0, 0, w, h, 6);
    // Divider line
    g.lineStyle(0.5, 0x3b82f6, 0.3);
    g.moveTo(0, 18); g.lineTo(w, 18);
  }

  // ─── Wires ─────────────────────────────────────────────────────────────────
  /** The connections being pointed at or selected; everything else fades. */
  private activeNets(): Set<string> {
    const nets = new Set<string>();
    const wireIds = [...this.selectedWireIds, ...(this.hoveredWireId ? [this.hoveredWireId] : [])];
    for (const id of wireIds) {
      const wire = this.graph.wires[id];
      if (wire) nets.add(wire.netId);
    }
    const pinNet = this.hoveredPinId ? this.graph.pins[this.hoveredPinId]?.netId : null;
    if (pinNet) nets.add(pinNet);
    return nets;
  }

  private renderAllWires(): void {
    for (const child of this.layers.wires.removeChildren()) child.destroy();
    if (!this.graph) return;

    const strokes = netStrokes(this.graph);
    const selected = netStrokes(this.graph, this.selectedWireIds);
    const branches = branchPoints(this.graph);
    const active = this.activeNets();

    // Active connections are drawn last, on top.
    const order = [...strokes.keys()].sort((a, b) => Number(active.has(a)) - Number(active.has(b)));

    for (const net of order) {
      const lit = active.has(net);
      const line = new PIXI.Graphics();
      line.alpha = active.size > 0 && !lit ? 0.2 : 1;

      const hex = this.graph.nets[net as NetId]?.wireIds.map((id) => this.graph.wires[id]?.color).find(Boolean);
      const base = hex ? hexToNum(hex) : this.colors.wire;
      const netColor: number = lit ? (hex ? lighten(base) : this.colors.wireHover) : base;
      const width = lit ? 3.5 : 2;

      line.lineStyle({ width, color: netColor, cap: PIXI.LINE_CAP.ROUND });
      this.traceStroke(line, strokes.get(net)!);
      const chosen = selected.get(net);
      if (chosen) {
        line.lineStyle({ width, color: this.colors.wireSelected, cap: PIXI.LINE_CAP.ROUND });
        this.traceStroke(line, chosen);
      }

      line.lineStyle(0);
      line.beginFill(netColor, 1);
      for (const branch of branches) {
        if (branch.net === net) line.drawCircle(branch.point.x * GRID, branch.point.y * GRID, lit ? 5 : 4);
      }
      line.endFill();

      // Ring every pin on the highlighted connection.
      if (lit) {
        line.lineStyle(2, this.colors.pinSnap, 1);
        for (const pin of Object.values(this.graph.pins)) {
          const comp = pin.netId === net ? this.graph.components[pin.componentId] : undefined;
          if (comp) line.drawCircle((comp.position.x + pin.localOffset.x) * GRID, (comp.position.y + pin.localOffset.y) * GRID, 7);
        }
      }
      this.layers.wires.addChild(line);
    }
  }

  /** Draws a connection, arching over each unrelated wire it crosses. */
  private traceStroke(g: PIXI.Graphics, stroke: Stroke): void {
    for (const { from, to } of stroke.lines) {
      g.moveTo(from.x * GRID, from.y * GRID);
      g.lineTo(to.x * GRID, to.y * GRID);
    }
    for (const { from, to } of stroke.hops) {
      const y = from.y * GRID;
      const lift = HOP * GRID * 1.35;
      g.moveTo(from.x * GRID, y);
      g.bezierCurveTo(from.x * GRID, y - lift, to.x * GRID, y - lift, to.x * GRID, y);
    }
  }

  // ─── Overlay ───────────────────────────────────────────────────────────────
  private renderOverlay(): void {
    const g = this.layers.overlay;
    g.clear();

    // ── Live wire drawing preview ─────────────────────────────────────────
    if (this.wireDrawActive && this.wireDrawWaypoints.length > 0 && this.wireDrawCursor) {
      const pts    = this.wireDrawWaypoints;
      const cursor = this.wireDrawCursor;

      g.lineStyle(2.5, this.wireColorNum, 0.9);

      // Committed segments
      for (let i = 0; i + 1 < pts.length; i++) {
        const segs = orthoWaypoints(pts[i], pts[i + 1]);
        g.moveTo(segs[0].x * GRID, segs[0].y * GRID);
        for (let k = 1; k < segs.length; k++) g.lineTo(segs[k].x * GRID, segs[k].y * GRID);
      }

      // Live segment (last waypoint → cursor)
      const lastPt   = pts[pts.length - 1];
      const livePts  = orthoWaypoints(lastPt, cursor);
      g.lineStyle(2, this.wireColorNum, 0.7);
      g.moveTo(livePts[0].x * GRID, livePts[0].y * GRID);
      for (let i = 1; i < livePts.length; i++) g.lineTo(livePts[i].x * GRID, livePts[i].y * GRID);

      // Knee dot
      if (livePts.length === 3) {
        g.lineStyle(0);
        g.beginFill(this.wireColorNum, 0.5);
        g.drawCircle(livePts[1].x * GRID, livePts[1].y * GRID, 3);
        g.endFill();
      }

      // Origin dot (slightly larger)
      g.lineStyle(0);
      g.beginFill(this.wireColorNum, 1);
      g.drawCircle(pts[0].x * GRID, pts[0].y * GRID, 5);
      g.endFill();

      // Intermediate anchor dots
      for (let i = 1; i < pts.length; i++) {
        g.beginFill(this.wireColorNum, 0.9);
        g.drawCircle(pts[i].x * GRID, pts[i].y * GRID, 4);
        g.endFill();
      }

      // Cursor dot
      if (this.hoveredPinId) {
        // Snap ring when near a pin
        g.lineStyle(2, this.colors.pinSnap, 1);
        g.beginFill(this.wireColorNum, 0.9);
        g.drawCircle(cursor.x * GRID, cursor.y * GRID, 6);
        g.endFill();
      } else {
        g.lineStyle(0);
        g.beginFill(this.wireColorNum, 0.8);
        g.drawCircle(cursor.x * GRID, cursor.y * GRID, 4);
        g.endFill();
      }
    }

    // ── Pin snap highlight (even outside wire drawing) ───────────────────
    if (this.hoveredPinId && this.graph) {
      const pin  = this.graph.pins[this.hoveredPinId];
      const comp = pin ? this.graph.components[pin.componentId] : null;
      if (pin && comp) {
        const px = (comp.position.x + pin.localOffset.x) * GRID;
        const py = (comp.position.y + pin.localOffset.y) * GRID;
        g.lineStyle(2, this.colors.pinSnap, 0.8);
        g.beginFill(0, 0);
        g.drawCircle(px, py, GRID * 0.5);
        g.endFill();
      }
    }

    // ── Frame around a group, which can be dragged from anywhere inside ────
    if (this.selectedComponentIds.size > 1 && this.graph) {
      const b = boundsOf(this.graph, this.selectedComponentIds);
      if (b) {
        const pad = GRID / 2;
        g.lineStyle(1, this.colors.selBox, 0.6);
        g.beginFill(this.colors.selBox, 0.04);
        g.drawRoundedRect(b.left * GRID - pad, b.top * GRID - pad, (b.right - b.left) * GRID + pad * 2, (b.bottom - b.top) * GRID + pad * 2, 10);
        g.endFill();
      }
    }

    // ── Selection box ─────────────────────────────────────────────────────
    if (this.selectionBox) {
      const { start, end } = this.selectionBox;
      const x = Math.min(start.x, end.x) * GRID;
      const y = Math.min(start.y, end.y) * GRID;
      const w = Math.abs(end.x - start.x) * GRID;
      const h = Math.abs(end.y - start.y) * GRID;
      g.lineStyle(1.5, this.colors.selBox, 0.9);
      g.beginFill(this.colors.selBox, 0.08);
      g.drawRect(x, y, w, h);
      g.endFill();
    }
  }

  private removeComponentGfx(id: ComponentId): void {
    const old = this.compGfx.get(id);
    if (old) { this.layers.components.removeChild(old); old.destroy({ children: true }); }
    this.compGfx.delete(id);
  }

  markAllDirty(): void { this.dirtyAll = true; }

  resize(width?: number, height?: number): void {
    const view   = this.app.view as HTMLCanvasElement;
    const parent = view.parentElement!;
    const w = width  ?? parent.clientWidth;
    const h = height ?? parent.clientHeight;
    if (w > 0 && h > 0) {
      // Keep logical sizes while allowing PIXI to apply device-pixel scaling
      this.app.renderer.resize(w, h);
      this.dirtyAll     = true;
      this.dirtyGrid    = true;
      this.dirtyOverlay = true;
      // Force an immediate redraw to avoid a cleared frame during live resizes
      this.renderFrame();
      this.app.renderer.render(this.app.stage);
    }
  }

  destroy(): void { this.app.destroy(false, { children: true }); }
}

// ─── Colour helpers ──────────────────────────────────────────────────────────
function hexToNum(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

function lighten(num: number): number {
  const r = Math.min(255, ((num >> 16) & 0xff) + 80);
  const g = Math.min(255, ((num >>  8) & 0xff) + 80);
  const b = Math.min(255,  (num        & 0xff)  + 80);
  return (r << 16) | (g << 8) | b;
}

