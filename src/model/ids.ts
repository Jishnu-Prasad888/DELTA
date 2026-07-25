import {
  mkComponentId, mkPinId, mkNetId, mkWireId, mkJunctionId,
  type ComponentId, type PinId, type NetId, type WireId, type JunctionId
} from './types.ts';

// Deterministic, monotonic ID counters (reset per session)
let _seq = 0;
const seq = () => (++_seq).toString(36).padStart(4, '0');

export const genComponentId = (): ComponentId => mkComponentId(`c_${seq()}`);
export const genPinId       = (): PinId       => mkPinId(`p_${seq()}`);
export const genNetId       = (): NetId       => mkNetId(`n_${seq()}`);
export const genWireId      = (): WireId      => mkWireId(`w_${seq()}`);
export const genJunctionId  = (): JunctionId  => mkJunctionId(`j_${seq()}`);

export const resetSeq = () => { _seq = 0; };
