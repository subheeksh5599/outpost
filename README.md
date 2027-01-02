<div align="center">

<img src="docs/media/cover.webp" alt="Outpost" width="900">

# Outpost

### A Base contract that checks NOID payments against Parano1d's own block headers, so USDC can buy NOID with no custodian in between.

![Status](https://img.shields.io/badge/status-live%20on%20testnet-2fbf7f)
![Network](https://img.shields.io/badge/Base%20Sepolia-deployed-0052ff)
![Tests](https://img.shields.io/badge/forge%20tests-108%20passing-5b3df5)
![Reads](https://img.shields.io/badge/reads-Parano1d%20mainnet-111111)

**[ Live site ↗ ](https://outpost-noid.vercel.app)** · **[ Open the app ↗ ](https://outpost-noid.vercel.app/app)** · **[ Design ↗ ](docs/DESIGN.md)** · **[ How it works ↓ ](#how-outpost-works)** · **[ Guarantees ↓ ](#where-each-guarantee-is-enforced)** · **[ Threat model ↗ ](docs/DESIGN.md#threat-model)** · **[ Build plan ↓ ](#build-plan)**

</div>

**Status, 2 January 2027: deployed on Base Sepolia.** The three contracts are live with verified source, and the live verifier has accepted a real mainnet NOID payment (see [Live status](#live-status)). A full order has been opened, reserved, claimed and settled through the web app on a fork of Base Sepolia, with live Parano1d blocks and a real payment another user had just made. On 2 January the live contracts settled an order against a real mainnet payment made after the reservation. That was a rehearsal, not a trade: one test key was both buyer and seller, and the payment was a routine payout between two other addresses. A trade between two people has not happened yet.

Outpost lets a contract on Base decide by itself whether a NOID payment happened. Parano1d gives every payment to another address a receipt that stays checkable after nodes delete the block body. The last step of that check, whether the receipt matches the canonical header, needs a Parano1d node today. Outpost moves that step onto Base: a contract keeps its own copy of Parano1d's headers, checks their proof of work, and checks receipts against them.

The first product on top is an order book. A buyer locks USDC in one transaction and can go offline. Any NOID holder fills the order with an ordinary payment from any Parano1d wallet. The contract pays the seller once the receipt checks out. Nobody holds the money in between, nothing is wrapped, and the contracts have no admin key.

```text
NOID payment  +  its receipt  +  Parano1d headers 18 blocks deep  =  USDC released on Base
```

## Live status

| Surface | Status | The evidence |
|---|---|---|
| Design | Written | [docs/DESIGN.md](docs/DESIGN.md) |
| Poseidon2b in Solidity | Matches the reference Rust output on every vector; 396,855 gas per permutation | `contracts/test/Poseidon2b.t.sol` |
| Header store | Live. Checks parent link, height, ASERT target, median time, proof of work, `log_slots` and most-work fork choice on real mainnet headers | [0x95069517…](https://sepolia.basescan.org/address/0x95069517eA0FFdB4FD419e64D77156293EbB3907), `HeaderStore.t.sol` (20 tests on 58 real headers) |
| Receipt verifier | Live. Accepted real mainnet payment `2bda2c45…` (height 449,738) against the live header store | [0x0C2ab234…](https://sepolia.basescan.org/address/0x0C2ab234561907d69F5a88910Bb548765D144dDA), page cache tx [0x48df4d8a…](https://sepolia.basescan.org/tx/0x48df4d8a608d9e1b9f64705f067497a7b1aa8a9f7b57a74e5928d0cb19f3ec92), 11 real receipts in `ReceiptVerifier.t.sol` |
| Order book | Live. One rehearsal order settled | [0xf12c9729…](https://sepolia.basescan.org/address/0xf12c9729bd7DaE25040E5C036F4885a992254482), `OrderBook.t.sol` and `OrderBookRealReceipt.t.sol` (52 tests) |
| Header relayer | Working, run per session. 50 real headers posted past the checkpoint at 449,707 when this deployment opened | `tools/relayer`, e.g. [0xe5702907…](https://sepolia.basescan.org/tx/0xe5702907aaf90efea7651edd88b3fbf81e5fd8b68ea32aeb26dcd610131a08ea) |
| Web app | [Live](https://outpost-noid.vercel.app): landing page plus `/app` (trade, order actions, payment check, block sync) | `web/` |
| Source verification | Exact match on Sourcify for all three contracts | [Sourcify](https://sourcify.dev/) |
| Settlement with a fresh NOID payment | Rehearsed live on 2 January with someone else's payment (block 449,802, reserved at 449,770). The contract paid out 2 test USDC: the 1 USDC order and the 1 USDC deposit | [reserve](https://sepolia.basescan.org/tx/0x4e3c8f0f65bf443ce80d04405f605003228445c4d7b30f70faddb80b8ad1492f), [claim](https://sepolia.basescan.org/tx/0x21577b4c27aa3f2b216b2a4e06469852a1af738379333b31f0356e28e6c66425), [settle](https://sepolia.basescan.org/tx/0xeca93e3d483619b7124bb1a7a43cef277dc9603f4bc5a87dd1b23c5164f3a4ac), [rehearsal.json](contracts/deployments/rehearsal.json) |
| Claims refused live | Claimed before 18 blocks (`NotDeepEnough`), edited amount (`BadBalance`), same receipt for a second order (`ReceiptAlreadyUsed`) | [early](https://sepolia.basescan.org/tx/0x3b2ef22f4753101574d9da8d785bf5099d5f727cefd6bb7cfa54ddfe3fbe37ce), [edited](https://sepolia.basescan.org/tx/0xf28751f2b3a7d0b20c2adfb17fd4f3ce3d1ec25bd02b65bb383780813c8f0b17), [reused](https://sepolia.basescan.org/tx/0xb5771d4e40f523886ac896fe4d424ef1bfd5bacd6f14221fba704b2dbaa9d5ee) |
| Trade between a real buyer and seller | Not yet | Needs a seller with NOID |

### What changed from the design while building

- **Claiming takes two transactions.** Checking a whole receipt costs more than Base's 16,777,216 gas cap per transaction. `cachePages` first stores each page's Poseidon2b hash (anyone can call it, and a wrong value cannot be stored), then `claim` fits under the cap. The app sends both.
- **Headers come from Parano1d's own peer-to-peer network.** No public node serves raw headers, and the explorer leaves out the nonce and `tx_root`. The relayer syncs headers over P2P, checks each one with the reference code, and posts two per transaction (about 7.25M gas each).
- **One deploy-time assumption.** The header store starts from a checkpoint: 36 real headers ending at 449,707. Only the checkpoint is hashed on chain; anyone can check the other links for free with `checkContextLink`.
- **The relayer runs in sessions.** Keeping the store at the tip all day costs about 0.1 test ETH. A fresh deployment from a recent checkpoint costs about 0.0001, so `tools/session.sh deploy` starts a session and `tools/session.sh watch` keeps it current.
- **No reservations while the store is behind.** A payment counts only if its block is above the store's tip at reservation. If the store lags, a payment made earlier would pass that test, and a seller could pay without being able to claim in time. `reserve` now refuses when the newest stored block is more than 10 minutes old. The first deployment lacked this rule and has been replaced.

## What is post-quantum here, and what is not

| Part | Today |
|---|---|
| NOID ownership and spending | Parano1d's own design. An address is the Poseidon2b image of a 256-bit secret, and spending proves knowledge of that secret with a zero-knowledge proof, with no elliptic-curve signature. Outpost changes nothing here. |
| The check on Base | Poseidon2b hashing and integer arithmetic only: transaction pages, the Merkle path, header ids, the difficulty target and proof of work. No signature scheme enters it. |
| Base accounts, USDC and payouts | secp256k1 ECDSA, like every Base account. Not post-quantum. |

## The 20-second pitch

NOID trades on one tracked exchange market. On 30 December its best bid and best ask were about 6% apart, with no orders within 2% of the mid price, and the day's volume was about $16,500 ([sources](docs/DESIGN.md#sources)). Every other route between NOID and dollars needs an exchange account, an operator you trust, or two people online through a multi-step swap.

Outpost turns a plain NOID payment into something a Base contract can verify by itself. The buyer signs one transaction and leaves. The seller uses the wallet they already have. The contract checks Parano1d's proof of work and the payment's receipt, then pays.

## Table of contents

- [What Outpost is NOT](#what-outpost-is-not)
- [The problem Outpost solves](#the-problem-outpost-solves)
- [How Outpost works](#how-outpost-works)
- [Architecture](#architecture)
- [Where each guarantee is enforced](#where-each-guarantee-is-enforced)
- [Attack → test](#attack--test)
- [Who controls what](#who-controls-what)
- [What it costs](#what-it-costs)
- [Limitations](#limitations)
- [Build plan](#build-plan)
- [Tech stack](#tech-stack)

## What Outpost is NOT

- **Not a new mechanism.** Contracts that store another chain's headers and check its proof of work have verified Bitcoin payments on Ethereum since 2016. Outpost is the Parano1d version, built on receipts that Parano1d designed to stay checkable after the block body is gone.
- **Not a custodian or a wrapped token.** USDC waits in the order book until a receipt settles it or the buyer takes it back. NOID never leaves Parano1d.
- **Not an exchange.** There is no matching engine and no price feed. Each buyer names a price, and sellers take it or leave it.
- **Not an oracle.** Anyone may post headers, and the contract checks every one.
- **Not upgradeable.** There is no admin key, proxy or pause switch. A Parano1d consensus change means a new deployment.

## The problem Outpost solves

NOID is hard to buy and hard to sell. Its one tracked market is a single exchange's NOID/USDT pair. On 30 December 2026 the best bid there was 0.1422 USDT and the best ask 0.1508, and a day's volume was about $16,500.

No other blockchain can see Parano1d, so every route to dollars or ETH leans on someone: an exchange that holds your coins, an operator who promises to pay, or a swap where both people stay online while secrets and timeouts play out.

Parano1d's documentation already splits receipt checking into two questions. Offline inclusion "checks that the transaction data, position and Merkle path reconstruct the claimed transaction root. It needs no node and continues to work after the block body has been pruned." Canonical verification "asks a live node whether the permanent header at the claimed height has that transaction root." Outpost answers the second question inside a Base contract, and that is what lets a contract pay against a receipt.

## How Outpost works

### Buying NOID

1. Connect a Base wallet. Enter the NOID amount, the USDC price, a fresh NOID address to receive it and a deadline.
2. Lock the USDC. That is the buyer's only transaction. If nobody fills the order by the deadline, the buyer takes the USDC back.

### Selling NOID

1. Reserve an open order with a small USDC deposit. The reservation records the seller's Base payout address and the NOID address the payment will come from.
2. Send an ordinary NOID payment of at least the order amount to the buyer's address, from that NOID address, with any Parano1d wallet.
3. Paste the payment's transaction ID into the app, which fetches the receipt, or paste the receipt hex the wallet saved. When the block is 18 deep, the contract checks the receipt. After a 15-minute challenge window it pays the USDC and returns the deposit.

### What the contract checks before it pays

1. The receipt's transaction pages hash to its logical transaction ID, and the depth-8 Poseidon2b Merkle path leads from that ID to the claimed `tx_root`.
2. The header store holds a header at the claimed height with that `tx_root` and timestamp, on the branch with the most work, at least 18 blocks below the tip.
3. The payment's outputs pay the order's NOID address at least the order amount in total.
4. The payment's `input_owner` is the NOID address the seller named when reserving.
5. The block is above the store's newest block at the time of the reservation, and that block was at most 10 minutes old.
6. This logical transaction ID has never settled an order before.
7. No heavier branch that drops the block appeared during the challenge window.

Checks 1 and 2 are what `verify_merkle_inclusion` and `verify_against_header` do in Parano1d's `noid_chain` crate. Checks 3 to 7 are the order rules.

## Architecture

```mermaid
flowchart LR
  W["NOID wallet<br/>pays and saves the receipt"]
  N["Parano1d node"]
  R["Relayer, anyone<br/>posts raw headers"]
  A["Web app<br/>orders and receipt paste"]
  H["HeaderStore<br/>parent link, ASERT target,<br/>timestamps, proof of work, most work"]
  V["ReceiptVerifier<br/>pages, Merkle path,<br/>outputs, sender"]
  K["OrderBook<br/>USDC escrow, reserve,<br/>claim, refund"]
  N -->|"peer-to-peer header sync"| R
  R -->|"212-byte headers"| H
  W -->|"receipt hex"| A
  A -->|"lock, reserve, claim"| K
  K --> V
  V --> H
```

The relayer and the web app hold no authority. Base checks every header and every receipt, so anyone running the same code, or calling the contracts directly, can replace either one.

## Where each guarantee is enforced

| # | Guarantee | Enforced in | Test |
|---|---|---|---|
| 1 | No payout unless the receipt's Merkle path rebuilds a `tx_root` the store holds at that height | ReceiptVerifier | `test_revert_pathSiblingChanged`, `test_revert_claimedRootChanged`, `testFuzz_anyCheckedByteFlipReverts` |
| 2 | No payout unless that header is on the most-work branch and deep enough when the claim settles | HeaderStore, OrderBook | `test_revert_notDeepEnough`, `test_revert_settleAfterReorg`, `test_revert_settleWhenTipFellBelowDepth` |
| 3 | No payout unless the payment's outputs pay the order's NOID address at least the order amount | OrderBook | `test_revert_insufficientAmount`, `test_revert_paymentToAnotherAddress`, `testFuzz_underpaymentRefused` |
| 4 | No payout unless the payment came from the NOID address the seller named | OrderBook | `test_revert_wrongSender`, `test_revert_realReceiptWrongSeller` |
| 5 | No payout for a payment in a block the store already held at reservation, and no reservation while the store is over 10 minutes behind | OrderBook | `test_revert_stalePaymentAtOrBelowReservedTip`, `test_revert_reserveWhileStoreIsBehind` |
| 6 | One receipt settles at most one order | OrderBook | `test_revert_receiptUsedTwiceIsolated` |
| 7 | A payout goes only to the reserving seller's Base address | OrderBook | `test_revert_nonReservingSellerClaims`, `test_settlePaysSellerUsdcAndDeposit` |
| 8 | After the deadline, with nothing reserved or pending, the buyer can always take the USDC back | OrderBook | `test_refundAfterDeadlineWhenOpen`, `testFuzz_expireThenRefund` |
| 9 | Every stored header passes Parano1d's header rules | HeaderStore | `test_acceptsRealMainnetRun`, `test_rejectsBadNonce`, `test_rejectsBadTarget`, `test_rejectsBadParent` |
| 10 | The store always switches to a heavier valid branch | HeaderStore | `test_noPow_syntheticHeavierBranchReorgsAndRealBranchWinsBack` |
| 11 | USDC leaves an order only as a refund to the buyer or a payout to the reserving seller | OrderBook | `testFuzz_fullPathConservesFunds` |

## Attack → test

| The abuse | What answers it | Test |
|---|---|---|
| Edit the amount or recipient in a real receipt | The pages no longer hash to the leaf on the Merkle path | `test_revert_editedRealReceipt`, `test_revert_recipientChanged` |
| Replay one receipt for a second order | The logical transaction ID is already marked used | `test_revert_receiptUsedTwiceIsolated` |
| Claim with someone else's payment to the buyer's address | Partly answered. The payment must come from the address the seller named and be newer than the reservation, but nothing proves the seller owns that address. A buyer who uses a new address is safe, and the app warns when the address has been used (see [Limitations](#limitations)) | `test_revert_wrongSender`, `test_revert_stalePaymentAtOrBelowReservedTip` |
| The buyer pays their own address to cancel a seller's claim | Payouts go only to the reserving seller, and the buyer's payment fails the sender check | `test_revert_nonReservingSellerClaims`, `test_revert_wrongSender` |
| Claim from a block that is not final yet | Depth is checked at claim and again at settlement | `test_revert_notDeepEnough` |
| Mine a private branch while nobody relays | Anyone can post the heavier real branch during the challenge window | `test_challengeAfterReorgReopensAndPaysBuyer`, `test_realReceiptChallengedAfterReorg` |
| Reserve every order and never pay | An expired reservation's deposit goes to the buyer | `test_expireReturnsDepositToBuyerAndReopens` |
| Pay before reserving while the store is behind, then claim the old payment as new | Reservations are refused when the newest stored block is over 10 minutes old | `test_revert_reserveWhileStoreIsBehind` |
| Post headers with weak proof of work or a wrong target | The header is refused | `test_rejectsBadNonce`, `test_rejectsBadTarget` |
| Post a timestamp far in the future | Refused beyond Base time plus 120 seconds | `test_rejectsTimestampTooFarAhead` |

## Who controls what

| Party | Can | Cannot |
|---|---|---|
| Buyer | open an order; take the USDC back after the deadline when nothing is reserved or pending | take it back during a live reservation or a pending claim |
| Seller | reserve, pay, claim, settle | be paid without a receipt that passes every check |
| Relayer (anyone) | post headers | post a header that fails Parano1d's rules, or stop anyone else posting |
| Outpost's authors | run a relayer and the web app | move, freeze or redirect USDC, change the rules, pause or upgrade the contracts |
| USDC's issuer | freeze any address, the order book included | (outside Outpost's control) |

## What it costs

| Item | Gas | Source |
|---|---|---|
| One Poseidon2b permutation | 396,855 | measured, `test_gas_permuteFlat` |
| One header (proof-of-work digest plus block id) | about 7.2 million | measured on Base Sepolia |
| Storing one receipt page's hash | about 9.3 million | measured on Base Sepolia |
| Claim, one-page receipt | about 8.3 million | measured, `test_realReceiptClaimAndSettle` |
| Deploying all three contracts | about 21 million | measured on Base Sepolia |

Parano1d's native-asset vaults research prices Base mainnet execution at about $0.0134 per million gas. At that rate a claim with its page hash costs about $0.24 and checking every header costs about $280 a day. Base Sepolia gas is free, so the first deployment costs nothing to run. Before any mainnet deployment, headers move to optimistic posting, with a full check only when someone disputes one.

## Limitations

- **Security rests on Parano1d's proof of work.** Whoever controls most of Parano1d's hash power for 18 blocks, about nine minutes, can fake a final payment on a private branch. Parano1d nodes refuse reorganisations deeper than 18 blocks, so that branch never pays its miner: the attacker gives up about 270 NOID of block rewards, roughly $40 on 30 December. Larger orders need a deeper depth, and the app will suggest one from the order's value.
- **A seller does not prove they own the NOID address they name.** If the buyer's address already receives payments, a stranger can name that payer, wait for the next payment and claim the order with it. The buyer must use a new address for each order. The app looks the address up and warns, but the contract cannot enforce it.
- **One honest relayer must be online.** The challenge window only helps if someone posts the real headers during it. Anyone can, and the authors will run one.
- **Checking every header on Base mainnet is expensive**, about $280 a day. The design starts on Base Sepolia.
- **A Parano1d consensus change needs a new deployment.** A proof-of-work or header-format upgrade would stop new headers from validating. One such upgrade exists in the code without a mainnet height (`MAINNET_PROOF_HASH_ACTIVATION_HEIGHT` is `None`).
- **Receipts live on the seller's device.** The wallet saves them locally and does not restore them from the master secret. A seller who loses wallet data before exporting can rebuild a receipt only while nodes still keep the block body, which covers the latest 42 blocks.
- **USDC's issuer can freeze addresses**, the order book included.
- **Demand is untested.** No buyer has said yet that they would lock USDC for NOID on Base.

## Build plan

| Step | Days | Ships | Accepted when |
|---|---|---|---|
| 0 | 1–3 | Poseidon2b sponge and compression in Solidity | A Base Sepolia call recomputes a real mainnet header's proof-of-work digest and block id, equal to the node's bit for bit |
| 1 | 4–6 | Header store and Rust relayer | Base Sepolia tracks mainnet within two blocks for an hour, and a heavier-branch test passes |
| 2 | 6–7 | Receipt verifier | A real mainnet payment receipt verifies on Base Sepolia and edited copies revert |
| 3 | 7–9 | Order book and web app | An order is opened, reserved, paid with real NOID and settled from the website |
| 4 | 10–12 | Refusal runs | Every row of [Attack → test](#attack--test) reverts on Base Sepolia |
| 5 | 13–14 | Docs and demo | Every Live status row points at a transaction or a test |

Step 0 can kill the design. If a header costs far more than the estimate, or the digests do not match, the header store needs a different approach before anything else is built.

## Tech stack

| Layer | Used |
|---|---|
| Contracts | Solidity, Foundry |
| Relayer | TypeScript and viem, reading headers from an independent Rust verifier that syncs Parano1d's peer-to-peer network |
| Web app | TypeScript, React, viem |
| Networks | Base Sepolia, reading Parano1d mainnet |
