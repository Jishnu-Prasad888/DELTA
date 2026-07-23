import {
  type ComponentDef,
  type LogicBit,
  type LogicBitX,
  type TruthTableRow,
  buildCustomComponentDef,
  registerCustomComponent,
} from './types';

type RowFn = (inputs: LogicBit[]) => LogicBitX[];

function enumerateTruthTable(nInputs: number, rowFn: RowFn): TruthTableRow[] {
  const rows: TruthTableRow[] = [];
  const combos = 1 << nInputs;
  for (let combo = 0; combo < combos; combo++) {
    const bits: LogicBit[] = Array.from({ length: nInputs }, (_ , i) => (((combo >> (nInputs - i - 1)) & 1) as LogicBit));
    rows.push({ inputs: bits, outputs: rowFn(bits) });
  }
  return rows;
}

function muxDef(size: number): ComponentDef {
  const selectBits = Math.log2(size);
  const selectNames = Array.from({ length: selectBits }, (_ , i) => `S${selectBits - i - 1}`);
  const dataNames   = Array.from({ length: size }, (_ , i) => `I${i}`);
  const inputs = [...selectNames, ...dataNames];
  const truthTable = enumerateTruthTable(inputs.length, (bits) => {
    const selBits = bits.slice(0, selectBits);
    let idx = 0;
    selBits.forEach(b => { idx = (idx << 1) | b; });
    const data = bits[selectBits + idx];
    return [data];
  });
  return buildCustomComponentDef(`MUX${size}`, inputs, ['Y'], truthTable, `${size}:1 Multiplexer`, 'Mux/Demux');
}

function demuxDef(size: number, withEnable: boolean): ComponentDef {
  const selectBits = Math.log2(size);
  const selectNames = Array.from({ length: selectBits }, (_ , i) => `S${selectBits - i - 1}`);
  const inputs = withEnable ? ['EN', 'IN', ...selectNames] : ['IN', ...selectNames];
  const outputs = Array.from({ length: size }, (_ , i) => `Y${i}`);
  const truthTable = enumerateTruthTable(inputs.length, (bits) => {
    const enBit = withEnable ? bits[0] : 1;
    const dataBit = withEnable ? bits[1] : bits[0];
    const selStart = withEnable ? 2 : 1;
    let idx = 0;
    for (let i = selStart; i < selStart + selectBits; i++) idx = (idx << 1) | bits[i];
    const outs: LogicBitX[] = Array(size).fill(0);
    if (enBit === 1) outs[idx] = dataBit;
    else outs.fill(0);
    return outs;
  });
  return buildCustomComponentDef(
    `DEMUX${size}`,
    inputs,
    outputs,
    truthTable,
    `1:${size} Demultiplexer${withEnable ? ' (EN)' : ''}`,
    'Mux/Demux',
  );
}

function decoderDef(bits: number): ComponentDef {
  const inputs = Array.from({ length: bits }, (_ , i) => `A${bits - i - 1}`);
  const outputs = Array.from({ length: 1 << bits }, (_ , i) => `Y${i}`);
  const truthTable = enumerateTruthTable(bits, (row) => {
    let idx = 0;
    row.forEach(b => { idx = (idx << 1) | b; });
    const outs: LogicBit[] = Array(outputs.length).fill(0);
    outs[idx] = 1;
    return outs;
  });
  return buildCustomComponentDef(`DEC${1 << bits}`, inputs, outputs, truthTable, `${bits}:${1 << bits} Decoder`, 'Decoders');
}

function encoderDef(bits: number): ComponentDef {
  const outputs = Array.from({ length: Math.log2(bits) }, (_ , i) => `A${Math.log2(bits) - i - 1}`);
  const inputs = Array.from({ length: bits }, (_ , i) => `I${bits - i - 1}`);
  const truthTable = enumerateTruthTable(bits, (row) => {
    const idx = row.findIndex(b => b === 1);
    if (idx === -1) return Array(outputs.length).fill(0) as LogicBit[];
    const val = bits - idx - 1;
    const out: LogicBit[] = Array(outputs.length).fill(0);
    outputs.forEach((_n, i) => {
      const bitIdx = outputs.length - i - 1;
      out[i] = ((val >> bitIdx) & 1) as LogicBit;
    });
    return out;
  });
  return buildCustomComponentDef(`ENC${bits}`, inputs, outputs, truthTable, `${bits}:${outputs.length} Encoder`, 'Decoders');
}

function priorityEncoder8(): ComponentDef {
  const inputs = Array.from({ length: 8 }, (_ , i) => `I${7 - i}`);
  const outputs = ['A', 'B', 'C', 'V'];
  const truthTable = enumerateTruthTable(8, (row) => {
    let highest = -1;
    for (let i = 0; i < row.length; i++) {
      if (row[i] === 1) { highest = i; break; }
    }
    if (highest === -1) return [0, 0, 0, 0];
    const code = 7 - highest;
    return [((code >> 2) & 1) as LogicBit, ((code >> 1) & 1) as LogicBit, (code & 1) as LogicBit, 1];
  });
  return buildCustomComponentDef('PRIORITY8', inputs, outputs, truthTable, '8:3 Priority Encoder', 'Decoders');
}

function halfAdder(): ComponentDef {
  const truthTable = enumerateTruthTable(2, ([A, B]) => {
    const sum = (A ^ B) as LogicBit;
    const carry = (A & B) as LogicBit;
    return [sum, carry];
  });
  return buildCustomComponentDef('HALF_ADDER', ['A', 'B'], ['S', 'C'], truthTable, 'Half Adder', 'Arithmetic');
}

function fullAdder(): ComponentDef {
  const truthTable = enumerateTruthTable(3, ([A, B, Cin]) => {
    const sum = ((A ^ B) ^ Cin) as LogicBit;
    const carry = ((A & B) | (B & Cin) | (A & Cin)) as LogicBit;
    return [sum, carry];
  });
  return buildCustomComponentDef('FULL_ADDER', ['A', 'B', 'Cin'], ['S', 'Cout'], truthTable, 'Full Adder', 'Arithmetic');
}

function halfSubtractor(): ComponentDef {
  const truthTable = enumerateTruthTable(2, ([A, B]) => {
    const diff = (A ^ B) as LogicBit;
    const bout = (A === 0 && B === 1) ? 1 : 0;
    return [diff, bout as LogicBit];
  });
  return buildCustomComponentDef('HALF_SUB', ['A', 'B'], ['D', 'Bout'], truthTable, 'Half Subtractor', 'Arithmetic');
}

function fullSubtractor(): ComponentDef {
  const truthTable = enumerateTruthTable(3, ([A, B, Bin]) => {
    const diff = (A ^ B) ^ Bin as LogicBit;
    const bout = ((~A & (B | Bin)) | (B & Bin)) & 1;
    return [diff as LogicBit, bout as LogicBit];
  });
  return buildCustomComponentDef('FULL_SUB', ['A', 'B', 'Bin'], ['D', 'Bout'], truthTable, 'Full Subtractor', 'Arithmetic');
}

function comparator1(): ComponentDef {
  const truthTable = enumerateTruthTable(2, ([A, B]) => {
    return [A > B ? 1 : 0, A === B ? 1 : 0, A < B ? 1 : 0];
  });
  return buildCustomComponentDef('CMP1', ['A', 'B'], ['A>B', 'A=B', 'A<B'], truthTable, '1-bit Comparator', 'Comparators');
}

function comparator4(): ComponentDef {
  const inputs = ['A3', 'A2', 'A1', 'A0', 'B3', 'B2', 'B1', 'B0'];
  const truthTable = enumerateTruthTable(8, (row) => {
    const aVal = (row[0] << 3) | (row[1] << 2) | (row[2] << 1) | row[3];
    const bVal = (row[4] << 3) | (row[5] << 2) | (row[6] << 1) | row[7];
    return [aVal > bVal ? 1 : 0, aVal === bVal ? 1 : 0, aVal < bVal ? 1 : 0];
  });
  return buildCustomComponentDef('CMP4', inputs, ['A>B', 'A=B', 'A<B'], truthTable, '4-bit Comparator', 'Comparators');
}

function parityGenEven4(): ComponentDef {
  const truthTable = enumerateTruthTable(4, (row) => {
    const ones = row.reduce<number>((a, b) => a + b, 0);
    return [(ones % 2 === 0 ? 0 : 1) as LogicBit];
  });
  return buildCustomComponentDef('PARITY_EVEN4', ['D3', 'D2', 'D1', 'D0'], ['P'], truthTable, 'Even Parity Generator', 'Parity');
}

function parityGenOdd4(): ComponentDef {
  const truthTable = enumerateTruthTable(4, (row) => {
    const ones = row.reduce<number>((a, b) => a + b, 0);
    return [(ones % 2 === 0 ? 1 : 0) as LogicBit];
  });
  return buildCustomComponentDef('PARITY_ODD4', ['D3', 'D2', 'D1', 'D0'], ['P'], truthTable, 'Odd Parity Generator', 'Parity');
}

function parityCheckerEven4(): ComponentDef {
  const truthTable = enumerateTruthTable(5, (row) => {
    const data = row.slice(0, 4);
    const p = row[4];
    const ones = data.reduce<number>((a, b) => a + b, 0) + p;
    const error = ones % 2 === 0 ? 0 : 1;
    return [error as LogicBit];
  });
  return buildCustomComponentDef('PARITY_CHECK_EVEN4', ['D3', 'D2', 'D1', 'D0', 'P'], ['ERR'], truthTable, 'Even Parity Checker', 'Parity');
}

function twoBitMultiplier(): ComponentDef {
  const inputs = ['A1', 'A0', 'B1', 'B0'];
  const outputs = ['P3', 'P2', 'P1', 'P0'];
  const truthTable = enumerateTruthTable(4, (row) => {
    const a = (row[0] << 1) | row[1];
    const b = (row[2] << 1) | row[3];
    const prod = a * b;
    return [((prod >> 3) & 1) as LogicBit, ((prod >> 2) & 1) as LogicBit, ((prod >> 1) & 1) as LogicBit, (prod & 1) as LogicBit];
  });
  return buildCustomComponentDef('MUL2', inputs, outputs, truthTable, '2-bit Multiplier', 'Arithmetic');
}

const PREDEFINED_COMPONENTS: ComponentDef[] = [
  muxDef(2), muxDef(4), muxDef(8),
  demuxDef(2, true), demuxDef(4, false), demuxDef(8, false), demuxDef(16, false),
  decoderDef(2), decoderDef(3),
  encoderDef(4), encoderDef(8), priorityEncoder8(),
  halfAdder(), fullAdder(), halfSubtractor(), fullSubtractor(),
  comparator1(), comparator4(),
  parityGenEven4(), parityGenOdd4(), parityCheckerEven4(),
  twoBitMultiplier(),
  ...sequentialComponents(),
];

let registered = false;

export function preloadCompositeComponents(): void {
  if (registered) return;
  PREDEFINED_COMPONENTS.forEach(def => registerCustomComponent(def));
  registered = true;
}

// ─── Sequential components ────────────────────────────────────────────────────

function sequentialComponents(): ComponentDef[] {
  const mk = (
    kind: string,
    inputs: string[],
    outputs: string[],
    truth: TruthTableRow[] | undefined,
    description: string,
    opts?: { edge?: ComponentDef['edge']; clockIndex?: number },
  ): ComponentDef => ({
    ...buildCustomComponentDef(kind, inputs, outputs, truth ?? []),
    sequential: true,
    edge: opts?.edge ?? 'rising',
    clockIndex: opts?.clockIndex ?? 0,
    description,
    group: 'Sequential',
  });

  const dff = mk('DFF', ['CLK', 'D'], ['Q'], [{ inputs: [0], outputs: [0] }, { inputs: [1], outputs: [1] }], 'D Flip-Flop');
  const tff = mk('TFF', ['CLK', 'T'], ['Q'], undefined, 'T Flip-Flop');
  const jk  = mk('JKFF', ['CLK', 'J', 'K'], ['Q'], undefined, 'JK Flip-Flop');
  const sr  = mk('SRFF', ['CLK', 'S', 'R'], ['Q'], undefined, 'SR Flip-Flop');
  const reg4 = mk('REG4', ['CLK', 'D3', 'D2', 'D1', 'D0'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit Register');
  const sh4 = mk('SHIFT4', ['CLK', 'SIN'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit Shift Register');
  const ctr4 = mk('CTR4', ['CLK'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit Counter');
  const delay1 = mk('DELAY1', ['CLK', 'D'], ['Q'], undefined, '1-cycle Delay');

  return [dff, tff, jk, sr, reg4, sh4, ctr4, delay1];
}
