// Builds each tutor turn. The CLI proxy is stateless, so every request carries
// the tutor's instructions, the live circuit and the conversation so far.

import { componentCatalog, FORMAT_RULES } from '../services/circuitPrompt.ts';
import { serializeNetlist } from '../model/netlist.ts';
import type { Focus } from './focus.ts';
import { signals, truthTable } from '../analysis/logic.ts';
import type { CircuitGraph } from '../model/types.ts';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  provider?: string;
  /** The parts this question was asked about. */
  about?: Focus;
}

export interface CircuitContext {
  graph: CircuitGraph;
  /** netId -> 0 | 1 | 2 (unknown), as shown on the canvas right now */
  netValues: Record<string, number>;
  selectedLabels: string[];
}

const HISTORY_CHARS = 40_000;

const level = (v: number | undefined) => (v === 1 ? '1' : v === 0 ? '0' : 'unknown');

export function describeCircuit({ graph, netValues, selectedLabels }: CircuitContext): string {
  const parts = Object.values(graph.components);
  if (parts.length === 0) return 'The canvas is empty.';

  const live = (kind: 'INPUT' | 'OUTPUT') =>
    signals(graph, kind)
      .map((s) => `${s.label}=${s.netId ? level(netValues[s.netId]) : 'not wired'}`)
      .join(', ') || 'none';

  const dangling = parts.flatMap((c) =>
    c.pinIds
      .map((id) => graph.pins[id])
      .filter((p) => p && p.direction === 'input' && !p.netId)
      .map((p) => `${c.label ?? c.kind}.${p!.name}`),
  );

  const lines = [
    'Netlist:',
    '```json',
    serializeNetlist(graph, 'canvas'),
    '```',
    `Input switches now: ${live('INPUT')}`,
    `Outputs now: ${live('OUTPUT')}`,
  ];
  if (dangling.length) lines.push(`Input pins with nothing connected: ${dangling.join(', ')}`);
  if (selectedLabels.length) lines.push(`The learner has selected: ${selectedLabels.join(', ')}`);

  const analysis = truthTable(graph);
  if (analysis.ok && analysis.table.inputs.length <= 4) {
    const { inputs, outputs, rows } = analysis.table;
    lines.push(
      'Truth table computed by the simulator:',
      `${inputs.map((s) => s.label).join(' ')} | ${outputs.map((s) => s.label).join(' ')}`,
      ...rows.map((r) => `${r.in.join(' ')} | ${r.out.join(' ')}`),
    );
  }
  return lines.join('\n');
}

/** Newest messages that fit the budget, oldest first. */
function transcript(history: ChatMessage[]): string {
  const kept: string[] = [];
  let used = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const about = history[i].about ? ` (about ${history[i].about!.names.join(', ')})` : '';
    const entry = `${history[i].role === 'user' ? 'Learner' : 'Tutor'}${about}: ${history[i].content}`;
    used += entry.length;
    if (used > HISTORY_CHARS) break;
    kept.unshift(entry);
  }
  return kept.join('\n\n');
}

export function buildTutorPrompt(history: ChatMessage[], question: string, circuit: CircuitContext, about?: Focus): string {
  const earlier = transcript(history);
  return `You are the tutor inside DELTA, a digital logic simulator used by self-learners and hobbyists.

How to answer:
- Help them understand how circuits behave. Explain using THEIR circuit: name the parts and signal values that matter.
- Be concise and concrete. Plain language; define a term the first time you use it. No quizzes, grades or exam framing.
- When you mention a part of the canvas, write its exact label in backticks (for example \`AND 1\`) so they can click it.
- Trust the simulator's values and truth table over your own working.
- Do not use any tools or read any files. Answer from this message alone.

Building or changing circuits:
- Only when they ask you to build or change something, include one \`\`\`json code block in the netlist format below, and say briefly what it does. They choose whether to put it on the canvas.
- Add a "mode" field to that JSON. Use "add" for a new, separate circuit: include only its own parts, and it is placed beside what is on the canvas. Use "edit" to change what is already there: include the COMPLETE canvas as it should be afterwards, keeping the labels of every part you did not change.
- Never include JSON otherwise.

${FORMAT_RULES}

Available components:
${componentCatalog()}

=== Circuit on the canvas right now ===
${describeCircuit(circuit)}
${earlier ? `\n=== Conversation so far ===\n${earlier}\n` : ''}
${about ? `\n=== The learner is asking about these ===\n\"This\" and \"these\" mean:\n${about.text}\n` : ''}
=== The learner now says ===
${question.trim()}`;
}
