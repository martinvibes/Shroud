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

/// Split a packed gate word into its two signal indices.
/// The word is `a + b * 2^24`, where `a` and `b` are the gate's 24-bit operands.
fn unpack_gate(word: Field) -> (u32, u32) {
    word.assert_max_bit_size::<48>();
    let v = word as u64;
    ((v & 0xFFFFFF) as u32, (v >> 24) as u32)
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
    assert(n_in <= MAX_IN, "too many inputs");
    assert(g <= MAX_GATES, "too many gates");
    assert(n_out >= 1, "no outputs");
    assert(n_out <= MAX_OUT, "too many outputs");
    assert(n_out <= g, "more outputs than gates");

    let mut sig: [bool; MAX_SIGNALS] = [false; MAX_SIGNALS];
    sig[1] = true;
    for j in 0..MAX_IN {
        if j < n_in {
            sig[2 + j] = inputs[j];
        } else {
            assert(!inputs[j], "unused input must be 0");
        }
    }
    for i in 0..MAX_GATES {
        if i < g {
            let (a, b) = unpack_gate(gates[i]);
            let idx = 2 + n_in + i;
            assert(a < idx, "NAND reads a future signal");
            assert(b < idx, "NAND reads a future signal");
            sig[idx] = !(sig[a] & sig[b]);
        } else {
            assert(gates[i] == 0, "padding gate must be 0");
        }
    }
    let mut out: [bool; MAX_OUT] = [false; MAX_OUT];
    let base = 2 + n_in + g - n_out;
    for k in 0..MAX_OUT {
        if k < n_out {
            out[k] = sig[base + k];
        }
    }
    out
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
