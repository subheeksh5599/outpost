// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Poseidon2b} from "./Poseidon2b.sol";
import {ParanoidConsensus as C} from "./ParanoidConsensus.sol";
import {IHeaderStore} from "./interfaces/IHeaderStore.sol";

/// @title A Parano1d header chain kept on Base.
/// @notice Anyone may post raw 212-byte Parano1d headers. Each one is checked with the rules of
///         noid_chain's validate_header (parent link, height, ASERT target, median time past and
///         future drift, Poseidon2b proof of work, log_slots expansion) and the store follows the
///         branch with the most cumulative work, ties going to the smaller block id, as
///         fork_choice.rs does before the proof-hash upgrade. There is no owner and no admin.
///
///         Trust: the constructor takes ONE contiguous run of 36 real headers ending at the
///         checkpoint (the checkpoint and the 35 before it, which is how far back the median,
///         ASERT anchor and log_slots window reach). Their values are stored as given; the store
///         hashes only the checkpoint itself. Anyone can check the run against the real chain:
///         `contextHash` is keccak256 of the run, and `checkContextLink` recomputes the block id of
///         any context header and compares it with the next header's prev_block_hash.
///         Headers are accepted only on top of the checkpoint or its descendants.
///
///         `cumulativeWork` counts from the first context header, not from genesis. Fork choice
///         only compares branches that share the checkpoint, so the offset cancels. For the 35
///         ancestors of the checkpoint only the fields validation reads are stored, and
///         canonicalAt starts at the checkpoint height.
///
///         Unlike a node, the store never refuses a reorganisation for its depth (see DESIGN.md).
///         Rewriting the canonical index costs about 7k gas per replaced height.
contract HeaderStore is IHeaderStore {
    uint256 internal constant HEADER_SIZE = 212;
    uint256 internal constant CONTEXT_LEN = 36; // EXPANSION_HEADER_LOOKBACK + 1

    struct Rec {
        bytes32 parent;
        bytes32 txRoot;
        uint256 target;
        uint256 work;
        uint64 height;
        uint64 timestamp;
        uint32 logSlots;
        uint64 activeSlotCount;
    }

    mapping(bytes32 => Rec) internal _headers;
    mapping(uint64 => bytes32) internal _canonical;
    bytes32 public tipId;
    uint64 public tipHeight;
    uint64 public immutable checkpointHeight;
    bytes32 public immutable checkpointId;
    bytes32 public immutable contextHash;

    event HeaderStored(bytes32 indexed id, bytes32 indexed parent, uint64 height);
    event NewBestTip(bytes32 indexed id, uint64 height);

    error BadLength();
    error BadContext();
    error UnknownParent(bytes32 parent);
    error BelowCheckpoint();
    error BadHeight();
    error BadDifficultyTarget(uint256 expected, uint256 got);
    error BadTimestamp();
    error BadPow();
    error BadLogSlotsExpansion(uint32 expected, uint32 got);
    error MissingAncestor();

    /// @param context 36 raw headers, heights cp-35 .. cp, concatenated.
    constructor(bytes memory context) {
        if (context.length != CONTEXT_LEN * HEADER_SIZE) revert BadLength();
        contextHash = keccak256(context);
        bytes32 lastId;
        uint64 lastHeight;
        uint256 work;
        for (uint256 i = 0; i < CONTEXT_LEN; i++) {
            Rec memory r = _decodeMem(context, i * HEADER_SIZE);
            bytes32 id;
            if (i + 1 < CONTEXT_LEN) {
                // The next header's prev_block_hash is this header's id (checkable: checkContextLink).
                id = _loadMem(context, (i + 1) * HEADER_SIZE);
            } else {
                id = Poseidon2b.spongeNoPad("BLOCKHDR", _fieldsMem(context, i * HEADER_SIZE, true));
            }
            if (i > 0 && (r.height != lastHeight + 1 || r.parent != lastId)) revert BadContext();
            work = C.addWork(work, C.blockWork(r.target));
            Rec storage w = _headers[id];
            // Only what later validation reads is stored for the ancestors (parent link, height,
            // timestamp, log_slots, active_slot_count; the target for possible ASERT anchors),
            // which keeps the deployment under Base's per-transaction gas cap.
            w.parent = r.parent;
            w.height = r.height;
            w.timestamp = r.timestamp;
            w.logSlots = r.logSlots;
            w.activeSlotCount = r.activeSlotCount;
            if (i + C.EPOCH_LENGTH >= CONTEXT_LEN) w.target = r.target;
            if (i + 1 == CONTEXT_LEN) {
                w.txRoot = r.txRoot;
                w.work = work;
                _canonical[r.height] = id;
            }
            emit HeaderStored(id, r.parent, r.height);
            lastId = id;
            lastHeight = r.height;
        }
        checkpointHeight = lastHeight;
        checkpointId = lastId;
        tipId = lastId;
        tipHeight = lastHeight;
        emit NewBestTip(lastId, lastHeight);
    }

    // ------------------------------------------------------------------ writes

    /// @notice Post one or more concatenated raw headers; each must extend a stored header
    ///         (an earlier header in the same call counts). Known headers are skipped.
    function submitHeaders(bytes calldata rawHeaders) external {
        uint256 n = rawHeaders.length / HEADER_SIZE;
        if (n == 0 || rawHeaders.length != n * HEADER_SIZE) revert BadLength();
        for (uint256 i = 0; i < n; i++) {
            _accept(rawHeaders[i * HEADER_SIZE:(i + 1) * HEADER_SIZE]);
        }
    }

    function _accept(bytes calldata raw) internal {
        Rec memory h = _decodeCalldata(raw);
        Rec storage p = _headers[h.parent];
        uint64 ph = p.height;
        if (p.timestamp == 0) revert UnknownParent(h.parent); // 1. parent link (unknown id)
        if (ph < checkpointHeight) revert BelowCheckpoint();
        if (h.height != ph + 1) revert BadHeight(); // 2.

        (uint64[] memory ts, uint64 anchorTs, uint256 anchorTarget, uint64[] memory window) = _ancestry(h.parent, ph);

        // 3. ASERT target
        uint64 anchorHeight = C.asertAnchorHeight(ph);
        uint256 expected = C.nextTarget(anchorHeight, anchorTs, anchorTarget, h.height, p.timestamp, h.timestamp);
        if (h.target != expected) revert BadDifficultyTarget(expected, h.target);

        // 4. timestamps: above the median of the last 11, at most 120 s past Base's clock
        if (h.timestamp <= C.medianTimePast(ts)) revert BadTimestamp();
        if (h.timestamp > block.timestamp + C.MAX_FUTURE_DRIFT) revert BadTimestamp();

        // 5. proof of work, and the block id (both sponges share the 16-field schedule)
        (bytes32 id, bytes32 pow) = Poseidon2b.headerDigests(_fieldsCalldata(raw));
        if (!_powOk(_le256(pow), h.target)) revert BadPow();

        // 6. log_slots expansion from the hard-finalized window
        uint32 wantSlots = C.expectedChildLogSlots(ph, p.logSlots, window);
        if (h.logSlots != wantSlots) revert BadLogSlotsExpansion(wantSlots, h.logSlots);

        if (_headers[id].timestamp != 0) return; // already stored
        h.work = C.addWork(p.work, C.blockWork(h.target));
        _headers[id] = h;
        emit HeaderStored(id, h.parent, h.height);

        // fork choice: more work, or equal work and a smaller id (choose_chain_by_work)
        bytes32 tip = tipId;
        uint256 tipWork = _headers[tip].work;
        if (h.work > tipWork || (h.work == tipWork && id < tip)) _setTip(id, h.height);
    }

    /// @dev Proof-of-work predicate: digest < target as little-endian 256-bit numbers (pow.rs).
    function _powOk(uint256 powValue, uint256 target) internal view virtual returns (bool) {
        return powValue < target;
    }

    /// @dev One walk over the 35 ancestors: the last 11 timestamps (parent first), the ASERT
    ///      anchor's timestamp and target, and the active_slot_count window [ph-35, ph-18].
    function _ancestry(bytes32 parentId, uint64 ph)
        internal
        view
        returns (uint64[] memory ts, uint64 anchorTs, uint256 anchorTarget, uint64[] memory window)
    {
        uint64 anchorHeight = C.asertAnchorHeight(ph);
        ts = new uint64[](C.MEDIAN_TIME_BLOCKS);
        bool full = ph >= C.EXPANSION_HEADER_LOOKBACK;
        window = new uint64[](full ? C.EXPANSION_WINDOW : 0);
        uint64 lowest = ph - C.EXPANSION_HEADER_LOOKBACK; // ph >= checkpoint >= 35
        bytes32 cur = parentId;
        for (uint64 k = ph; ; k--) {
            Rec storage r = _headers[cur];
            if (r.timestamp == 0 || r.height != k) revert MissingAncestor();
            uint64 back = ph - k;
            if (back < C.MEDIAN_TIME_BLOCKS) ts[back] = r.timestamp;
            if (k == anchorHeight) {
                anchorTs = r.timestamp;
                anchorTarget = r.target;
            }
            if (full && k <= ph - C.CONSENSUS_FINALITY_DEPTH) window[k - lowest] = r.activeSlotCount;
            if (k == lowest) break;
            cur = r.parent;
        }
    }

    function _setTip(bytes32 id, uint64 height) internal {
        uint64 oldHeight = tipHeight;
        tipId = id;
        tipHeight = height;
        for (uint64 k = oldHeight; k > height; k--) delete _canonical[k];
        bytes32 cur = id;
        uint64 k2 = height;
        while (_canonical[k2] != cur) {
            _canonical[k2] = cur;
            cur = _headers[cur].parent;
            k2--;
        }
        emit NewBestTip(id, height);
    }

    // ------------------------------------------------------------------ reads

    function bestTip() external view returns (bytes32 id, uint64 height) {
        return (tipId, tipHeight);
    }

    function canonicalAt(uint64 height) external view returns (bytes32 id) {
        return _canonical[height];
    }

    function getHeader(bytes32 id) external view returns (StoredHeader memory s) {
        Rec storage r = _headers[id];
        s.parent = r.parent;
        s.height = r.height;
        s.timestamp = r.timestamp;
        s.txRoot = r.txRoot;
        s.target = r.target;
        s.logSlots = r.logSlots;
        s.activeSlotCount = r.activeSlotCount;
        s.cumulativeWork = r.work;
    }

    function isFinal(uint64 height, uint64 depth) external view returns (bool) {
        return _canonical[height] != 0 && tipHeight >= height + depth;
    }

    /// @notice Recompute the block id of context header `i` and compare it with the
    ///         prev_block_hash of header `i + 1` (or with the stored checkpoint id for the last).
    function checkContextLink(bytes calldata context, uint256 i) external view returns (bool) {
        if (keccak256(context) != contextHash || i >= CONTEXT_LEN) return false;
        (bytes32 id,) = Poseidon2b.headerDigests(_fieldsCalldata(context[i * HEADER_SIZE:(i + 1) * HEADER_SIZE]));
        if (i + 1 == CONTEXT_LEN) return id == checkpointId;
        return id == bytes32(context[(i + 1) * HEADER_SIZE:(i + 1) * HEADER_SIZE + 32]);
    }

    /// @notice Both Poseidon2b digests of one raw header (block id, PoW digest), for tools.
    function headerDigests(bytes calldata raw) external pure returns (bytes32 id, bytes32 pow) {
        if (raw.length != HEADER_SIZE) revert BadLength();
        return Poseidon2b.headerDigests(_fieldsCalldata(raw));
    }

    // ------------------------------------------------------------------ raw header decoding
    // Layout (block_header.rs, wire.rs): prev 0..32, state_root 32..64, tx_root 64..96,
    // timestamp u64 LE 96..104, height u64 LE 104..112, miner 112..144, nonce u128 LE 144..160,
    // difficulty_target 160..192 (LE 256-bit), log_slots u32 LE 192..196,
    // active_slot_count u64 LE 196..204, alloc_counter u64 LE 204..212.

    function _decodeCalldata(bytes calldata raw) internal pure returns (Rec memory r) {
        r.parent = bytes32(raw[0:32]);
        r.txRoot = bytes32(raw[64:96]);
        r.timestamp = uint64(_le(_word(raw, 96), 8));
        r.height = uint64(_le(_word(raw, 104), 8));
        r.target = _le256(bytes32(raw[160:192]));
        r.logSlots = uint32(_le(_word(raw, 192), 4));
        r.activeSlotCount = uint64(_le(_word(raw, 196), 8));
    }

    function _decodeMem(bytes memory b, uint256 off) internal pure returns (Rec memory r) {
        r.parent = _loadMem(b, off);
        r.txRoot = _loadMem(b, off + 64);
        r.timestamp = uint64(_le(uint256(_loadMem(b, off + 96)), 8));
        r.height = uint64(_le(uint256(_loadMem(b, off + 104)), 8));
        r.target = _le256(_loadMem(b, off + 160));
        r.logSlots = uint32(_le(uint256(_loadMem(b, off + 192)), 4));
        r.activeSlotCount = uint64(_le(uint256(_loadMem(b, off + 196)), 8));
    }

    /// @dev The 16 tower-basis fields of pow.rs's schedule (hash_block_header absorbs the same).
    function _fieldsCalldata(bytes calldata raw) internal pure returns (uint256[16] memory f) {
        (f[0], f[1]) = Poseidon2b.limbs(bytes32(raw[0:32]));
        (f[2], f[3]) = Poseidon2b.limbs(bytes32(raw[32:64]));
        (f[4], f[5]) = Poseidon2b.limbs(bytes32(raw[64:96]));
        f[6] = _le(_word(raw, 96), 8);
        f[7] = _le(_word(raw, 104), 8);
        (f[8], f[9]) = Poseidon2b.limbs(bytes32(raw[112:144]));
        f[10] = _le(_word(raw, 144), 16);
        (f[11], f[12]) = Poseidon2b.limbs(bytes32(raw[160:192]));
        f[13] = _le(_word(raw, 192), 4);
        f[14] = _le(_word(raw, 196), 8);
        f[15] = _le(_word(raw, 204), 8);
    }

    function _fieldsMem(bytes memory b, uint256 off, bool pad) internal pure returns (uint256[] memory f) {
        f = new uint256[](pad ? 18 : 16);
        (f[0], f[1]) = Poseidon2b.limbs(_loadMem(b, off));
        (f[2], f[3]) = Poseidon2b.limbs(_loadMem(b, off + 32));
        (f[4], f[5]) = Poseidon2b.limbs(_loadMem(b, off + 64));
        f[6] = _le(uint256(_loadMem(b, off + 96)), 8);
        f[7] = _le(uint256(_loadMem(b, off + 104)), 8);
        (f[8], f[9]) = Poseidon2b.limbs(_loadMem(b, off + 112));
        f[10] = _le(uint256(_loadMem(b, off + 144)), 16);
        (f[11], f[12]) = Poseidon2b.limbs(_loadMem(b, off + 160));
        f[13] = _le(uint256(_loadMem(b, off + 192)), 4);
        f[14] = _le(uint256(_loadMem(b, off + 196)), 8);
        f[15] = _le(uint256(_loadMem(b, off + 204)), 8);
        if (pad) {
            // finalize() pads an empty buffer with one block: byte 0 = 0x80, byte 31 = 0x01.
            f[16] = 0x80;
            f[17] = uint256(1) << 120;
        }
    }

    /// @dev The 32 calldata bytes at `off`; callers use only the first few, which lie inside `raw`.
    function _word(bytes calldata raw, uint256 off) internal pure returns (uint256 w) {
        assembly ("memory-safe") {
            w := calldataload(add(raw.offset, off))
        }
    }

    function _loadMem(bytes memory b, uint256 off) internal pure returns (bytes32 w) {
        assembly ("memory-safe") {
            w := mload(add(add(b, 32), off))
        }
    }

    /// @dev The first `n` bytes of a big-endian word, read as a little-endian integer.
    function _le(uint256 word, uint256 n) internal pure returns (uint256) {
        return Poseidon2b.bswap128(word >> 128) & ((uint256(1) << (8 * n)) - 1);
    }

    /// @dev 32 bytes read as a little-endian 256-bit integer (le256_lt's order).
    function _le256(bytes32 b) internal pure returns (uint256) {
        (uint256 lo, uint256 hi) = Poseidon2b.limbs(b);
        return (hi << 128) | lo;
    }
}
