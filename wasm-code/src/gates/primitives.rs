// ─── gates/primitives.rs ──────────────────────────────────────────────────────
//
// Evaluation logic for built-in (non-truth-table) gate kinds.
//
// All functions are pure: they read `net_values` for inputs and write outputs.
// ─────────────────────────────────────────────────────────────────────────────

use crate::types::{FlatComponent, GateKind, SigVal, sig_and, sig_or, sig_not, sig_xor, sig_xnor};
use super::{read_input, write_outputs};

pub fn evaluate_primitive(
    comp:       &FlatComponent,
    net_values: &mut Vec<SigVal>,
    kind:       GateKind,
) -> bool {
    let result = match kind {
        GateKind::And => {
            let mut acc = read_input(comp, net_values, 0);
            for i in 1..comp.inputs.len() {
                acc = sig_and(acc, read_input(comp, net_values, i));
            }
            vec![acc]
        }

        GateKind::Or => {
            let mut acc = read_input(comp, net_values, 0);
            for i in 1..comp.inputs.len() {
                acc = sig_or(acc, read_input(comp, net_values, i));
            }
            vec![acc]
        }

        GateKind::Not | GateKind::Buffer => {
            // Buffer uses the same path; Buffer skips the inversion step.
            let a = read_input(comp, net_values, 0);
            let out = if kind == GateKind::Buffer { a } else { sig_not(a) };
            vec![out]
        }

        GateKind::Nand => {
            let mut acc = read_input(comp, net_values, 0);
            for i in 1..comp.inputs.len() {
                acc = sig_and(acc, read_input(comp, net_values, i));
            }
            vec![sig_not(acc)]
        }

        GateKind::Nor => {
            let mut acc = read_input(comp, net_values, 0);
            for i in 1..comp.inputs.len() {
                acc = sig_or(acc, read_input(comp, net_values, i));
            }
            vec![sig_not(acc)]
        }

        GateKind::Xor => {
            let mut acc = read_input(comp, net_values, 0);
            for i in 1..comp.inputs.len() {
                acc = sig_xor(acc, read_input(comp, net_values, i));
            }
            vec![acc]
        }

        GateKind::Xnor => {
            let mut acc = read_input(comp, net_values, 0);
            for i in 1..comp.inputs.len() {
                acc = sig_xnor(acc, read_input(comp, net_values, i));
            }
            vec![acc]
        }

        GateKind::Mux16 => {
            let mut selected = 0usize;
            for i in 0..4 {
                let bit = read_input(comp, net_values, i);
                if bit > 1 { return write_outputs(comp, net_values, &[crate::types::UNKNOWN]); }
                selected = (selected << 1) | bit as usize;
            }
            vec![read_input(comp, net_values, 4 + selected)]
        }

        // All other kinds handled by the caller; return unchanged.
        _ => return false,
    };

    write_outputs(comp, net_values, &result)
}
