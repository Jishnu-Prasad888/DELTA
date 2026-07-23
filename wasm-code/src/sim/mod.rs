pub(crate) mod topo;

use crate::{
    gates::evaluate_gate,
    sim_state::{empty_state, ComponentState},
    timing::TimingBuffer,
    types::{FlatCircuit, FlatComponent, GateKind, SigVal, SimSignals, HIGH, LOW, UNKNOWN},
};

const MAX_PASSES: usize = 64;

pub struct Simulator {
    pub components: Vec<FlatComponent>,
    pub net_values: Vec<SigVal>,
    pub topo_order: Vec<usize>,
    pub tick: u64,
    pub clock_state: SigVal,
    pub overrides: Vec<(usize, SigVal)>,
    pub timing: TimingBuffer,
    pub component_state: Vec<Option<ComponentState>>,
}

impl Simulator {
    pub fn new(circuit: &FlatCircuit) -> Self {
        let net_count = circuit.nets.len();
        let mut net_values: Vec<SigVal> = circuit.nets.iter().map(|net| net.value.min(2)).collect();
        let max_ref = Self::max_net_ref(circuit);
        if net_count <= max_ref {
            net_values.resize(max_ref + 1, UNKNOWN);
        }

        let mut component_state = empty_state(circuit.components.len());
        for (index, component) in circuit.components.iter().enumerate() {
            component_state[index] = initial_component_state(component);
        }

        let mut simulator = Self {
            components: circuit.components.clone(),
            net_values,
            topo_order: topo::topological_order(circuit),
            tick: 0,
            clock_state: LOW,
            overrides: Vec::new(),
            timing: TimingBuffer::new(net_count.max(max_ref + 1)),
            component_state,
        };

        simulator.propagate();
        simulator
            .timing
            .record(simulator.tick, &simulator.net_values);
        simulator
    }

    fn max_net_ref(circuit: &FlatCircuit) -> usize {
        let mut max = 0usize;
        for component in &circuit.components {
            for &input in &component.inputs {
                if input >= 0 {
                    max = max.max(input as usize);
                }
            }
            for &output in &component.output {
                if output >= 0 {
                    max = max.max(output as usize);
                }
            }
        }
        max
    }

    pub fn step(&mut self, count: u32) {
        for _ in 0..count {
            self.tick += 1;
            self.apply_overrides();
            self.cycle();
            self.timing.record(self.tick, &self.net_values);
        }
    }

    pub fn clock_tick(&mut self) {
        self.clock_state = if self.clock_state == HIGH { LOW } else { HIGH };
        self.tick += 1;
        self.apply_overrides();
        self.cycle();
        self.timing.record(self.tick, &self.net_values);
    }

    pub fn set_input(&mut self, net_idx: usize, value: SigVal) {
        if net_idx < self.net_values.len() {
            self.net_values[net_idx] = value.min(1);
            self.cycle();
        }
    }

    pub fn reset(&mut self) {
        self.net_values.fill(UNKNOWN);
        self.tick = 0;
        self.clock_state = LOW;
        self.overrides.clear();
        self.component_state = self
            .components
            .iter()
            .map(initial_component_state)
            .collect();
        self.timing.clear(self.net_values.len());
        self.propagate();
        self.timing.record(0, &self.net_values);
    }

    pub fn signals(&self) -> SimSignals {
        SimSignals {
            net_values: self.net_values.clone(),
            tick: self.tick,
            clock_state: self.clock_state,
        }
    }

    pub fn rebuild_topo(&mut self) {
        let circuit = FlatCircuit {
            components: self.components.clone(),
            nets: Vec::new(),
        };
        self.topo_order = topo::topological_order(&circuit);
    }

    pub fn add_component(&mut self, component: FlatComponent) {
        for &net in component.inputs.iter().chain(component.output.iter()) {
            if net >= 0 {
                let index = net as usize;
                if index >= self.net_values.len() {
                    self.net_values.resize(index + 1, UNKNOWN);
                    self.timing.grow(index + 1);
                }
            }
        }
        self.component_state
            .push(initial_component_state(&component));
        self.components.push(component);
        self.rebuild_topo();
    }

    pub fn remove_component(&mut self, idx: usize) {
        if let Some(position) = self
            .components
            .iter()
            .position(|component| component.idx == idx)
        {
            self.components.remove(position);
            self.component_state.remove(position);
        }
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
            self.cycle();
        }
    }

    fn apply_overrides(&mut self) {
        let overrides = std::mem::take(&mut self.overrides);
        for (index, value) in overrides {
            if index < self.net_values.len() {
                self.net_values[index] = value;
            }
        }
    }

    fn cycle(&mut self) {
        self.propagate();
        self.update_sequential();
        self.propagate();
    }

    fn update_sequential(&mut self) {
        let sampled_nets = self.net_values.clone();
        let mut next_state = self.component_state.clone();

        for (index, component) in self.components.iter().enumerate() {
            let kind = GateKind::from_u8(component.kind);
            if !kind.is_sequential() {
                continue;
            }

            let state = self.component_state[index].clone().unwrap_or_default();
            let asynchronous = matches!(kind, GateKind::SrNor | GateKind::SrNand);
            let clock = if asynchronous { LOW } else { read_component_input(component, &sampled_nets, 0) };
            let should_update = asynchronous || (state.prev_clk.unwrap_or(LOW) == LOW && clock == HIGH);
            let mut updated = state.clone();
            updated.prev_clk = Some(clock);

            if should_update {
                let current_q = state
                    .q
                    .clone()
                    .unwrap_or_else(|| vec![LOW; component.output.len()]);
                let q = match kind {
                    GateKind::Dff => pair_outputs(
                        read_component_input(component, &sampled_nets, 1),
                        component.output.len(),
                    ),
                    GateKind::Tff => pair_outputs(
                        match read_component_input(component, &sampled_nets, 1) {
                            LOW => current_q.first().copied().unwrap_or(LOW),
                            HIGH => invert_bit(current_q.first().copied().unwrap_or(LOW)),
                            _ => UNKNOWN,
                        },
                        component.output.len(),
                    ),
                    GateKind::Jkff => {
                        let j = read_component_input(component, &sampled_nets, 1);
                        let k = read_component_input(component, &sampled_nets, 2);
                        let current = current_q.first().copied().unwrap_or(LOW);
                        pair_outputs(
                            match (j, k) {
                                (LOW, LOW) => current,
                                (LOW, HIGH) => LOW,
                                (HIGH, LOW) => HIGH,
                                (HIGH, HIGH) => invert_bit(current),
                                _ => UNKNOWN,
                            },
                            component.output.len(),
                        )
                    }
                    GateKind::Srff => {
                        let set = read_component_input(component, &sampled_nets, 1);
                        let reset = read_component_input(component, &sampled_nets, 2);
                        let current = current_q.first().copied().unwrap_or(LOW);
                        pair_outputs(sr_value(set, reset, current), component.output.len())
                    }
                    GateKind::SrNor => {
                        let set = read_component_input(component, &sampled_nets, 0);
                        let reset = read_component_input(component, &sampled_nets, 1);
                        pair_outputs(
                            sr_value(set, reset, current_q.first().copied().unwrap_or(LOW)),
                            component.output.len(),
                        )
                    }
                    GateKind::SrNand => {
                        let set = read_component_input(component, &sampled_nets, 0);
                        let reset = read_component_input(component, &sampled_nets, 1);
                        let current = current_q.first().copied().unwrap_or(LOW);
                        pair_outputs(
                            match (set, reset) {
                                (HIGH, HIGH) => current,
                                (LOW, HIGH) => HIGH,
                                (HIGH, LOW) => LOW,
                                _ => UNKNOWN,
                            },
                            component.output.len(),
                        )
                    }
                    GateKind::Reg4 => (1..=4)
                        .map(|input| read_component_input(component, &sampled_nets, input))
                        .collect(),
                    GateKind::SrReg4 => (0..4)
                        .map(|bit| {
                            let set = read_component_input(component, &sampled_nets, bit + 1);
                            let reset = read_component_input(component, &sampled_nets, bit + 5);
                            sr_value(set, reset, current_q.get(bit).copied().unwrap_or(LOW))
                        })
                        .collect(),
                    GateKind::Shift4 => vec![
                        read_component_input(component, &sampled_nets, 1),
                        current_q.first().copied().unwrap_or(LOW),
                        current_q.get(1).copied().unwrap_or(LOW),
                        current_q.get(2).copied().unwrap_or(LOW),
                    ],
                    GateKind::ShiftLeft4 => vec![
                        current_q.get(1).copied().unwrap_or(LOW),
                        current_q.get(2).copied().unwrap_or(LOW),
                        current_q.get(3).copied().unwrap_or(LOW),
                        read_component_input(component, &sampled_nets, 1),
                    ],
                    GateKind::Siso4 => {
                        let fifo = state.fifo.clone().unwrap_or_else(|| vec![LOW; 4]);
                        updated.fifo = Some(vec![
                            read_component_input(component, &sampled_nets, 1),
                            fifo[0], fifo[1], fifo[2],
                        ]);
                        vec![fifo[3]]
                    }
                    GateKind::Piso4 => {
                        let fifo = state.fifo.clone().unwrap_or_else(|| vec![LOW; 4]);
                        if read_component_input(component, &sampled_nets, 1) == LOW {
                            let loaded: Vec<SigVal> = (2..=5)
                                .map(|input| read_component_input(component, &sampled_nets, input))
                                .collect();
                            let output = loaded[0];
                            updated.fifo = Some(loaded);
                            vec![output]
                        } else {
                            updated.fifo = Some(vec![fifo[1], fifo[2], fifo[3], LOW]);
                            vec![fifo[0]]
                        }
                    }
                    GateKind::Pipo4 => {
                        if read_component_input(component, &sampled_nets, 1) == LOW {
                            (2..=5)
                                .map(|input| read_component_input(component, &sampled_nets, input))
                                .collect()
                        } else {
                            current_q
                        }
                    }
                    GateKind::Ctr4 => {
                        let count = (state.counter.unwrap_or(0) + 1) % 16;
                        updated.counter = Some(count);
                        counter_bits(count, 4)
                    }
                    GateKind::Ctr4Down => {
                        let count = (state.counter.unwrap_or(0) + 15) % 16;
                        updated.counter = Some(count);
                        counter_bits(count, 4)
                    }
                    GateKind::Ring4 => {
                        if current_q.iter().all(|value| *value != HIGH) {
                            vec![HIGH, LOW, LOW, LOW]
                        } else {
                            vec![current_q[3], current_q[0], current_q[1], current_q[2]]
                        }
                    }
                    GateKind::Johnson4 => vec![
                        invert_bit(current_q.get(3).copied().unwrap_or(LOW)),
                        current_q.first().copied().unwrap_or(LOW),
                        current_q.get(1).copied().unwrap_or(LOW),
                        current_q.get(2).copied().unwrap_or(LOW),
                    ],
                    GateKind::Mod6 => {
                        let count = (state.counter.unwrap_or(0) + 1) % 6;
                        updated.counter = Some(count);
                        counter_bits(count, 3)
                    }
                    GateKind::Delay1 => {
                        let incoming = read_component_input(component, &sampled_nets, 1);
                        let delayed = state
                            .fifo
                            .as_ref()
                            .and_then(|fifo| fifo.first())
                            .copied()
                            .unwrap_or(LOW);
                        updated.fifo = Some(vec![incoming]);
                        vec![delayed]
                    }
                    GateKind::Delay4 => {
                        let mut fifo = state.fifo.clone().unwrap_or_else(|| vec![LOW; 4]);
                        let delayed = fifo.remove(0);
                        fifo.push(read_component_input(component, &sampled_nets, 1));
                        updated.fifo = Some(fifo);
                        vec![delayed]
                    }
                    GateKind::NotDelay1 => {
                        let delayed = state
                            .fifo
                            .as_ref()
                            .and_then(|fifo| fifo.first())
                            .copied()
                            .unwrap_or(HIGH);
                        updated.fifo = Some(vec![invert_bit(read_component_input(component, &sampled_nets, 1))]);
                        vec![delayed]
                    }
                    _ => current_q,
                };
                updated.q = Some(q);
            }

            next_state[index] = Some(updated);
        }

        self.component_state = next_state;
    }

    fn propagate(&mut self) {
        for _ in 0..MAX_PASSES {
            let mut changed = false;
            for &component_index in &self.topo_order {
                let Some(component) = self.components.get(component_index).cloned() else {
                    continue;
                };
                let kind = GateKind::from_u8(component.kind);
                let component_changed = if kind.is_sequential() {
                    let outputs = self
                        .component_state
                        .get(component_index)
                        .and_then(|state| state.as_ref())
                        .and_then(|state| state.q.as_deref())
                        .unwrap_or(&[]);
                    write_component_outputs(&component, &mut self.net_values, outputs)
                } else {
                    evaluate_gate(&component, &mut self.net_values, self.clock_state)
                };
                changed |= component_changed;
            }
            if !changed {
                break;
            }
        }
    }
}

fn initial_component_state(component: &FlatComponent) -> Option<ComponentState> {
    let kind = GateKind::from_u8(component.kind);
    if !kind.is_sequential() {
        return None;
    }
    let q = if matches!(kind, GateKind::Dff | GateKind::Tff | GateKind::Jkff | GateKind::Srff | GateKind::SrNor | GateKind::SrNand) && component.output.len() > 1 {
        vec![LOW, HIGH]
    } else {
        vec![LOW; component.output.len()]
    };
    let fifo = match kind {
        GateKind::Siso4 | GateKind::Piso4 | GateKind::Delay4 => Some(vec![LOW; 4]),
        GateKind::Delay1 => Some(vec![LOW]),
        GateKind::NotDelay1 => Some(vec![HIGH]),
        _ => None,
    };
    Some(ComponentState {
        q: Some(q),
        prev_clk: Some(LOW),
        counter: if matches!(kind, GateKind::Ctr4 | GateKind::Ctr4Down | GateKind::Mod6) {
            Some(0)
        } else {
            None
        },
        fifo,
    })
}

fn read_component_input(component: &FlatComponent, nets: &[SigVal], input: usize) -> SigVal {
    component
        .inputs
        .get(input)
        .and_then(|index| {
            if *index < 0 {
                None
            } else {
                nets.get(*index as usize)
            }
        })
        .copied()
        .unwrap_or(UNKNOWN)
}

fn write_component_outputs(
    component: &FlatComponent,
    nets: &mut [SigVal],
    values: &[SigVal],
) -> bool {
    let mut changed = false;
    for (position, output) in component.output.iter().enumerate() {
        if *output < 0 {
            continue;
        }
        if let Some(slot) = nets.get_mut(*output as usize) {
            let value = values.get(position).copied().unwrap_or(UNKNOWN);
            if *slot != value {
                *slot = value;
                changed = true;
            }
        }
    }
    changed
}

fn invert_bit(value: SigVal) -> SigVal {
    match value {
        LOW => HIGH,
        HIGH => LOW,
        _ => UNKNOWN,
    }
}

fn pair_outputs(value: SigVal, output_count: usize) -> Vec<SigVal> {
    if output_count > 1 {
        vec![value, invert_bit(value)]
    } else {
        vec![value]
    }
}

fn counter_bits(value: u64, width: usize) -> Vec<SigVal> {
    (0..width)
        .map(|bit| ((value >> (width - bit - 1)) & 1) as SigVal)
        .collect()
}

fn sr_value(set: SigVal, reset: SigVal, current: SigVal) -> SigVal {
    match (set, reset) {
        (LOW, LOW) => current,
        (LOW, HIGH) => LOW,
        (HIGH, LOW) => HIGH,
        _ => UNKNOWN,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::{FlatNet, GateKind};

    fn component(idx: usize, kind: GateKind, inputs: Vec<i32>, output: Vec<i32>) -> FlatComponent {
        FlatComponent {
            idx,
            kind: kind as u8,
            inputs,
            output,
            truth_table: Vec::new(),
        }
    }

    fn circuit(components: Vec<FlatComponent>, net_count: usize) -> FlatCircuit {
        FlatCircuit {
            components,
            nets: (0..net_count)
                .map(|idx| FlatNet { idx, value: LOW })
                .collect(),
        }
    }

    #[test]
    fn dff_samples_only_on_rising_edges() {
        let mut simulator = Simulator::new(&circuit(
            vec![
                component(0, GateKind::Clock, vec![], vec![0]),
                component(1, GateKind::Input, vec![], vec![1]),
                component(2, GateKind::Dff, vec![0, 1], vec![2]),
            ],
            3,
        ));

        simulator.set_input(1, HIGH);
        simulator.clock_tick();
        assert_eq!(simulator.net_values[2], HIGH);
        simulator.clock_tick();
        simulator.set_input(1, LOW);
        assert_eq!(simulator.net_values[2], HIGH);
        simulator.clock_tick();
        assert_eq!(simulator.net_values[2], LOW);
    }

    #[test]
    fn jk_toggles_and_counter_wraps() {
        let mut simulator = Simulator::new(&circuit(
            vec![
                component(0, GateKind::Clock, vec![], vec![0]),
                component(1, GateKind::Input, vec![], vec![1]),
                component(2, GateKind::Input, vec![], vec![2]),
                component(3, GateKind::Jkff, vec![0, 1, 2], vec![3]),
                component(4, GateKind::Ctr4, vec![0], vec![4, 5, 6, 7]),
            ],
            8,
        ));

        simulator.set_input(1, HIGH);
        simulator.set_input(2, HIGH);
        simulator.clock_tick();
        assert_eq!(simulator.net_values[3], HIGH);
        simulator.clock_tick();
        simulator.clock_tick();
        assert_eq!(simulator.net_values[3], LOW);

        for _ in 0..28 {
            simulator.clock_tick();
        }
        assert_eq!(&simulator.net_values[4..8], &[LOW, LOW, LOW, LOW]);
    }

    #[test]
    fn shift_register_and_delay_follow_golden_sequence() {
        let mut simulator = Simulator::new(&circuit(
            vec![
                component(0, GateKind::Clock, vec![], vec![0]),
                component(1, GateKind::Input, vec![], vec![1]),
                component(2, GateKind::Shift4, vec![0, 1], vec![2, 3, 4, 5]),
                component(3, GateKind::Delay1, vec![0, 1], vec![6]),
            ],
            7,
        ));

        simulator.set_input(1, HIGH);
        simulator.clock_tick();
        assert_eq!(&simulator.net_values[2..6], &[HIGH, LOW, LOW, LOW]);
        assert_eq!(simulator.net_values[6], LOW);
        simulator.clock_tick();
        simulator.set_input(1, LOW);
        simulator.clock_tick();
        assert_eq!(&simulator.net_values[2..6], &[LOW, HIGH, LOW, LOW]);
        assert_eq!(simulator.net_values[6], HIGH);
    }

    #[test]
    fn asynchronous_sr_latches_apply_active_levels() {
        let mut nor = Simulator::new(&circuit(
            vec![
                component(0, GateKind::Input, vec![], vec![0]),
                component(1, GateKind::Input, vec![], vec![1]),
                component(2, GateKind::SrNor, vec![0, 1], vec![2, 3]),
            ],
            4,
        ));
        nor.set_input(0, HIGH);
        assert_eq!(&nor.net_values[2..4], &[HIGH, LOW]);
        nor.set_input(0, LOW);
        nor.set_input(1, HIGH);
        assert_eq!(&nor.net_values[2..4], &[LOW, HIGH]);

        let mut nand = Simulator::new(&circuit(
            vec![
                component(0, GateKind::Input, vec![], vec![0]),
                component(1, GateKind::Input, vec![], vec![1]),
                component(2, GateKind::SrNand, vec![0, 1], vec![2, 3]),
            ],
            4,
        ));
        nand.set_input(1, HIGH);
        nand.set_input(0, LOW);
        assert_eq!(&nand.net_values[2..4], &[HIGH, LOW]);
    }
}
