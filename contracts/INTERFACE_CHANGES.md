# Interface changes against the build spec

Written by the receipt and order-book work. Every item below is an addition or a documented
semantic choice; the functions, structs, enum and events in the spec are unchanged.

## Shared interfaces

- `src/interfaces/IHeaderStore.sol` holds `StoredHeader` and the four reads (`bestTip`,
  `canonicalAt`, `getHeader`, `isFinal`). HeaderStore implements it. Byte fields are raw header
  bytes (no reordering).
- `src/interfaces/IReceiptVerifier.sol` holds `Output`, `VerifiedPayment` and `verify`. The ABI is
  the one in the spec (`tuple(bytes32,uint64,uint64,bytes32,tuple(bytes32,uint64)[])`).

## ReceiptVerifier

- `constructor(address headerStore)`.
- **Added `cachePages(bytes receipt, uint256 first, uint256 count) returns (bytes32[])`,
  `pageHashOf(bytes32) view returns (bytes32)` and `event PageHashCached(bytes32 indexed pageKey,
  bytes32 pageHash)`.** Reason: gas. One Tx8x2 page hash is up to 31 Poseidon2b permutations; a
  one-page, one-input payment costs about 43 permutations in total, measured at 17.3M gas with the
  current permutation (about 397k gas), above Base's 16,777,216 per-transaction cap. The memo maps
  keccak256(323 raw page bytes) to that page's hash; it holds only results of a pure function of
  those bytes, so anyone may fill it and nobody can fill it wrongly. `verify` stays `view` and uses
  the memo when present, otherwise computes.
- **Flow for the web app and relayer:** before `claim`, send `cachePages(receipt, k, 1)` for each
  page k (any sender; measured at most 12.6M gas per page), then `claim(id, receipt)` (measured
  8.3M gas for a one-page receipt, 9.9M for a four-page receipt). `pageHashOf` lets the app skip
  pages already cached. With `count > 1` several pages can be cached in one transaction when they
  fit.
- The contract is no longer strictly stateless (the memo above); it has no owner or settable state.
- Refusals beyond the spec: pages carrying the experimental contract-call bits (12, 13) revert
  `UnsupportedPage(page)`, like trade and native receipts (`TypedReceipt`). Real token-operation
  receipts of that kind are in the vectors and are refused by a test.
- Summary fields other than the logical txid, the confirmed height and the confirmation time are
  ignored (never trusted); the three used must agree with what the pages and header prove.

## OrderBook

- Added views: `usedTxid(bytes32)`, `claimTxRoot(uint256)` (the claimed block's tx_root fixed at
  claim time, which settle and challenge compare against), `depositFor(uint96)`, constants
  `MIN_DEPTH`, `RESERVATION_WINDOW`, `CHALLENGE_WINDOW`, `DEPOSIT_BPS`, `MIN_DEPOSIT`, and the
  immutables `usdc()`, `headerStore()`, `verifier()`.
- Semantics chosen where the spec was silent:
  - `reserve` needs `block.timestamp < deadline`; `refund` needs `block.timestamp > deadline`.
  - `claim` is allowed while the order is still Reserved, also after `reservedUntil`, until someone
    calls `expireReservation`. This keeps orders with a large `minDepth` fillable.
  - The paid amount is the sum of all outputs of the payment to `noidRecipient`.
  - `challenge` releases the txid, so the same payment re-mined on the new branch can be claimed
    again by a new reservation.
  - `settle` also re-checks `isFinal(claimHeight, minDepth)` on the current best branch.
- Custom errors: `BadParams, BadStatus(Status), NotBuyer, NotSeller, TooEarly, TooLate,
  WrongSender, StalePayment, ReceiptAlreadyUsed, NotDeepEnough, Underpaid(uint256,uint256),
  StillCanonical, NoLongerCanonical, TransferFailed, Reentrancy`.

## HeaderStore

Written by the header work. The spec functions and events are unchanged.

- `constructor(bytes context)`: 36 raw headers concatenated, heights checkpoint-35 .. checkpoint
  (`contracts/deployments/checkpoint.json`, written by `tools/relayer/checkpoint.ts`). Only the
  checkpoint is hashed on chain; `contextHash()` and the free view
  `checkContextLink(bytes context, uint256 i) returns (bool)` let anyone check each link.
- `StoredHeader.target` is the 32 target bytes read as a little-endian number (the value
  `le256_lt` compares). `cumulativeWork` counts from the first context header, not genesis.
- For the 35 ancestors of the checkpoint only parent, height, timestamp, logSlots and
  activeSlotCount are stored (and the target for the last 6); `canonicalAt` starts at the
  checkpoint height. New headers must extend the checkpoint or a descendant (`BelowCheckpoint`).
- Added views: `tipId()`, `tipHeight()`, `checkpointHeight()`, `checkpointId()`,
  `headerDigests(bytes raw) returns (bytes32 id, bytes32 pow)`.
- `submitHeaders` skips a header that is already stored instead of reverting.
- Errors: `BadLength, BadContext, UnknownParent(bytes32), BelowCheckpoint, BadHeight,
  BadDifficultyTarget(uint256 expected, uint256 got), BadTimestamp, BadPow,
  BadLogSlotsExpansion(uint32 expected, uint32 got), MissingAncestor`.
- Gas: one header about 7.25M, two headers in one call about 14.3M (the relayer default).
