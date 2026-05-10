mod primitives;
mod custom;

pub use custom::evaluate_custom;
pub use primitives::evaluate_primitive;

use crate::types::{FlatComponent, GateKind, SigVal, UNKNOWN};

pub fn evaluate_gate(
    comp:        &FlatComponent,
    net_values:  &mut Vec<SigVal>,
    clock_state: SigVal,
) -> bool {
    let kind = GateKind::from_u8(comp.kind);

    match kind {
        GateKind::Clock => {
            write_outputs(comp, net_values, &[clock_state])
        }
        GateKind::Input => {
            false
        }
        GateKind::Output => {
            let v = read_input(comp, net_values, 0);
            write_outputs(comp, net_values, &[v])
        }
        GateKind::Custom => {
            evaluate_custom(comp, net_values)
        }
        _ => {
            evaluate_primitive(comp, net_values, kind)
        }
    }
}

pub(crate) fn read_input(comp: &FlatComponent, net_values: &[SigVal], n: usize) -> SigVal {
    comp.inputs
        .get(n)
        .and_then(|&idx| if idx < 0 { None } else { net_values.get(idx as usize) })
        .copied()
        .unwrap_or(UNKNOWN)
}

pub(crate) fn write_outputs(
    comp:       &FlatComponent,
    net_values: &mut Vec<SigVal>,
    values:     &[SigVal],
) -> bool {
    let mut changed = false;
    for (i, &val) in values.iter().enumerate() {
        if let Some(&out_idx) = comp.output.get(i) {
            if out_idx >= 0 {
                let slot = &mut net_values[out_idx as usize];
                if *slot != val {
                    *slot   = val;
                    changed = true;
                }
            }
        }
    }
    changed
}