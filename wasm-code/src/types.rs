// ─── types.rs ─────────────────────────────────────────────────────────────────
//
// Mirrors the TypeScript FlatCircuit / FlatComponent / FlatNet wire protocol.
// All values cross the JS↔WASM boundary as plain JSON (via serde-wasm-bindgen).
//
// Extending the simulator:
//   1. Add a new variant to `GateKind`.
//   2. Implement evaluation logic in `gates/mod.rs`.
//   3. Re-export from `lib.rs` if needed on the JS side.
// ─────────────────────────────────────────────────────────────────────────────

use serde::{Deserialize, Serialize};

// ── Signal values ─────────────────────────────────────────────────────────────

/// Three-valued logic: Low (0), High (1), Unknown/X (2).
///
/// Using `u8` keeps arrays compact and avoids bool ambiguity for X states.
pub type SigVal = u8;
pub const LOW: SigVal     = 0;
pub const HIGH: SigVal    = 1;
pub const UNKNOWN: SigVal = 2;

/// Combine two unknown-aware signals with AND semantics.
pub fn sig_and(a: SigVal, b: SigVal) -> SigVal {
    match (a, b) {
        (LOW, _) | (_, LOW)   => LOW,
        (HIGH, HIGH)           => HIGH,
        _                      => UNKNOWN,
    }
}

/// Combine two unknown-aware signals with OR semantics.
pub fn sig_or(a: SigVal, b: SigVal) -> SigVal {
    match (a, b) {
        (HIGH, _) | (_, HIGH) => HIGH,
        (LOW, LOW)             => LOW,
        _                      => UNKNOWN,
    }
}

/// Invert an unknown-aware signal.
pub fn sig_not(a: SigVal) -> SigVal {
    match a {
        LOW  => HIGH,
        HIGH => LOW,
        _    => UNKNOWN,
    }
}

/// XOR two unknown-aware signals.
pub fn sig_xor(a: SigVal, b: SigVal) -> SigVal {
    match (a, b) {
        (UNKNOWN, _) | (_, UNKNOWN) => UNKNOWN,
        (x, y)                       => if x == y { LOW } else { HIGH },
    }
}

/// XNOR two unknown-aware signals.
pub fn sig_xnor(a: SigVal, b: SigVal) -> SigVal {
    sig_not(sig_xor(a, b))
}

// ── Gate kind enum ────────────────────────────────────────────────────────────

/// Every gate type the simulator knows about.
///
/// The numeric `repr` must stay stable across recompiles because the JS side
/// passes it as an integer in `FlatComponent::kind`.
///
/// # Extending
/// Add a new variant here **and** add an arm in `gates::evaluate_gate`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[repr(u8)]
pub enum GateKind {
    And    = 0,
    Or     = 1,
    Not    = 2,
    Input  = 3,
    Output = 4,
    Clock  = 5,
    Nand   = 6,
    Nor    = 7,
    Xor    = 8,
    Xnor   = 9,
    Buffer = 10,
    Dff    = 11,
    Tff    = 12,
    Jkff   = 13,
    Srff   = 14,
    Reg4   = 15,
    Shift4 = 16,
    Ctr4   = 17,
    Delay1 = 18,
    Mux16  = 19,
    SrNor  = 20,
    SrNand = 21,
    SrReg4 = 22,
    ShiftLeft4 = 23,
    Siso4  = 24,
    Piso4  = 25,
    Pipo4  = 26,
    Ctr4Down = 27,
    Ring4  = 28,
    Johnson4 = 29,
    Mod6   = 30,
    Delay4 = 31,
    NotDelay1 = 32,
    Custom = 255, // truth-table driven
}

impl GateKind {
    pub fn from_u8(v: u8) -> Self {
        match v {
            0   => Self::And,
            1   => Self::Or,
            2   => Self::Not,
            3   => Self::Input,
            4   => Self::Output,
            5   => Self::Clock,
            6   => Self::Nand,
            7   => Self::Nor,
            8   => Self::Xor,
            9   => Self::Xnor,
            10  => Self::Buffer,
            11  => Self::Dff,
            12  => Self::Tff,
            13  => Self::Jkff,
            14  => Self::Srff,
            15  => Self::Reg4,
            16  => Self::Shift4,
            17  => Self::Ctr4,
            18  => Self::Delay1,
            19  => Self::Mux16,
            20  => Self::SrNor,
            21  => Self::SrNand,
            22  => Self::SrReg4,
            23  => Self::ShiftLeft4,
            24  => Self::Siso4,
            25  => Self::Piso4,
            26  => Self::Pipo4,
            27  => Self::Ctr4Down,
            28  => Self::Ring4,
            29  => Self::Johnson4,
            30  => Self::Mod6,
            31  => Self::Delay4,
            32  => Self::NotDelay1,
            _   => Self::Custom,
        }
    }

    pub fn is_sequential(self) -> bool {
        matches!(
            self,
            Self::Dff | Self::Tff | Self::Jkff | Self::Srff |
            Self::Reg4 | Self::Shift4 | Self::Ctr4 | Self::Delay1 |
            Self::SrNor | Self::SrNand | Self::SrReg4 | Self::ShiftLeft4 |
            Self::Siso4 | Self::Piso4 | Self::Pipo4 | Self::Ctr4Down |
            Self::Ring4 | Self::Johnson4 | Self::Mod6 | Self::Delay4 |
            Self::NotDelay1
        )
    }
}

// ── Flat wire-protocol structs ────────────────────────────────────────────────

/// One component as serialised by the JS `graphToFlat` function.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FlatComponent {
    pub idx:    usize,
    pub kind:   u8,
    /// Indices into `FlatCircuit::nets`.  -1 means unconnected.
    pub inputs: Vec<i32>,
    pub output: Vec<i32>,
    /// Truth-table rows for `Custom` gates (row-major, row = input combo, col = output bit).
    #[serde(default)]
    pub truth_table: Vec<Vec<u8>>,
}

/// One net (electrical node) as serialised by the JS side.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FlatNet {
    pub idx:   usize,
    pub value: SigVal,
}

/// The whole circuit as a flat, index-based structure.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FlatCircuit {
    pub components: Vec<FlatComponent>,
    pub nets:       Vec<FlatNet>,
}

/// Full signals state returned to JS after each evaluation.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SimSignals {
    pub net_values:  Vec<SigVal>,
    pub tick:        u64,
    pub clock_state: SigVal,
}

// ── Timing trace ──────────────────────────────────────────────────────────────

/// A named trace consumed by the timing diagram.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SignalTrace {
    pub net_idx: usize,
    pub label:   String,
    /// Sampled values in tick order.
    pub values:  Vec<SigVal>,
}
