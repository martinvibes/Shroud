# Architecture

Shroud is four parts: Noir circuits, Solidity contracts, a TypeScript SDK and a static web app. There is no server.

```mermaid
flowchart LR
    W[Wallet] -->|signs, sends| A[Web app<br/>React, proves in the browser]
    A -->|reads state, sends act / payMany| P[ShroudPool<br/>one per stablecoin]
    P -->|netlist of circuit 1024| T[TapeOut processor 222]
    P -->|proof + public inputs| V[UltraHonk verifiers<br/>action, payroll]
    P -->|transferFrom / transfer| S[USDT0, USDG, tUSD]
    O[Operator] -->|verify, freeze, pause, limits, propose rule| P
    U[Auditor key] -.->|decrypts amounts and memos| P
```

## What the pool stores

`contracts/src/ShroudPool.sol`, one pool per stablecoin.

| Kept for each account | Why |
|---|---|
| `commit` | A hiding commitment to the account's balance and its total sent today. Replaced on every action. |
| `pkX`, `pkY` | The account's encryption key on the Grumpkin curve. Payments to it are encrypted to this key. |
| `collected`, `actions` | Counters. The wallet rebuilds its secrets and its balance from these and one signature. |
| `verified`, `frozen` | Set by the operator. They are inputs to the rulebook. `frozen` also blocks withdrawals. |

Each account also has an **inbox** of notes. A deposit leaves a public note with its amount. A hidden payment leaves a
note with a commitment, the amount encrypted to the recipient, and the amount and memo encrypted to the auditor. Notes
are kept in contract state, not only in logs, because X Layer's public RPC serves logs for 100 blocks at a time.

## One action

Everything an account does is one call, `act`, with one proof:

1. **Collect** up to 4 waiting notes into the balance.
2. **Pay** one account, hidden. Optional.
3. **Withdraw** an amount to any address, in the clear. Optional.

The proof (`circuits/action`, 12,472 gates) shows that:

- the caller knows the opening of the account's current commitment;
- the new commitment is the old balance, plus what was collected, minus the payment and the withdrawal, and is not
  negative;
- the payment's note commits to the amount, and both ciphertexts hold that same amount;
- the eight rulebook facts were computed honestly from the amount, the limits, the day's total and both accounts' flags;
- **the rulebook chip, evaluated on those facts, outputs ALLOW.**

The pool fills in the public inputs itself: the pool's id, the sender, the current commitment, today's day number, the
notes being collected, both accounts' flags, the limits and the rulebook's netlist. A proof can't be made for one
account or one rule and used for another.

## The rulebook

`sdk/src/rulebook.ts` builds the chip: 8 inputs, 1 output, 15 NAND gates.

| Input | Meaning |
|---|---|
| `OVER_T1` | The amount is over the first threshold |
| `OVER_T2` | The amount is over the second threshold |
| `SENDER_VERIFIED` | The operator has verified the sender |
| `RECIPIENT_VERIFIED` | The operator has verified the recipient |
| `TRAVEL_MEMO` | A memo for the auditor is attached |
| `SENDER_FROZEN` | The sender is frozen |
| `OVER_DAILY` | This payment takes the sender over the daily limit |
| `PAUSED` | The pool is paused |

```
ALLOW = not PAUSED and not SENDER_FROZEN and not OVER_DAILY
        and (not OVER_T1 or (SENDER_VERIFIED and TRAVEL_MEMO))
        and (not OVER_T2 or RECIPIENT_VERIFIED)
```

The chip is checked against this sentence on all 256 inputs, and against the TapeOut processor's own `eval` on all 256
inputs.

### Running a TapeOut chip inside a proof

`circuits/lib/src/tap02.nr` is a TAP-02 interpreter in Noir. The netlist is **data**, passed as public inputs, not code
compiled into the circuit. That has three results:

- One compiled circuit and one verifier contract serve any NAND-only chip of up to 128 gates.
- Evaluating a chip costs about 1,100 proof gates, so a pay run can afford to run it 12 times.
- Changing the rules is a new TapeOut circuit. No new circuit, no new trusted parameters, no new verifier.

On every payment the pool calls the processor for the netlist of the rulebook circuit, checks its hash against the one
pinned when the rule was applied, and passes the netlist to the verifier. If the processor ever returns a different
netlist, payments stop.

To change the rulebook the operator calls `proposeRule(processor, id)`. The pool checks the new chip has the right shape,
emits `RuleProposed`, and starts the timelock (3,600 seconds on this deployment). After it, anyone can call `applyRule`.

### zkEval

`contracts/src/ZkEval.sol` with `circuits/zkeval` (9,234 gates) is the general tool, on its own: prove that a NAND-only
TapeOut chip of up to 16 inputs, 128 gates and 8 outputs produced a given output, on inputs that stay hidden. It is
tested against FAB-Genisis #65, a chip already on mainnet, with the netlist read live from the processor.

## Pay runs

`payMany` with `circuits/payroll` (60,730 gates) is one account step with up to 12 payments. The proof runs the rulebook
chip once for each payment, in order, with the sender's total for the day growing as it goes, so the result is the same
as sending the payments one by one. If the rulebook refuses any line, no proof exists and nobody is paid.

Each line is encrypted to its own recipient. A person paid in a run can open their own amount and nobody else's. One
memo is attached to every line for the auditor.

## Keys and recovery

A wallet signs one fixed message. Everything else is derived from that signature and from the counters the pool stores:
the encryption key and the blinding values that hide the balance and the notes. Nothing is written to local storage. On a new
device the same signature and the chain's state rebuild the balance.

The auditor key is derived the same way, from the deployer wallet's signature over a fixed message, so there is
no key file to keep.

## Sizes and speed

| Circuit | Gates | What it proves |
|---|---|---|
| `action` | 12,472 | one account step: collect, one payment, a withdrawal |
| `payroll` | 60,730 | one account step with 12 payments |
| `zkeval` | 9,234 | any small TapeOut chip on hidden inputs |

Measured on an M-series laptop, in headless Chrome, against a fork of X Layer mainnet:

| | Proof time | On one thread | Gas |
|---|---|---|---|
| One hidden payment | 0.5 s | 1.4 s | 3.1 million |
| A pay run of 12 | 1.9 s | 6.0 s | 6.2 million, about 518,000 per payment |

Each verifier contract is 18.4 KB and the pool is 15.6 KB. Proofs are UltraHonk, made with `@aztec/bb.js` in the
browser.

## The web app

`app/` is React with no wallet library. It finds wallets with EIP-6963, asks the wallet for permission on every connect,
follows the wallet if its account changes, and switches the wallet to X Layer before a transaction.

The app is built from `deployments/xlayer.json`, so the addresses it uses are the ones in the README. It serves its own
copy of the proving parameters (4 MB, hash-checked when fetched at build time), so a visitor's browser asks no third
party for anything. The only requests the built app makes are to an X Layer RPC and to the wallet.

Before every step that needs the wallet, a panel called "What your wallet will ask" lists the requests in order, the
network fee of each (measured gas times the gas price read from the chain) and whether the wallet holds enough OKB.
The gas figures are in `app/src/lib/fees.ts`.

Before a payment is signed, the app runs the rulebook on the same eight facts and says which rule would refuse it.

## The app on DeWEB

DeWEB stores a site's files in a contract, under the container of one circuit NFT. Shroud's app is built to go in the
container of its own rulebook circuit: the chip that decides which payments are allowed is also the address of the app.
For circuit 1024 on processor 222 that would be `tape://1024.2.222.tape`, which a browser opens at
`https://1024-2-222.tapekit.org`.

```sh
cd sdk
node scripts/deweb.ts --build              # prints the files, the transactions and the cost, sends nothing
node scripts/deweb.ts --build --broadcast  # opens the container, uploads, activates the name, reads every file back
```

The upload is about 13.4 MB in about 565 transactions and about 3 billion gas. Opening the container costs 0.08 OKB once
and the gas is about 0.06 OKB at 0.02 gwei. Running it again sends only what changed, and an interrupted upload resumes
where it stopped.

What makes the build fit DeWEB:

- **Nothing is fetched from outside X Layer.** The app, its fonts, the circuits, the prover and the proving parameters
  are all in the container.
- **Relative paths and hash routing**, so the same build runs at any origin.
- **One proving thread.** DeWEB pages are not cross-origin isolated. A payment proof takes about 1.4 seconds on one
  thread and a pay run of 12 about 6 seconds.

`node scripts/deweb-serve.ts` serves a container's site from the chain on your own machine. It reads every file from the
SiteRegistry contract, checks it against the SHA-256 stored with it, and sends it with the same Content-Security-Policy
as the TapeKit gateway. With `--local` both scripts work on a fork. That is how the DeWEB build is tested: the app is
published to the fork's copy of the real DeWEB contracts, every file is read back and compared, and the whole browser
walkthrough runs against the app as served from the chain.

**It has not been published to mainnet yet.** The live app is served by an ordinary web host.
