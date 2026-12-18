import React, { useMemo, useState } from 'react';
import { useStore } from '../../store';
import { useSimStore } from '../../store/simStore';
import { useUiStore } from '../../store/uiStore';
import {
  covers, expression, kmap, minimize, mintermsOf, truthTable,
  type Implicant, type TruthTable,
} from '../../analysis/logic';
import { demo } from '../../demo/mode';

const GROUP_COLORS = ['#2b55d4', '#c2410c', '#0f766e', '#9d174d', '#6d28d9', '#a16207', '#0369a1', '#4d7c0f'];

export function AnalyzePanel() {
  // Positions don't matter to the maths, but they set the column order.
  const graph = useStore((s) => s.graph);
  const dragging = useStore((s) => s.interaction.dragComponentId !== null);
  const result = useMemo(() => truthTable(graph), [dragging ? null : graph]);
  const [selected, setSelected] = useState(0);

  if (!result.ok) {
    return (
      <div className="p-4 space-y-3">
        <p className="leading-relaxed text-[var(--muted)]">{result.reason}</p>
        <button className="btn btn-outline" onClick={() => useUiStore.getState().set({ signalsOpen: true, signalsTab: 'timing' })}>Open the timing diagram</button>
      </div>
    );
  }

  const { table } = result;
  const output = Math.min(selected, table.outputs.length - 1);
  const names = table.inputs.map((s) => s.label);
  const unknown = table.rows.some((r) => r.out.includes('X'));
  const terms = minimize(mintermsOf(table, output), names.length);

  return (
    <div className="h-full overflow-y-auto p-3 space-y-5">
      {unknown && (
        <p className="rounded-md p-2 bg-[var(--panel-soft)]" style={{ color: 'var(--amber)' }}>
          Some outputs show X (unknown): a gate input or output pin isn't wired. Expressions treat X as 0.
        </p>
      )}
      <TruthTableView table={table} />

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">Simplest expression</h3>
          {table.outputs.length > 1 && (
            <select className="field !w-auto" aria-label="Output to analyse" value={output} onChange={(e) => setSelected(Number(e.target.value))}>
              {table.outputs.map((o, i) => <option key={o.id} value={i}>{o.label}</option>)}
            </select>
          )}
        </div>
        <p className="font-mono text-[13px] rounded-md p-2.5 bg-[var(--panel-soft)] break-words">
          {table.outputs[output].label} = {expression(terms, names)}
        </p>
        <p className="text-[11px] text-[var(--muted)]">· means AND, + means OR, ′ means NOT. This is the shortest sum-of-products form found.</p>
        {!demo() && <button
          className="btn btn-outline"
          onClick={() => useUiStore.getState().askTutor(`Explain why ${table.outputs[output].label} = ${expression(terms, names)} for my circuit.`)}
        >
          Ask the tutor why
        </button>}
      </section>

      <KarnaughMap table={table} output={output} terms={terms} />
    </div>
  );
}

function TruthTableView({ table }: { table: TruthTable }) {
  const values = useSimStore((s) => s.netValues);
  const setInput = useSimStore((s) => s.setInput);
  const wired = table.inputs.every((s) => s.netId);
  const current = wired
    ? table.rows.findIndex((r) => r.in.every((bit, k) => (values[table.inputs[k].netId!] === 1 ? 1 : 0) === bit))
    : -1;

  const apply = (row: number) =>
    table.inputs.forEach((s, k) => s.netId && setInput(s.netId, table.rows[row].in[k]));

  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Truth table</h3>
      <p className="text-[11px] text-[var(--muted)]">Click a row to set the switches and watch the circuit.</p>
      <div className="overflow-auto max-h-80 border border-[var(--border)] rounded-md">
        <table className="w-full font-mono text-[12px] tabular-nums text-center">
          <thead className="sticky top-0 bg-[var(--panel)]">
            <tr>
              {table.inputs.map((s) => <th key={s.id} className="px-2 py-1 border-b border-[var(--border-strong)]">{s.label}</th>)}
              {table.outputs.map((s, i) => <th key={s.id} className={`px-2 py-1 border-b border-[var(--border-strong)] text-[var(--accent)] ${i === 0 ? 'border-l' : ''}`}>{s.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr
                key={i}
                tabIndex={0}
                aria-selected={i === current}
                onClick={() => apply(i)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), apply(i))}
                className={`cursor-pointer ${i === current ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--panel-soft)]'}`}
              >
                {row.in.map((v, k) => <td key={k} className="py-0.5">{v}</td>)}
                {row.out.map((v, k) => (
                  <td key={k} className={`py-0.5 font-semibold ${k === 0 ? 'border-l border-[var(--border)]' : ''}`} style={{ color: v === 1 ? 'var(--accent-2)' : v === 'X' ? 'var(--amber)' : 'var(--muted)' }}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function KarnaughMap({ table, output, terms }: { table: TruthTable; output: number; terms: Implicant[] }) {
  const names = table.inputs.map((s) => s.label);
  const map = kmap(names);
  if (!map) return <p className="text-[11px] text-[var(--muted)]">Karnaugh maps are shown for circuits with 2 to 4 inputs.</p>;

  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Karnaugh map</h3>
      <p className="text-[11px] text-[var(--muted)]">Neighbouring cells differ in one input. Each colour is a group of 1s, and each group is one term above.</p>
      <table className="font-mono text-[12px] tabular-nums border-collapse">
        <thead>
          <tr>
            <th className="px-2 py-1 text-[var(--muted)] font-normal">{map.rowVars.join(' ')} \ {map.colVars.join(' ')}</th>
            {map.colCodes.map((c) => <th key={c} className="w-12 py-1">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {map.cells.map((row, r) => (
            <tr key={r}>
              <th className="pr-2 text-right">{map.rowCodes[r]}</th>
              {row.map((m) => {
                const value = table.rows[m].out[output];
                const groups = terms.flatMap((t, i) => (covers(t, m) ? [i] : []));
                return (
                  <td key={m} className="w-12 h-11 text-center border border-[var(--border-strong)] align-middle">
                    <div style={{ color: value === 1 ? 'var(--text)' : 'var(--muted)', fontWeight: value === 1 ? 600 : 400 }}>{value}</div>
                    <div className="flex justify-center gap-0.5 h-1.5">
                      {groups.map((g) => <span key={g} className="w-2 h-1.5 rounded-sm" style={{ background: GROUP_COLORS[g % GROUP_COLORS.length] }} />)}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="space-y-1">
        {terms.map((t, i) => (
          <li key={i} className="flex items-center gap-2 font-mono text-[12px]">
            <span className="w-3 h-2 rounded-sm shrink-0" style={{ background: GROUP_COLORS[i % GROUP_COLORS.length] }} />
            {expression([t], names)}
          </li>
        ))}
      </ul>
    </section>
  );
}
