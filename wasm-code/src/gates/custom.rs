// ─── gates/custom.rs ──────────────────────────────────────────────────────────
//
// Truth-table evaluation for user-defined (custom) components.
//
// The JS side passes `truth_table` as a Vec<Vec<u8>> embedded inside the
// FlatComponent.  Layout:
//
//   truth_table[row_index][output_bit_index]
//
// where `row_index` is the decimal value of the concatenated input bits
// (MSB-first, matching the `AddComponentModal` truth-table widget).
//
// If any input is UNKNOWN the output is also UNKNOWN.
// ─────────────────────────────────────────────────────────────────────────────

use crate::types::{FlatComponent, SigVal, UNKNOWN};
use super::{read_input, write_outputs};

pub fn evaluate_custom(comp: &FlatComponent, net_values: &mut Vec<SigVal>) -> bool {
    let n_inputs = comp.inputs.len();

    // Collect input values; bail out immediately on any unknown.
    let mut row_idx: usize = 0;
    for i in 0..n_inputs {
        let v = read_input(comp, net_values, i);
        if v == UNKNOWN {
            // All outputs → UNKNOWN
            let unknowns: Vec<SigVal> = vec![UNKNOWN; comp.output.len()];
            return write_outputs(comp, net_values, &unknowns);
        }
        row_idx = (row_idx << 1) | (v as usize);
    }

    // Look up the truth-table row.
    let outputs: Vec<SigVal> = match comp.truth_table.get(row_idx) {
        Some(row) => row.iter().map(|&b| if b == 0 { 0 } else if b == 1 { 1 } else { UNKNOWN }).collect(),
        None      => vec![UNKNOWN; comp.output.len()],
    };

    write_outputs(comp, net_values, &outputs)
}
