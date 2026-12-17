// Decides which board pin, or shift register bit, carries each signal.

import type { Board, BoardPin } from './boards.ts';
import type { BoardCircuit, Signal } from './circuit.ts';

/** How a signal into the board is wired. */
export type InputMode = 'button' | 'signal';

export interface PinOptions {
  inputMode: InputMode;
  /** Allow 74HC165 and 74HC595 shift registers for more inputs and outputs. */
  expanders: boolean;
  /** Choices made by hand, by signal id: a pin name, or "sr:3" for bit 3 of a chain. */
  manual: Record<string, string>;
}

export type Slot = { pin: BoardPin } | { bit: number };

export interface PinPlan {
  slots: Map<string, Slot>;
  inputChain: { chips: number; load: BoardPin; clock: BoardPin; data: BoardPin } | null;
  outputChain: { chips: number; data: BoardPin; clock: BoardPin; latch: BoardPin } | null;
  errors: string[];
  warnings: string[];
}

export const MAX_CHIPS = 8;

const isInput = (s: Signal) => s.role !== 'output';
const drives = (p: BoardPin) => p.output;
const many = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Why a pin can't carry this signal at all, or null if it can. */
export function refusal(pin: BoardPin, signal: Signal): string | null {
  return signal.role === 'output' && !pin.output ? `${pin.name} can only be an input, so it cannot drive ${signal.label}.` : null;
}

export function planPins(circuit: BoardCircuit, board: Board, options: PinOptions): PinPlan {
  const { inputMode, expanders, manual } = options;
  const errors: string[] = [];
  const warnings: string[] = [];
  const slots = new Map<string, Slot>();
  const taken = new Set<string>();
  const bits = { input: new Set<number>(), output: new Set<number>() };
  const pending: Signal[] = [];

  for (const signal of circuit.signals) {
    const choice = manual[signal.id];
    // The clock comes from the board's own timer unless a pin is picked for it.
    if (!choice) {
      if (signal.role !== 'clock') pending.push(signal);
      continue;
    }
    if (choice.startsWith('sr:')) {
      const bit = Number(choice.slice(3));
      const used = bits[isInput(signal) ? 'input' : 'output'];
      if (!expanders) errors.push(`${signal.label} is set to a shift register, but shift registers are turned off.`);
      else if (!Number.isInteger(bit) || bit < 0 || bit >= MAX_CHIPS * 8) errors.push(`${signal.label}: there is no shift register bit ${choice.slice(3)}.`);
      else if (used.has(bit)) errors.push(`${signal.label} shares a shift register bit with another signal.`);
      else { used.add(bit); slots.set(signal.id, { bit }); }
      continue;
    }
    const pin = board.pins.find((p) => p.name === choice);
    if (!pin) { errors.push(`${signal.label}: ${board.name} has no usable pin ${choice}.`); continue; }
    const no = refusal(pin, signal);
    if (no) { errors.push(no); continue; }
    if (taken.has(pin.name)) { errors.push(`${pin.name} is assigned twice.`); continue; }
    taken.add(pin.name);
    slots.set(signal.id, { pin });
    if (pin.caution) warnings.push(`${pin.name} ${pin.caution}.`);
    if (isInput(signal) && !pin.pullup && inputMode === 'button') {
      warnings.push(`${pin.name} has no internal pull-up: add a 10 kΩ resistor from it to ${board.volts} V for ${signal.label}.`);
    }
  }

  const free = board.pins.filter((p) => !p.caution && !taken.has(p.name));
  // A switch to ground needs the pin's own pull-up, so pins without one are left out.
  const usableIn = (p: BoardPin) => inputMode === 'signal' || p.pullup;
  const inputs = pending.filter(isInput);
  const outputs = pending.filter((s) => !isInput(s));

  const attempt = (expandIn: boolean, expandOut: boolean) => {
    // Input-only pins go first so that output-capable ones are left for outputs.
    const pool = [...free].sort((a, b) => Number(a.output) - Number(b.output));
    const takeOne = (ok: (p: BoardPin) => boolean, fromEnd = false): BoardPin | undefined => {
      let at = -1;
      for (let i = 0; i < pool.length; i++) {
        if (ok(pool[i])) { at = i; if (!fromEnd) break; }
      }
      return at < 0 ? undefined : pool.splice(at, 1)[0];
    };
    let outputChain: { data: BoardPin; clock: BoardPin; latch: BoardPin } | null = null;
    let inputChain: { load: BoardPin; clock: BoardPin; data: BoardPin } | null = null;
    if (expandOut) {
      const [data, clock, latch] = [takeOne(drives), takeOne(drives), takeOne(drives)];
      if (!data || !clock || !latch) return null;
      outputChain = { data, clock, latch };
    }
    if (expandIn) {
      const [load, clock] = [takeOne(drives), takeOne(drives)];
      // The chip drives this line, so a pin without a pull-up does fine.
      const data = takeOne((p) => !p.analogOnly && !p.output) ?? takeOne((p) => !p.analogOnly, true);
      if (!load || !clock || !data) return null;
      inputChain = { load, clock, data };
    }

    const chosen = new Map<string, Slot>();
    const used = { input: new Set(bits.input), output: new Set(bits.output) };
    const place = (list: Signal[], ok: (p: BoardPin) => boolean, expand: boolean, side: 'input' | 'output') => {
      let bit = 0;
      for (const signal of list) {
        const pin = takeOne(ok);
        if (pin) { chosen.set(signal.id, { pin }); continue; }
        if (!expand) return false;
        while (used[side].has(bit)) bit++;
        used[side].add(bit);
        chosen.set(signal.id, { bit });
      }
      return true;
    };
    const ins = () => place(inputs, usableIn, expandIn, 'input');
    const outs = () => place(outputs, drives, expandOut, 'output');
    // Whichever side cannot overflow onto a chip gets the pins first.
    const fits = expandIn && !expandOut ? outs() && ins() : ins() && outs();
    if (!fits) return null;

    const chips = (set: Set<number>) => (set.size ? Math.floor(Math.max(...set) / 8) + 1 : 0);
    return {
      chosen,
      outputChain: outputChain && chips(used.output) ? { chips: chips(used.output), ...outputChain } : null,
      inputChain: inputChain && chips(used.input) ? { chips: chips(used.input), ...inputChain } : null,
    };
  };

  const needIn = bits.input.size > 0;
  const needOut = bits.output.size > 0;
  const choices = ([[false, false], [false, true], [true, false], [true, true]] as const)
    .filter(([i, o]) => (expanders || (!i && !o)) && (i || !needIn) && (o || !needOut));
  let result: ReturnType<typeof attempt> = null;
  for (const [i, o] of choices) if ((result = attempt(i, o))) break;

  if (!result) {
    const have = `${board.name} has ${many(free.filter(drives).length, 'pin')} free for outputs and ${free.filter(usableIn).length} for inputs (the two overlap)`;
    const need = `This circuit still needs ${many(inputs.length, 'input')} and ${many(outputs.length, 'output')}`;
    errors.push(expanders
      ? `${need}, and ${have}. Shift registers need three pins for each direction: free some pins you assigned by hand.`
      : `Not enough pins. ${need}, but ${have}. Turn on shift registers, choose a board with more pins, or remove some signals.`);
  } else {
    for (const [id, slot] of result.chosen) slots.set(id, slot);
    for (const [chain, chip] of [[result.inputChain, '74HC165'], [result.outputChain, '74HC595']] as const) {
      if (chain && chain.chips > MAX_CHIPS) errors.push(`That needs ${chain.chips} ${chip} chips; ${MAX_CHIPS} is the most supported.`);
    }
    if (result.inputChain && inputMode === 'button') {
      warnings.push(`A 74HC165 has no pull-ups: give every switch on it a 10 kΩ resistor to ${board.volts} V.`);
    }
  }

  return { slots, inputChain: result?.inputChain ?? null, outputChain: result?.outputChain ?? null, errors, warnings };
}
