# DELTA — Rust/WASM Simulation Engine

A fully client-side logic simulation suite for the DELTA circuit editor,
compiled from Rust to WebAssembly.  No server required.  Runs in a dedicated
Web Worker thread so the UI never blocks.

---

## Folder structure

```
delta-sim-wasm/           ← this Rust crate (place alongside your Vite project)
├── Cargo.toml
├── src/
│   ├── lib.rs            ← WASM public API (wasm-bindgen entry point)
│   ├── types.rs          ← Shared data types (mirror of bridge/wasm.ts)
│   ├── gates/
│   │   ├── mod.rs        ← Gate evaluation dispatcher
│   │   ├── primitives.rs ← AND/OR/NOT/NAND/NOR/XOR/XNOR/Buffer
│   │   └── custom.rs     ← Truth-table driven custom components
│   ├── sim/
│   │   ├── mod.rs        ← Simulator struct (propagation engine)
│   │   └── topo.rs       ← Kahn's topological sort
│   └── timing/
│       └── mod.rs        ← Ring-buffer timing history
│
├── bridge/
│   └── wasm.ts           ← TypeScript bridge (WasmBridge class + serialisers)
├── worker/
│   └── worker.ts         ← Web Worker entry point (message handler)
└── store/
    └── simStore-wasm.ts  ← Drop-in Zustand store replacement

In your existing DELTA project copy the non-Rust files to:
  src/bridge/wasm.ts          (replaces existing)
  src/worker/worker.ts        (new file)
  src/store/simStore-wasm.ts  (new file; see "Integration" below)
```

---

## Prerequisites

| Tool | Version | Install |
|------|---------|---------|
| Rust + Cargo | stable ≥ 1.75 | https://rustup.rs |
| wasm-pack | ≥ 0.12 | `cargo install wasm-pack` |
| wasm32 target | – | `rustup target add wasm32-unknown-unknown` |
| Node.js | ≥ 18 | https://nodejs.org |

---

## Building the WASM module

```bash
# 1. Enter the Rust crate directory
cd delta-sim-wasm

# 2. Compile to WASM (outputs into pkg/)
wasm-pack build --target web --release

# 3. The output is:
#    pkg/
#      delta_sim.js          ← JS glue (import this from the Worker)
#      delta_sim_bg.wasm     ← the actual binary
#      delta_sim.d.ts        ← TypeScript types
#      delta_sim_bg.wasm.d.ts
```

> **Tip:** add `wasm-pack build --target web --release` as a Vite pre-build
> script in `package.json` so it runs automatically:
> ```json
> "scripts": {
>   "build:wasm": "cd delta-sim-wasm && wasm-pack build --target web --release",
>   "build": "npm run build:wasm && tsc && vite build"
> }
> ```

---

## Integrating with the Vite project

### Step 1 — Copy the generated pkg/ folder

```bash
# From the project root:
cp -r delta-sim-wasm/pkg src/wasm
```

Vite serves static assets automatically.  The Worker imports:
```ts
import init, { DeltaSim } from '../wasm/delta_sim.js';
```

### Step 2 — Copy the TypeScript files

```
src/bridge/wasm.ts        ← (from bridge/wasm.ts in this repo)
src/worker/worker.ts      ← (from worker/worker.ts)
src/store/simStore-wasm.ts← (from store/simStore-wasm.ts)
```

### Step 3 — Swap the simStore import

In every file that currently imports from `./store/simStore`, change:

```ts
// Before
import { useSimStore } from '../store/simStore';

// After
import { useSimStore } from '../store/simStore-wasm';
```

The store shape is identical, so no other changes are needed.

### Step 4 — Wire up re-init on circuit changes

In `useCircuitCanvas.ts` (or wherever you currently call `reEvaluate`), add:

```ts
import { useSimStore } from '../store/simStore-wasm';

// Inside the store subscription:
if (state.graph !== prev.graph) {
  useSimStore.getState().reinit();   // ← push new circuit to WASM
}
```

### Step 5 — Vite WASM config

Add this to `vite.config.ts` so Vite serves the `.wasm` file correctly:

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  // Allow Vite to import .wasm files via ?url
  assetsInclude: ['**/*.wasm'],
  server: {
    headers: {
      // Required for SharedArrayBuffer if you ever move to threads
      'Cross-Origin-Opener-Policy':  'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
});
```

---

## Running locally (dev mode)

```bash
# Terminal 1 — build WASM (watch mode)
cd delta-sim-wasm && cargo watch -s "wasm-pack build --target web --release && cp -r pkg ../src/wasm"

# Terminal 2 — Vite dev server
cd ..  # project root
npm run dev
```

Or use the one-shot helper:
```bash
npm run build:wasm && npm run dev
```

---

## Supported gate kinds

| JS kind string | WASM `kind` integer | Logic |
|----------------|---------------------|-------|
| `AND`    | 0  | N-input AND |
| `OR`     | 1  | N-input OR  |
| `NOT`    | 2  | Inverter    |
| `INPUT`  | 3  | Driven by `setInput()` |
| `OUTPUT` | 4  | Sink / display |
| `CLOCK`  | 5  | Driven by clock rail |
| `NAND`   | 6  | N-input NAND |
| `NOR`    | 7  | N-input NOR  |
| `XOR`    | 8  | N-input XOR  |
| `XNOR`  | 9  | N-input XNOR |
| `BUFFER` | 10 | Non-inverting buffer |
| Custom  | 255 | Truth-table |

Add new gates in `GateKindMap` in `bridge/wasm.ts` and add evaluation in
`src/gates/primitives.rs`.

---

## Extending the simulation engine

### Adding a new primitive gate

1. `types.rs` — add a variant to `GateKind` with the next free `repr` number.
2. `gates/primitives.rs` — add an arm in `evaluate_primitive`.
3. `bridge/wasm.ts` — add the string→number mapping to `GateKindMap`.
4. Rebuild WASM.

### Adding a new message type

1. `bridge/wasm.ts` — add to `WorkerInMessage` / `WorkerOutMessage`.
2. `worker/worker.ts` — add a `case` in the `onmessage` switch.
3. `lib.rs` — add a `#[wasm_bindgen]` method to `DeltaSim` if WASM logic needed.

### Increasing timing diagram history

Edit `timing/mod.rs`:
```rust
const MAX_TICKS: usize = 512; // increase as needed
```

---

## Testing (Rust unit tests)

```bash
# Run native tests (no browser needed)
cargo test

# Run WASM tests in a headless browser
wasm-pack test --headless --chrome
```

Example native test (add to `src/sim/mod.rs`):
```rust
#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::*;

    fn and_circuit() -> FlatCircuit {
        FlatCircuit {
            components: vec![
                FlatComponent { idx:0, kind:3, inputs:vec![],    output:vec![0], truth_table:vec![] }, // INPUT A
                FlatComponent { idx:1, kind:3, inputs:vec![],    output:vec![1], truth_table:vec![] }, // INPUT B
                FlatComponent { idx:2, kind:0, inputs:vec![0,1], output:vec![2], truth_table:vec![] }, // AND
                FlatComponent { idx:3, kind:4, inputs:vec![2],   output:vec![],  truth_table:vec![] }, // OUTPUT
            ],
            nets: vec![
                FlatNet{idx:0,value:0}, FlatNet{idx:1,value:0}, FlatNet{idx:2,value:0},
            ],
        }
    }

    #[test]
    fn and_gate_low_low() {
        let mut sim = Simulator::new(&and_circuit());
        assert_eq!(sim.net_values[2], LOW);
    }

    #[test]
    fn and_gate_high_high() {
        let mut sim = Simulator::new(&and_circuit());
        sim.set_input(0, HIGH);
        sim.set_input(1, HIGH);
        sim.step(1);
        assert_eq!(sim.net_values[2], HIGH);
    }
}
```

---

## Architecture diagram

```
Browser main thread
  │
  │  useSimStore (simStore-wasm.ts)
  │    ├─ bridge.init(flatCircuit)  ─────────────────────┐
  │    ├─ bridge.step(n)                                  │
  │    ├─ bridge.clockTick()                              │  postMessage
  │    └─ bridge.setInput(idx, val)                       │
  │                                                       ▼
  │                                          Web Worker (worker.ts)
  │                                            │
  │  ◄── SIGNALS { net_values, tick }          │  DeltaSim (WASM)
  │  ◄── TRACES  { traces[] }                  │    ├─ Simulator
  │                                            │    │    ├─ topo_order[]
  │                                            │    │    ├─ net_values[]
  │                                            │    │    └─ TimingBuffer
  │                                            │    └─ evaluate_gate()
  │                                            │         ├─ primitives
  │                                            │         └─ custom (truth table)
  ▼
Canvas renderer / TimingDiagram
```
