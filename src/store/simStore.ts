/**
 * store/simStore.ts
 *
 * Shim — re-exports everything from the WASM-backed store.
 *
 * Every file in the project already imports from '../store/simStore'.
 * This file means NOTHING else needs its import path changed.
 * The WASM store is the single source of truth.
 */
export { useSimStore } from './simStore-wasm';
export type { SimState, SimActions } from './simStore-wasm';
