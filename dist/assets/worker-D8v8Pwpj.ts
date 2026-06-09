// ─── src/worker/worker.ts ─────────────────────────────────────────────────────
//
// Web Worker: owns the WASM DeltaSim instance.
// Receives WorkerInMessage, replies with WorkerOutMessage.
//
// Vite bundles this as a separate ES-module chunk because it is referenced via:
//   new Worker(new URL('../worker/worker.ts', import.meta.url), { type: 'module' })
//
// ─────────────────────────────────────────────────────────────────────────────

// Adjust the import path to match wherever wasm-pack outputs pkg/.
// After `wasm-pack build --target web --release && cp -r pkg src/wasm`
// this resolves to src/wasm/delta_sim.js.
import init, { DeltaSim, validate_circuit_json } from '../wasm/delta_sim.js';

let sim: DeltaSim | null = null;

// ── Boot ─────────────────────────────────────────────────────────────────────

async function boot(): Promise<void> {
  await init(); // fetches & instantiates delta_sim_bg.wasm
  postMessage({ type: 'READY' });
}

// ── Message handler ───────────────────────────────────────────────────────────

self.onmessage = (e: MessageEvent) => {
  const msg = e.data;
  try {
    handle(msg);
  } catch (err) {
    postMessage({ type: 'ERROR', message: String(err) });
  }
};

function handle(msg: any): void {
  switch (msg.type) {

    // ── INIT ────────────────────────────────────────────────────────────────
    case 'INIT': {
      const json  = JSON.stringify(msg.circuit);
      const check = validate_circuit_json(json);
      if (check.startsWith('error')) {
        postMessage({ type: 'ERROR', message: check });
        return;
      }
      sim?.free();
      sim = new DeltaSim(json);
      postMessage({ type: 'SIGNALS', signals: getSignals() });
      break;
    }

    // ── APPLY_PATCH ─────────────────────────────────────────────────────────
    case 'APPLY_PATCH': {
      if (!sim) { postMessage({ type: 'ERROR', message: 'Not initialised' }); return; }
      const { patch } = msg;
      switch (patch.op) {
        case 'ADD_COMPONENT':
          sim.add_component_json(JSON.stringify(patch.component));
          break;
        case 'REMOVE_COMPONENT':
          sim.remove_component(patch.idx);
          break;
        case 'ADD_NET':
          sim.add_net(patch.net.idx, patch.net.value);
          break;
        case 'SET_NET_VALUE':
          sim.set_net_value(patch.netIdx, patch.value);
          break;
        // REMOVE_NET, CONNECT_PIN, DISCONNECT_PIN require full reinit — handled
        // by the store calling INIT with the new circuit instead.
      }
      postMessage({ type: 'PATCHED' });
      postMessage({ type: 'SIGNALS', signals: getSignals() });
      break;
    }

    // ── STEP ────────────────────────────────────────────────────────────────
    case 'STEP': {
      if (!sim) return;
      sim.step(msg.ticks ?? 1);
      postMessage({ type: 'SIGNALS', signals: getSignals() });
      break;
    }

    // ── CLOCK_TICK ──────────────────────────────────────────────────────────
    case 'CLOCK_TICK': {
      if (!sim) return;
      sim.clock_tick();
      postMessage({ type: 'SIGNALS', signals: getSignals() });
      break;
    }

    // ── SET_INPUT ───────────────────────────────────────────────────────────
    case 'SET_INPUT': {
      if (!sim) return;
      sim.set_input(msg.netIdx, msg.value);
      postMessage({ type: 'SIGNALS', signals: getSignals() });
      break;
    }

    // ── RESET ───────────────────────────────────────────────────────────────
    case 'RESET': {
      if (!sim) return;
      sim.reset();
      postMessage({ type: 'SIGNALS', signals: getSignals() });
      break;
    }

    // ── GET_SIGNALS ─────────────────────────────────────────────────────────
    case 'GET_SIGNALS': {
      if (!sim) return;
      postMessage({ type: 'SIGNALS', signals: getSignals() });
      break;
    }

    // ── GET_TRACES ──────────────────────────────────────────────────────────
    case 'GET_TRACES': {
      if (!sim) return;
      const labelsJson = JSON.stringify(msg.netLabels ?? []);
      const tracesJson = sim.get_traces_json(labelsJson);
      const traces     = JSON.parse(tracesJson);
      postMessage({ type: 'TRACES', traces });
      break;
    }

    default:
      postMessage({ type: 'ERROR', message: `Unknown message type: ${msg.type}` });
  }
}

// ── Helper ────────────────────────────────────────────────────────────────────

function getSignals() {
  if (!sim) return { net_values: [], tick: 0, clock_state: 0 };
  return JSON.parse(sim.get_signals_json());
}

// ── Start ─────────────────────────────────────────────────────────────────────

boot().catch(err => postMessage({ type: 'ERROR', message: String(err) }));
