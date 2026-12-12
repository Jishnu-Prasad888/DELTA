// Starter circuits offered on an empty canvas.

import type { SimpleCircuit } from './netlist';

const io = (kind: string, ...labels: string[]) => labels.map((label) => ({ kind, label }));

export const EXAMPLES: { title: string; about: string; question: string; circuit: SimpleCircuit }[] = [
  {
    title: 'Half adder',
    about: 'Add two bits with an XOR and an AND',
    question: 'How does this half adder add two bits?',
    circuit: {
      version: 2,
      name: 'Half adder',
      components: [...io('INPUT', 'A', 'B'), { kind: 'XOR', label: 'XOR 1' }, { kind: 'AND', label: 'AND 1' }, ...io('OUTPUT', 'Sum', 'Carry')],
      connections: [['A.Q', 'XOR 1.A'], ['B.Q', 'XOR 1.B'], ['A.Q', 'AND 1.A'], ['B.Q', 'AND 1.B'], ['XOR 1.Y', 'Sum.D'], ['AND 1.Y', 'Carry.D']],
    },
  },
  {
    title: '2-to-1 selector',
    about: 'Pick one of two signals with basic gates',
    question: 'How does S choose between A and B here?',
    circuit: {
      version: 2,
      name: '2-to-1 selector',
      components: [
        ...io('INPUT', 'A', 'B', 'S'),
        { kind: 'NOT', label: 'NOT 1' }, { kind: 'AND', label: 'AND 1' }, { kind: 'AND', label: 'AND 2' }, { kind: 'OR', label: 'OR 1' },
        ...io('OUTPUT', 'Y'),
      ],
      connections: [['S.Q', 'NOT 1.A'], ['A.Q', 'AND 1.A'], ['NOT 1.Y', 'AND 1.B'], ['B.Q', 'AND 2.A'], ['S.Q', 'AND 2.B'], ['AND 1.Y', 'OR 1.A'], ['AND 2.Y', 'OR 1.B'], ['OR 1.Y', 'Y.D']],
    },
  },
  {
    title: 'Memory from two gates',
    about: 'An SR latch: NOR gates that remember',
    question: 'How can two gates remember anything?',
    circuit: {
      version: 2,
      name: 'SR latch',
      components: [...io('INPUT', 'R', 'S'), { kind: 'NOR', label: 'NOR 1' }, { kind: 'NOR', label: 'NOR 2' }, ...io('OUTPUT', 'Q', 'notQ')],
      connections: [['R.Q', 'NOR 1.A'], ['NOR 2.Y', 'NOR 1.B'], ['NOR 1.Y', 'NOR 2.A'], ['S.Q', 'NOR 2.B'], ['NOR 1.Y', 'Q.D'], ['NOR 2.Y', 'notQ.D']],
    },
  },
  {
    title: 'Clocked flip-flop',
    about: 'A D flip-flop captures on each clock edge',
    question: 'When exactly does Q change in this circuit?',
    circuit: {
      version: 2,
      name: 'D flip-flop',
      components: [{ kind: 'CLOCK', label: 'CLK' }, ...io('INPUT', 'D'), { kind: 'DFF', label: 'DFF 1' }, ...io('OUTPUT', 'Q')],
      connections: [['CLK.Q', 'DFF 1.CLK'], ['D.Q', 'DFF 1.D'], ['DFF 1.Q', 'Q.D']],
    },
  },
];
