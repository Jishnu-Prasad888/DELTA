use crate::types::{SignalTrace, SigVal, UNKNOWN};

const MAX_TICKS: usize = 512;

pub struct TimingBuffer {
    snapshots: Vec<Vec<SigVal>>,
    head:      usize,
    count:     usize,
    net_count: usize,
    base_tick: u64,
}

impl TimingBuffer {
    pub fn new(net_count: usize) -> Self {
        Self {
            snapshots: vec![vec![UNKNOWN; net_count]; MAX_TICKS],
            head:      0,
            count:     0,
            net_count,
            base_tick: 0,
        }
    }

    pub fn grow(&mut self, new_net_count: usize) {
        if new_net_count <= self.net_count { return; }
        for snap in &mut self.snapshots {
            snap.resize(new_net_count, UNKNOWN);
        }
        self.net_count = new_net_count;
    }

    pub fn clear(&mut self, net_count: usize) {
        self.net_count = net_count;
        self.snapshots = vec![vec![UNKNOWN; net_count]; MAX_TICKS];
        self.head      = 0;
        self.count     = 0;
        self.base_tick = 0;
    }

    pub fn record(&mut self, _tick: u64, net_values: &[SigVal]) {
        let slot = (self.head + self.count) % MAX_TICKS;
        let snap = &mut self.snapshots[slot];
        let copy_len = net_values.len().min(self.net_count);
        snap[..copy_len].copy_from_slice(&net_values[..copy_len]);
        for v in snap[copy_len..self.net_count].iter_mut() { *v = UNKNOWN; }

        if self.count < MAX_TICKS {
            self.count += 1;
        } else {
            self.base_tick += 1;
            self.head = (self.head + 1) % MAX_TICKS;
        }
    }

    pub fn get_traces(&self, net_labels: &[(usize, String)]) -> Vec<SignalTrace> {
        let mut traces: Vec<SignalTrace> = net_labels
            .iter()
            .map(|(idx, label)| SignalTrace {
                net_idx: *idx,
                label:   label.clone(),
                values:  Vec::with_capacity(self.count),
            })
            .collect();

        for tick_i in 0..self.count {
            let slot = (self.head + tick_i) % MAX_TICKS;
            let snap = &self.snapshots[slot];
            for (trace, (net_idx, _)) in traces.iter_mut().zip(net_labels.iter()) {
                let v = snap.get(*net_idx).copied().unwrap_or(UNKNOWN);
                trace.values.push(v);
            }
        }

        traces
    }

    pub fn len(&self) -> usize { self.count }
    pub fn base_tick(&self) -> u64 { self.base_tick }
}