pub(crate) mod topo;

use crate::{
    gates::evaluate_gate,
    timing::TimingBuffer,
    types::{FlatCircuit, FlatComponent, GateKind, SimSignals, SigVal, HIGH, LOW, UNKNOWN},
    sim_state::{ComponentState, empty_state},
};

const MAX_PASSES: usize = 64;

pub struct Simulator {
    pub components:  Vec<FlatComponent>,
    pub net_values:  Vec<SigVal>,
    pub topo_order:  Vec<usize>,
    pub tick:        u64,
    pub clock_state: SigVal,
    pub input_nets:  Vec<usize>,
    pub overrides:   Vec<(usize, SigVal)>,
    pub timing:      TimingBuffer,
    // Placeholder for future stateful components
    pub component_state: Vec<Option<ComponentState>>,
}

impl Simulator {
    pub fn new(circuit: &FlatCircuit) -> Self {
        let net_count  = circuit.nets.len();
        let mut net_values: Vec<SigVal> = circuit
            .nets
            .iter()
            .map(|n| n.value.min(2))
            .collect();

        let max_ref = Self::max_net_ref(circuit);
        if net_count <= max_ref {
            net_values.resize(max_ref + 1, UNKNOWN);
        }

        let topo_order = topo::topological_order(circuit);

        let input_nets = circuit
            .components
            .iter()
            .filter(|c| GateKind::from_u8(c.kind) == GateKind::Input)
            .flat_map(|c| c.output.iter().filter(|&&o| o >= 0).map(|&o| o as usize))
            .collect();

        let components = circuit.components.clone();

        let mut sim = Self {
            components,
            net_values,
            topo_order,
            tick:        0,
            clock_state: LOW,
            input_nets,
            overrides:   Vec::new(),
            timing:      TimingBuffer::new(net_count.max(max_ref + 1)),
            component_state: empty_state(circuit.components.len()),
        };

        sim.propagate();
        sim.timing.record(sim.tick, &sim.net_values);
        sim
    }

    fn max_net_ref(circuit: &FlatCircuit) -> usize {
        let mut max = 0usize;
        for c in &circuit.components {
            for &i in &c.inputs { if i >= 0 { max = max.max(i as usize); } }
            for &o in &c.output { if o >= 0 { max = max.max(o as usize); } }
        }
        max
    }

    pub fn step(&mut self, n: u32) {
        for _ in 0..n {
            self.tick += 1;
            self.apply_overrides();
            self.propagate();
            self.timing.record(self.tick, &self.net_values);
        }
    }

    pub fn clock_tick(&mut self) {
        self.clock_state = if self.clock_state == HIGH { LOW } else { HIGH };
        self.tick += 1;
        self.apply_overrides();
        self.propagate();
        self.timing.record(self.tick, &self.net_values);
    }

    pub fn set_input(&mut self, net_idx: usize, value: SigVal) {
        self.overrides.push((net_idx, value.min(1)));
    }

    pub fn reset(&mut self) {
        self.net_values.fill(UNKNOWN);
        self.tick        = 0;
        self.clock_state = LOW;
        self.overrides.clear();
        self.timing.clear(self.net_values.len());
        self.propagate();
        self.timing.record(0, &self.net_values);
    }

    pub fn signals(&self) -> SimSignals {
        SimSignals {
            net_values:  self.net_values.clone(),
            tick:        self.tick,
            clock_state: self.clock_state,
        }
    }

    pub fn rebuild_topo(&mut self) {
        let dummy = FlatCircuit {
            components: self.components.clone(),
            nets:       Vec::new(),
        };
        self.topo_order = topo::topological_order(&dummy);
    }

    pub fn add_component(&mut self, comp: FlatComponent) {
        for &i in comp.inputs.iter().chain(comp.output.iter()) {
            if i >= 0 {
                let idx = i as usize;
                if idx >= self.net_values.len() {
                    self.net_values.resize(idx + 1, UNKNOWN);
                    self.timing.grow(idx + 1);
                }
            }
        }
        self.components.push(comp);
        self.rebuild_topo();
    }

    pub fn remove_component(&mut self, idx: usize) {
        self.components.retain(|c| c.idx != idx);
        self.rebuild_topo();
    }

    pub fn add_net(&mut self, idx: usize, value: SigVal) {
        if idx >= self.net_values.len() {
            self.net_values.resize(idx + 1, UNKNOWN);
            self.timing.grow(idx + 1);
        }
        self.net_values[idx] = value;
    }

    pub fn set_net_value(&mut self, net_idx: usize, value: SigVal) {
        if net_idx < self.net_values.len() {
            self.net_values[net_idx] = value;
        }
    }

    fn apply_overrides(&mut self) {
        let overrides = std::mem::take(&mut self.overrides);
        for (idx, val) in overrides {
            if idx < self.net_values.len() {
                self.net_values[idx] = val;
            }
        }
    }

    fn propagate(&mut self) {
        for _pass in 0..MAX_PASSES {
            let mut changed = false;
            let order: Vec<usize> = self.topo_order.clone();
            for &comp_idx in &order {
                if let Some(comp) = self.components.get(comp_idx) {
                    let comp = comp.clone();
                    if evaluate_gate(&comp, &mut self.net_values, self.clock_state) {
                        changed = true;
                    }
                }
            }
            if !changed { break; }
        }
    }
}
