// Poseidon2 sponge over the BN254 scalar field.
//
// Rate 3, capacity 1, the same construction Barretenberg uses for `poseidon2Hash`, so a hash
// computed here matches one computed off-chain with bb.js. The test in `sdk/test` checks that.
use std::hash::poseidon2_permutation;

global RATE: u32 = 3;
global TWO_POW_64: Field = 18446744073709551616;

/// Hash a fixed-length list of field elements.
pub fn hash<let N: u32>(input: [Field; N]) -> Field {
    let iv: Field = (N as Field) * TWO_POW_64;
    let mut state: [Field; 4] = [0, 0, 0, iv];
    let mut cache: [Field; 3] = [0; 3];
    let mut cache_size: u32 = 0;
    for i in 0..N {
        if cache_size == RATE {
            for j in 0..RATE {
                state[j] += cache[j];
            }
            state = poseidon2_permutation(state);
            cache = [0; 3];
            cache[0] = input[i];
            cache_size = 1;
        } else {
            cache[cache_size] = input[i];
            cache_size += 1;
        }
    }
    for j in 0..RATE {
        if j < cache_size {
            state[j] += cache[j];
        }
    }
    state = poseidon2_permutation(state);
    state[0]
}
