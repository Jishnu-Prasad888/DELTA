// Which press is in progress on the canvas, and whether it is still held.
//
// The browser sends pointerdown only for the first button pressed and pointerup
// only when the last one is released; anything in between arrives as a move. So
// the button that started a gesture has to be checked on every event.

export interface PointerState {
  pointerId: number;
  button: number;
  buttons: number;
}

export type GestureKind = 'pan' | 'tool';

/** The bit in `buttons` for a `button` number (left, middle, right). */
const BIT: Record<number, number> = { 0: 1, 1: 4, 2: 2 };

export class Gesture {
  private active: { kind: GestureKind; pointerId: number; bit: number } | null = null;

  get kind(): GestureKind | null {
    return this.active?.kind ?? null;
  }

  /** True while the gesture was started with the middle button. */
  get isMiddle(): boolean {
    return this.active?.bit === BIT[1];
  }

  /** False if another gesture already owns the pointer. */
  begin(kind: GestureKind, e: PointerState): boolean {
    if (this.active) return false;
    this.active = { kind, pointerId: e.pointerId, bit: BIT[e.button] ?? 1 };
    return true;
  }

  /** `foreign` events belong to another pointer and must be ignored. */
  status(e: PointerState): 'idle' | 'foreign' | 'held' | 'released' {
    if (!this.active) return 'idle';
    if (e.pointerId !== this.active.pointerId) return 'foreign';
    return e.buttons & this.active.bit ? 'held' : 'released';
  }

  end(): GestureKind | null {
    const kind = this.kind;
    this.active = null;
    return kind;
  }
}
