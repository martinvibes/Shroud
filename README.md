# Shroud

**Confidential stablecoin payments on X Layer, governed by a public TapeOut rulebook.**

Public rules, private amounts.

- You pay someone in USDG or USDT0 on X Layer. The chain shows who paid whom, but not how much. Balances are hidden too.
- An auditor key can decrypt every amount. Deposits and withdrawals are public. Shroud is confidential, not anonymous.
- The rules a payment must pass live in a frozen, public [TapeOut](https://tapeout.net) circuit. Each payment carries a zero-knowledge proof that this exact circuit said ALLOW on facts nobody else can see.

> Status: in development for the X Layer TapeOut Accelerate hackathon. Unaudited. Do not use with funds you cannot afford to lose.

## Layout

| Path | What |
|---|---|
| `circuits/` | Noir circuits: the TAP-02 netlist interpreter and the payment circuit |
| `contracts/` | Solidity: the Shroud pool, the proof verifier, TapeOut bindings, fork tests |
| `sdk/` | TypeScript: TAP-02 tools, keys, notes, proving |
| `app/` | The web app |
| `docs/` | Design notes |

## Licence

MIT
