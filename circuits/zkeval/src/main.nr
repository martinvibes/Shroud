// zkEval: run any small TapeOut chip on hidden inputs.
//
// Proves: "I know inputs, committed to by `input_commitment`, on which the NAND-only TapeOut
// circuit described by (n_in, n_out, g, gates) outputs `outputs`."
// The inputs stay private. The netlist is public, so the verifier can bind it to a chip on chain.
use shroud_lib::{poseidon2, tap02};

fn main(
    inputs: [bool; tap02::MAX_IN],
    salt: Field,
    input_commitment: pub Field,
    n_in: pub u32,
    n_out: pub u32,
    g: pub u32,
    gates: pub [Field; tap02::MAX_GATES],
) -> pub Field {
    assert(poseidon2::hash([tap02::pack_bits(inputs), salt]) == input_commitment, "bad input commitment");
    let out = tap02::eval_nand(inputs, n_in, gates, g, n_out);
    tap02::pack_bits(out)
}
