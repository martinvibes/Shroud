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
use shroud_lib::{protocol, tap02};

/// Incoming payments an account can collect in one action.
global K: u32 = 4;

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
    // 1. Open the current state.
    protocol::open_state(pool, account, commit_old, balance, salt, day, day_sum);

    // 2. Collect incoming payments.
    let incoming = protocol::collect(in_used, in_public, in_value, in_amount, in_salt);

    // 3. Balance: funds in, minus the payment and the withdrawal. No overdraft.
    if !has_pay {
        assert(pay_amount == 0, "no payment, so the amount must be 0");
    }
    let new_balance = protocol::remaining(balance as Field + incoming, pay_amount as Field + withdraw as Field);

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
    assert(
        protocol::state_commitment(pool, account, new_balance, new_salt, new_day, new_day_sum) == commit_new,
        "wrong new state",
    );

    // 6. The outgoing payment: well formed, encrypted to the recipient and the auditor, and allowed.
    if has_pay {
        let sealed = protocol::Sealed { note_commit, eph_pub, ct_recipient, ct_auditor };
        protocol::check_sealed(pay_amount, note_salt, eph, memo, recipient_pk, auditor_pk, sealed);

        // The rulebook decides. Its facts are private except for the flags the pool supplies.
        let policy = protocol::Policy { t1, t2, daily_limit, sender_verified, sender_frozen, paused };
        let pins = protocol::rule_pins(pay_amount, memo, new_day_sum, recipient_verified, policy);
        let verdict = tap02::eval_nand(pins, protocol::RULE_INPUTS, rule_gates, rule_g, 1);
        assert(verdict[0], "the rulebook refused this payment");
    }
}
