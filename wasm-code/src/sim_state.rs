// Placeholder module to mirror JS state map shape.
use serde::{Serialize, Deserialize};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ComponentState {
    pub q:        Option<Vec<u8>>,
    pub prev_clk: Option<u8>,
    pub counter:  Option<u64>,
    pub fifo:     Option<Vec<u8>>,
}

pub type StateMap = Vec<Option<ComponentState>>;

pub fn empty_state(count: usize) -> StateMap {
    vec![None; count]
}
