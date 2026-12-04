// What every Shroud circuit agrees on: how an account's hidden state and a hidden payment are
// committed, how a payment is encrypted, and how the rulebook chip is asked.
//
// The single-payment circuit (`circuits/action`) and the pay-run circuit (`circuits/payroll`)
// both build on these, so a payment means the same thing whichever proof carried it.
use crate::{enc, poseidon2, tap02};

// Rulebook input pins, in order.
pub global PIN_OVER_T1: u32 = 0; // amount is above the first threshold
pub global PIN_OVER_T2: u32 = 1; // amount is above the second threshold
pub global PIN_SENDER_VERIFIED: u32 = 2;
pub global PIN_RECIPIENT_VERIFIED: u32 = 3;
pub global PIN_TRAVEL_MEMO: u32 = 4; // a memo for the auditor is attached
pub global PIN_SENDER_FROZEN: u32 = 5;
pub global PIN_PAUSED: u32 = 6;
pub global PIN_OVER_DAILY: u32 = 7; // the sender's total for today is above the daily limit
pub global RULE_INPUTS: u32 = 8;

/// Commitment to an account's hidden state. Bound to the pool and the account, so a state
/// cannot be replayed on another account or another pool.
pub fn state_commitment(pool: Field, account: Field, balance: u64, salt: Field, day: u32, day_sum: u64) -> Field {
    poseidon2::hash([pool, account, balance as Field, salt, day as Field, day_sum as Field])
}

/// Commitment to a hidden payment.
pub fn note_commitment(amount: u64, salt: Field) -> Field {
    poseidon2::hash([amount as Field, salt])
}

/// Open the account's current state. A brand new account has commitment 0 and an empty state.
pub fn open_state(pool: Field, account: Field, commit_old: Field, balance: u64, salt: Field, day: u32, day_sum: u64) {
    if commit_old == 0 {
        assert((balance == 0) & (day == 0) & (day_sum == 0), "a new account starts empty");
    } else {
        assert(state_commitment(pool, account, balance, salt, day, day_sum) == commit_old, "wrong account state");
    }
}

/// Check the incoming payments being collected against what the pool stores, and add them up.
/// `in_value[i]` is the amount of a public deposit, or the note commitment of a hidden payment.
pub fn collect<let K: u32>(
    in_used: [bool; K],
    in_public: [bool; K],
    in_value: [Field; K],
    in_amount: [u64; K],
    in_salt: [Field; K],
) -> Field {
    let mut incoming: Field = 0;
    for i in 0..K {
        if in_used[i] {
            if in_public[i] {
                assert(in_amount[i] as Field == in_value[i], "public amount mismatch");
            } else {
                assert(note_commitment(in_amount[i], in_salt[i]) == in_value[i], "wrong note opening");
            }
        } else {
            assert(in_amount[i] == 0, "unused slot must be empty");
        }
        incoming += in_amount[i] as Field;
    }
    incoming
}

/// `funds - spend`, refusing an overdraft. Both sides are sums of a few 64-bit amounts.
pub fn remaining(funds: Field, spend: Field) -> u64 {
    funds.assert_max_bit_size::<72>();
    spend.assert_max_bit_size::<72>();
    assert(!funds.lt(spend), "insufficient balance");
    let left = funds - spend;
    left.assert_max_bit_size::<64>();
    left as u64
}

/// The public parts of a hidden payment, exactly as the pool stores them.
pub struct Sealed {
    pub note_commit: Field,
    pub eph_pub: [Field; 2],
    pub ct_recipient: [Field; 2], // amount, note salt
    pub ct_auditor: [Field; 3], // amount, note salt, memo
}

/// A hidden payment is well formed: its commitment opens to the amount, and the amount is
/// encrypted to the recipient and to the auditor under the one-time key `eph`.
pub fn check_sealed(
    amount: u64,
    note_salt: Field,
    eph: Field,
    memo: Field,
    recipient_pk: [Field; 2],
    auditor_pk: [Field; 2],
    sealed: Sealed,
) {
    assert(note_commitment(amount, note_salt) == sealed.note_commit, "wrong note commitment");
    assert(enc::public_key(eph) == sealed.eph_pub, "wrong ephemeral key");

    let key_r = enc::shared_key(eph, recipient_pk);
    assert(enc::mask(key_r, 0, amount as Field) == sealed.ct_recipient[0], "bad recipient ciphertext");
    assert(enc::mask(key_r, 1, note_salt) == sealed.ct_recipient[1], "bad recipient ciphertext");

    let key_a = enc::shared_key(eph, auditor_pk);
    assert(enc::mask(key_a, 0, amount as Field) == sealed.ct_auditor[0], "bad auditor ciphertext");
    assert(enc::mask(key_a, 1, note_salt) == sealed.ct_auditor[1], "bad auditor ciphertext");
    assert(enc::mask(key_a, 2, memo) == sealed.ct_auditor[2], "bad auditor ciphertext");
}

/// The rule parameters and flags the pool supplies for a sender.
pub struct Policy {
    pub t1: u64,
    pub t2: u64,
    pub daily_limit: u64,
    pub sender_verified: bool,
    pub sender_frozen: bool,
    pub paused: bool,
}

/// The eight facts the rulebook is asked about one payment. The amount, the memo and the day's
/// total are private. `day_sum_after` is the sender's total for today including this payment.
pub fn rule_pins(amount: u64, memo: Field, day_sum_after: u64, recipient_verified: bool, policy: Policy) -> [bool; tap02::MAX_IN] {
    let mut pins: [bool; tap02::MAX_IN] = [false; tap02::MAX_IN];
    pins[PIN_OVER_T1] = amount > policy.t1;
    pins[PIN_OVER_T2] = amount > policy.t2;
    pins[PIN_SENDER_VERIFIED] = policy.sender_verified;
    pins[PIN_RECIPIENT_VERIFIED] = recipient_verified;
    pins[PIN_TRAVEL_MEMO] = memo != 0;
    pins[PIN_SENDER_FROZEN] = policy.sender_frozen;
    pins[PIN_PAUSED] = policy.paused;
    pins[PIN_OVER_DAILY] = day_sum_after > policy.daily_limit;
    pins
}
