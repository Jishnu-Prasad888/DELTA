// The demo tutor's questions and answers, all written in advance. Each answer
// only says things that are true of the circuit it shows or finds.

import { EXAMPLES } from '../model/examples.ts';
import type { SimpleCircuit } from '../model/netlist.ts';

const card = (circuit: SimpleCircuit, mode: 'add' | 'edit' = 'add') =>
  '```json\n' + JSON.stringify({ ...circuit, mode }, null, 2) + '\n```';

const io = (kind: string, ...labels: string[]) => labels.map((label) => ({ kind, label }));
const example = (title: string) => EXAMPLES.find((e) => e.title === title)!.circuit;

export const FULL_ADDER: SimpleCircuit = {
  version: 2,
  name: 'Full adder',
  components: [
    ...io('INPUT', 'X', 'Z', 'Cin'),
    ...io('XOR', 'XOR 2', 'XOR 3'), ...io('AND', 'AND 2', 'AND 3'), { kind: 'OR', label: 'OR 1' },
    ...io('OUTPUT', 'S', 'Cout'),
  ],
  connections: [
    ['X.Q', 'XOR 2.A'], ['Z.Q', 'XOR 2.B'], ['XOR 2.Y', 'XOR 3.A'], ['Cin.Q', 'XOR 3.B'], ['XOR 3.Y', 'S.D'],
    ['X.Q', 'AND 2.A'], ['Z.Q', 'AND 2.B'], ['XOR 2.Y', 'AND 3.A'], ['Cin.Q', 'AND 3.B'],
    ['AND 2.Y', 'OR 1.A'], ['AND 3.Y', 'OR 1.B'], ['OR 1.Y', 'Cout.D'],
  ],
};

export const COUNTER: SimpleCircuit = {
  version: 2,
  name: '4-bit counter',
  components: [{ kind: 'CLOCK', label: 'CLK' }, { kind: 'SYNC_UP4', label: 'CTR' }, ...io('OUTPUT', 'Q3', 'Q2', 'Q1', 'Q0')],
  connections: [['CLK.Q', 'CTR.CLK'], ['CTR.Q3', 'Q3.D'], ['CTR.Q2', 'Q2.D'], ['CTR.Q1', 'Q1.D'], ['CTR.Q0', 'Q0.D']],
};

export interface Script {
  question: string;
  answer(labels: Set<string>): string;
}

export const SCRIPTS: Script[] = [
  {
    question: 'How does a half adder add two bits?',
    answer(labels) {
      const onCanvas = ['XOR 1', 'AND 1', 'Sum', 'Carry'].every((l) => labels.has(l));
      const explain = 'A half adder adds two one-bit numbers. `XOR 1` gives the **Sum**: it is 1 when exactly one input is 1. '
        + '`AND 1` gives the **Carry**: it is 1 only when both are.\n\nSo 1 + 1 gives Sum 0 and Carry 1, which reads as `10`, binary for two. '
        + 'Flip the switches and watch `Sum` and `Carry`.';
      return onCanvas ? explain : `Here is one to try. Put it on the canvas, then flip its switches.\n\n${card(example('Half adder'))}\n\n${explain}`;
    },
  },
  {
    question: 'Build me a full adder',
    answer: () => 'A full adder also takes a carry from the column before, so you can chain them into wider adders. '
      + '`XOR 2` and `XOR 3` make the sum. `AND 2`, `AND 3` and `OR 1` make the carry out.\n\n'
      + card(FULL_ADDER),
  },
  {
    question: 'How can two gates remember a bit?',
    answer: () => 'By feeding each other. In this SR latch each NOR gate takes the other\'s output as an input, so once one side wins it holds itself there, '
      + 'even after you let go of the switch.\n\nPut it on the canvas. Turn **S** on and off: **Q** stays on. Do the same with **R** to clear it.\n\n'
      + card(example('Memory from two gates')),
  },
  {
    question: 'Show me something that counts',
    answer: () => 'A clock driving a 4-bit counter. Every rising edge of the clock adds one, and the four lamps show the total in binary.\n\n'
      + 'Put it on the canvas, press **Run**, then open **Signals** to see the timing diagram.\n\n' + card(COUNTER),
  },
  {
    question: 'How do I put this on a real board?',
    answer: () => 'Open the **Board** tab. Choose an Arduino Uno, Nano or ESP32, check which pin carries each switch and lamp, then copy the code into the Arduino IDE.\n\n'
      + 'If your circuit needs more pins than the board has, tick **Add shift registers** and the tab shows the extra wiring.',
  },
];
