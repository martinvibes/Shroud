// The Shroud account transition.
//
// One proof moves an account from one hidden state to the next. In a single step an account may
//   - collect up to K incoming payments into its hidden balance,
//   - send one hidden payment, and
//   - withdraw a public amount.
//
// What stays private: the balance, the payment amount, the memo and the day's running total.
// What is public: who is acting, who is paid, how much is withdrawn, and the rulebook chip.
//
// A hidden payment is only valid if the pool's rulebook, a TapeOut circuit whose netlist is
// passed in as public inputs, outputs ALLOW on facts computed here from the private values.
use shroud_lib::{enc, poseidon2, tap02};

/// Incoming payments an account can collect in one action.
global K: u32 = 4;

// Rulebook input pins, in order.
global PIN_OVER_T1: u32 = 0; // amount is above the first threshold
global PIN_OVER_T2: u32 = 1; // amount is above the second threshold
global PIN_SENDER_VERIFIED: u32 = 2;
global PIN_RECIPIENT_VERIFIED: u32 = 3;
global PIN_TRAVEL_MEMO: u32 = 4; // a memo for the auditor is attached
global PIN_SENDER_FROZEN: u32 = 5;
global PIN_PAUSED: u32 = 6;
global PIN_OVER_DAILY: u32 = 7; // the sender's total for today is above the daily limit
global RULE_INPUTS: u32 = 8;

/// Commitment to an account's hidden state. Bound to the pool and the account, so a state
/// cannot be replayed on another account or another pool.
fn state_commitment(pool: Field, account: Field, balance: u64, salt: Field, day: u32, day_sum: u64) -> Field {
    poseidon2::hash([pool, account, balance as Field, salt, day as Field, day_sum as Field])
}

/// Commitment to a hidden payment.
fn note_commitment(amount: u64, salt: Field) -> Field {
    poseidon2::hash([amount as Field, salt])
}

fn main(
    // ---- private: the account's current state
    balance: u64,
    salt: Field,
    day: u32,
    day_sum: u64,
    // ---- private: the next state's salt
    new_salt: Field,
    // ---- private: openings of the incoming payments being collected
    in_amount: [u64; K],
    in_salt: [Field; K],
    // ---- private: the outgoing payment
    pay_amount: u64,
    note_salt: Field,
    eph: Field,
    memo: Field,
    // ---- public: who and where
    pool: pub Field,
    account: pub Field,
    commit_old: pub Field,
    commit_new: pub Field,
    today: pub u32,
    // ---- public: incoming payments, as stored by the pool
    in_used: pub [bool; K],
    in_public: pub [bool; K],
    in_value: pub [Field; K], // the amount if public, the note commitment if hidden
    // ---- public: the outgoing payment, as it will be stored by the pool
    has_pay: pub bool,
    note_commit: pub Field,
    eph_pub: pub [Field; 2],
    recipient_pk: pub [Field; 2],
    auditor_pk: pub [Field; 2],
    ct_recipient: pub [Field; 2], // amount, note salt
    ct_auditor: pub [Field; 3], // amount, note salt, memo
    // ---- public: withdrawal
    withdraw: pub u64,
    // ---- public: rule parameters and flags the pool knows
    t1: pub u64,
    t2: pub u64,
    daily_limit: pub u64,
    sender_verified: pub bool,
    recipient_verified: pub bool,
    sender_frozen: pub bool,
    paused: pub bool,
    // ---- public: the rulebook chip, read by the pool from the TapeOut processor
    rule_g: pub u32,
    rule_gates: pub [Field; tap02::MAX_GATES],
) {
    // 1. Open the current state. A brand new account has commitment 0 and an empty state.
    if commit_old == 0 {
        assert((balance == 0) & (day == 0) & (day_sum == 0), "a new account starts empty");
    } else {
        assert(state_commitment(pool, account, balance, salt, day, day_sum) == commit_old, "wrong account state");
    }

    // 2. Collect incoming payments.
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

    // 3. Balance: funds in, minus the payment and the withdrawal. No overdraft.
    if !has_pay {
        assert(pay_amount == 0, "no payment, so the amount must be 0");
    }
    let funds: Field = balance as Field + incoming;
    let spend: Field = pay_amount as Field + withdraw as Field;
    funds.assert_max_bit_size::<72>();
    spend.assert_max_bit_size::<72>();
    assert(!funds.lt(spend), "insufficient balance");
    let new_balance_field = funds - spend;
    new_balance_field.assert_max_bit_size::<64>();
    let new_balance = new_balance_field as u64;

    // 4. The running total for today, used by the daily limit.
    assert(today >= day, "the clock went backwards");
    let mut new_day = day;
    let mut new_day_sum = day_sum;
    if has_pay {
        let carried: u64 = if today == day { day_sum } else { 0 };
        let total = carried as Field + pay_amount as Field;
        total.assert_max_bit_size::<64>();
        new_day = today;
        new_day_sum = total as u64;
    }

    // 5. Commit to the next state.
    assert(state_commitment(pool, account, new_balance, new_salt, new_day, new_day_sum) == commit_new, "wrong new state");

    // 6. The outgoing payment: well formed, encrypted to the recipient and the auditor, and allowed.
    if has_pay {
        assert(note_commitment(pay_amount, note_salt) == note_commit, "wrong note commitment");
        assert(enc::public_key(eph) == eph_pub, "wrong ephemeral key");

        let key_r = enc::shared_key(eph, recipient_pk);
        assert(enc::mask(key_r, 0, pay_amount as Field) == ct_recipient[0], "bad recipient ciphertext");
        assert(enc::mask(key_r, 1, note_salt) == ct_recipient[1], "bad recipient ciphertext");

        let key_a = enc::shared_key(eph, auditor_pk);
        assert(enc::mask(key_a, 0, pay_amount as Field) == ct_auditor[0], "bad auditor ciphertext");
        assert(enc::mask(key_a, 1, note_salt) == ct_auditor[1], "bad auditor ciphertext");
        assert(enc::mask(key_a, 2, memo) == ct_auditor[2], "bad auditor ciphertext");

        // The rulebook decides. Its facts are private except for the flags the pool supplies.
        let mut pins: [bool; tap02::MAX_IN] = [false; tap02::MAX_IN];
        pins[PIN_OVER_T1] = pay_amount > t1;
        pins[PIN_OVER_T2] = pay_amount > t2;
        pins[PIN_SENDER_VERIFIED] = sender_verified;
        pins[PIN_RECIPIENT_VERIFIED] = recipient_verified;
        pins[PIN_TRAVEL_MEMO] = memo != 0;
        pins[PIN_SENDER_FROZEN] = sender_frozen;
        pins[PIN_PAUSED] = paused;
        pins[PIN_OVER_DAILY] = new_day_sum > daily_limit;
        let verdict = tap02::eval_nand(pins, RULE_INPUTS, rule_gates, rule_g, 1);
        assert(verdict[0], "the rulebook refused this payment");
    }
}
