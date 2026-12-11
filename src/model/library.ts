import {
  type ComponentDef,
  type LogicBit,
  type LogicBitX,
  type TruthTableRow,
  buildCustomComponentDef,
  registerCustomComponent,
} from './types.ts';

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

function mux16Def(): ComponentDef {
  return buildCustomComponentDef(
    'MUX16',
    ['S3', 'S2', 'S1', 'S0', ...Array.from({ length: 16 }, (_, i) => `I${i}`)],
    ['Y'],
    [],
    '16:1 Multiplexer',
    'Mux/Demux',
  );
}

function primitiveGateDef(kind: 'NAND' | 'NOR' | 'XOR' | 'XNOR' | 'BUFFER'): ComponentDef {
  const inputCount = kind === 'BUFFER' ? 1 : 2;
  const inputs = inputCount === 1 ? ['A'] : ['A', 'B'];
  const truthTable = enumerateTruthTable(inputCount, (bits) => {
    const [a, b = 0] = bits;
    switch (kind) {
      case 'NAND': return [((a & b) ^ 1) as LogicBit];
      case 'NOR': return [((a | b) ^ 1) as LogicBit];
      case 'XOR': return [(a ^ b) as LogicBit];
      case 'XNOR': return [((a ^ b) ^ 1) as LogicBit];
      case 'BUFFER': return [a];
    }
  });
  return buildCustomComponentDef(kind, inputs, ['Y'], truthTable, `${kind} Gate`, 'Gates');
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
  primitiveGateDef('NAND'), primitiveGateDef('NOR'), primitiveGateDef('XOR'), primitiveGateDef('XNOR'), primitiveGateDef('BUFFER'),
  muxDef(2), muxDef(4), muxDef(8), mux16Def(),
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
  PREDEFINED_COMPONENTS.forEach(def => registerCustomComponent({ ...def, library: true }));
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

  const pair = ['Q', "Q'"];
  const dff = mk('DFF', ['CLK', 'D'], pair, undefined, 'D Flip-Flop');
  const tff = mk('TFF', ['CLK', 'T'], pair, undefined, 'T Flip-Flop');
  const jk  = mk('JKFF', ['CLK', 'J', 'K'], pair, undefined, 'JK Flip-Flop');
  const sr  = mk('SRFF', ['CLK', 'S', 'R'], pair, undefined, 'Clocked SR Flip-Flop');
  const srNor = mk('SR_NOR', ['S', 'R'], pair, undefined, 'SR Latch (NOR)');
  const srNand = mk('SR_NAND', ['S', 'R'], pair, undefined, 'SR Latch (NAND, active-low)');
  const masterSr = mk('MASTER_SR', ['CLK', 'S', 'R'], pair, undefined, 'Master-Slave SR Flip-Flop');
  const masterJk = mk('MASTER_JK', ['CLK', 'J', 'K'], pair, undefined, 'Master-Slave JK Flip-Flop');
  const reg4 = mk('REG4', ['CLK', 'D3', 'D2', 'D1', 'D0'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit Register');
  const srReg4 = mk('SR_REG4', ['CLK', 'S3', 'S2', 'S1', 'S0', 'R3', 'R2', 'R1', 'R0'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit SR Register');
  const sh4 = mk('SHIFT4', ['CLK', 'SIN'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit Right Shift Register');
  const shiftLeft = mk('SHIFT_LEFT4', ['CLK', 'SIN'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit Left Shift Register');
  const siso = mk('SISO4', ['CLK', 'SIN'], ['OUT'], undefined, '4-bit Serial-In Serial-Out Register');
  const sipo = mk('SIPO4', ['CLK', 'SIN'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit Serial-In Parallel-Out Register');
  const piso = mk('PISO4', ['CLK', 'LOAD', 'I3', 'I2', 'I1', 'I0'], ['OUT'], undefined, '4-bit Parallel-In Serial-Out Register');
  const pipo = mk('PIPO4', ['CLK', 'LOAD', 'I3', 'I2', 'I1', 'I0'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit Parallel-In Parallel-Out Register');
  const ctr4 = mk('CTR4', ['CLK'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit Counter');
  const asyncUp = mk('ASYNC_UP4', ['CLK'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit Asynchronous Up Counter');
  const asyncDown = mk('ASYNC_DOWN4', ['CLK'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit Asynchronous Down Counter');
  const syncUp = mk('SYNC_UP4', ['CLK'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit Synchronous Up Counter');
  const syncDown = mk('SYNC_DOWN4', ['CLK'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit Synchronous Down Counter');
  const ring = mk('RING4', ['CLK'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit Ring Counter');
  const johnson = mk('JOHNSON4', ['CLK'], ['Q3', 'Q2', 'Q1', 'Q0'], undefined, '4-bit Johnson Counter');
  const mod6 = mk('MOD6', ['CLK'], ['Q2', 'Q1', 'Q0'], undefined, 'Modulo-6 Counter');
  const delay1 = mk('DELAY1', ['CLK', 'D'], ['Q'], undefined, '1-cycle Delay');
  const delay4 = mk('DELAY4', ['CLK', 'D'], ['Q'], undefined, '4-cycle Delay Line');
  const notDelay = mk('NOT_DELAY1', ['CLK', 'D'], ['Q'], undefined, '1-cycle Inverting Delay');

  return [
    srNor, srNand, sr, dff, jk, tff, masterSr, masterJk,
    reg4, srReg4, sh4, shiftLeft, siso, sipo, piso, pipo,
    ctr4, asyncUp, asyncDown, syncUp, syncDown, ring, johnson, mod6,
    delay1, delay4, notDelay,
  ];
}
