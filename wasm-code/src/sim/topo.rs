use std::collections::{HashMap, HashSet, VecDeque};
use crate::types::{FlatCircuit, GateKind};

pub fn topological_order(circuit: &FlatCircuit) -> Vec<usize> {
    let n = circuit.components.len();
    if n == 0 { return Vec::new(); }

    let mut net_drivers: HashMap<usize, Vec<usize>> = HashMap::new();
    for (ci, comp) in circuit.components.iter().enumerate() {
        for &out in &comp.output {
            if out >= 0 {
                net_drivers.entry(out as usize).or_default().push(ci);
            }
        }
    }

    let mut in_degree: Vec<usize>      = vec![0; n];
    let mut adj:       Vec<Vec<usize>> = vec![Vec::new(); n];

    for (ci, comp) in circuit.components.iter().enumerate() {
        let mut seen: HashSet<usize> = HashSet::new();
        for &inp in &comp.inputs {
            if inp >= 0 {
                if let Some(drivers) = net_drivers.get(&(inp as usize)) {
                    for &driver_ci in drivers {
                        if driver_ci != ci && seen.insert(driver_ci) {
                            adj[driver_ci].push(ci);
                            in_degree[ci] += 1;
                        }
                    }
                }
            }
        }
    }

    let mut queue: VecDeque<usize> = VecDeque::new();

// Pass 1: Input and Clock sources always go first
for (ci, comp) in circuit.components.iter().enumerate() {
    let kind = GateKind::from_u8(comp.kind);
    if matches!(kind, GateKind::Input | GateKind::Clock) {
        queue.push_back(ci);  // push_back is fine, order between inputs doesn't matter
    }
}

// Pass 2: everything else with no dependencies
for (ci, comp) in circuit.components.iter().enumerate() {
    let kind = GateKind::from_u8(comp.kind);
    if !matches!(kind, GateKind::Input | GateKind::Clock) && in_degree[ci] == 0 {
        queue.push_back(ci);
    }
}

    let mut order: Vec<usize> = Vec::with_capacity(n);
    while let Some(ci) = queue.pop_front() {
        order.push(ci);
        for &dep in &adj[ci] {
            in_degree[dep] = in_degree[dep].saturating_sub(1);
            if in_degree[dep] == 0 {
                queue.push_back(dep);
            }
        }
    }

    if order.len() < n {
        for ci in 0..n {
            if !order.contains(&ci) {
                order.push(ci);
            }
        }
    }

    order
}