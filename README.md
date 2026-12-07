<p align="center">
  <img src="docs/media/logo.svg" width="88" alt="Shroud logo" />
</p>

<h1 align="center">Shroud</h1>

<p align="center"><b>Everyone can see who you paid. Nobody can see how much.</b><br/>Confidential stablecoin payments on X Layer, governed by a public TapeOut rulebook.</p>

<p align="center">
  <a href="https://youtu.be/dVRT3yrhjSg"><img alt="Watch the demo video, 2 minutes 43 seconds" src="https://img.shields.io/badge/demo%20video-2%3A43-ffa94d?style=flat-square&labelColor=0b0b0a&logo=youtube&logoColor=white" /></a>
  <a href="https://shroud.vercy.fun"><img alt="Live on X Layer mainnet" src="https://img.shields.io/badge/live-X%20Layer%20mainnet-ffa94d?style=flat-square&labelColor=0b0b0a" /></a>
  <a href="#mainnet-proof"><img alt="TapeOut circuit 1024" src="https://img.shields.io/badge/rulebook-TapeOut%20circuit%201024-edebe4?style=flat-square&labelColor=0b0b0a" /></a>
  <a href="#mainnet-proof"><img alt="3 pools on mainnet" src="https://img.shields.io/badge/pools-USDT0%20%C2%B7%20USDG%20%C2%B7%20tUSD-edebe4?style=flat-square&labelColor=0b0b0a" /></a>
  <img alt="A payment proof takes 0.5 seconds in the browser" src="https://img.shields.io/badge/proof-0.5%20s%20in%20the%20browser-ffa94d?style=flat-square&labelColor=0b0b0a" />
  <img alt="61 tests passing" src="https://img.shields.io/badge/tests-61%20passing-edebe4?style=flat-square&labelColor=0b0b0a" />
  <img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-edebe4?style=flat-square&labelColor=0b0b0a" />
</p>

<p align="center">
  <a href="https://shroud.vercy.fun"><b>Live app</b></a> ·
  <a href="https://youtu.be/dVRT3yrhjSg"><b>Demo video</b></a> ·
  <a href="https://shroud.vercy.fun/#/rulebook"><b>The rulebook</b></a> ·
  <a href="https://shroud.vercy.fun/#/docs"><b>Docs in the app</b></a> ·
  <a href="#mainnet-proof"><b>Mainnet proof</b></a> ·
  <a href="#see-it"><b>Screenshots</b></a> ·
  <a href="#中文简介"><b>中文</b></a>
</p>

<p align="center">
  <a href="https://shroud.vercy.fun"><img src="docs/media/banner.png" width="100%" alt="Shroud: everyone sees who, nobody sees how much. Confidential stablecoin payments on X Layer" /></a>
</p>

Every payment on X Layer is public: the amount, and the whole balance behind it. Shroud keeps the parties public and hides
the numbers.

| Who | What they can see |
|---|---|
| **Anyone** | Who paid whom and when, and every deposit and withdrawal. Never a payment amount or a balance. |
| **The recipient** | The amount they were paid. In a pay run, only their own line. |
| **The auditor** | Every amount and every memo, with one named key. Shroud is confidential, not anonymous. |
| **The rulebook** | Nothing. It is a public TapeOut circuit that every payment must pass, and it is run on facts the chain never learns. |

Built for **X Layer TapeOut Accelerate**.

- Live app: https://shroud.vercy.fun
- Demo video: https://youtu.be/dVRT3yrhjSg (2 minutes 43 seconds)
- TapeOut processor: `0x60918C204F3c94630D3D793738Fc36293c8405D6` (processor 222), rulebook circuit ID **1024**
- Docs: [architecture](docs/architecture.md), [threat model](docs/threat-model.md), [walkthrough](docs/demo.md), and a [docs page in the app](https://shroud.vercy.fun/#/docs)
- Licence: MIT

> Every payment in the live app is a real proof, checked by a verifier contract on X Layer mainnet. Nothing is mocked.
> The practice pool uses a test dollar with no value; its contract, verifiers and rulebook are the same as the real pools'.

---

## Demo video

<p align="center">
  <a href="https://youtu.be/dVRT3yrhjSg"><img src="https://img.youtube.com/vi/dVRT3yrhjSg/maxresdefault.jpg" width="100%" alt="Watch the Shroud demo video on YouTube" /></a>
</p>

**[Watch it on YouTube](https://youtu.be/dVRT3yrhjSg)**. It runs 2 minutes 43 seconds and covers the problem, the
rulebook circuit, and every screen of the app. The payments in it are real transactions on X Layer mainnet, made in the
tUSD practice pool.

| Time | What it shows |
|---|---|
| [0:00](https://youtu.be/dVRT3yrhjSg?t=0) | The problem: every payment and every balance on X Layer is public |
| [0:19](https://youtu.be/dVRT3yrhjSg?t=19) | Shroud in one line |
| [0:29](https://youtu.be/dVRT3yrhjSg?t=29) | How a hidden payment works |
| [0:40](https://youtu.be/dVRT3yrhjSg?t=40) | The rulebook: a 15-gate TapeOut circuit, checked inside the proof |
| [1:01](https://youtu.be/dVRT3yrhjSg?t=61) | The live site |
| [1:11](https://youtu.be/dVRT3yrhjSg?t=71) | Open an account and deposit |
| [1:30](https://youtu.be/dVRT3yrhjSg?t=90) | Pay one person, then a whole team with one proof |
| [1:55](https://youtu.be/dVRT3yrhjSg?t=115) | The rulebook page and the auditor's view |
| [2:14](https://youtu.be/dVRT3yrhjSg?t=134) | Why X Layer |
| [2:26](https://youtu.be/dVRT3yrhjSg?t=146) | What is live today |

## The problem

Pay someone on X Layer and they can see your whole balance and everything you have ever paid. So can anyone else who
knows your address. A company that runs payroll on chain publishes every salary. A shop that pays a supplier shows its
competitors the price.

That blocks the payments a payments chain is for: wages, suppliers and ordinary transfers between people. Other
payment-focused chains are shipping confidentiality. X Layer has no privacy feature of any kind.

Hiding everything is not the answer either. A mixer hides who paid whom, which is what regulators object to, and nobody
can build a business on it. Shroud hides only the amounts, keeps a named auditor who can read them, and puts the
compliance rules in a public circuit that anyone can read and nobody can skip.

## 60-second tour for judges

You need a wallet on X Layer with a little OKB for gas (under 0.001 OKB for all of it). The dollars are free.

1. Open **[shroud.vercy.fun](https://shroud.vercy.fun)**, press **Connect** and pick your wallet. OKX
   Wallet, MetaMask and other browser wallets work. Shroud switches the wallet to X Layer.
2. Choose **tUSD** in the top bar. That is the practice pool. Press **Sign to unlock**, then **Open my account**.
3. Go to **Move**. Press **Get 100 tUSD**, deposit 60 and collect it. Your balance is now a commitment on chain.
4. Go to **Pay**, paste `0xb6e0fc55dd3eE5572799449DDB396a045B239A18` and type `12`. The rulebook refuses and says why.
   Type `3` and press **Seal and send**. The proof takes about a second. Open the transaction on the explorer: it shows
   the sender and the recipient, and no amount.
5. Switch to **Several people**, press **Paste a list** and paste these two lines. One proof and one transaction pay
   both.
   ```
   0xb6e0fc55dd3eE5572799449DDB396a045B239A18, 4
   0xEccd8876fc5B70554F6e77B382C5499eD5EBa8B4, 5
   ```
6. Open **[Rulebook](https://shroud.vercy.fun/#/rulebook)**. The 15 gates are read live from TapeOut circuit 1024.
   Set the eight facts and watch the answer change. No wallet is needed for this page.
7. Open **Auditor** and try to unlock it. Your wallet is refused. Only the auditor key uncovers the amounts.

No wallet to hand? Step 6 and the [mainnet proof](#mainnet-proof) need none.

## See it

Every frame below is the published app on X Layer mainnet, taken by `node e2e/media.ts` in `app/`. No mock-ups. The
account in the pictures is one of this project's own test wallets, in the practice pool.

<table>
  <tr>
    <td width="50%"><img src="docs/media/account.jpg" alt="An account with its hidden balance uncovered for its owner" /><br/><sub><b>Your account.</b> Only you can uncover the balance. The ledger shows who, and covers how much.</sub></td>
    <td width="50%"><img src="docs/media/pay-refused.jpg" alt="The rulebook refusing a payment of 12" /><br/><sub><b>Refused before you sign.</b> The app runs the rulebook first and says which rule a payment breaks.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/pay.jpg" alt="A payment of 3 that passes the rulebook" /><br/><sub><b>A payment that passes.</b> "What the chain will show": two addresses and a covered amount.</sub></td>
    <td><img src="docs/media/pay-run.jpg" alt="A pay run of two payments with a memo" /><br/><sub><b>A pay run.</b> Up to 12 payments, one proof, one transaction. Each person opens only their own line.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/rulebook.jpg" alt="The rulebook page with its NAND gates" /><br/><sub><b>The rulebook.</b> TapeOut circuit 1024, read from X Layer and drawn gate by gate.</sub></td>
    <td><img src="docs/media/auditor.jpg" alt="The auditor's view with every amount uncovered" /><br/><sub><b>The auditor's view.</b> The auditor key uncovers every amount and memo. Any other wallet is refused.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/docs.jpg" alt="The docs page inside the app" /><br/><sub><b>Docs in the app.</b> How it works, the live limits and the contract addresses.</sub></td>
    <td><img src="docs/media/landing-covered.jpg" alt="The front page with the amount covered by lines" /><br/><sub><b>The front page.</b> One scroll-driven scene: the lines lift over the amount until it can't be read.</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="68%"><img src="docs/media/disconnect.png" alt="The disconnect dialog" /><br/><sub><b>Leaving.</b> Disconnecting asks first, and tells the wallet to forget the site.</sub></td>
    <td width="32%"><img src="docs/media/phone.png" alt="The account page on a phone" /><br/><sub><b>On a phone.</b> The same account at 390 px.</sub></td>
  </tr>
</table>

## How it works

```mermaid
sequenceDiagram
    autonumber
    actor P as Payer
    participant B as Shroud app (browser)
    participant S as ShroudPool (X Layer)
    participant T as TapeOut processor
    participant V as Verifier
    actor R as Recipient
    actor A as Auditor

    P->>S: Deposit 60 USDT0 (the amount is public)
    P->>B: Pay 0xR… 3.00
    B->>S: Read both accounts' flags, the limits and the rulebook in force
    B->>B: Prove the balance covers it, the amount is encrypted to R and to the auditor, and the rulebook says ALLOW
    B->>S: act(proof, new balance commitment, encrypted payment)
    S->>T: netlist(1024), which must match the pinned hash
    S->>V: verify(proof, public inputs including the netlist)
    S-->>R: A payment is waiting. The chain shows who paid, not how much
    R->>S: Collect it into a hidden balance, with R's own proof
    A->>S: Read every payment and open the amounts with the auditor key
```

- **A balance is a commitment.** The pool stores one hiding commitment for each account. A payment replaces the sender's
  commitment and leaves the recipient an encrypted note. Deposits and withdrawals are the only amounts in the clear.
- **The rulebook is a chip, not code in the pool.** It is 15 NAND gates taped out on a TapeOut processor: eight yes/no
  facts in, ALLOW out. The pool holds no `if` statements about thresholds.
- **The chip runs inside the proof.** TapeOut circuits take public inputs. Shroud evaluates the same netlist on *private*
  inputs, in a Noir circuit, so the chain never learns which side of a threshold a payment was on.
- **The proof is tied to the chip on chain.** On every payment the pool reads the netlist from the processor, checks it
  against a pinned hash and hands it to the verifier as public inputs. A proof made for any other rule fails.
- **Pay runs ask the rulebook about every line.** The proof runs the chip once for each payment, in order, with the
  sender's total for the day growing as it goes. If one line is refused there is no proof, and nobody is paid.
- **Nothing is kept in the browser.** Every secret comes from one wallet signature and counters the pool stores, so a
  balance can be rebuilt on a new device from chain state alone.
- **No backend.** The app is static files. It talks to an X Layer RPC and to your wallet, and proves in the browser.

The default rulebook, in words:

```
ALLOW = not PAUSED and not SENDER_FROZEN and not OVER_DAILY
        and (not OVER_T1 or (SENDER_VERIFIED and TRAVEL_MEMO))
        and (not OVER_T2 or RECIPIENT_VERIFIED)
```

Small payments move freely. Above the first threshold the sender must be verified and must attach an encrypted memo for
the auditor. Above the second, the recipient must be verified too. On this deployment the thresholds are 5 and 20, with
50 a day. More in [architecture](docs/architecture.md).

## How TapeOut is used

| TapeOut piece | What Shroud does with it |
|---|---|
| **A circuit on a processor** | The rulebook is circuit **1024** on processor 222: 8 inputs, 1 output, 15 NAND gates. It is checked against its plain-language rule, and against the processor's own `eval`, on all 256 inputs. |
| **TAP-02 netlists** | `circuits/lib/src/tap02.nr` is a TAP-02 interpreter written in Noir. It evaluates any NAND-only netlist supplied as data, so one compiled circuit and one verifier serve every small TapeOut chip. A chip of up to 128 gates costs about 1,100 proof gates. |
| **The processor as source of truth** | `ShroudPool` reads the netlist from the processor on every payment and pins its hash. The policy people read on the Rulebook page is the policy the verifier enforces. |
| **Swapping the chip** | To change policy the operator points the pool at a different TapeOut circuit, after a timelock (one hour on this deployment). The proof circuit and the verifier do not change. |
| **zkEval** | `contracts/src/ZkEval.sol` is a standalone verifier for other builders: prove that any NAND-only TapeOut chip (up to 16 inputs, 128 gates, 8 outputs) produced an output on inputs that stay hidden. |
| **DeWEB** | The app is built to live in the rulebook circuit's own DeWEB container, so the chip that decides payments is also the app's address. It is tested on a fork and [not yet published on mainnet](#deploy). |

## Mainnet proof

Everything is on X Layer mainnet (chain 196), deployed at block `77883103`. The same addresses are in
[`deployments/xlayer.json`](deployments/xlayer.json), which the app is built from.

| Contract | Address |
|---|---|
| TapeOut processor 222, holding rulebook circuit **1024** | [`0x60918C204F3c94630D3D793738Fc36293c8405D6`](https://www.oklink.com/xlayer/address/0x60918C204F3c94630D3D793738Fc36293c8405D6) |
| `ShroudPool` for USDT0 | [`0xaadea0db023b5d691260243a6e3747addf10ba53`](https://www.oklink.com/xlayer/address/0xaadea0db023b5d691260243a6e3747addf10ba53) |
| `ShroudPool` for USDG | [`0xed89d7e420d4145759e99e369774db34f68af244`](https://www.oklink.com/xlayer/address/0xed89d7e420d4145759e99e369774db34f68af244) |
| `ShroudPool` for tUSD, the practice pool | [`0x18ad8ab1f1427d6816162cba45c1d0a747b3e0bd`](https://www.oklink.com/xlayer/address/0x18ad8ab1f1427d6816162cba45c1d0a747b3e0bd) |
| tUSD, a test dollar with no value that anyone can mint | [`0x2d2aa5058d09e2ba4e0c29ed197a402774cec354`](https://www.oklink.com/xlayer/address/0x2d2aa5058d09e2ba4e0c29ed197a402774cec354) |
| Verifier, single payment | [`0x692c43b3379535682348df2b3b7b9ad7c0bc7264`](https://www.oklink.com/xlayer/address/0x692c43b3379535682348df2b3b7b9ad7c0bc7264) |
| Verifier, pay run | [`0x14baaceb9d0f9d7f0df882daaa5be844c1569602`](https://www.oklink.com/xlayer/address/0x14baaceb9d0f9d7f0df882daaa5be844c1569602) |
| Operator and auditor | [`0xb6e0fc55dd3eE5572799449DDB396a045B239A18`](https://www.oklink.com/xlayer/address/0xb6e0fc55dd3eE5572799449DDB396a045B239A18) |

Payments already on mainnet. All of them were made by this project's own test wallets.

| What | Transaction |
|---|---|
| A hidden payment in real USDT0. It shows who paid whom and no amount | [`0x6d42b33a…a1e57d`](https://www.oklink.com/xlayer/tx/0x6d42b33a6dab2d1dbf6487500efe19c005851122d7f180757fa8ede7e8a1e57d) |
| A USDT0 pay run, two payments in one proof | [`0xe4f24e43…43e4de`](https://www.oklink.com/xlayer/tx/0xe4f24e4338d913d7363fe70cfeea2c23969850daadde284a3f6a30066243e4de) |
| A payment sent from the published app, in test dollars | [`0xcc9a5623…554af4`](https://www.oklink.com/xlayer/tx/0xcc9a56232dd01966d6f8a6de180b78db8d3a07586676720ae266d09b92554af4) |
| A pay run sent from the published app, in test dollars | [`0x73be14aa…0028ee`](https://www.oklink.com/xlayer/tx/0x73be14aa27e6d7530aeca3cfbd665da432d7ff771443d52585616906be0028ee) |

### What has been verified

| Check | Result |
|---|---|
| **On X Layer mainnet**, the practice pool: deposit, hidden payment, collect, withdraw, a refusal, the same payment allowed once verified, a pay run and an audit | Passed, for 0.0004 OKB in gas. |
| **On X Layer mainnet**, the USDT0 pool with real USDT0: deposit, hidden payment, collect, withdraw, a pay run and an audit | Passed. The pool received exactly the deposit and the withdrawal arrived in full. |
| **The published app on mainnet**, driven in a headless browser with a wallet injected the way an extension injects one (`node e2e/live.ts` in `app/`) | A new wallet connects, opens an account, mints test dollars, deposits, is warned about a payment the rulebook would refuse, pays, sends a pay run, and is refused the auditor view. The operator's wallet collects and reads every amount as auditor. |
| Proof of a real mainnet chip (FAB-Genisis #65) on hidden inputs, verified on a mainnet fork with the netlist read live from the processor | Accepted. Rejected for a wrong output, a different chip and a non-processor address. |
| The rulebook against the processor's `eval` | Matches on all 256 inputs. |
| A pay run with real proofs | 4 payments and a full run of 12 pass, each with one proof and one transaction. A run with one refused line pays nobody. |
| Rulebook refusals | A payment over the threshold from an unverified sender, or without a memo, cannot be proved. |
| The real USDT0 and USDG contracts on a mainnet fork, through the mainnet deploy script | Passed for both. The pool receives exactly what is deposited, and a withdrawal arrives in full. |
| Who can read an amount | The recipient and the auditor can. A different key cannot, including another person paid in the same run. |
| Wallet recovery from chain state | The rebuilt balance matches, after single payments and after pay runs. |
| Unit tests | 25 in `sdk/` and 36 in `contracts/`, including a fork test against X Layer mainnet. All pass. |

Measured on an M-series laptop, in headless Chrome, against a fork of X Layer mainnet:

| | Proof time | On one thread | Gas |
|---|---|---|---|
| One hidden payment | 0.5 s | 1.4 s | 3.1 million |
| A pay run of 12 | 1.9 s | 6.0 s | 6.2 million, about 518,000 per payment |

## Security model

The full table is in the [threat model](docs/threat-model.md). In short:

- **Amounts never touch the chain in the clear.** A payment is a commitment and two ciphertexts: one for the recipient,
  one for the auditor. The proof shows both hold the same amount.
- **No rule, no payment.** A payment is only provable if the on-chain rulebook chip outputs ALLOW for it. There is no
  way to make a hidden payment that skips the proof.
- **The rulebook can't be swapped quietly.** The pool pins the netlist's hash and refuses to act if the processor ever
  returns something else. A new rulebook is proposed in public and waits out a timelock.
- **The operator can't take or read money.** It can verify and freeze accounts, pause deposits and hidden payments, and
  change limits. No function lets it move a balance, and its role holds no decryption key.
- **A proof can't be replayed.** It is bound to the pool, the sender and the sender's current commitment, which changes
  with every action.
- **Parties are public on purpose.** There is an auditor, and senders and recipients are visible, so Shroud can't be
  used as a mixer.

## Honest limits

- **Unaudited.** The contracts, the circuits and the generated verifiers have not been audited. Deposits are capped at
  100 per account and 5,000 per pool for that reason.
- **One wallet is operator and auditor here.** The roles are separate in the contract, but this deployment gives both to
  one key. A real deployment would split them and put the operator behind a multisig.
- **A frozen account can't withdraw.** Freezing feeds the rulebook's `SENDER_FROZEN` input, and it also blocks the
  account's withdrawals until the operator unfreezes it. A pause never blocks withdrawals.
- **The auditor key can't be rotated.** Whoever holds it can read every past and future amount and memo.
- **TapeOut itself is unaudited** and its factory is still upgradeable. Shroud pins the netlist hash, so a changed chip
  stops payments instead of changing the rules.
- **Rulebook chips** must be NAND-only with 8 inputs and 1 output, up to 128 gates. REF and LATCH records are not
  supported.
- **Smart-contract wallets can't open an account yet**, because keys are derived from a wallet signature.
- **Phones are untested for proving.** The layout works on a phone; proof times were measured on desktop Chrome.
- **The app is served by an ordinary web host today.** The host adds a visitor-counting script of its own to the page
  (path, time on page, scroll depth), which calls `vercy.fun`. It is not part of the build. The DeWEB build, which has
  no such thing, is tested on a fork and waits for funding.

## Run it yourself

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

The app, against mainnet or against the fork:

```sh
cd app && pnpm dev                                         # http://localhost:5173, the mainnet deployment

cd sdk && node scripts/dev-fork.ts 0xYourWalletAddress     # a pool on the fork, and test dollars for your address
cd ../app && pnpm dev:fork                                 # the same app, pointed at the fork
```

Point your wallet's X Layer network at `http://127.0.0.1:8546` while testing on the fork.

## Deploy

```sh
cp .env.example .env        # set DEPLOYER_KEY
cd sdk
node scripts/deploy.ts              # prints the plan and the cost, sends nothing
node scripts/deploy.ts --broadcast  # tapes out the rulebook and deploys the verifiers and three pools
node scripts/live-check.ts --broadcast   # a full payment cycle with real proofs, about 0.0006 OKB
```

The deployment above cost **0.0117 OKB**: about 0.011 for taping out the rulebook and under 0.001 in gas. The deployer
becomes the pool operator, and its signature over a fixed message derives the auditor key, so there is no key file to
store. Every script prints its plan and sends nothing without `--broadcast`.

`live-check.ts` uses the practice pool unless `--pool USDT0` or `--pool USDG` is given. A real pool needs the operator's
wallet to hold 12 of its token; with less, add `--deposit 1` (or any amount from 0.2) and the payments shrink to fit.

The operator's actions are one command:

```sh
node scripts/operator.ts status 0xAccount     # the pools, and one account's flags
node scripts/operator.ts verify 0xAccount     # let an account send over the first threshold
node scripts/operator.ts freeze 0xAccount     # also: unverify, unfreeze, pause, unpause
```

**The web app.** `pnpm build` at the root writes the mainnet build to `dist`: static files that any host can serve. No
environment variables and no secrets are needed.

The live app is hosted on [Vercy](https://vercy.fun), which builds with [Railpack](https://railpack.com): every push to
`main` is built and published. Railpack sees a Vite site (the root `vite` dependency and the words `vite build` in the
build script are what it looks for), runs the script, and serves `dist` with Caddy using the [`Caddyfile`](Caddyfile) at
the root. [`railpack.json`](railpack.json) pins Node 22. The Caddyfile sets the two headers that let the prover use
every core; without them the app still works, on one thread. Any other Railpack host, such as Railway, works the same
way.

**DeWEB.** `node scripts/deweb.ts --build` prints the upload plan, and `--broadcast` publishes the app into the rulebook
circuit's own container: about 13.4 MB in about 565 transactions, 0.08 OKB to open the container and about 0.06 OKB in
gas. The build fetches nothing from outside X Layer and is tested end to end on a fork. It has not been published to
mainnet yet. Details are in [architecture](docs/architecture.md#the-app-on-deweb).

## Development

| Path | What |
|---|---|
| `circuits/` | Noir: Poseidon2, Grumpkin encryption, the TAP-02 interpreter, and the `zkeval`, `action` and `payroll` circuits |
| `contracts/` | Solidity: `ShroudPool`, `ZkEval`, TapeOut bindings, generated UltraHonk verifiers, tests |
| `sdk/` | TypeScript: TAP-02 tools and a circuit builder, the rulebook, keys, proving, the wallet, and the deploy and DeWEB scripts |
| `app/` | The web app: React, no wallet library, proves in the browser |
| `docs/` | Architecture, threat model, walkthrough, and the pictures on this page |

After changing Noir code: `cd sdk && node scripts/build-circuits.ts`, then `forge build` and `node scripts/export-abi.ts`.
`node scripts/circuit-size.ts` prints the gate counts.

Browser walkthroughs, in `app/`:

```sh
APP_URL=http://localhost:5173 node e2e/run.ts    # three people through the whole flow, with `pnpm dev:fork` running
node e2e/live.ts                                 # the published app on mainnet, about 0.0006 OKB
node e2e/media.ts                                # the pictures on this page; signs, sends nothing
```

## What's next

- **An audit**, then higher caps.
- **Publish the app to DeWEB**, so the rulebook circuit's `.tape` name is where the app lives.
- **Split the operator and the auditor**, with the operator behind a multisig and a longer timelock.
- **More rulebooks.** A payroll-only chip, a per-country chip. Each is a new TapeOut circuit and no new cryptography.
- **Larger chips.** REF and LATCH records, and more than 128 gates.
- **Smart-contract wallets**, with a key derivation that doesn't need an EOA signature.

## 中文简介

Shroud 是 X Layer 上的保密稳定币支付：链上公开"谁付给谁"，但金额与余额保密；指定的审计密钥可以解密每一笔金额，因此它是"保密"而不是"匿名"。支付必须通过一份公开的规则手册，这份规则手册是一个存放在 X Layer 上的 TapeOut 电路（电路 1024，15 个 NAND 门）。每笔支付都附带一个零知识证明，证明正是这个链上电路对不公开的事实给出了"允许"。支持批量发薪：一个证明、一笔交易最多向 12 个账户付款，每个收款人只能看到自己的金额。已部署在 X Layer 主网：https://shroud.vercy.fun

## Licence

[MIT](LICENSE). The generated verifier contracts in `contracts/src/verifiers/` are Apache-2.0 (Aztec). The Geist, Geist
Mono and Instrument Serif typefaces are under the SIL Open Font License.
