import React, { useState, useCallback, useMemo } from 'react';
import { buildCustomComponentDef, registerCustomComponent, type TruthTableRow } from '../model/types';
import { useStore } from '../store';

interface Props {
  onClose: () => void;
}

type Step = 'define' | 'truth-table' | 'preview';

function generateTruthTableRows(numInputs: number): TruthTableRow[] {
  const rows: TruthTableRow[] = [];
  const count = Math.pow(2, numInputs);
  for (let i = 0; i < count; i++) {
    const inputs: (0 | 1)[] = [];
    for (let b = numInputs - 1; b >= 0; b--) {
      inputs.push(((i >> b) & 1) as 0 | 1);
    }
    rows.push({ inputs, outputs: [] });
  }
  return rows;
}

export function AddComponentModal({ onClose }: Props) {
  const addComponent = useStore(s => s.addComponent);

  const [step,        setStep]        = useState<Step>('define');
  const [name,        setName]        = useState('');
  const [description, setDescription] = useState('');
  const [numInputs,   setNumInputs]   = useState(2);
  const [numOutputs,  setNumOutputs]  = useState(1);
  const [inputNames,  setInputNames]  = useState<string[]>(['A', 'B']);
  const [outputNames, setOutputNames] = useState<string[]>(['Y']);
  const [truthTable,  setTruthTable]  = useState<TruthTableRow[]>([]);
  const [group,       setGroup]       = useState('Custom');
  const [error,       setError]       = useState('');

  // Sync input/output name arrays when counts change
  const handleNumInputsChange = (n: number) => {
    setNumInputs(n);
    setInputNames(prev => {
      const next = [...prev];
      while (next.length < n) next.push(String.fromCharCode(65 + next.length));
      return next.slice(0, n);
    });
  };

  const handleNumOutputsChange = (n: number) => {
    setNumOutputs(n);
    setOutputNames(prev => {
      const next = [...prev];
      while (next.length < n) next.push('Y' + (next.length > 0 ? next.length : ''));
      return next.slice(0, n);
    });
  };

  const goToTruthTable = () => {
    if (!name.trim()) { setError('Component name is required.'); return; }
    if (/[^a-zA-Z0-9_\-]/.test(name.trim())) {
      setError('Name can only contain letters, numbers, _ and -'); return;
    }
    setError('');
    const rows = generateTruthTableRows(numInputs);
    // Initialize all outputs to 0
    const withOutputs = rows.map(r => ({
      ...r,
      outputs: Array(numOutputs).fill(0) as (0 | 1)[],
    }));
    setTruthTable(withOutputs);
    setStep('truth-table');
  };

  const toggleCell = (rowIdx: number, outIdx: number) => {
    setTruthTable(prev =>
      prev.map((row, ri) => {
        if (ri !== rowIdx) return row;
        const outputs = [...row.outputs] as (0 | 1)[];
        outputs[outIdx] = outputs[outIdx] === 0 ? 1 : 0;
        return { ...row, outputs };
      })
    );
  };

  const handleCreate = () => {
    const kind = name.trim().toUpperCase();
    const def  = buildCustomComponentDef(
      kind, inputNames, outputNames, truthTable, description, group.trim() || 'Custom',
    );
    registerCustomComponent(def);
    // Immediately drop one on the canvas at a nice default position
    addComponent(kind, { x: 12, y: 8 });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="New component"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm"
      onMouseDown={e => { if (e.button === 0 && e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-2xl shadow-[var(--shadow)] w-[720px] max-h-[90vh] flex flex-col overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)] bg-[var(--panel-soft)]">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)] font-mono tracking-wide">
              ◈ New Component
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5 font-mono">
              {step === 'define' ? 'Step 1 — Define pins' :
               step === 'truth-table' ? 'Step 2 — Fill truth table' :
               'Step 3 — Preview & add'}
            </p>
          </div>
          {/* Step indicators */}
          <div className="flex items-center gap-2">
            {(['define', 'truth-table', 'preview'] as Step[]).map((s, i) => (
                <div key={s} className="flex items-center gap-1">
                <div className={`w-2.5 h-2.5 rounded-full transition-colors ${
                  step === s ? 'bg-[var(--accent)]' :
                  (['define', 'truth-table', 'preview'] as Step[]).indexOf(step) > i
                    ? 'bg-[var(--border-strong)]' : 'bg-[var(--border)]'
                }`} />
              </div>
            ))}
            <button
              onClick={onClose}
              className="ml-3 text-[var(--muted)] hover:text-[var(--text)] text-lg leading-none"
            >×</button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {step === 'define' && (
            <DefineStep
              name={name} setName={setName}
              description={description} setDescription={setDescription}
              group={group} setGroup={setGroup}
              numInputs={numInputs}  setNumInputs={handleNumInputsChange}
              numOutputs={numOutputs} setNumOutputs={handleNumOutputsChange}
              inputNames={inputNames}  setInputNames={setInputNames}
              outputNames={outputNames} setOutputNames={setOutputNames}
              error={error}
            />
          )}

          {step === 'truth-table' && (
            <TruthTableStep
              inputNames={inputNames}
              outputNames={outputNames}
              truthTable={truthTable}
              onToggle={toggleCell}
            />
          )}

          {step === 'preview' && (
            <PreviewStep
              name={name.trim().toUpperCase()}
              description={description}
              inputNames={inputNames}
              outputNames={outputNames}
              truthTable={truthTable}
            />
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-[var(--border)] bg-[var(--panel-soft)]">
          <button
            onClick={() => {
              if (step === 'truth-table') setStep('define');
              else if (step === 'preview') setStep('truth-table');
            }}
            className={`px-4 py-1.5 rounded-lg text-xs font-mono text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)] transition-colors ${
              step === 'define' ? 'invisible' : ''
            }`}
          >
            ← Back
          </button>

          {step === 'define' && (
            <button
              onClick={goToTruthTable}
              className="px-5 py-2 rounded-lg bg-gradient-to-r from-[#d7f7ec] to-[#e8ddff] text-[var(--text)] text-xs font-mono font-semibold shadow-[var(--shadow)]"
            >
              Next →
            </button>
          )}
          {step === 'truth-table' && (
            <button
              onClick={() => setStep('preview')}
              className="px-5 py-2 rounded-lg bg-gradient-to-r from-[#d7f7ec] to-[#e8ddff] text-[var(--text)] text-xs font-mono font-semibold shadow-[var(--shadow)]"
            >
              Preview →
            </button>
          )}
          {step === 'preview' && (
            <button
              onClick={handleCreate}
              className="px-5 py-2 rounded-lg bg-gradient-to-r from-[#d7f7ec] to-[#c2f0e4] text-[var(--text)] text-xs font-mono font-semibold shadow-[var(--shadow)]"
            >
              ✓ Add to Canvas
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Step 1: Define ──────────────────────────────────────────────────────────
interface DefineProps {
  name: string; setName: (v: string) => void;
  description: string; setDescription: (v: string) => void;
  group: string; setGroup: (v: string) => void;
  numInputs: number;  setNumInputs:  (n: number) => void;
  numOutputs: number; setNumOutputs: (n: number) => void;
  inputNames: string[];  setInputNames:  (v: string[]) => void;
  outputNames: string[]; setOutputNames: (v: string[]) => void;
  error: string;
}

function DefineStep({
  name, setName, description, setDescription, group, setGroup,
  numInputs, setNumInputs, numOutputs, setNumOutputs,
  inputNames, setInputNames, outputNames, setOutputNames,
  error,
}: DefineProps) {
  return (
    <div className="space-y-6">
      {/* Name & description */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-mono text-slate-400 mb-1.5">Component Name *</label>
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="e.g. NAND, XOR, MUX"
            className="w-full bg-[var(--panel-soft)] border border-[var(--border)] focus:border-[var(--accent)] rounded-lg px-3 py-2 text-sm font-mono text-[var(--text)] outline-none transition-colors placeholder:text-[var(--muted)] shadow-inner"
          />
          {error && <p className="text-red-400 text-xs font-mono mt-1">{error}</p>}
        </div>
        <div>
          <label className="block text-xs font-mono text-slate-400 mb-1.5">Description (optional)</label>
          <input
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="What does this gate do?"
            className="w-full bg-[var(--panel-soft)] border border-[var(--border)] focus:border-[var(--accent)] rounded-lg px-3 py-2 text-sm font-mono text-[var(--text)] outline-none transition-colors placeholder:text-[var(--muted)] shadow-inner"
          />
        </div>
      </div>
      <div>
        <label className="block text-xs font-mono text-slate-400 mb-1.5">Group</label>
        <input
          value={group}
          onChange={e => setGroup(e.target.value)}
          placeholder="e.g. Custom, ALU, Memory"
          list="group-options"
          className="w-full bg-[var(--panel-soft)] border border-[var(--border)] focus:border-[var(--accent)] rounded-lg px-3 py-2 text-sm font-mono text-[var(--text)] outline-none transition-colors placeholder:text-[var(--muted)] shadow-inner"
        />
        <datalist id="group-options">
          <option value="Gates" />
          <option value="I/O" />
          <option value="Clock" />
          <option value="Custom" />
        </datalist>
      </div>

      {/* Pin counts */}
      <div className="grid grid-cols-2 gap-6">
        <PinCountSection
          label="Inputs"
          count={numInputs}
          setCount={n => setNumInputs(Math.max(1, Math.min(8, n)))}
          names={inputNames}
          setNames={setInputNames}
          color="text-blue-400"
          side="left"
        />
        <PinCountSection
          label="Outputs"
          count={numOutputs}
          setCount={n => setNumOutputs(Math.max(1, Math.min(8, n)))}
          names={outputNames}
          setNames={setOutputNames}
          color="text-green-400"
          side="right"
        />
      </div>

      {/* Visual component diagram */}
      <ComponentDiagram
        name={name || '??'}
        inputNames={inputNames}
        outputNames={outputNames}
      />
    </div>
  );
}

function PinCountSection({
  label, count, setCount, names, setNames, color, side,
}: {
  label: string; count: number; setCount: (n: number) => void;
  names: string[]; setNames: (v: string[]) => void;
  color: string; side: 'left' | 'right';
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <span className={`text-xs font-mono font-semibold ${color}`}>{label}</span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setCount(count - 1)}
            disabled={count <= 1}
            className="w-7 h-7 rounded-lg bg-[var(--panel-soft)] hover:bg-[var(--panel)] disabled:opacity-30 text-[var(--text)] text-sm flex items-center justify-center transition-colors shadow-[var(--inset)]"
          >−</button>
          <span className="text-sm font-mono text-slate-200 w-4 text-center">{count}</span>
          <button
            onClick={() => setCount(count + 1)}
            disabled={count >= 8}
            className="w-7 h-7 rounded-lg bg-[var(--panel-soft)] hover:bg-[var(--panel)] disabled:opacity-30 text-[var(--text)] text-sm flex items-center justify-center transition-colors shadow-[var(--inset)]"
          >+</button>
        </div>
      </div>
      <div className="space-y-1.5">
        {names.map((n, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="text-xs font-mono text-slate-600 w-4">{i + 1}.</span>
            <input
              value={n}
              onChange={e => {
                const next = [...names];
                next[i] = e.target.value;
                setNames(next);
              }}
              className="flex-1 bg-[var(--panel-soft)] border border-[var(--border)] focus:border-[var(--accent)] rounded-lg px-2 py-1.5 text-xs font-mono text-[var(--text)] outline-none transition-colors shadow-inner"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function ComponentDiagram({ name, inputNames, outputNames }: {
  name: string; inputNames: string[]; outputNames: string[];
}) {
  const h = Math.max(inputNames.length, outputNames.length) * 28 + 32;
  const W = 200, BODY_X = 60, BODY_W = 80;

  return (
    <div>
      <p className="text-xs font-mono text-slate-500 mb-2 uppercase tracking-widest">Diagram Preview</p>
      <div className="bg-[#080b10] border border-[#1e2a3a] rounded-lg p-4 flex justify-center">
        <svg width={W} height={h} className="overflow-visible">
          {/* Body */}
          <rect
            x={BODY_X} y={8} width={BODY_W} height={h - 16}
            rx={6} ry={6}
            fill="#f5f0ff" stroke="#cfc2ff" strokeWidth={1.5}
          />
          <text x={BODY_X + BODY_W / 2} y={h / 2 + 4} textAnchor="middle"
            fill="#27223a" fontSize={11} fontFamily="monospace" fontWeight="600">
            {name.substring(0, 8)}
          </text>

          {/* Input pins */}
          {inputNames.map((pName, i) => {
            const spacing = (h - 16) / (inputNames.length + 1);
            const y = 8 + spacing * (i + 1);
            return (
              <g key={i}>
                <line x1={BODY_X - 20} y1={y} x2={BODY_X} y2={y}
                  stroke="#47b49d" strokeWidth={1.5} />
                <circle cx={BODY_X - 20} cy={y} r={3} fill="#47b49d" />
                <circle cx={BODY_X} cy={y} r={3.5} fill="#47b49d" />
                <text x={BODY_X - 24} y={y + 4} textAnchor="end"
                  fill="#7a7395" fontSize={9} fontFamily="monospace">
                  {pName}
                </text>
              </g>
            );
          })}

          {/* Output pins */}
          {outputNames.map((pName, i) => {
            const spacing = (h - 16) / (outputNames.length + 1);
            const y = 8 + spacing * (i + 1);
            return (
              <g key={i}>
                <line x1={BODY_X + BODY_W} y1={y} x2={BODY_X + BODY_W + 20} y2={y}
                  stroke="#47b49d" strokeWidth={1.5} />
                <circle cx={BODY_X + BODY_W + 20} cy={y} r={3} fill="#47b49d" />
                <circle cx={BODY_X + BODY_W} cy={y} r={3.5} fill="#47b49d" />
                <text x={BODY_X + BODY_W + 24} y={y + 4}
                  fill="#7a7395" fontSize={9} fontFamily="monospace">
                  {pName}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

// ─── Step 2: Truth table ──────────────────────────────────────────────────────
function TruthTableStep({
  inputNames, outputNames, truthTable, onToggle,
}: {
  inputNames: string[];
  outputNames: string[];
  truthTable: TruthTableRow[];
  onToggle: (rowIdx: number, outIdx: number) => void;
}) {
  return (
    <div>
      <p className="text-xs font-mono text-slate-500 mb-4">
        Click output cells to toggle between <span className="text-green-400">1</span> and{' '}
        <span className="text-slate-500">0</span>.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-xs font-mono border-collapse">
          <thead>
            <tr>
              {inputNames.map(n => (
                <th key={n} className="px-4 py-2 text-[var(--accent)] font-semibold border border-[var(--border)] bg-[var(--panel-soft)]">
                  {n}
                </th>
              ))}
              {/* Divider */}
              <th className="w-px bg-[var(--border)] p-0" />
              {outputNames.map(n => (
                <th key={n} className="px-4 py-2 text-[var(--accent-2)] font-semibold border border-[var(--border)] bg-[var(--panel-soft)]">
                  {n}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {truthTable.map((row, ri) => (
              <tr key={ri} className="hover:bg-[var(--panel-soft)] group">
                {row.inputs.map((val, ci) => (
                  <td key={ci} className={`px-4 py-2 text-center border border-[var(--border)] select-none ${
                    val ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                  }`}>
                    {val}
                  </td>
                ))}
                <td className="w-px bg-[var(--border)] p-0" />
                {row.outputs.map((val, oi) => (
                  <td
                    key={oi}
                    onClick={() => onToggle(ri, oi)}
                    className={`px-4 py-2 text-center border border-[var(--border)] cursor-pointer transition-colors select-none ${
                      val
                        ? 'text-[var(--accent-2)] bg-[#e6f7f1] hover:bg-[#d7f1e8]'
                        : 'text-[var(--muted)] hover:bg-[var(--panel-soft)]'
                    }`}
                  >
                    {val}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Step 3: Preview ──────────────────────────────────────────────────────────
function PreviewStep({
  name, description, inputNames, outputNames, truthTable,
}: {
  name: string; description: string;
  inputNames: string[]; outputNames: string[];
  truthTable: TruthTableRow[];
}) {
  return (
    <div className="space-y-6">
      <div className="flex gap-6">
        {/* Left: Diagram */}
        <div className="flex-shrink-0">
          <p className="text-xs font-mono text-slate-500 mb-2 uppercase tracking-widest">Symbol</p>
          <ComponentDiagram
            name={name}
            inputNames={inputNames}
            outputNames={outputNames}
          />
        </div>

        {/* Right: Info */}
        <div className="flex-1 space-y-4">
          <div>
            <p className="text-xs font-mono text-slate-500 uppercase tracking-widest mb-1">Kind</p>
            <p className="font-mono text-blue-300 text-sm">{name}</p>
          </div>
          {description && (
            <div>
              <p className="text-xs font-mono text-slate-500 uppercase tracking-widest mb-1">Description</p>
              <p className="text-sm text-slate-300">{description}</p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 text-xs font-mono">
            <div className="bg-[#0a0d12] border border-[#1e2a3a] rounded p-3">
              <p className="text-slate-500 mb-1">Inputs</p>
              <p className="text-blue-300">{inputNames.join(', ')}</p>
            </div>
            <div className="bg-[#0a0d12] border border-[#1e2a3a] rounded p-3">
              <p className="text-slate-500 mb-1">Outputs</p>
              <p className="text-green-300">{outputNames.join(', ')}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Full truth table summary */}
      <div>
        <p className="text-xs font-mono text-slate-500 mb-2 uppercase tracking-widest">Truth Table</p>
        <TruthTableStep
          inputNames={inputNames}
          outputNames={outputNames}
          truthTable={truthTable}
          onToggle={() => {}}
        />
      </div>
    </div>
  );
}
