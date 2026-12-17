// Writes an Arduino sketch that behaves like the simulator engine
// (wasm-code/src): the same three signal states, the same evaluation order, and
// the same clock-edge rules.

import type { Board } from './boards.ts';
import { CUSTOM, KIND, SEQUENTIAL, type BoardCircuit, type Part, type Signal } from './circuit.ts';
import type { InputMode, PinPlan, Slot } from './plan.ts';

export interface SketchOptions {
  inputMode: InputMode;
  /** Speed of the built-in clock. */
  clockHz: number;
}

export interface Sketch {
  code: string;
  errors: string[];
}

/** A label made safe to put inside a // comment. */
const comment = (text: string) => text.replace(/[^\x20-\x7e]|\\/g, '?').slice(0, 60);

/** What the simulator holds in a memory part before the first clock. */
function initialState(part: Part): { q: number[]; fifo?: number[]; counter?: boolean } {
  const pair = [KIND.DFF, KIND.TFF, KIND.JKFF, KIND.SRFF, KIND.SR_NOR, KIND.SR_NAND].includes(part.kind);
  const q: number[] = part.output.map((_, i) => (pair && part.output.length > 1 && i === 1 ? 1 : 0));
  const fifo = [KIND.SISO4, KIND.PISO4, KIND.DELAY4].includes(part.kind) ? [0, 0, 0, 0]
    : part.kind === KIND.DELAY1 ? [0] : part.kind === KIND.NOT_DELAY1 ? [1] : undefined;
  const counter = [KIND.CTR4, KIND.ASYNC_DOWN4, KIND.MOD6].includes(part.kind);
  return { q, fifo, counter };
}

export function generateSketch(circuit: BoardCircuit, plan: PinPlan, board: Board, options: SketchOptions): Sketch {
  const errors = [...circuit.errors, ...plan.errors];
  if (errors.length) return { code: '', errors };

  const { parts, signals } = circuit;
  const button = options.inputMode === 'button';
  const slot = (s: Signal) => plan.slots.get(s.id) as Slot;
  const driven = signals.filter((s) => s.role !== 'output' && plan.slots.has(s.id));
  const outputs = signals.filter((s) => s.role === 'output');
  const timerClocks = parts.filter((p) => p.kind === KIND.CLOCK && !plan.slots.has(p.id));
  const at = (net: number) => (net < 0 ? 'UNK' : `net[${net}]`);

  // ── Truth tables, shared by parts that have the same one ──────────────────
  const tables = new Map<string, { name: string; rows: number[][]; inputs: number; outputs: number }>();
  const tableFor = (part: Part) => {
    const rows = (part.truth_table ?? []).map((row) => [...row]);
    const key = JSON.stringify(rows);
    let table = tables.get(key);
    if (!table) {
      table = { name: `TABLE_${tables.size}`, rows, inputs: part.inputs.length, outputs: part.output.length };
      tables.set(key, table);
    }
    return table;
  };
  let flashBytes = 0;
  let stateBytes = circuit.netCount;

  // ── Combinational pass ────────────────────────────────────────────────────
  const settle: string[] = [];
  const state: string[] = [];
  const clocked: string[] = [];

  parts.forEach((part, i) => {
    const out = (k: number, value: string) => {
      if (part.output[k] >= 0) settle.push(`    changed |= put(${part.output[k]}, ${value});`);
    };
    const inputs = part.inputs.map(at);
    const fold = (fn: string) => inputs.reduce((a, b) => `${fn}(${a}, ${b})`);
    const title = `    // ${comment(part.name)} (${comment(part.type)})`;

    if (part.kind === KIND.INPUT || part.kind === KIND.OUTPUT) return;
    if (part.output.every((net) => net < 0)) return;
    settle.push(title);

    if (SEQUENTIAL.has(part.kind)) {
      part.output.forEach((_, k) => out(k, `q${i}[${k}]`));
      return;
    }
    switch (part.kind) {
      case KIND.CLOCK:
        return out(0, plan.slots.has(part.id) ? `extClock${i}` : 'timerClock');
      case KIND.AND: return out(0, fold('gAnd'));
      case KIND.OR: return out(0, fold('gOr'));
      case KIND.NOT: return out(0, `gNot(${inputs[0]})`);
      case KIND.BUFFER: return out(0, inputs[0]);
      case KIND.NAND: return out(0, `gNot(${fold('gAnd')})`);
      case KIND.NOR: return out(0, `gNot(${fold('gOr')})`);
      case KIND.XOR: return out(0, fold('gXor'));
      case KIND.XNOR: {
        // The engine folds two at a time, inverting after each pair.
        return out(0, inputs.reduce((a, b) => `gNot(gXor(${a}, ${b}))`));
      }
      case KIND.MUX16: {
        settle.push('    {');
        settle.push(`      const uint8_t data[16] = {${inputs.slice(4).join(', ')}};`);
        settle.push(`      const uint8_t s3 = ${inputs[0]}, s2 = ${inputs[1]}, s1 = ${inputs[2]}, s0 = ${inputs[3]};`);
        settle.push(`      uint8_t y = UNK;`);
        settle.push(`      if (s3 != UNK && s2 != UNK && s1 != UNK && s0 != UNK) y = data[(s3 << 3) | (s2 << 2) | (s1 << 1) | s0];`);
        if (part.output[0] >= 0) settle.push(`      changed |= put(${part.output[0]}, y);`);
        settle.push('    }');
        return;
      }
      case CUSTOM: {
        const table = tableFor(part);
        settle.push('    {');
        settle.push(`      const uint8_t in[] = {${inputs.join(', ')}};`);
        settle.push(`      const long row = rowOf(in, ${inputs.length});`);
        part.output.forEach((net, k) => {
          if (net >= 0) settle.push(`      changed |= put(${net}, row < 0 ? UNK : cell(${table.name}, row * ${table.outputs} + ${k}));`);
        });
        settle.push('    }');
        return;
      }
      default:
        errors.push(`${part.name}: the board code can't express a ${part.type} part yet.`);
    }
  });

  // ── Memory parts, updated from the values before this change ──────────────
  parts.forEach((part, i) => {
    if (!SEQUENTIAL.has(part.kind)) return;
    const init = initialState(part);
    const width = part.output.length;
    const q = `q${i}`;
    const v = (k: number) => at(part.inputs[k] ?? -1);
    state.push(`// ${comment(part.name)} (${comment(part.type)})`);
    state.push(`uint8_t ${q}[${width}] = {${init.q.join(', ')}};`);
    if (init.fifo) state.push(`uint8_t fifo${i}[${init.fifo.length}] = {${init.fifo.join(', ')}};`);
    if (init.counter) state.push(`uint8_t count${i} = 0;`);
    stateBytes += width + (init.fifo?.length ?? 0) + 2;

    const pair = (value: string) => (width > 1
      ? `const uint8_t n = ${value}; ${q}[0] = n; ${q}[1] = gNot(n);`
      : `${q}[0] = ${value};`);
    const shift = (values: string[]) =>
      `const uint8_t n[] = {${values.join(', ')}}; ` + values.map((_, k) => `${q}[${k}] = n[${k}];`).join(' ');
    const counted = (next: string) =>
      `count${i} = ${next}; for (uint8_t b = 0; b < ${width}; b++) ${q}[b] = (count${i} >> (${width - 1} - b)) & 1;`;

    let body: string;
    switch (part.kind) {
      case KIND.DFF: body = pair(v(1)); break;
      case KIND.TFF: body = pair(`${v(1)} == 0 ? ${q}[0] : ${v(1)} == 1 ? gNot(${q}[0]) : UNK`); break;
      case KIND.JKFF: body = pair(`jk(${v(1)}, ${v(2)}, ${q}[0])`); break;
      case KIND.SRFF: body = pair(`sr(${v(1)}, ${v(2)}, ${q}[0])`); break;
      case KIND.SR_NOR: body = pair(`sr(${v(0)}, ${v(1)}, ${q}[0])`); break;
      case KIND.SR_NAND: body = pair(`srNand(${v(0)}, ${v(1)}, ${q}[0])`); break;
      case KIND.REG4: body = shift([v(1), v(2), v(3), v(4)]); break;
      case KIND.SR_REG4: body = shift([0, 1, 2, 3].map((b) => `sr(${v(b + 1)}, ${v(b + 5)}, ${q}[${b}])`)); break;
      case KIND.SHIFT4: body = shift([v(1), `${q}[0]`, `${q}[1]`, `${q}[2]`]); break;
      case KIND.SHIFT_LEFT4: body = shift([`${q}[1]`, `${q}[2]`, `${q}[3]`, v(1)]); break;
      case KIND.SISO4:
        body = `${q}[0] = fifo${i}[3]; for (uint8_t k = 3; k > 0; k--) fifo${i}[k] = fifo${i}[k - 1]; fifo${i}[0] = ${v(1)};`;
        break;
      case KIND.PISO4:
        body = `if (${v(1)} == 0) { fifo${i}[0] = ${v(2)}; fifo${i}[1] = ${v(3)}; fifo${i}[2] = ${v(4)}; fifo${i}[3] = ${v(5)}; ${q}[0] = fifo${i}[0]; } `
          + `else { ${q}[0] = fifo${i}[0]; for (uint8_t k = 0; k < 3; k++) fifo${i}[k] = fifo${i}[k + 1]; fifo${i}[3] = 0; }`;
        break;
      case KIND.PIPO4:
        body = `if (${v(1)} == 0) { ${[0, 1, 2, 3].map((k) => `${q}[${k}] = ${v(k + 2)};`).join(' ')} }`;
        break;
      case KIND.CTR4: body = counted(`(count${i} + 1) % 16`); break;
      case KIND.ASYNC_DOWN4: body = counted(`(count${i} + 15) % 16`); break;
      case KIND.MOD6: body = counted(`(count${i} + 1) % 6`); break;
      case KIND.RING4:
        body = `if (${q}[0] != 1 && ${q}[1] != 1 && ${q}[2] != 1 && ${q}[3] != 1) { ${q}[0] = 1; ${q}[1] = 0; ${q}[2] = 0; ${q}[3] = 0; } `
          + `else { ${shift([`${q}[3]`, `${q}[0]`, `${q}[1]`, `${q}[2]`])} }`;
        break;
      case KIND.JOHNSON4: body = shift([`gNot(${q}[3])`, `${q}[0]`, `${q}[1]`, `${q}[2]`]); break;
      case KIND.DELAY1: body = `${q}[0] = fifo${i}[0]; fifo${i}[0] = ${v(1)};`; break;
      case KIND.DELAY4:
        body = `${q}[0] = fifo${i}[0]; for (uint8_t k = 0; k < 3; k++) fifo${i}[k] = fifo${i}[k + 1]; fifo${i}[3] = ${v(1)};`;
        break;
      case KIND.NOT_DELAY1: body = `${q}[0] = fifo${i}[0]; fifo${i}[0] = gNot(${v(1)});`; break;
      default:
        errors.push(`${part.name}: the board code can't express a ${part.type} part yet.`);
        return;
    }
    const latch = part.kind === KIND.SR_NOR || part.kind === KIND.SR_NAND;
    clocked.push(`  // ${comment(part.name)}`);
    if (latch) clocked.push(`  { ${body} }`);
    else {
      state.push(`uint8_t clock${i} = 0;`);
      clocked.push('  {');
      clocked.push(`    const uint8_t clk = ${v(0)};`);
      clocked.push(`    if (clock${i} == 0 && clk == 1) { ${body} }`);
      clocked.push(`    clock${i} = clk;`);
      clocked.push('  }');
    }
  });

  // ── Truth tables in flash ─────────────────────────────────────────────────
  const tableCode = [...tables.values()].map((t) => {
    const cells = t.rows.flat();
    flashBytes += cells.length;
    const lines: string[] = [];
    for (let k = 0; k < cells.length; k += 32) lines.push('  ' + cells.slice(k, k + 32).join(','));
    return `const uint8_t ${t.name}[] PROGMEM = {\n${lines.join(',\n') || '  0'}\n};`;
  });

  if (stateBytes > board.ramBudget) errors.push(`This circuit is too big for the memory of the ${board.name}.`);
  if (flashBytes + settle.length * 12 > board.flashBudget) errors.push(`This circuit's truth tables don't fit in the ${board.name}'s flash. Use smaller multiplexers or a bigger board.`);
  if (errors.length) return { code: '', errors };

  // ── Pins and wiring ───────────────────────────────────────────────────────
  const names = new Map<string, string>();
  const used = new Set<string>();
  for (const s of signals) {
    const base = `PIN_${s.role === 'output' ? 'OUT' : s.role === 'clock' ? 'CLK' : 'IN'}_${s.label.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'X'}`;
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base}_${n}`;
    used.add(name);
    names.set(s.id, name);
  }

  const where = (s: Signal) => {
    const sl = slot(s);
    if ('pin' in sl) return sl.pin.name;
    const chip = Math.floor(sl.bit / 8) + 1;
    return s.role === 'output' ? `74HC595 #${chip} Q${'ABCDEFGH'[sl.bit % 8]}` : `74HC165 #${chip} input ${'ABCDEFGH'[sl.bit % 8]}`;
  };

  const header = [
    `// Generated by DELTA for the ${board.name}.`,
    '//',
    '// Wiring',
    ...signals.filter((s) => plan.slots.has(s.id)).map((s) => `//   ${comment(s.label).padEnd(12)} ${s.role === 'output' ? '->' : '<-'} ${where(s)}`),
  ];
  if (plan.inputChain) {
    const c = plan.inputChain;
    header.push(`//   74HC165 x${c.chips}: SH/LD -> ${c.load.name}, CLK -> ${c.clock.name}, QH of #1 -> ${c.data.name}`);
  }
  if (plan.outputChain) {
    const c = plan.outputChain;
    header.push(`//   74HC595 x${c.chips}: SER of #1 -> ${c.data.name}, SRCLK -> ${c.clock.name}, RCLK -> ${c.latch.name}`);
  }

  const constants: string[] = [];
  for (const s of signals) {
    const sl = plan.slots.get(s.id);
    if (sl && 'pin' in sl) constants.push(`const uint8_t ${names.get(s.id)} = ${sl.pin.code};`);
    else if (sl) constants.push(`const uint8_t ${names.get(s.id)} = ${sl.bit};  // shift register bit`);
  }
  if (plan.inputChain) {
    const c = plan.inputChain;
    constants.push(`const uint8_t LOAD_165 = ${c.load.code}, CLOCK_165 = ${c.clock.code}, DATA_165 = ${c.data.code};`);
  }
  if (plan.outputChain) {
    const c = plan.outputChain;
    constants.push(`const uint8_t DATA_595 = ${c.data.code}, CLOCK_595 = ${c.clock.code}, LATCH_595 = ${c.latch.code};`);
  }

  // ── Reading inputs and writing outputs ────────────────────────────────────
  const pinned = (list: Signal[]) => list.filter((s) => 'pin' in slot(s));
  const read = (s: Signal) => {
    const sl = slot(s);
    const name = names.get(s.id)!;
    const low = button ? '== 0' : '!= 0';
    if ('bit' in sl) return `((chain165[${name} / 8] >> (${name} % 8)) & 1) ${low}`;
    if (sl.pin.analogOnly) return `analogRead(${name}) ${button ? '<' : '>'} 512`;
    return `digitalRead(${name}) ${button ? '== LOW' : '== HIGH'}`;
  };

  const apply = driven.map((s, k) => {
    const part = parts.findIndex((p) => p.id === s.id);
    const target = s.role === 'clock' ? `extClock${part} = v;` : `net[${s.net}] = v;`;
    return `    case ${k}: ${target} break;  // ${comment(s.label)}`;
  });

  const lines: string[] = [...header, ''];
  lines.push(...constants, '');
  lines.push(
    '// Signals are 0, 1 or unknown, as in the simulator. Unknown outputs read LOW.',
    'const uint8_t UNK = 2;',
    `uint8_t net[${Math.max(1, circuit.netCount)}];`,
  );
  if (timerClocks.length) {
    lines.push('uint8_t timerClock = 0;', `const unsigned long HALF_PERIOD_MS = ${Math.max(1, Math.round(500 / options.clockHz))};  // ${options.clockHz} Hz`, 'unsigned long lastClock = 0;');
  }
  for (const s of driven.filter((s) => s.role === 'clock')) lines.push(`uint8_t extClock${parts.findIndex((p) => p.id === s.id)} = 0;`);
  if (plan.inputChain) lines.push(`uint8_t chain165[${plan.inputChain.chips}];`);
  // Buttons and clock sources bounce; signals from another circuit don't.
  const debounce = button || driven.some((s) => s.role === 'clock');
  if (driven.length) {
    lines.push(`uint8_t level[${driven.length}];`);
    if (debounce) lines.push('const unsigned long DEBOUNCE_MS = 20;', `uint8_t seen[${driven.length}];`, `unsigned long seenAt[${driven.length}];`);
  }
  lines.push('');
  if (tableCode.length) {
    lines.push(...tableCode, '',
      '// The row of a truth table for these inputs, or -1 if any is unknown.',
      'long rowOf(const uint8_t *in, uint8_t count) {',
      '  long row = 0;',
      '  for (uint8_t i = 0; i < count; i++) {',
      '    if (in[i] == UNK) return -1;',
      '    row = (row << 1) | in[i];',
      '  }',
      '  return row;',
      '}',
      'uint8_t cell(const uint8_t *table, long index) { return pgm_read_byte(table + index); }',
      '');
  }
  lines.push(
    'uint8_t gAnd(uint8_t a, uint8_t b) { return (a == 0 || b == 0) ? 0 : (a == 1 && b == 1) ? 1 : UNK; }',
    'uint8_t gOr(uint8_t a, uint8_t b) { return (a == 1 || b == 1) ? 1 : (a == 0 && b == 0) ? 0 : UNK; }',
    'uint8_t gNot(uint8_t a) { return a == UNK ? UNK : !a; }',
    'uint8_t gXor(uint8_t a, uint8_t b) { return (a == UNK || b == UNK) ? UNK : (a != b); }',
    'uint8_t sr(uint8_t s, uint8_t r, uint8_t q) { return (s == 0 && r == 0) ? q : (s == 0 && r == 1) ? 0 : (s == 1 && r == 0) ? 1 : UNK; }',
    'uint8_t srNand(uint8_t s, uint8_t r, uint8_t q) { return (s == 1 && r == 1) ? q : (s == 0 && r == 1) ? 1 : (s == 1 && r == 0) ? 0 : UNK; }',
    'uint8_t jk(uint8_t j, uint8_t k, uint8_t q) { return (j == 0 && k == 0) ? q : (j == 0 && k == 1) ? 0 : (j == 1 && k == 0) ? 1 : (j == 1 && k == 1) ? gNot(q) : UNK; }',
    '',
    ...state,
    '',
    'bool put(int index, uint8_t value) {',
    '  if (net[index] == value) return false;',
    '  net[index] = value;',
    '  return true;',
    '}',
    '',
    '// Let the gates settle. Feedback loops get up to 64 passes.',
    'void settle() {',
    '  for (uint8_t pass = 0; pass < 64; pass++) {',
    '    bool changed = false;',
    ...settle,
    '    if (!changed) break;',
    '  }',
    '}',
    '',
    '// Flip-flops, registers and counters act on a rising clock edge.',
    'void clockedParts() {',
    ...clocked,
    '}',
    '',
    'void update() {',
    '  settle();',
    '  clockedParts();',
    '  settle();',
    '}',
    '',
  );

  // Outputs
  lines.push('void writeOutputs() {');
  for (const s of pinned(outputs)) lines.push(`  digitalWrite(${names.get(s.id)}, net[${s.net}] == 1 ? HIGH : LOW);`);
  if (plan.outputChain) {
    const chips = plan.outputChain.chips;
    lines.push(`  uint8_t chain[${chips}] = {0};`);
    for (const s of outputs.filter((s) => 'bit' in slot(s))) {
      const name = names.get(s.id)!;
      lines.push(`  if (net[${s.net}] == 1) chain[${name} / 8] |= 1 << (${name} % 8);`);
    }
    lines.push(
      '  digitalWrite(LATCH_595, LOW);',
      `  for (int i = ${chips * 8 - 1}; i >= 0; i--) {  // the last chip's QH goes first`,
      '    digitalWrite(DATA_595, (chain[i / 8] >> (i % 8)) & 1 ? HIGH : LOW);',
      '    digitalWrite(CLOCK_595, HIGH);',
      '    delayMicroseconds(1);',
      '    digitalWrite(CLOCK_595, LOW);',
      '  }',
      '  digitalWrite(LATCH_595, HIGH);',
    );
  }
  lines.push('}', '');

  if (plan.inputChain) {
    const chips = plan.inputChain.chips;
    lines.push(
      'void readChain() {',
      '  digitalWrite(LOAD_165, LOW);  // take a snapshot of the inputs',
      '  delayMicroseconds(1);',
      '  digitalWrite(LOAD_165, HIGH);',
      '  delayMicroseconds(1);',
      `  for (int i = 0; i < ${chips * 8}; i++) {  // H comes out first`,
      '    const uint8_t mask = 1 << (7 - i % 8);',
      '    if (digitalRead(DATA_165) == HIGH) chain165[i / 8] |= mask;',
      '    else chain165[i / 8] &= ~mask;',
      '    digitalWrite(CLOCK_165, HIGH);',
      '    delayMicroseconds(1);',
      '    digitalWrite(CLOCK_165, LOW);',
      '  }',
      '}',
      '',
    );
  }

  if (driven.length) {
    lines.push('uint8_t readInput(uint8_t i) {', '  switch (i) {');
    driven.forEach((s, k) => lines.push(`    case ${k}: return ${read(s)};`));
    lines.push('  }', '  return 0;', '}', '', 'void applyInput(uint8_t i, uint8_t v) {', '  switch (i) {', ...apply, '  }', '  update();', '}', '');
  }

  lines.push('void setup() {');
  for (const s of pinned(driven)) {
    const sl = slot(s) as { pin: { pullup: boolean; analogOnly?: boolean } };
    if (!sl.pin.analogOnly) lines.push(`  pinMode(${names.get(s.id)}, ${button && sl.pin.pullup ? 'INPUT_PULLUP' : 'INPUT'});`);
  }
  for (const s of pinned(outputs)) lines.push(`  pinMode(${names.get(s.id)}, OUTPUT);`);
  if (plan.inputChain) lines.push('  pinMode(LOAD_165, OUTPUT);', '  pinMode(CLOCK_165, OUTPUT);', '  pinMode(DATA_165, INPUT);', '  digitalWrite(CLOCK_165, LOW);');
  if (plan.outputChain) lines.push('  pinMode(DATA_595, OUTPUT);', '  pinMode(CLOCK_595, OUTPUT);', '  pinMode(LATCH_595, OUTPUT);', '  digitalWrite(CLOCK_595, LOW);');
  lines.push(`  for (int i = 0; i < ${Math.max(1, circuit.netCount)}; i++) net[i] = 0;`, '  settle();');
  if (driven.length) {
    lines.push('  delay(5);  // let the pull-ups charge the wires');
    if (plan.inputChain) lines.push('  readChain();');
    lines.push(
      `  for (uint8_t i = 0; i < ${driven.length}; i++) {`,
      '    level[i] = readInput(i);',
      ...(debounce ? ['    seen[i] = level[i];', '    seenAt[i] = millis();'] : []),
      '    if (level[i]) applyInput(i, 1);',
      '  }',
    );
  }
  lines.push('  writeOutputs();');
  if (timerClocks.length) lines.push('  lastClock = millis();');
  lines.push('}', '', 'void loop() {', '  bool changed = false;');
  if (driven.length) {
    if (plan.inputChain) lines.push('  readChain();');
    lines.push(
      `  for (uint8_t i = 0; i < ${driven.length}; i++) {`,
      '    const uint8_t v = readInput(i);',
      ...(debounce ? ['    if (v != seen[i]) {', '      seen[i] = v;', '      seenAt[i] = millis();', '    }'] : []),
      debounce ? '    if (v != level[i] && millis() - seenAt[i] >= DEBOUNCE_MS) {' : '    if (v != level[i]) {',
      '      level[i] = v;',
      '      applyInput(i, v);',
      '      changed = true;',
      '    }',
      '  }',
    );
  }
  if (timerClocks.length) {
    lines.push(
      '  if (millis() - lastClock >= HALF_PERIOD_MS) {',
      '    lastClock += HALF_PERIOD_MS;',
      '    timerClock = !timerClock;',
      '    update();',
      '    changed = true;',
      '  }',
    );
  }
  lines.push('  if (changed) writeOutputs();', '}', '');

  return { code: lines.join('\n'), errors };
}
