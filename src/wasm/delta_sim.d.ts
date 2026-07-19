/* tslint:disable */
/* eslint-disable */
/**
* Compute the stable evaluation order for a circuit and return it as JSON.
* Useful for debugging topo-sort issues from the browser console.
* @param {string} circuit_json
* @returns {string}
*/
export function debug_topo_order(circuit_json: string): string;
/**
* Parse a `FlatCircuit` JSON, validate it, and return a diagnostic string.
* Useful for pre-flight checks from the JS side before calling `from_json`.
* @param {string} json
* @returns {string}
*/
export function validate_circuit_json(json: string): string;
/**
*/
export class DeltaSim {
  free(): void;
/**
* Toggle the global clock rail and propagate.
*/
  clock_tick(): void;
/**
* How many ticks are stored in the timing buffer.
* @returns {number}
*/
  timing_len(): number;
/**
* Override a net value directly (e.g. when the user toggles an INPUT).
* @param {number} net_idx
* @param {number} value
*/
  set_net_value(net_idx: number, value: number): void;
/**
* Return the raw `net_values` array as a JS `Uint8Array` (zero-copy view).
*
* Useful for high-frequency polling without JSON overhead.
* @returns {Uint8Array}
*/
  get_net_values(): Uint8Array;
/**
* Return timing traces as a JSON string.
*
* `net_labels_json`: JSON array of `[netIdx, label]` pairs.
*
* Payload: `SignalTrace[]` – see `types::SignalTrace`.
* @param {string} net_labels_json
* @returns {string}
*/
  get_traces_json(net_labels_json: string): string;
/**
* Return the current signals as a JSON string.
*
* Payload: `{ net_values: number[], tick: number, clock_state: number }`
* @returns {string}
*/
  get_signals_json(): string;
/**
* Remove the component with the given `idx` field.
* @param {number} idx
*/
  remove_component(idx: number): void;
/**
* Oldest absolute tick in the timing buffer.
* @returns {bigint}
*/
  timing_base_tick(): bigint;
/**
* Add a new component (JSON-serialised `FlatComponent`).
* @param {string} comp_json
*/
  add_component_json(comp_json: string): void;
/**
* Advance the simulation by `n` ticks (combinational propagation each).
* @param {number} n
*/
  step(n: number): void;
/**
* Reset the entire simulation to the initial unknown state.
*/
  reset(): void;
/**
* Register a new net at `idx` with an initial value.
* @param {number} idx
* @param {number} value
*/
  add_net(idx: number, value: number): void;
/**
* Construct from a JSON-serialised `FlatCircuit`.
*
* Call this once when the worker receives `INIT`.
* @param {string} circuit_json
*/
  constructor(circuit_json: string);
/**
* Force a net driven by an INPUT gate to the given value (0 or 1).
*
* Changes take effect on the *next* `step()` or `clock_tick()`.
* Call `step(0)` after `set_input` if you want immediate propagation.
* @param {number} net_idx
* @param {number} value
*/
  set_input(net_idx: number, value: number): void;
/**
* Current clock state (0 = LOW, 1 = HIGH).
*/
  readonly clock_state: number;
/**
* Current tick counter.
*/
  readonly tick: bigint;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
  readonly memory: WebAssembly.Memory;
  readonly __wbg_deltasim_free: (a: number) => void;
  readonly debug_topo_order: (a: number, b: number, c: number) => void;
  readonly deltasim_add_component_json: (a: number, b: number, c: number, d: number) => void;
  readonly deltasim_add_net: (a: number, b: number, c: number) => void;
  readonly deltasim_clock_state: (a: number) => number;
  readonly deltasim_clock_tick: (a: number) => void;
  readonly deltasim_from_json: (a: number, b: number, c: number) => void;
  readonly deltasim_get_net_values: (a: number, b: number) => void;
  readonly deltasim_get_signals_json: (a: number, b: number) => void;
  readonly deltasim_get_traces_json: (a: number, b: number, c: number, d: number) => void;
  readonly deltasim_remove_component: (a: number, b: number) => void;
  readonly deltasim_reset: (a: number) => void;
  readonly deltasim_set_input: (a: number, b: number, c: number) => void;
  readonly deltasim_set_net_value: (a: number, b: number, c: number) => void;
  readonly deltasim_step: (a: number, b: number) => void;
  readonly deltasim_tick: (a: number) => number;
  readonly deltasim_timing_base_tick: (a: number) => number;
  readonly deltasim_timing_len: (a: number) => number;
  readonly validate_circuit_json: (a: number, b: number, c: number) => void;
  readonly __wbindgen_add_to_stack_pointer: (a: number) => number;
  readonly __wbindgen_malloc: (a: number, b: number) => number;
  readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
  readonly __wbindgen_free: (a: number, b: number, c: number) => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;
/**
* Instantiates the given `module`, which can either be bytes or
* a precompiled `WebAssembly.Module`.
*
* @param {SyncInitInput} module
*
* @returns {InitOutput}
*/
export function initSync(module: SyncInitInput): InitOutput;

/**
* If `module_or_path` is {RequestInfo} or {URL}, makes a request and
* for everything else, calls `WebAssembly.instantiate` directly.
*
* @param {InitInput | Promise<InitInput>} module_or_path
*
* @returns {Promise<InitOutput>}
*/
export default function __wbg_init (module_or_path?: InitInput | Promise<InitInput>): Promise<InitOutput>;
