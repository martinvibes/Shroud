// The Shroud pay run: one proof pays up to P accounts.
//
// It is the same account transition as `circuits/action`, with P hidden payments in place of
// one and no withdrawal. An employer can pay a whole team with a single proof and a single
// transaction, and the chain still learns only who was paid, never how much.
//
// Every payment in the run is put to the rulebook on its own, in order. The day's running total
// grows with each one, so the answer is the same as if the payments had been sent one by one.
// If the rulebook refuses any payment, no proof exists and nobody is paid.
use shroud_lib::{protocol, tap02};

/// Incoming payments an account can collect in one pay run.
global K: u32 = 4;
/// Payments in one pay run.
global P: u32 = 12;

/// One line of the pay run, as the pool supplies and stores it.
pub struct Line {
    used: bool,
    note_commit: Field,
    eph_pub: [Field; 2],
    recipient_pk: [Field; 2],
    ct_recipient: [Field; 2], // amount, note salt
    ct_auditor: [Field; 3], // amount, note salt, memo
    recipient_verified: bool,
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
    // ---- private: the outgoing payments
    pay_amount: [u64; P],
    note_salt: [Field; P],
    eph: [Field; P],
    memo: [Field; P],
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
    // ---- public: the pay run, as it will be stored by the pool
    lines: pub [Line; P],
    auditor_pk: pub [Field; 2],
    // ---- public: rule parameters and flags the pool knows
    t1: pub u64,
    t2: pub u64,
    daily_limit: pub u64,
    sender_verified: pub bool,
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

    // 3. A pay run pays at least one account, so today becomes the account's current day.
    assert(lines[0].used, "a pay run needs at least one payment");
    assert(today >= day, "the clock went backwards");
    let mut day_total: u64 = if today == day { day_sum } else { 0 };

    // 4. Each line: well formed, encrypted to its recipient and the auditor, and allowed.
    //    The rulebook is checked once and then asked about every line.
    let rulebook = tap02::load(rule_gates, rule_g, protocol::RULE_INPUTS, 1);
    let policy = protocol::Policy { t1, t2, daily_limit, sender_verified, sender_frozen, paused };
    let mut spend: Field = 0;
    for i in 0..P {
        let line = lines[i];
        if line.used {
            let sealed = protocol::Sealed {
                note_commit: line.note_commit,
                eph_pub: line.eph_pub,
                ct_recipient: line.ct_recipient,
                ct_auditor: line.ct_auditor,
            };
            protocol::check_sealed(pay_amount[i], note_salt[i], eph[i], memo[i], line.recipient_pk, auditor_pk, sealed);

            let total = day_total as Field + pay_amount[i] as Field;
            total.assert_max_bit_size::<64>();
            day_total = total as u64;

            let pins = protocol::rule_pins(pay_amount[i], memo[i], day_total, line.recipient_verified, policy);
            assert(tap02::run(rulebook, pins)[0], "the rulebook refused a payment in this run");
        } else {
            assert(pay_amount[i] == 0, "unused line must be empty");
        }
        spend += pay_amount[i] as Field;
    }

    // 5. Balance: funds in, minus everything paid. No overdraft.
    let new_balance = protocol::remaining(balance as Field + incoming, spend);

    // 6. Commit to the next state.
    assert(
        protocol::state_commitment(pool, account, new_balance, new_salt, today, day_total) == commit_new,
        "wrong new state",
    );
}
