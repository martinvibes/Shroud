// A TapeOut netlist interpreter that runs inside a proof.
//
// It evaluates a TAP-02 circuit made only of NAND records, with the netlist supplied as data.
// One compiled circuit can therefore run any small TapeOut chip: the verifying contract reads
// the chip's netlist from the TapeOut processor and passes it in as public inputs, so a proof
// is only valid for that exact on-chain chip.
//
// TAP-02 signal numbering (github.com/TapeOutProtocol/TAPs, TAP-02 §2-§4):
//   signal 0 = constant 0, signal 1 = constant 1,
//   signals 2 .. 2+n_in-1 = the inputs,
//   then one new signal per gate, in order. The outputs are the last n_out signals.
// A NAND may only read signals that already exist.

/// Most inputs a chip may have.
pub global MAX_IN: u32 = 16;
/// Most NAND gates a chip may have.
pub global MAX_GATES: u32 = 128;
/// Most outputs a chip may have.
pub global MAX_OUT: u32 = 8;
global MAX_SIGNALS: u32 = 146; // 2 + MAX_IN + MAX_GATES

/// The two 24-bit halves of a gate word, worked out outside the proof. `unpack_gate` checks them.
unconstrained fn split_gate(word: Field) -> (u32, u32) {
    let v = word as u64;
    ((v & 0xFFFFFF) as u32, (v >> 24) as u32)
}

/// Split a packed gate word into its two signal indices.
/// The word is `a + b * 2^24`, where `a` and `b` are the gate's 24-bit operands.
fn unpack_gate(word: Field) -> (u32, u32) {
    // Safety: both halves are range checked and must recombine to the word, so they are unique.
    let (a, b) = unsafe { split_gate(word) };
    (a as Field).assert_max_bit_size::<24>();
    (b as Field).assert_max_bit_size::<24>();
    assert(a as Field + (b as Field) * 16777216 == word, "bad gate word");
    (a, b)
}

/// A netlist that has been checked and unpacked, ready to run on any number of inputs.
pub struct Chip {
    a: [u32; MAX_GATES],
    b: [u32; MAX_GATES],
    n_in: u32,
    g: u32,
    n_out: u32,
}

/// Check a NAND-only netlist and unpack it. `gates[i]` for `i >= g` must be zero.
///
/// Doing this once and then calling `run` several times costs less than checking the netlist
/// again for every evaluation.
pub fn load(gates: [Field; MAX_GATES], g: u32, n_in: u32, n_out: u32) -> Chip {
    assert(n_in <= MAX_IN, "too many inputs");
    assert(g <= MAX_GATES, "too many gates");
    assert(n_out >= 1, "no outputs");
    assert(n_out <= MAX_OUT, "too many outputs");
    assert(n_out <= g, "more outputs than gates");

    let mut a: [u32; MAX_GATES] = [0; MAX_GATES];
    let mut b: [u32; MAX_GATES] = [0; MAX_GATES];
    for i in 0..MAX_GATES {
        if i < g {
            let (x, y) = unpack_gate(gates[i]);
            let idx = 2 + n_in + i;
            assert(x < idx, "NAND reads a future signal");
            assert(y < idx, "NAND reads a future signal");
            a[i] = x;
            b[i] = y;
        } else {
            assert(gates[i] == 0, "padding gate must be 0");
        }
    }
    Chip { a, b, n_in, g, n_out }
}

/// Work out every signal of the chip, outside the proof. `run` checks the result.
unconstrained fn signals(chip: Chip, inputs: [bool; MAX_IN]) -> [bool; MAX_SIGNALS] {
    let mut sig: [bool; MAX_SIGNALS] = [false; MAX_SIGNALS];
    sig[1] = true;
    for j in 0..chip.n_in {
        sig[2 + j] = inputs[j];
    }
    for i in 0..MAX_GATES {
        sig[2 + chip.n_in + i] = !(sig[chip.a[i]] & sig[chip.b[i]]);
    }
    sig
}

/// Run a loaded chip on `inputs` and return its outputs.
/// `inputs[j]` for `j >= n_in` must be false.
///
/// The signals are computed outside the proof and then checked here one by one: the two
/// constants, each input, and each gate against the two signals it reads. A gate only reads
/// signals before its own, so the checks fix every signal in order and there is exactly one
/// assignment that passes. Checking a finished list only needs read-only lookups, which cost
/// far less in a proof than filling the list in step by step.
pub fn run(chip: Chip, inputs: [bool; MAX_IN]) -> [bool; MAX_OUT] {
    // Safety: every signal that a gate or an output can read is constrained below.
    let sig = unsafe { signals(chip, inputs) };
    assert(!sig[0], "signal 0 is the constant 0");
    assert(sig[1], "signal 1 is the constant 1");
    for j in 0..MAX_IN {
        if j < chip.n_in {
            assert(sig[2 + j] == inputs[j], "wrong input signal");
        } else {
            assert(!inputs[j], "unused input must be 0");
        }
    }
    // Every gate slot is checked, used or not. A padding slot reads signal 0 twice and defines a
    // signal after the last real one, which no real gate and no output can read.
    for i in 0..MAX_GATES {
        assert(sig[2 + chip.n_in + i] == !(sig[chip.a[i]] & sig[chip.b[i]]), "wrong gate signal");
    }
    let mut out: [bool; MAX_OUT] = [false; MAX_OUT];
    let base = 2 + chip.n_in + chip.g - chip.n_out;
    for k in 0..MAX_OUT {
        if k < chip.n_out {
            out[k] = sig[base + k];
        }
    }
    out
}

/// Evaluate a NAND-only netlist on `inputs` and return its outputs.
///
/// `gates[i]` for `i >= g` must be zero. `inputs[j]` for `j >= n_in` must be false.
pub fn eval_nand(
    inputs: [bool; MAX_IN],
    n_in: u32,
    gates: [Field; MAX_GATES],
    g: u32,
    n_out: u32,
) -> [bool; MAX_OUT] {
    run(load(gates, g, n_in, n_out), inputs)
}

/// Pack bits into a field element, least significant bit first, as TapeOut packs pins.
pub fn pack_bits<let N: u32>(bits: [bool; N]) -> Field {
    let mut acc: Field = 0;
    let mut weight: Field = 1;
    for i in 0..N {
        acc += (bits[i] as Field) * weight;
        weight *= 2;
    }
    acc
}
