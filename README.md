# Shroud

**Confidential stablecoin payments on X Layer, governed by a public TapeOut rulebook.**

Everyone can see who you paid. Nobody can see how much.

> **Status.** Built for X Layer TapeOut Accelerate. **Live on X Layer mainnet** since 7 December 2026: open [shroud-three.vercel.app](https://shroud-three.vercel.app) and try it with nothing but gas, using the practice pool's test dollars. Shroud is unaudited and its deposits are capped.

## Live on X Layer mainnet

| What | Where |
|---|---|
| The app | [shroud-three.vercel.app](https://shroud-three.vercel.app) |
| The rulebook | Circuit **1024** on TapeOut processor 222, [`0x60918C204F3c94630D3D793738Fc36293c8405D6`](https://www.oklink.com/xlayer/address/0x60918C204F3c94630D3D793738Fc36293c8405D6) |
| USDT0 pool | [`0xaadea0db023b5d691260243a6e3747addf10ba53`](https://www.oklink.com/xlayer/address/0xaadea0db023b5d691260243a6e3747addf10ba53) |
| USDG pool | [`0xed89d7e420d4145759e99e369774db34f68af244`](https://www.oklink.com/xlayer/address/0xed89d7e420d4145759e99e369774db34f68af244) |
| Practice pool, for tUSD, a test dollar with no value | [`0x18ad8ab1f1427d6816162cba45c1d0a747b3e0bd`](https://www.oklink.com/xlayer/address/0x18ad8ab1f1427d6816162cba45c1d0a747b3e0bd) |
| tUSD, which anyone can mint | [`0x2d2aa5058d09e2ba4e0c29ed197a402774cec354`](https://www.oklink.com/xlayer/address/0x2d2aa5058d09e2ba4e0c29ed197a402774cec354) |
| Verifier, single payment | [`0x692c43b3379535682348df2b3b7b9ad7c0bc7264`](https://www.oklink.com/xlayer/address/0x692c43b3379535682348df2b3b7b9ad7c0bc7264) |
| Verifier, pay run | [`0x14baaceb9d0f9d7f0df882daaa5be844c1569602`](https://www.oklink.com/xlayer/address/0x14baaceb9d0f9d7f0df882daaa5be844c1569602) |
| Operator and auditor | [`0xb6e0fc55dd3eE5572799449DDB396a045B239A18`](https://www.oklink.com/xlayer/address/0xb6e0fc55dd3eE5572799449DDB396a045B239A18) |

The same addresses are in [deployments/xlayer.json](deployments/xlayer.json), which the app is built from.

Payments already on mainnet, all made by this project's own test wallets:

- A hidden USDT0 payment: [`0x6d42b33a…e57d`](https://www.oklink.com/xlayer/tx/0x6d42b33a6dab2d1dbf6487500efe19c005851122d7f180757fa8ede7e8a1e57d). The transaction shows who paid whom and no amount.
- A USDT0 pay run, two payments in one proof: [`0xe4f24e43…e4de`](https://www.oklink.com/xlayer/tx/0xe4f24e4338d913d7363fe70cfeea2c23969850daadde284a3f6a30066243e4de).
- A payment sent from the published app, in test dollars: [`0xcc9a5623…4af4`](https://www.oklink.com/xlayer/tx/0xcc9a56232dd01966d6f8a6de180b78db8d3a07586676720ae266d09b92554af4).
- A pay run sent from the published app, in test dollars: [`0x73be14aa…28ee`](https://www.oklink.com/xlayer/tx/0x73be14aa27e6d7530aeca3cfbd665da432d7ff771443d52585616906be0028ee).

**中文简介。** Shroud 是 X Layer 上的保密稳定币支付：链上公开"谁付给谁"，但金额与余额保密；指定的审计密钥可以解密每一笔金额，因此它是"保密"而不是"匿名"。支付必须通过一份公开的规则手册，这份规则手册是一个存放在 X Layer 上的 TapeOut 电路（15 个 NAND 门）。每笔支付都附带一个零知识证明，证明正是这个链上电路对不公开的事实给出了"允许"。支持批量发薪：一个证明、一笔交易最多向 12 个账户付款，每个收款人只能看到自己的金额。

## The problem

Every payment on X Layer is fully public. Anyone you pay can see your whole balance and history, and so can anyone who knows your address. That blocks payroll, supplier payments and ordinary person-to-person transfers. Other payment-focused chains are shipping confidentiality; X Layer has no privacy feature of any kind.

## What Shroud does

- **Amounts and balances are hidden.** A payment is stored as a commitment, with the amount encrypted to the recipient.
- **Parties stay public.** The chain shows who paid whom. Shroud is confidential, not anonymous, so it is not a mixer.
- **One named auditor key can read every amount** and every memo. Deposits and withdrawals are public.
- **A public rulebook decides what is allowed.** It is a TapeOut circuit. A payment is only provable if that circuit outputs ALLOW.
- **Pay runs.** One proof and one transaction pay up to 12 accounts. Each person can open only their own amount. The rulebook is asked about every payment separately.

## Where TapeOut does real work

TapeOut circuits take public inputs. Shroud runs a TapeOut circuit on **private** inputs, inside a zero-knowledge proof.

| Piece | What it does |
|---|---|
| **A TAP-02 interpreter in Noir** (`circuits/lib/src/tap02.nr`) | Evaluates any NAND-only netlist supplied as data, so one compiled circuit and one verifier serve every small TapeOut chip. Running a chip of up to 128 gates costs about 1,100 proof gates, so a proof can run it many times. |
| **Binding to the on-chain chip** (`contracts/src/ShroudPool.sol`) | On every payment the pool reads the rulebook's netlist from the TapeOut processor, checks it against a pinned hash and passes it to the verifier as public inputs. A proof made for any other rule fails. |
| **The rulebook chip** (`sdk/src/rulebook.ts`) | 8 yes/no facts in, one answer out, 15 NAND gates. It is checked against its plain-language rule on all 256 inputs, and against the real processor's `eval` on all 256 inputs. |
| **Rule changes without new cryptography** | To change policy the operator points the pool at a different TapeOut circuit, after a timelock. The proof circuit and the verifier do not change. |
| **zkEval** (`contracts/src/ZkEval.sol`) | A standalone verifier: prove that any NAND-only TapeOut chip (up to 16 inputs, 128 gates, 8 outputs) produced an output on inputs that stay hidden. |

The default rulebook:

```
ALLOW = not PAUSED and not SENDER_FROZEN and not OVER_DAILY
        and (not OVER_T1 or (SENDER_VERIFIED and TRAVEL_MEMO))
        and (not OVER_T2 or RECIPIENT_VERIFIED)
```

Small payments move freely. Above the first threshold the sender must be verified and must attach an encrypted memo for the auditor. Above the second, the recipient must be verified too. The chain never learns which side of a threshold a payment was on.

## How a payment works

1. **Deposit.** You move a stablecoin into the pool. The amount is public.
2. **Pay.** Your browser proves, in under a second, that you have the balance, that the amount is encrypted correctly to the recipient and to the auditor, and that the rulebook allowed it.
3. **Collect.** The recipient folds the payment into their own hidden balance with their own proof.
4. **Withdraw.** You move money out to any address. The amount is public.

A **pay run** is step 2 for up to 12 people at once (`circuits/payroll`, `ShroudPool.payMany`). The proof runs the rulebook chip once for each payment, in order, with the sender's total for the day growing as it goes, so the outcome is the same as sending the payments one by one. If the rulebook refuses any payment in the run, no proof exists and nobody is paid.

A wallet keeps nothing in local storage. Every secret is derived from one wallet signature and counters the pool stores, so a balance can be rebuilt on a new device from chain state alone. Payment data is kept in contract state, not only in logs, because X Layer's public RPC serves logs for 100 blocks at a time.

## What has been verified

| Check | Result |
|---|---|
| Proof of a real mainnet chip (FAB-Genisis #65) on hidden inputs, verified on a mainnet fork with the netlist read live from the processor | Accepted. Rejected for a wrong output, a different chip and a non-processor address. |
| Rulebook taped out on a real TapeOut processor on a mainnet fork | The processor's `eval` matches on all 256 inputs. |
| Deposit, hidden payment, collect and withdraw with real proofs | Pass. |
| A pay run with real proofs | 4 payments and a full run of 12 pass, each with one proof and one transaction. A run with one refused line pays nobody. |
| Rulebook refusals | A payment over the threshold from an unverified sender, or without a memo, cannot be proved. |
| The real USDT0 and USDG contracts, on a mainnet fork, through the mainnet deploy script: deposit, hidden payment, collect, withdraw, a refusal, a pay run and an audit | Passed for both. The pool receives exactly what is deposited, and a withdrawal arrives in full. |
| **On X Layer mainnet**, the practice pool: deposit, hidden payment, collect, withdraw, a refusal, the same payment allowed once verified, a pay run and an audit | Passed, for 0.0004 OKB in gas. |
| **On X Layer mainnet**, the USDT0 pool with real USDT0: deposit, hidden payment, collect, withdraw, a pay run and an audit | Passed. The pool received exactly the deposit and the withdrawal arrived in full. |
| **The published app on mainnet**, driven in a headless browser with a wallet injected the way an extension injects one (`node e2e/live.ts` in `app/`) | A new wallet connects, opens an account, mints test dollars, deposits, is warned about a payment the rulebook would refuse, pays, sends a pay run, and is refused the auditor view. The operator's wallet collects and reads every amount as auditor. |
| Who can read an amount | The recipient and the auditor can. A different key cannot, including another person paid in the same run. |
| Wallet recovery from chain state | The rebuilt balance matches, after single payments and after pay runs. |
| The app in a real browser | A headless-browser run walks three people through the whole flow, including a pay run. It also passes against the production build on a plain static file server. |

Measured on an M-series laptop, in headless Chrome, against a fork of X Layer mainnet:

| | Proof time | Proof time on one thread | Gas |
|---|---|---|---|
| One hidden payment | 0.5 s | 1.4 s | 3.1 million |
| A pay run of 12 | 1.9 s | 6.0 s | 6.2 million, about 518,000 per payment |

| Circuit | Gates | What it proves |
|---|---|---|
| `action` | 12,472 | one account step: collect, one payment, a withdrawal |
| `payroll` | 60,730 | one account step with 12 payments |
| `zkeval` | 9,234 | any small TapeOut chip on hidden inputs |

Each verifier contract is 18.4 KB and the pool is 15.6 KB. `node scripts/circuit-size.ts` in `sdk/` prints the gate counts.

## Layout

| Path | What |
|---|---|
| `circuits/` | Noir: Poseidon2, Grumpkin encryption, the TAP-02 interpreter, the `zkeval`, `action` and `payroll` circuits |
| `contracts/` | Solidity: `ShroudPool`, `ZkEval`, TapeOut bindings, generated UltraHonk verifiers, tests |
| `sdk/` | TypeScript: TAP-02 tools and circuit builder, rulebook, keys, proving, wallet, deploy and DeWEB publishing scripts |
| `app/` | The web app (React, no wallet library, proves in the browser). Its front page is one scroll-driven scene drawn on a 2D canvas: the amount is woven into a field of lines, and the lines lift over it until it cannot be read. |

## Run it

Requirements: Node 22.18 or later, pnpm, and [Foundry](https://book.getfoundry.sh/).

```sh
pnpm install
cd contracts && forge build && cd ..

# unit tests
cd sdk && node --test test/*.test.ts && cd ..
cd contracts && forge test && cd ..          # includes a fork test against X Layer mainnet

# end to end on a local fork of X Layer mainnet
anvil --fork-url https://rpc.xlayer.tech --port 8546 --chain-id 196    # terminal 1
cd sdk && node scripts/e2e-fork.ts                                      # terminal 2
```

To use the app against the fork:

```sh
cd sdk && node scripts/dev-fork.ts 0xYourWalletAddress     # sets up a pool and funds your address with test dollars
cd ../app && pnpm dev:fork                                 # http://localhost:5199, pointed at the fork
```

Point your wallet's X Layer network at `http://127.0.0.1:8546` while testing on the fork.

To rebuild the circuits and verifiers after changing Noir code: `cd sdk && node scripts/build-circuits.ts`, then `forge build` and `node scripts/export-abi.ts`.

## Deploy to X Layer mainnet

```sh
cp .env.example .env        # set DEPLOYER_KEY
cd sdk
node scripts/deploy.ts              # prints the plan and the cost, sends nothing
node scripts/deploy.ts --broadcast  # tapes out the rulebook and deploys
```

The deployer needs about 0.02 OKB; the deployment above cost 0.0117 OKB. Taping out the rulebook costs about 0.011 OKB on a processor that sells transistors for OKB. The rest is gas for two verifiers, their two shared libraries and the pools: about 23 million gas, which is under 0.001 OKB. The script stops before sending anything if the wallet cannot finish. The deployer wallet becomes the pool operator, and its signature over a fixed message derives the auditor key, so there is no key file to store.

Three pools are deployed: USDT0, USDG, and a **practice pool** for tUSD, a test dollar that anyone can mint and that has no value. The practice pool runs the same contract, verifiers and rulebook as the other two, so Shroud can be tried with nothing but gas. The app labels it as test dollars and has a button that mints 100.

After deploying, check the deployment with real proofs and real transactions:

```sh
node scripts/live-check.ts              # prints the plan, sends nothing
node scripts/live-check.ts --broadcast  # deposit, hidden payment, collect, withdraw, a refusal, a pay run, an audit
```

It uses the practice pool unless `--pool USDT0` or `--pool USDG` is given, and costs about 0.0006 OKB. A real pool needs the operator's wallet to hold 12 of its token; with less, add `--deposit 1` (or any amount from 0.2) and the payments shrink to fit.

The operator's actions are in one command. Each sends nothing without `--broadcast`:

```sh
node scripts/operator.ts status 0xAccount     # the pools, and one account's flags
node scripts/operator.ts verify 0xAccount     # let an account send over the first threshold
node scripts/operator.ts freeze 0xAccount     # also: unverify, unfreeze, pause, unpause
```

## Put the app on DeWEB

The app can live on X Layer itself. DeWEB stores a site's files in a contract, under the container of one circuit NFT, and Shroud's app goes in the container of its own rulebook circuit: the chip that decides which payments are allowed is also the address of the app. For rulebook circuit 1036 on processor 222 the address would be `tape://1036.2.222.tape`, which any browser opens at `https://1036-2-222.tapekit.org`.

```sh
cd sdk
node scripts/deweb.ts --build              # prints the files, the transactions and the cost, sends nothing
node scripts/deweb.ts --build --broadcast  # opens the container, uploads, activates the name, reads every file back
```

Deploy to mainnet first, because the pool addresses are compiled into the app. The same wallet publishes: it owns the rulebook circuit. The upload is about 13.4 MB in about 565 transactions and about 3 billion gas. Opening the container costs 0.08 OKB once and the gas is about 0.06 OKB at 0.02 gwei. Running it again only sends what changed, and an interrupted upload resumes where it stopped.

What makes the build fit DeWEB:

- **Nothing is fetched from outside X Layer.** The app, its fonts, the circuits, the prover and the proving parameters are all in the container. The only requests a page makes are to an X Layer RPC and to the wallet.
- **Relative paths and hash routing**, so the same build runs at any origin.
- **One proving thread.** DeWEB pages are not cross-origin isolated. A payment proof takes about 1.4 seconds on one thread and a pay run of 12 about 6 seconds.

`node scripts/deweb-serve.ts` serves a container's site from the chain on your own machine. It reads every file from the SiteRegistry contract, checks it against the SHA-256 stored with it, and sends it with the same Content-Security-Policy as the TapeKit gateway. Add `--local` to both scripts to publish and serve on a fork. That is how the DeWEB build is tested: the app is published to the fork's copy of the real DeWEB contracts, every file is read back and compared, and the whole browser walkthrough runs against the app as served from the chain. The walkthrough fails if the page breaks the security policy or asks any host other than its own origin and the RPC for anything.

It has not been published to mainnet yet.

## Limits and risks

- **Unaudited.** The contracts, the circuits and the generated verifier have not been audited. The demo limits cap deposits at 100 per account and 5,000 per pool.
- **Confidential, not anonymous.** Senders, recipients, deposits and withdrawals are public by design.
- **The operator** can mark accounts verified or frozen, pause hidden payments, change limits and propose a new rulebook behind a timelock. It cannot move funds or read amounts. Withdrawals are never blocked by a pause.
- **The auditor** can read every amount and memo. The auditor key cannot be rotated, so old payments stay readable.
- **TapeOut itself is unaudited** and its factory is still upgradeable. Shroud pins the rulebook's netlist hash and refuses to act if it changes.
- **Rulebook chips** must be NAND-only with 8 inputs and 1 output, up to 128 gates. REF and LATCH records are not supported.
- **Key derivation** uses a wallet signature, so smart-contract wallets cannot open an account yet.
- **Pay runs** carry up to 12 payments. The app keeps any further lines for the next run, which is another proof and another transaction.
- **Proving** has been measured on desktop Chrome. Phones have not been tested.
- **Proving parameters.** The app serves its own copy of the public reference string its circuits need (4 MB, hash-checked when it is fetched at build time), so a visitor's browser asks no third party for it.

## Licence

MIT. The generated verifier contracts in `contracts/src/verifiers/` are Apache-2.0 (Aztec). The Geist, Geist Mono and Instrument Serif typefaces are under the SIL Open Font License.
