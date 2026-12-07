# Walkthrough

The live app is at https://shroud-three.vercel.app, on X Layer mainnet. This page walks through it by hand, then shows
how the same walk is run by a script.

You need a browser wallet on X Layer and a little OKB for gas: under 0.001 OKB for everything below. The practice pool's
dollars are free. tUSD is a test dollar with no value.

## By hand

| Step | What to do | What to look for |
|---|---|---|
| 1. Connect | Press **Connect** and pick your wallet. | The wallet asks which account to share. Shroud switches it to X Layer. |
| 2. Open an account | Choose **tUSD** in the top bar, press **Sign to unlock**, then **Open my account**. | One signature derives your keys. One transaction registers your encryption key. |
| 3. Deposit | Go to **Move**, press **Get 100 tUSD**, enter 60 and deposit. Then collect it. | The first deposit asks for an approval. The deposit amount is public; after collecting, the balance is not. |
| 4. A refused payment | Go to **Pay**, paste `0xb6e0fc55dd3eE5572799449DDB396a045B239A18`, type `12`. | "The rulebook would refuse this payment", with the two rules it breaks. Nothing is sent. |
| 5. A hidden payment | Change the amount to `3` and press **Seal and send**. | The proof takes about a second. The transaction on the explorer shows both addresses and no amount. |
| 6. A pay run | Switch to **Several people**, press **Paste a list**, paste the two lines below, add a memo and send. | One proof, one transaction, two people paid. |
| 7. The rulebook | Open **Rulebook**. | The 15 gates of TapeOut circuit 1024, read from X Layer. Set the facts and watch ALLOW change. All 256 cases are listed. |
| 8. The auditor | Open **Auditor** and try to unlock it. | Your wallet is refused. With the auditor key, every amount and memo is uncovered. |
| 9. Withdraw | Go to **Move** and withdraw to any address. | The amount leaves the pool in the clear and arrives in full. |

The two lines for step 6:

```
0xb6e0fc55dd3eE5572799449DDB396a045B239A18, 4
0xEccd8876fc5B70554F6e77B382C5499eD5EBa8B4, 5
```

Both addresses are this project's own test wallets. They have accounts in the practice pool, which a recipient needs
before it can be paid.

The limits on this deployment: 5 or less moves freely, above 5 the sender must be verified and attach a memo, above 20
the recipient must be verified too, and nobody sends more than 50 in a day.

## By script

The same walk, against the published app, in a headless browser with a wallet injected the way an extension injects one:

```sh
cd app
node e2e/live.ts      # connects, opens an account, deposits, pays, sends a pay run, audits. About 0.0006 OKB
node e2e/media.ts     # takes the README's pictures. Signs, sends nothing
```

`live.ts` needs `DEPLOYER_KEY` in `.env`, because the operator's wallet funds the new wallet with gas and unlocks the
auditor view. The contracts can be checked without a browser too:

```sh
cd sdk
node scripts/live-check.ts --broadcast    # deposit, hidden payment, collect, withdraw, a refusal, a pay run, an audit
```

## Transactions to open

All made by this project's own test wallets.

| What | Transaction |
|---|---|
| A hidden payment in real USDT0 | [`0x6d42b33a…a1e57d`](https://www.oklink.com/xlayer/tx/0x6d42b33a6dab2d1dbf6487500efe19c005851122d7f180757fa8ede7e8a1e57d) |
| A USDT0 pay run, two payments in one proof | [`0xe4f24e43…43e4de`](https://www.oklink.com/xlayer/tx/0xe4f24e4338d913d7363fe70cfeea2c23969850daadde284a3f6a30066243e4de) |
| A payment sent from the published app, in test dollars | [`0xcc9a5623…554af4`](https://www.oklink.com/xlayer/tx/0xcc9a56232dd01966d6f8a6de180b78db8d3a07586676720ae266d09b92554af4) |
| A pay run sent from the published app, in test dollars | [`0x73be14aa…0028ee`](https://www.oklink.com/xlayer/tx/0x73be14aa27e6d7530aeca3cfbd665da432d7ff771443d52585616906be0028ee) |
