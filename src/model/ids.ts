import {
  mkComponentId, mkPinId, mkNetId, mkWireId, mkJunctionId,
  type ComponentId, type PinId, type NetId, type WireId, type JunctionId
} from './types.ts';

// Monotonic counter plus a per-session tag, so IDs created now never collide
// with IDs inside a circuit saved by an earlier session.
let _seq = 0;
const session = Math.random().toString(36).slice(2, 7);
const seq = () => `${session}${(++_seq).toString(36).padStart(4, '0')}`;

export const genComponentId = (): ComponentId => mkComponentId(`c_${seq()}`);
export const genPinId       = (): PinId       => mkPinId(`p_${seq()}`);
export const genNetId       = (): NetId       => mkNetId(`n_${seq()}`);
export const genWireId      = (): WireId      => mkWireId(`w_${seq()}`);
export const genJunctionId  = (): JunctionId  => mkJunctionId(`j_${seq()}`);

export const resetSeq = () => { _seq = 0; };
