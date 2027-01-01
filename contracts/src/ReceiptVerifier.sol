// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Poseidon2b} from "./Poseidon2b.sol";
import {IHeaderStore} from "./interfaces/IHeaderStore.sol";
import {IReceiptVerifier} from "./interfaces/IReceiptVerifier.sol";

/// @title ReceiptVerifier
/// @notice Decodes a raw Parano1d ParanoidReceipt (the bincode bytes a wallet exports as hex) and
///         checks it on chain, with the header store standing in for a Parano1d node:
///
///         1. rebuilds the logical transaction id from the PagedSpend pages (each page is hashed as
///            its 16-leaf Tx8x2 tree plus the TX8X2___ wrap, then the pages go through the
///            PAGEDTX_ sponge), and checks the page rules of `validate_paged_spend`;
///         2. reads every output and the input owner from the pages, never from the summary;
///         3. folds the depth-8 Merkle path with Poseidon2b COMPRESS, choosing left or right from
///            the bits of `tx_index`, binds the real transaction count under TXROOT__ and requires
///            `claimed_root` (`verify_merkle_inclusion`);
///         4. requires the canonical stored header at `claimed_height` to carry `claimed_root` and
///            the summary's confirmation time (`verify_against_header`);
///         5. refuses trade and native-asset receipts, and pages that carry the contract-call bits.
/// @dev No owner and no settable state; the only storage is the page-hash memo (`pageHashOf`),
///      which anyone can fill and which holds only results of a pure function. The whole hash schedule runs in Poseidon2b's flat basis: the basis change is
///      linear over XOR, so inputs are converted once and only the final digests are converted
///      back. Byte conventions follow Parano1d: a 32-byte digest is two 128-bit lanes, each the
///      little-endian reading of one 16-byte half.
contract ReceiptVerifier is IReceiptVerifier {
    IHeaderStore public immutable store;

    uint256 internal constant PAGE = 323; // Tx8x2 wire size
    uint256 internal constant MAX_PAGES = 128;
    uint256 internal constant MAX_INPUTS = 1020;
    uint256 internal constant MAX_OUTPUTS = 256;
    uint256 internal constant TREE_DEPTH = 8;
    uint256 internal constant START_BIT = 1 << 10;
    uint256 internal constant END_BIT = 1 << 11;
    /// Inputs (bits 0-7), outputs (8-9) and the start/end markers (10-11). Bits 12-13 select an
    /// experimental contract call and bits 14-15 mark native-asset pages: both are refused.
    uint256 internal constant PLAIN_MASK = 0x0fff;

    // Capacity IV labels: the 8-byte domain tag read big-endian.
    uint256 internal constant TAG_COMPRESS = 0x434f4d5052455353; // "COMPRESS"
    uint256 internal constant TAG_TX8X2 = 0x54583858325f5f5f; // "TX8X2___"
    uint256 internal constant TAG_TXROOT = 0x5458524f4f545f5f; // "TXROOT__"
    uint256 internal constant TAG_PAGED = 0x504147454454585f; // "PAGEDTX_"

    error BadMarker();
    error Truncated();
    error TrailingBytes();
    error TypedReceipt();
    error BadPagedSpend();
    error AuthorizationNotEmpty();
    error BadPage(uint256 page);
    error UnsupportedPage(uint256 page);
    error BadBalance();
    error SummaryMismatch();
    error BadTxPosition();
    error MerkleRootMismatch();
    error UnknownHeight(uint64 height);
    error HeaderMismatch();

    event PageHashCached(bytes32 indexed pageKey, bytes32 pageHash);

    /// @notice Memo of the Tx8x2 page hash, keyed by keccak256 of the 323 raw page bytes. It holds
    ///         only results of a pure function of those bytes, so anyone may fill it and nobody can
    ///         fill it wrongly. It exists because one Tx8x2 page hash is 31 Poseidon2b permutations:
    ///         a receipt whose pages do not fit one Base transaction is verified after its pages are
    ///         cached in earlier transactions (see `cachePages`).
    mapping(bytes32 => bytes32) public pageHashOf;

    // Flat-basis capacity IVs.
    uint256 internal immutable IV_C_H;
    uint256 internal immutable IV_C_L;
    uint256 internal immutable IV_TX_H;
    uint256 internal immutable IV_TX_L;
    uint256 internal immutable IV_P_H;
    uint256 internal immutable IV_P_L;
    uint256 internal immutable IV_R_H;
    uint256 internal immutable IV_R_L;
    // COMPRESS roots of all-zero subtrees with 2, 4 and 8 leaves (flat lanes). Dead inputs and
    // outputs are all-zero leaves, so most pages contain such subtrees.
    uint256 internal immutable Z1_0;
    uint256 internal immutable Z1_1;
    uint256 internal immutable Z2_0;
    uint256 internal immutable Z2_1;
    uint256 internal immutable Z3_0;
    uint256 internal immutable Z3_1;
    // PAGEDTX_ sponge state after its first block (version 1, page count 1).
    uint256 internal immutable S1_0;
    uint256 internal immutable S1_1;
    uint256 internal immutable S1_2;
    uint256 internal immutable S1_3;

    /// @dev Every memoised constant is computed here from the same code path verify() uses, so
    ///      none is a hand-entered number.
    constructor(IHeaderStore store_) {
        store = store_;
        uint256 h;
        uint256 lo;
        (h, lo) = _iv(TAG_COMPRESS);
        (IV_C_H, IV_C_L) = (h, lo);
        (uint256 a, uint256 b) = _compressWith(0, 0, 0, 0, h, lo);
        (Z1_0, Z1_1) = (a, b);
        (a, b) = _compressWith(a, b, a, b, h, lo);
        (Z2_0, Z2_1) = (a, b);
        (a, b) = _compressWith(a, b, a, b, h, lo);
        (Z3_0, Z3_1) = (a, b);
        (IV_TX_H, IV_TX_L) = _iv(TAG_TX8X2);
        (IV_R_H, IV_R_L) = _iv(TAG_TXROOT);
        (h, lo) = _iv(TAG_PAGED);
        (IV_P_H, IV_P_L) = (h, lo);
        (S1_0, S1_1, S1_2, S1_3) = Poseidon2b.permuteFlat(Poseidon2b.toFlat(1), Poseidon2b.toFlat(1), h, lo);
    }

    /// Flat-basis capacity IVs, copied from immutables once per call.
    struct Ivs {
        uint256 cH;
        uint256 cL;
        uint256 txH;
        uint256 txL;
        uint256 pH;
        uint256 pL;
        uint256 rH;
        uint256 rL;
    }

    /// @notice Computes and stores the page hashes of pages `first .. first+count-1` of
    ///         `receipt`, so a later verify() of a large receipt fits one transaction.
    /// @return hashes The page hashes (Parano1d body txids, raw bytes).
    function cachePages(bytes calldata receipt, uint256 first, uint256 count)
        external
        returns (bytes32[] memory hashes)
    {
        Layout memory l = _layout(receipt);
        if (first + count > l.nPages) revert BadPagedSpend();
        Ivs memory iv = _ivs();
        hashes = new bytes32[](count);
        for (uint256 k = 0; k < count; k++) {
            uint256 off = l.pages + (first + k) * PAGE;
            bytes32 key = _pageKey(off);
            bytes32 ph = pageHashOf[key];
            if (ph == bytes32(0)) {
                (uint256 f0, uint256 f1) = _pageHashCompute(off, iv);
                ph = _toBytes32(Poseidon2b.toTower(f0), Poseidon2b.toTower(f1));
                pageHashOf[key] = ph;
                emit PageHashCached(key, ph);
            }
            hashes[k] = ph;
        }
    }

    /// Offsets (absolute calldata positions) and facts gathered while decoding.
    struct Layout {
        uint256 base;
        uint256 pages; // first page
        uint256 nPages;
        uint256 tail; // start of tx_index
        uint64 claimedHeight;
        uint64 confirmedUnix;
        bytes32 summaryTxid;
        uint64 summaryHeight;
    }

    /// @inheritdoc IReceiptVerifier
    function verify(bytes calldata receipt) external view returns (VerifiedPayment memory p) {
        Layout memory l = _layout(receipt);
        Ivs memory iv = _ivs();

        // Steps 1 and 2: page rules, outputs and input owner from the pages, logical txid.
        p.outputs = _readPages(l);
        p.inputOwner = _word(l.pages + 40);
        (uint256 t0, uint256 t1) = _logicalTxid(l, iv); // flat lanes
        p.txid = _toBytes32(Poseidon2b.toTower(t0), Poseidon2b.toTower(t1));

        // Step 3: Merkle inclusion with the count binding.
        bytes32 claimedRoot = _word(l.tail + 4 + 32 * TREE_DEPTH);
        _checkInclusion(l.tail, t0, t1, claimedRoot, iv);

        // Step 4: the canonical stored header at the claimed height.
        bytes32 id = store.canonicalAt(l.claimedHeight);
        if (id == bytes32(0)) revert UnknownHeight(l.claimedHeight);
        IHeaderStore.StoredHeader memory h = store.getHeader(id);
        if (h.height != l.claimedHeight || h.txRoot != claimedRoot || h.timestamp != l.confirmedUnix) {
            revert HeaderMismatch();
        }

        // The summary is never trusted for payment data; it must only agree with what was proven
        // (the reference rejects any receipt whose summary differs from the pages).
        if (p.txid != l.summaryTxid || l.summaryHeight != l.claimedHeight) revert SummaryMismatch();

        p.height = l.claimedHeight;
        p.timestamp = l.confirmedUnix;
    }

    // ------------------------------------------------------------------ decoding

    /// Walks the bincode layout of ParanoidReceipt and checks every length.
    function _layout(bytes calldata r) internal pure returns (Layout memory l) {
        uint256 len = r.length;
        uint256 base;
        assembly ("memory-safe") {
            base := r.offset
        }
        l.base = base;
        if (len < 9) revert Truncated();
        if (_byte(base) != 0x02) revert BadMarker();
        uint256 psLen = _le(base + 1, 8);
        if (psLen > len - 9) revert Truncated();
        uint256 ps = base + 9;
        if (psLen < 4) revert BadPagedSpend();

        // Trade ("NTR1"), native ("NAR1") and native-page ("NPR1") receipts need the full header
        // and extra rules; the first version refuses them.
        uint256 magic = _le(ps, 4);
        if (magic == 0x3152544e || magic == 0x3152414e || magic == 0x3152504e) revert TypedReceipt();
        if (_byte(ps) != 0xa3 || psLen < 7) revert BadPagedSpend();

        uint256 nPages = _le(ps + 1, 2);
        if (nPages == 0 || nPages > MAX_PAGES) revert BadPagedSpend();
        if (psLen != 3 + nPages * PAGE + 4) revert BadPagedSpend();
        if (_le(ps + 3 + nPages * PAGE, 4) != 0) revert AuthorizationNotEmpty();
        l.pages = ps + 3;
        l.nPages = nPages;

        // tx_index u16, tx_count u16, path 8x32, claimed_root 32, claimed_height u64, then summary.
        uint256 t = 9 + psLen; // relative
        if (len < t + 300 + 32 + 8) revert Truncated();
        l.tail = base + t;
        l.claimedHeight = uint64(_le(base + t + 292, 8));
        l.summaryTxid = _word(base + t + 300);
        uint256 nIn = _le(base + t + 332, 8);
        if (nIn > MAX_INPUTS) revert SummaryMismatch();
        uint256 q = t + 340 + nIn * 36;
        if (len < q + 8) revert Truncated();
        uint256 nOut = _le(base + q, 8);
        if (nOut > MAX_OUTPUTS) revert SummaryMismatch();
        q += 8 + nOut * 44; // fee, confirmed_height, confirmed_unix follow
        if (len < q + 24) revert Truncated();
        if (len != q + 24) revert TrailingBytes();
        l.summaryHeight = uint64(_le(base + q + 8, 8));
        l.confirmedUnix = uint64(_le(base + q + 16, 8));
    }

    /// Running totals across pages while reading them.
    struct Acc {
        uint256 nIn;
        uint256 nOut;
        uint256 inSum;
        uint256 outSum;
        bool inGap;
        bool outGap;
    }

    /// Applies the page rules of `validate_paged_spend` (except the duplicate-slot sets, which
    /// consensus already enforced for any group whose leaf is in a canonical block) and returns
    /// the live outputs in page order.
    function _readPages(Layout memory l) internal pure returns (Output[] memory outs) {
        uint256 n = l.nPages;
        outs = new Output[](n * 2);
        Acc memory a;
        for (uint256 k = 0; k < n; k++) {
            uint256 off = l.pages + k * PAGE;
            uint256 bitmap = _pageHeader(l.pages, off, k, n);
            _pageRecords(off, k, bitmap, a, outs);
        }
        if (a.nIn == 0 || a.nIn > MAX_INPUTS) revert BadPagedSpend();
        uint256 need = (a.nIn + 7) / 8;
        uint256 needOut = (a.nOut + 1) / 2;
        if (needOut > need) need = needOut;
        if (need != n) revert BadPagedSpend();
        if (a.inSum != a.outSum + _le(l.pages + 32, 8)) revert BadBalance();
        uint256 nOut = a.nOut;
        assembly ("memory-safe") {
            mstore(outs, nOut)
        }
    }

    /// Page-level rules: plain bitmap, not coinbase, start/end markers, one owner and epoch,
    /// and no fee on continuation pages. Returns the validity bitmap.
    function _pageHeader(uint256 first, uint256 off, uint256 k, uint256 n) internal pure returns (uint256 bitmap) {
        bitmap = _le(off + 320, 2);
        if (_byte(off + 322) != 0) revert BadPage(k); // coinbase pages never appear here
        if (bitmap & ~PLAIN_MASK != 0) revert UnsupportedPage(k);
        if ((bitmap & START_BIT != 0) != (k == 0)) revert BadPage(k);
        if ((bitmap & END_BIT != 0) != (k == n - 1)) revert BadPage(k);
        if (_word(off + 40) != _word(first + 40) || _word(off) != _word(first)) revert BadPage(k);
        if (k != 0 && _le(off + 32, 8) != 0) revert BadPage(k);
    }

    /// Record-level rules: dense live inputs and outputs across pages, dead records all zero.
    function _pageRecords(uint256 off, uint256 k, uint256 bitmap, Acc memory a, Output[] memory outs)
        internal
        pure
    {
        for (uint256 i = 0; i < 8; i++) {
            uint256 rec = off + 72 + i * 20;
            if (bitmap & (1 << i) != 0) {
                if (a.inGap) revert BadPage(k);
                a.nIn++;
                a.inSum += _le(rec + 4, 8);
            } else {
                a.inGap = true;
                if (_le(rec, 16) != 0 || _le(rec + 16, 4) != 0) revert BadPage(k);
            }
        }
        for (uint256 j = 0; j < 2; j++) {
            uint256 rec = off + 232 + j * 44;
            if (bitmap & (1 << (8 + j)) != 0) {
                if (a.outGap) revert BadPage(k);
                uint64 amount = uint64(_le(rec + 4, 8));
                outs[a.nOut] = Output({owner: _word(rec + 12), amount: amount});
                a.nOut++;
                a.outSum += amount;
            } else {
                a.outGap = true;
                if (_le(rec, 12) != 0 || _word(rec + 12) != bytes32(0)) revert BadPage(k);
            }
        }
    }

    // ------------------------------------------------------------------ hashing (flat basis)

    function _ivs() internal view returns (Ivs memory iv) {
        (iv.cH, iv.cL, iv.txH, iv.txL) = (IV_C_H, IV_C_L, IV_TX_H, IV_TX_L);
        (iv.pH, iv.pL, iv.rH, iv.rL) = (IV_P_H, IV_P_L, IV_R_H, IV_R_L);
    }

    /// capacity_iv(tag) = [label << 64 (mod 2^128), label], converted to the flat basis.
    function _iv(uint256 label) internal pure returns (uint256 h, uint256 lo) {
        h = Poseidon2b.toFlat((label << 64) & Poseidon2b.MASK128);
        lo = Poseidon2b.toFlat(label);
    }

    /// Two-permutation compression with the capacity IV (ivH, ivL), all lanes flat.
    function _compressWith(uint256 a0, uint256 a1, uint256 b0, uint256 b1, uint256 ivH, uint256 ivL)
        internal
        pure
        returns (uint256, uint256)
    {
        (uint256 s0, uint256 s1, uint256 s2, uint256 s3) = Poseidon2b.permuteFlat(a0, a1, ivH, ivL);
        (s0, s1,,) = Poseidon2b.permuteFlat(s0 ^ b0, s1 ^ b1, s2, s3);
        return (s0, s1);
    }

    /// PAGEDTX_ sponge: absorb (version 1, page count), each page hash, then the padding block.
    function _logicalTxid(Layout memory l, Ivs memory iv) internal view returns (uint256 s0, uint256 s1) {
        uint256 s2;
        uint256 s3;
        if (l.nPages == 1) {
            (s0, s1, s2, s3) = (S1_0, S1_1, S1_2, S1_3);
        } else {
            (s0, s1, s2, s3) =
                Poseidon2b.permuteFlat(Poseidon2b.toFlat(1), Poseidon2b.toFlat(l.nPages), iv.pH, iv.pL);
        }
        for (uint256 k = 0; k < l.nPages; k++) {
            (uint256 h0, uint256 h1) = _pageHash(l.pages + k * PAGE, iv);
            (s0, s1, s2, s3) = Poseidon2b.permuteFlat(s0 ^ h0, s1 ^ h1, s2, s3);
        }
        // Padding of an empty 32-byte block: 0x80 at byte 0 and 0x01 at byte 31.
        (s0, s1,,) =
            Poseidon2b.permuteFlat(s0 ^ Poseidon2b.toFlat(0x80), s1 ^ Poseidon2b.toFlat(uint256(1) << 120), s2, s3);
    }

    /// keccak256 of the 323 raw bytes of the page at absolute calldata offset `off`.
    function _pageKey(uint256 off) internal pure returns (bytes32 key) {
        assembly ("memory-safe") {
            let m := mload(0x40)
            calldatacopy(m, off, 323)
            key := keccak256(m, 323)
        }
    }

    /// Page hash in flat lanes, from the memo when a previous transaction cached it.
    function _pageHash(uint256 off, Ivs memory iv) internal view returns (uint256, uint256) {
        bytes32 ph = pageHashOf[_pageKey(off)];
        if (ph != bytes32(0)) {
            uint256 w = uint256(ph);
            return (Poseidon2b.toFlat(_bswap128(w >> 128)), Poseidon2b.toFlat(_bswap128(w & Poseidon2b.MASK128)));
        }
        return _pageHashCompute(off, iv);
    }

    /// Tx8x2 body hash of one page: 16 two-lane leaves, 15 COMPRESS nodes, one TX8X2___ wrap.
    function _pageHashCompute(uint256 off, Ivs memory iv) internal view returns (uint256, uint256) {
        uint256[32] memory lf;
        lf[0] = _le(off, 16);
        lf[1] = _le(off + 16, 16);
        lf[2] = _le(off + 32, 8); // fee
        lf[4] = _le(off + 40, 16); // input owner
        lf[5] = _le(off + 56, 16);
        for (uint256 i = 0; i < 8; i++) {
            uint256 rec = off + 72 + i * 20;
            lf[6 + 2 * i] = _le(rec, 4);
            lf[7 + 2 * i] = (_le(rec + 12, 8) << 64) | _le(rec + 4, 8);
        }
        for (uint256 j = 0; j < 2; j++) {
            uint256 rec = off + 232 + j * 44;
            lf[22 + 4 * j] = _le(rec, 4);
            lf[23 + 4 * j] = _le(rec + 4, 8);
            lf[24 + 4 * j] = _le(rec + 12, 16);
            lf[25 + 4 * j] = _le(rec + 28, 16);
        }
        lf[30] = _le(off + 320, 2);
        lf[31] = _byte(off + 322);
        for (uint256 i = 0; i < 32; i++) {
            if (lf[i] != 0) lf[i] = Poseidon2b.toFlat(lf[i]);
        }
        _reduce16(lf, iv);
        (uint256 r0, uint256 r1,,) = Poseidon2b.permuteFlat(lf[0], lf[1], iv.txH, iv.txL);
        return (r0, r1);
    }

    /// Reduces 16 leaves (32 lanes) in place to their COMPRESS root in lanes 0 and 1, taking the
    /// memoised root for any all-zero subtree.
    function _reduce16(uint256[32] memory lf, Ivs memory iv) internal view {
        // zs[2L], zs[2L+1]: root of an all-zero subtree at level L (level 0 = a zero leaf).
        uint256[8] memory zs = [uint256(0), 0, Z1_0, Z1_1, Z2_0, Z2_1, Z3_0, Z3_1];
        for (uint256 level = 0; level < 4; level++) {
            uint256 w = 8 >> level;
            for (uint256 i = 0; i < w; i++) {
                _node(lf, i, zs, level, iv.cH, iv.cL);
            }
        }
    }

    function _node(uint256[32] memory lf, uint256 i, uint256[8] memory zs, uint256 level, uint256 cH, uint256 cL)
        internal
        pure
    {
        uint256 p = 4 * i;
        uint256 z0 = zs[2 * level];
        uint256 z1 = zs[2 * level + 1];
        if (level < 3 && lf[p] == z0 && lf[p + 1] == z1 && lf[p + 2] == z0 && lf[p + 3] == z1) {
            lf[2 * i] = zs[2 * level + 2];
            lf[2 * i + 1] = zs[2 * level + 3];
        } else {
            (lf[2 * i], lf[2 * i + 1]) = _compressWith(lf[p], lf[p + 1], lf[p + 2], lf[p + 3], cH, cL);
        }
    }

    /// verify_path: fold the fixed-depth path from the leaf, then bind the real count.
    function _checkInclusion(uint256 tail, uint256 c0, uint256 c1, bytes32 claimedRoot, Ivs memory iv)
        internal
        pure
    {
        uint256 txIndex = _le(tail, 2);
        uint256 txCount = _le(tail + 2, 2);
        if (txCount == 0 || txCount > 256 || txIndex >= txCount) revert BadTxPosition();
        for (uint256 level = 0; level < TREE_DEPTH; level++) {
            uint256 sib = tail + 4 + 32 * level;
            uint256 x0 = Poseidon2b.toFlat(_le(sib, 16));
            uint256 x1 = Poseidon2b.toFlat(_le(sib + 16, 16));
            if ((txIndex >> level) & 1 == 1) {
                (c0, c1) = _compressWith(x0, x1, c0, c1, iv.cH, iv.cL);
            } else {
                (c0, c1) = _compressWith(c0, c1, x0, x1, iv.cH, iv.cL);
            }
        }
        (c0, c1) = _compressWith(c0, c1, Poseidon2b.toFlat(txCount), 0, iv.rH, iv.rL);
        if (_toBytes32(Poseidon2b.toTower(c0), Poseidon2b.toTower(c1)) != claimedRoot) revert MerkleRootMismatch();
    }

    // ------------------------------------------------------------------ calldata helpers

    function _byte(uint256 at) internal pure returns (uint256 v) {
        assembly ("memory-safe") {
            v := byte(0, calldataload(at))
        }
    }

    function _word(uint256 at) internal pure returns (bytes32 v) {
        assembly ("memory-safe") {
            v := calldataload(at)
        }
    }

    /// Little-endian unsigned integer of `n` (<= 16) bytes at absolute calldata offset `at`.
    function _le(uint256 at, uint256 n) internal pure returns (uint256 v) {
        assembly ("memory-safe") {
            v := shr(128, calldataload(at))
        }
        v = _bswap128(v);
        if (n < 16) v &= (uint256(1) << (8 * n)) - 1;
    }

    function _bswap128(uint256 x) internal pure returns (uint256) {
        x = ((x & 0x00ff00ff00ff00ff00ff00ff00ff00ff) << 8) | ((x >> 8) & 0x00ff00ff00ff00ff00ff00ff00ff00ff);
        x = ((x & 0x0000ffff0000ffff0000ffff0000ffff) << 16) | ((x >> 16) & 0x0000ffff0000ffff0000ffff0000ffff);
        x = ((x & 0x00000000ffffffff00000000ffffffff) << 32) | ((x >> 32) & 0x00000000ffffffff00000000ffffffff);
        return ((x & 0x0000000000000000ffffffffffffffff) << 64) | (x >> 64);
    }

    /// Two tower lanes back to Parano1d's 32 digest bytes.
    function _toBytes32(uint256 l0, uint256 l1) internal pure returns (bytes32) {
        return bytes32((_bswap128(l0) << 128) | _bswap128(l1));
    }
}