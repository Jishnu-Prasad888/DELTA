// Turns the circuit into a sketch for a real board: choose the board, see which
// pin carries each signal, then copy the code and upload it.

import React, { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { useStore } from '../../store';
import { useBoardStore } from '../../store/boardStore';
import { BOARDS, type Board, type BoardId } from '../../hardware/boards';
import { buildForBoard, type BoardBuild } from '../../hardware';
import { refusal, type InputMode, type Slot } from '../../hardware/plan';
import type { Signal } from '../../hardware/circuit';

const bitName = (signal: Signal, bit: number) =>
  `Chip ${Math.floor(bit / 8) + 1}, ${signal.role === 'output' ? 'Q' : ''}${'ABCDEFGH'[bit % 8]}`;
const slotName = (signal: Signal, slot: Slot) => ('pin' in slot ? slot.pin.name : bitName(signal, slot.bit));

export function BoardPanel() {
  // Moving parts changes nothing here, so wait for a drag to finish.
  const graph = useStore((s) => s.graph);
  const dragging = useStore((s) => s.interaction.dragComponentId !== null);
  const { board: boardId, inputMode, expanders, manual, clockHz, set, setBoard, assign } = useBoardStore();
  const board = BOARDS[boardId];
  const build = useMemo(
    () => buildForBoard(graph, { board: boardId, inputMode, expanders, manual, clockHz }),
    [dragging ? null : graph, boardId, inputMode, expanders, manual, clockHz],
  );
  const hasClock = build.circuit.parts.some((p) => p.type === 'CLOCK');

  return (
    <div className="h-full overflow-y-auto p-3 space-y-5">
      <section className="space-y-2">
        <p className="leading-relaxed text-[var(--muted)]">Run this circuit on a real development board. Choose yours, wire it as shown, then copy the code and upload it.</p>
        <label className="block space-y-1">
          <span className="font-semibold">Board</span>
          <select className="field" value={boardId} onChange={(e) => setBoard(e.target.value as BoardId)}>
            {Object.values(BOARDS).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="font-semibold">Inputs are wired as</span>
          <select className="field" value={inputMode} onChange={(e) => set({ inputMode: e.target.value as InputMode })}>
            <option value="button">Switches to GND (closed = 1)</option>
            <option value="signal">Signals from another circuit (high = 1)</option>
          </select>
        </label>
        {hasClock && (
          <label className="block space-y-1">
            <span className="font-semibold">Clock speed (Hz)</span>
            <input
              className="field" type="number" min={0.1} max={500} step="any" defaultValue={clockHz}
              onChange={(e) => {
                const hz = Number(e.target.value);
                if (hz >= 0.1 && hz <= 500) set({ clockHz: hz });
              }}
              onBlur={(e) => { e.target.value = String(useBoardStore.getState().clockHz); }}
            />
          </label>
        )}
        <label className="flex items-start gap-2 cursor-pointer">
          <input type="checkbox" className="mt-0.5" checked={expanders} onChange={(e) => set({ expanders: e.target.checked })} />
          <span>Add shift registers if the pins run out
            <span className="block text-[11px] text-[var(--muted)]">74HC165 chips give more inputs and 74HC595 chips more outputs. You wire them to the board.</span>
          </span>
        </label>
      </section>

      {(build.errors.length > 0 || build.warnings.length > 0) && (
        <section className="space-y-1.5" aria-live="polite">
          {build.errors.map((text) => (
            <p key={text} role="alert" className="rounded-md p-2 bg-[var(--panel-soft)] leading-relaxed" style={{ color: 'var(--danger)' }}>{text}</p>
          ))}
          {build.warnings.map((text) => (
            <p key={text} className="rounded-md p-2 bg-[var(--panel-soft)] leading-relaxed" style={{ color: 'var(--amber)' }}>{text}</p>
          ))}
        </section>
      )}

      {build.circuit.signals.length > 0 && <Pins build={build} board={board} expanders={expanders} manual={manual} assign={assign} />}
      {build.code && <Chips build={build} board={board} />}
      {build.code && <Code code={build.code} board={board} />}

      <section className="space-y-1">
        <h3 className="font-semibold">About the {board.name}</h3>
        <ul className="list-disc pl-4 space-y-1 text-[11px] text-[var(--muted)]">
          {board.notes.map((note) => <li key={note}>{note}</li>)}
          <li>Put a resistor (220 Ω to 1 kΩ) in series with every LED on an output.</li>
        </ul>
      </section>
    </div>
  );
}

interface PinsProps {
  build: BoardBuild;
  board: Board;
  expanders: boolean;
  manual: Record<string, string>;
  assign(id: string, choice: string): void;
}

function Pins({ build, board, expanders, manual, assign }: PinsProps) {
  const { plan, circuit } = build;
  const count = (output: boolean) => circuit.signals.filter((s) => (s.role === 'output') === output).length;
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Pins</h3>
        {Object.keys(manual).length > 0 && (
          <button className="btn btn-outline" onClick={() => Object.keys(manual).forEach((id) => assign(id, ''))}>Reset to automatic</button>
        )}
      </div>
      <table className="w-full">
        <tbody>
          {circuit.signals.map((signal) => {
            const slot = plan.slots.get(signal.id);
            const auto = signal.role === 'clock' ? 'Built-in clock' : slot && !manual[signal.id] ? `Auto: ${slotName(signal, slot)}` : 'Auto';
            const bits = expanders ? Math.min(64, Math.ceil((count(signal.role === 'output') + 1) / 8) * 8) : 0;
            return (
              <tr key={signal.id} className="border-b border-[var(--border)]">
                <td className="py-1 pr-2">
                  <span className="font-semibold break-all">{signal.label}</span>
                  <span className="block text-[11px] text-[var(--muted)]">{signal.role}</span>
                </td>
                <td className="py-1 w-44">
                  <select className="field" aria-label={`Pin for ${signal.label}`} value={manual[signal.id] ?? ''} onChange={(e) => assign(signal.id, e.target.value)}>
                    <option value="">{auto}</option>
                    {board.pins.filter((p) => !refusal(p, signal)).map((p) => (
                      <option key={p.name} value={p.name}>{p.name}{p.caution ? ' (take care)' : ''}</option>
                    ))}
                    {Array.from({ length: bits }, (_, i) => <option key={i} value={`sr:${i}`}>{bitName(signal, i)}</option>)}
                  </select>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** How to wire the shift registers the sketch expects. */
function Chips({ build, board }: { build: BoardBuild; board: Board }) {
  const { inputChain, outputChain } = build.plan;
  if (!inputChain && !outputChain) return null;
  const supply = board.volts === 5 ? '5V' : '3V3';
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Shift register wiring</h3>
      <p className="text-[11px] text-[var(--muted)]">Pin numbers are those of the 16-pin chip. Power each chip from {supply} (pin 16) and GND (pin 8), with a 100 nF capacitor between them.</p>
      {inputChain && (
        <div className="space-y-1">
          <p className="font-semibold">{inputChain.chips} × 74HC165 (inputs)</p>
          <ul className="list-disc pl-4 space-y-0.5">
            <li>SH/LD (1) of every chip to {inputChain.load.name}</li>
            <li>CLK (2) of every chip to {inputChain.clock.name}</li>
            <li>CLK INH (15) of every chip to GND</li>
            <li>QH (9) of chip 1 to {inputChain.data.name}</li>
            {inputChain.chips > 1 && <li>SER (10) of each chip to QH (9) of the next chip</li>}
            <li>SER (10) of the last chip to GND</li>
            <li>Inputs A–D are pins 11–14 and E–H are pins 3–6. Tie unused ones to GND or {supply}.</li>
          </ul>
        </div>
      )}
      {outputChain && (
        <div className="space-y-1">
          <p className="font-semibold">{outputChain.chips} × 74HC595 (outputs)</p>
          <ul className="list-disc pl-4 space-y-0.5">
            <li>SER (14) of chip 1 to {outputChain.data.name}</li>
            <li>SRCLK (11) of every chip to {outputChain.clock.name}</li>
            <li>RCLK (12) of every chip to {outputChain.latch.name}</li>
            {outputChain.chips > 1 && <li>QH′ (9) of each chip to SER (14) of the next chip</li>}
            <li>OE (13) to GND and SRCLR (10) to {supply}</li>
            <li>Output QA is pin 15 and QB–QH are pins 1–7.</li>
          </ul>
        </div>
      )}
    </section>
  );
}

function Code({ code, board }: { code: string; board: Board }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const copy = () => navigator.clipboard.writeText(code).then(
    () => { setCopied(code); setFailed(false); },
    () => setFailed(true),
  );
  const download = () => {
    const url = URL.createObjectURL(new Blob([code], { type: 'text/plain' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `delta_${board.id}.ino` });
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Code</h3>
        <div className="flex gap-1.5">
          <button className="btn btn-outline" onClick={download}><Download size={14} /> Save .ino</button>
          <button className="btn btn-primary" onClick={copy}>{copied === code ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy code</>}</button>
        </div>
      </div>
      {failed && <p style={{ color: 'var(--danger)' }}>The browser blocked copying. Click in the code, press Ctrl+A, then Ctrl+C.</p>}
      <textarea
        readOnly value={code} spellCheck={false} aria-label="Generated sketch" wrap="off"
        className="field !h-72 !p-2 font-mono text-[11px] leading-relaxed resize-y"
      />
      <ol className="list-decimal pl-4 space-y-1 text-[11px] text-[var(--muted)]">
        {board.id === 'esp32' && <li>In Arduino IDE, open Boards Manager once and install “esp32 by Espressif Systems”.</li>}
        <li>Open a new sketch in Arduino IDE and replace everything in it with this code.</li>
        <li>Choose {board.id === 'esp32' ? 'the board “ESP32 Dev Module”' : `the board “${board.name}”`} and its port, then press Upload.</li>
      </ol>
    </section>
  );
}
