# Outpost design

**Status, 30 December 2026: design only.** Nothing here is built. Each Parano1d fact links to the code or documentation it came from, read at Parano1d commit `6a483f5`. Anything not yet confirmed is marked **day-one check**.

## Contents

- [Contracts and state](#contracts-and-state)
- [Header store](#header-store)
- [Receipt check](#receipt-check)
- [Order book](#order-book)
- [Threat model](#threat-model)
- [Costs](#costs)
- [Checks: verified, corrected, open](#checks-verified-corrected-open)
- [Demo plan](#demo-plan)
- [Sources](#sources)

## Contracts and state

Three contracts on Base. None has an owner, a proxy or a pause switch.

| Contract | Keeps | Does |
|---|---|---|
| HeaderStore | per header: block id, parent id, height, timestamp, `tx_root`, `difficulty_target`, `log_slots`, `active_slot_count` and cumulative work; the best tip | accepts headers from anyone after checking them, and follows the branch with the most work |
| ReceiptVerifier | nothing | checks a decoded receipt against a stored header and returns the logical transaction ID, the outputs and `input_owner` |
| OrderBook | orders, reservations, pending claims, used logical transaction IDs, the USDC | escrow, reservation, claim, settlement and refund |

Amounts on the Parano1d side are in μNOID (one NOID is 1,000,000 μNOID). NOID addresses are 32 bytes.

## Header store

### Input

A relayer posts the raw 212-byte header that `paranoid_getHeaderByHeight` returns ([RPC reference][rpc]). Its fields follow `BlockHeader` ([block_header.rs][block_header]):

| Field | Bytes |
|---|---|
| `prev_block_hash` | 32 |
| `state_root` | 32 |
| `tx_root` | 32 |
| `timestamp` | 8 |
| `height` | 8 |
| `miner_address` | 32 |
| `nonce` | 16 |
| `difficulty_target` | 32 |
| `log_slots` | 4 |
| `active_slot_count` | 8 |
| `alloc_counter` | 8 |

The sizes add up to 212. **Day-one check:** the byte order of the raw encoding.

### Rules

Parano1d's `validate_header` ([header.rs][header]) checks six things in order. The store applies the same six:

1. `prev_block_hash` equals the parent's block id, a Poseidon2b sponge over the header under the `BLOCKHDR` domain.
2. `height` is the parent's height plus one.
3. `difficulty_target` equals the ASERT target. ASERT uses a 6-block epoch, and the block time moved from 20 to 30 seconds at the v2 height, 210,537 ([params.rs][params]). **Day-one check:** port `next_target` and its anchor rule exactly, and test it on a long run of mainnet headers.
4. The timestamp is above the median of the last 11 timestamps and at most 120 seconds ahead ([timestamps.rs][timestamps]). Nodes compare with their local clock; the store compares with the Base block's timestamp.
5. The proof-of-work digest is below `difficulty_target`, read as a little-endian 256-bit number. The digest is a Poseidon2b sponge under the `POWHDR__` domain over 16 fixed fields at rate 2, which makes eight rate blocks ([pow.rs][pow]).
6. `log_slots` equals the expansion result from the hard-finalized window of `active_slot_count` values. **Day-one check:** port this rule. It changes rarely (it is 24 today), so the first version may refuse a header that changes it until the port lands.

### Fork choice and depth

Parano1d picks the chain with the greatest cumulative proof-of-work ([fork_choice.rs][fork_choice]). The store does the same and keeps every valid branch it is shown. **Day-one check:** port `block_work` exactly.

The store never refuses a heavier valid branch, even one that replaces more than 18 blocks. Parano1d nodes do refuse those (`reorg_allowed`, at most `CONSENSUS_FINALITY_DEPTH` = 18), but a node is always online, and a contract only sees what relayers post. If posting paused for nine minutes, node-style finality inside the contract would let a fake branch become permanent. Following most work keeps recovery open to anyone holding the real headers.

A block is deep enough when the best tip is at least the order's depth above it. The minimum depth is 18, the same rule as Parano1d's `is_final` (tip ≥ height + 18).

## Receipt check

### What the wallet gives the seller

The wallet saves a receipt for every confirmed payment to a distinct recipient and exports it as hexadecimal text, the same text `paranoid_verifyReceipt` accepts ([receipts concept][receipts], [wallet receipts][wallet_receipts]). The receipt is a `ParanoidReceipt` ([receipt.rs][receipt]):

| Field | Meaning |
|---|---|
| `paged_spend` | the canonical PagedSpend encoding with an empty authorization field; its ordered pages derive the logical transaction leaf |
| `tx_index`, `tx_count` | the logical position and the real transaction count in the block |
| `merkle_path` | sibling hashes from leaf to root, always depth 8 (256 leaves) |
| `claimed_root`, `claimed_height` | the transaction root and height the receipt claims |
| `summary` | logical transaction ID, inputs, outputs, fee, confirmed height and Unix time |

### Steps on Base

The web app decodes the hex and passes the fields as calldata. The contract re-derives everything it relies on:

1. Rebuild the logical transaction ID from the pages. **Day-one check:** port the derivation in `validate_paged_spend`, including spends with more than one page.
2. Read each output's `owner` and `amount` ([types.rs][types]) and the page's `input_owner` from the pages, never from `summary`.
3. Fold the depth-8 Merkle path with Poseidon2b compression from the leaf to the root, taking left or right from `tx_index`, and require `claimed_root`. This is `verify_merkle_inclusion`.
4. Load the stored header at `claimed_height` on the best branch. Require its `tx_root` to equal `claimed_root` and its timestamp to equal the confirmed time. This is `verify_against_header`.
5. Refuse trade and native-asset receipts in the first version. Parano1d binds those to the full header with extra rules (`is_trade`, `is_native`), and plain NOID payments do not need them.

Steps 1 to 3 are Parano1d's offline inclusion check. Step 4 is its canonical check, with the header store standing in for the live node.

The sender check holds because Parano1d binds every spend's authorization to the logical transaction ID and the input owner ([signatureless ownership][ownership]). A valid block cannot carry a page whose `input_owner` did not authorize it.

## Order book

```mermaid
flowchart LR
  S(("start")) -->|"buyer locks USDC"| O["Open"]
  O -->|"seller reserves with a deposit"| R["Reserved"]
  R -->|"reservation expires, deposit goes to the buyer"| O
  R -->|"receipt passes every check"| C["Claimed"]
  C -->|"challenge window passes, block still deep"| D["Settled"]
  C -->|"a heavier branch drops the block, deposit goes to the buyer"| O
  O -->|"deadline passes, buyer takes the USDC back"| F["Refunded"]
```

| Parameter | First value | Why |
|---|---|---|
| Minimum depth | 18 blocks, about 9 minutes | Parano1d's own finality |
| Suggested depth | grows with the order's value | see threat 1 |
| Reservation window | 60 minutes | time to pay, reach depth 18 and claim |
| Challenge window | 15 minutes | time for anyone to post a heavier real branch |
| Deposit | 2% of the order, at least 1 USDC | makes reserving and walking away cost something |

These values are a starting point and will be tuned on Base Sepolia.

A payment counts for a reservation only if its block is higher than the store's best tip at the moment of reserving. That only means "paid after reserving" while the store is current, so `reserve` refuses when the newest stored block is more than 10 minutes old by Parano1d block time. The same rule stops a seller from paying into an order they could not claim in time. The buyer gives a fresh NOID address for each order, so no unrelated payment lands on it.

## Threat model

| # | Threat | What stops it | What remains |
|---|---|---|---|
| 1 | A miner with most of the hash power builds a private branch holding a fake payment and posts it to Base | depth, and the fact that Parano1d nodes never accept that branch, so its blocks earn nothing | at depth 18 the attacker forgoes about 270 NOID of rewards, roughly $40 on 30 December; a larger order needs the deeper depth the app suggests |
| 2 | A minority miner extends a fake branch while nobody posts real headers | the challenge window; anyone can post the heavier real branch | one honest relayer must be online during the window |
| 3 | An edited receipt (amount, recipient, path) | page hashing and the Merkle path | none |
| 4 | One receipt used for two orders | the used-ID set | none |
| 5 | Someone else's payment to the buyer's address | the sender check, the freshness check and a fresh address per order | the seller only names a NOID address and never proves they own it, so a buyer who reuses an address that anyone else pays can lose the order to a stranger; the app warns about used addresses |
| 6 | The buyer front-runs the seller with a self-payment | payouts go only to the reserving seller, and the sender check fails | none |
| 7 | Reserving orders without paying | the deposit goes to the buyer | the deposit size sets the cost |
| 8 | Header spam or fork spam | each header needs valid proof of work at the ASERT target, and the poster pays gas | none |
| 9 | Timestamp games | the median of 11 and Base time plus 120 seconds | Base clock skew of a few seconds |
| 10 | A Parano1d consensus upgrade | nothing in the contract; a new deployment follows | orders open across the upgrade are refunded after their deadline |
| 11 | Base per-transaction gas limits | each call stays under about 16 million gas | **day-one check** |
| 12 | The authors turn hostile | no admin key, proxy or pause; anyone can relay; the contracts work without the web app | the authors' relayer going offline |
| 13 | A seller loses wallet data before exporting the receipt | the wallet rebuilds receipts while nodes keep the block body | after the latest 42 blocks the receipt is gone |
| 14 | USDC's issuer freezes the order book | nothing | outside Outpost's control |

## Costs

### Measured before the build

One Poseidon2b permutation cost about 430,000 gas in a local Foundry test (solc 0.8.30, optimizer on with 200 runs, EVM version cancun), using an existing MIT-licensed Solidity implementation. Outpost will use its own implementation written from Parano1d's Rust code, and step 0 of the build re-measures it.

### Estimates

| Item | Permutations | Gas |
|---|---|---|
| Proof-of-work digest | 8 | about 3.4 million |
| Block id | about 8 | about 3.4 million |
| One header | about 16 | about 6.9 million |
| One receipt check | about 30 | about 13 million |

Parano1d's native-asset vaults research quotes Base mainnet execution at about $0.0134 per million gas ([native-asset vaults][vaults]). At that rate one header costs about $0.09, all 2,880 headers of a day about $265, and a receipt check about $0.17 before data fees. Base Sepolia costs nothing.

On mainnet, checking every header is the cost to remove. The plan is optimistic posting: a relayer posts headers with a bond, and anyone can force the full check of one header and take the bond if it fails.

## Checks: verified, corrected, open

### Verified

| Fact | Source |
|---|---|
| Receipts stay checkable offline after pruning; the canonical check asks a node for the header | [receipts concept][receipts] |
| `verify_against_header` compares height, `tx_root` and timestamp | [receipt.rs][receipt] |
| The transaction tree has depth 8 | [receipt.rs][receipt], [receipts concept][receipts] |
| Finality is 18 blocks, and nodes refuse deeper reorganisations | [params.rs][params], [header.rs][header], [fork_choice.rs][fork_choice] |
| Header fields; raw headers are 212 bytes | [block_header.rs][block_header], [RPC reference][rpc] |
| Proof-of-work digest: `POWHDR__` sponge, 16 fields, rate 2 | [pow.rs][pow] |
| Median of 11 timestamps; 120 seconds of future drift | [timestamps.rs][timestamps], [params.rs][params] |
| Every RPC method carries the `paranoid_` prefix | [RPC reference][rpc] |
| The wallet saves receipts and exports hex text that its Verify tab accepts | [wallet receipts][wallet_receipts] |
| Spend authorization is bound to the logical transaction ID and the input owner | [signatureless ownership][ownership] |
| Outputs carry `owner` and `amount`; pages carry `input_owner` | [types.rs][types], [receipt.rs][receipt] |
| The block subsidy is 16 NOID from height 210,537 to 1,261,736, and each of two funds takes 5% | [funds README][funds] |
| On 30 December: 2,880 blocks and about 41,478 NOID of rewards in 24 hours | [chain stats][stats] |
| Parano1d's crates are Apache-2.0 | [Cargo.toml][cargo] |
| Parano1d's own research ran its Base contracts on Base Sepolia | [native-asset vaults][vaults] |

### Corrected

1. **Finality.** A first draft asked for "18 confirmations, one more than a 17-block reorganisation limit". There is no 17 in the code. Nodes refuse reorganisations deeper than 18 and call a block final when the tip is 18 above it, so the minimum depth follows `is_final`.
2. **Header cost.** The first estimate, about $200 a day, counted one hash per header. A header needs two sponges, the proof-of-work digest and the block id, about 16 permutations, which makes about $265 a day.
3. **Fork choice.** A first draft copied node finality into the contract. That would let a fake branch become permanent if relaying paused, so the store follows most work and relies on depth and the challenge window instead.
4. **"No bridge".** A contract that follows another chain's headers is a light-client bridge. The narrower claim holds: no custodian, no wrapped token, no admin key.
5. **Market depth.** An early figure said about $100 of selling moved the price 2%. The order book on 30 December had no orders within 2% of the mid price at all.

### Open

1. Poseidon2b sponge and compression in Solidity, bit for bit with `noid_poseidon2b`, and their real gas.
2. The raw header's byte order.
3. The ASERT port across the change from 20 to 30 seconds.
4. The `log_slots` expansion rule.
5. `block_work` and cumulative work.
6. The logical transaction ID for spends with more than one page.
7. Decoding the receipt hex.
8. Base's per-transaction gas limit.
9. Deposit, reservation and challenge-window values.
10. Demand. No buyer has been asked whether they would lock USDC for NOID on Base. This is the weakest part of the design.

## Demo plan

Two minutes, website only.

1. The app shows the header store's tip next to Parano1d's live tip.
2. A buyer opens an order with test USDC. The wallet pops up and the Base Sepolia transaction link appears.
3. A seller reserves it, sends a real NOID payment from a Parano1d wallet and exports the receipt.
4. The seller pastes the receipt. The app lists each check as the contract runs it, with the claim transaction.
5. An edited copy of the same receipt, with the amount changed, is refused on chain.
6. After the challenge window the seller settles and the USDC arrives, with its transaction link.

Never on screen: a terminal, a number not read from a chain, or a claim without its transaction.

## Sources

- Parano1d code at commit `6a483f5`: [receipt.rs][receipt], [header.rs][header], [pow.rs][pow], [params.rs][params], [timestamps.rs][timestamps], [block_header.rs][block_header], [fork_choice.rs][fork_choice], [types.rs][types], [Cargo.toml][cargo].
- Parano1d documentation source at commit `6257735`: [receipts concept][receipts], [wallet receipts][wallet_receipts], [signatureless ownership][ownership], [RPC reference][rpc].
- Parano1d funds at commit `3fffea3`: [funds README][funds].
- Parano1d research: [native-asset vaults][vaults].
- Market and chain figures, read 30 December 2026: [order book][book] (best bid 0.14221301, best ask 0.15079 USDT), [24-hour volume][volume] (one ticker, about $16,504), [chain stats][stats] (tip 442,196; 2,880 blocks and 41,477.92 NOID of rewards in 24 hours).
- Precedent: [BTC Relay][btcrelay], Bitcoin headers checked by an Ethereum contract since 2016.

[receipt]: https://github.com/ignotusnemo/parano1d/blob/6a483f5d9510a7cceec9dbc9df73793f5eda38d2/noid_chain/src/consensus/receipt.rs
[header]: https://github.com/ignotusnemo/parano1d/blob/6a483f5d9510a7cceec9dbc9df73793f5eda38d2/noid_chain/src/consensus/header.rs
[pow]: https://github.com/ignotusnemo/parano1d/blob/6a483f5d9510a7cceec9dbc9df73793f5eda38d2/noid_chain/src/consensus/pow.rs
[params]: https://github.com/ignotusnemo/parano1d/blob/6a483f5d9510a7cceec9dbc9df73793f5eda38d2/noid_chain/src/consensus/params.rs
[timestamps]: https://github.com/ignotusnemo/parano1d/blob/6a483f5d9510a7cceec9dbc9df73793f5eda38d2/noid_chain/src/consensus/timestamps.rs
[block_header]: https://github.com/ignotusnemo/parano1d/blob/6a483f5d9510a7cceec9dbc9df73793f5eda38d2/noid_chain/src/block_header.rs
[fork_choice]: https://github.com/ignotusnemo/parano1d/blob/6a483f5d9510a7cceec9dbc9df73793f5eda38d2/noid_chain/src/consensus/fork_choice.rs
[types]: https://github.com/ignotusnemo/parano1d/blob/6a483f5d9510a7cceec9dbc9df73793f5eda38d2/noid_tx/src/types.rs
[cargo]: https://github.com/ignotusnemo/parano1d/blob/6a483f5d9510a7cceec9dbc9df73793f5eda38d2/Cargo.toml
[receipts]: https://github.com/ignotusnemo/parano1d-docs/blob/62577352c19d8bbfdf20f24c9e72e451af46bc3a/content/en/concepts/receipts.md
[wallet_receipts]: https://github.com/ignotusnemo/parano1d-docs/blob/62577352c19d8bbfdf20f24c9e72e451af46bc3a/content/en/wallet/receipts.md
[ownership]: https://github.com/ignotusnemo/parano1d-docs/blob/62577352c19d8bbfdf20f24c9e72e451af46bc3a/content/en/concepts/signatureless-ownership.md
[rpc]: https://github.com/ignotusnemo/parano1d-docs/blob/62577352c19d8bbfdf20f24c9e72e451af46bc3a/content/en/reference/rpc.md
[funds]: https://github.com/ignotusnemo/parano1d-funds/blob/3fffea3a974ec6850e31870d5bd65f0a0beed0ec/README.md
[vaults]: https://lab.parano1d.org/research/native-asset-vaults/
[book]: https://api.noidium.com/v1/markets/safetrade/noidusdt/book
[volume]: https://api.coingecko.com/api/v3/coins/parano1d/tickers
[stats]: https://api.noidium.com/v1/chain/stats
[btcrelay]: https://github.com/ethereum/btcrelay
