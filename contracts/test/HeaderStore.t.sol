// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {HeaderStore} from "../src/HeaderStore.sol";
import {IHeaderStore} from "../src/interfaces/IHeaderStore.sol";
import {ParanoidConsensus as C} from "../src/ParanoidConsensus.sol";

/// Test double: the real HeaderStore with the proof-of-work predicate switched off, so a
/// synthetic competing branch can be built (nobody can mine mainnet-difficulty headers in a test).
/// Used ONLY by the tests whose names say "synthetic" / "noPow".
contract HeaderStoreNoPowForTest is HeaderStore {
    constructor(bytes memory context) HeaderStore(context) {}

    function _powOk(uint256, uint256) internal pure override returns (bool) {
        return true;
    }
}

/// Real Parano1d mainnet headers (test/vectors/headers.json, written by tools/vectors headers,
/// every run header re-validated there by noid_chain's validate_header_timeless).
contract HeaderStoreTest is Test {
    string internal j;
    uint256 internal nRun;
    bytes internal context;

    function setUp() public {
        j = vm.readFile("test/vectors/headers.json");
        nRun = vm.parseJsonUint(j, ".n_run");
        for (uint256 i = 0; i < 36; i++) {
            context = bytes.concat(context, _ctx(i));
        }
        vm.warp(vm.parseJsonUint(j, string.concat(".run[", vm.toString(nRun - 1), "].timestamp")) + 5);
    }

    function _ctx(uint256 i) internal view returns (bytes memory) {
        return vm.parseJsonBytes(j, string.concat(".context[", vm.toString(i), "].raw"));
    }

    function _raw(uint256 i) internal view returns (bytes memory) {
        return vm.parseJsonBytes(j, string.concat(".run[", vm.toString(i), "].raw"));
    }

    function _runB32(uint256 i, string memory key) internal view returns (bytes32) {
        return vm.parseJsonBytes32(j, string.concat(".run[", vm.toString(i), "].", key));
    }

    function _deploy() internal returns (HeaderStore s) {
        s = new HeaderStore(context);
    }

    // ------------------------------------------------------------ consensus arithmetic vs Rust

    function test_asertMatchesRust() public view {
        uint256 n = vm.parseJsonUint(j, ".n_asert");
        assertGt(n, 60);
        for (uint256 k = 0; k < n; k++) {
            string memory b = string.concat(".asert[", vm.toString(k), "]");
            uint256 got = C.nextTarget(
                uint64(vm.parseJsonUint(j, string.concat(b, ".ref_height"))),
                uint64(vm.parseJsonUint(j, string.concat(b, ".ref_ts"))),
                vm.parseJsonUint(j, string.concat(b, ".anchor_target")),
                uint64(vm.parseJsonUint(j, string.concat(b, ".height"))),
                uint64(vm.parseJsonUint(j, string.concat(b, ".parent_ts"))),
                uint64(vm.parseJsonUint(j, string.concat(b, ".ts")))
            );
            assertEq(got, vm.parseJsonUint(j, string.concat(b, ".out")), string.concat("asert ", vm.toString(k)));
        }
    }

    function test_anchorHeightMatchesRust() public view {
        uint256 n = vm.parseJsonUint(j, ".n_anchor");
        for (uint256 k = 0; k < n; k++) {
            string memory b = string.concat(".anchor[", vm.toString(k), "]");
            uint64 h = uint64(vm.parseJsonUint(j, string.concat(b, "[0]")));
            assertEq(C.asertAnchorHeight(h), vm.parseJsonUint(j, string.concat(b, "[1]")), vm.toString(h));
        }
    }

    function test_blockWorkMatchesRust() public view {
        uint256 n = vm.parseJsonUint(j, ".n_block_work");
        for (uint256 k = 0; k < n; k++) {
            string memory b = string.concat(".block_work[", vm.toString(k), "]");
            assertEq(C.blockWork(vm.parseJsonUint(j, string.concat(b, ".target"))), vm.parseJsonUint(j, string.concat(b, ".work")));
        }
        for (uint256 k = 0; k < nRun; k++) {
            string memory b = string.concat(".run[", vm.toString(k), "]");
            assertEq(C.blockWork(vm.parseJsonUint(j, string.concat(b, ".target"))), vm.parseJsonUint(j, string.concat(b, ".work")));
        }
    }

    function test_logSlotsRuleMatchesRust() public view {
        uint256 n = vm.parseJsonUint(j, ".n_log_slots");
        for (uint256 k = 0; k < n; k++) {
            string memory b = string.concat(".log_slots[", vm.toString(k), "]");
            uint256[] memory c = vm.parseJsonUintArray(j, string.concat(b, ".counts"));
            uint64[] memory counts = new uint64[](c.length);
            for (uint256 i = 0; i < c.length; i++) counts[i] = uint64(c[i]);
            uint32 got = C.expectedChildLogSlots(
                uint64(vm.parseJsonUint(j, string.concat(b, ".parent_height"))),
                uint32(vm.parseJsonUint(j, string.concat(b, ".parent_log_slots"))),
                counts
            );
            assertEq(got, vm.parseJsonUint(j, string.concat(b, ".out")), vm.toString(k));
        }
    }

    // ------------------------------------------------------------ hashing on real headers

    function test_realHeaderDigestsMatchRust() public {
        HeaderStore s = _deploy();
        for (uint256 i = 0; i < 4; i++) {
            (bytes32 id, bytes32 pow) = s.headerDigests(_raw(i));
            assertEq(id, _runB32(i, "id"), "block id");
            assertEq(pow, _runB32(i, "pow"), "pow digest");
        }
        // the block id is also the next header's prev_block_hash
        assertEq(bytes32(_raw(1)), _runB32(0, "id"));
    }

    // ------------------------------------------------------------ deployment from a checkpoint

    function test_deployFromCheckpoint() public {
        uint256 g = gasleft();
        HeaderStore s = _deploy();
        uint256 used = g - gasleft();
        emit log_named_uint("deploy gas (36-header context)", used);
        assertLt(used, 14_000_000, "deploy must fit Base's cap with calldata and intrinsic cost");
        uint64 cp = uint64(vm.parseJsonUint(j, ".checkpoint_height"));
        (bytes32 tip, uint64 h) = s.bestTip();
        assertEq(h, cp);
        assertEq(tip, bytes32(_raw(0)), "checkpoint id equals the first run header's parent");
        assertEq(s.canonicalAt(cp), vm.parseJsonBytes32(j, ".context[35].id"));
        assertEq(s.getHeader(vm.parseJsonBytes32(j, ".context[0].id")).height, cp - 35);
        IHeaderStore.StoredHeader memory c = s.getHeader(tip);
        assertEq(c.height, cp);
        assertEq(c.logSlots, 24);
        assertTrue(s.checkContextLink(context, 0));
        assertTrue(s.checkContextLink(context, 34));
        assertTrue(s.checkContextLink(context, 35));
        assertFalse(s.isFinal(cp, 18), "checkpoint not yet 18 deep");
    }

    function test_rejectsBadContext() public {
        bytes memory bad = context;
        // Edit header 5's state_root: the constructor stores context as given (the trust assumption),
        // and checkContextLink shows that header 5 no longer hashes to header 6's prev_block_hash.
        bad[212 * 5 + 40] ^= 0x01;
        HeaderStore s = new HeaderStore(bad);
        assertFalse(s.checkContextLink(bad, 5));
        assertTrue(s.checkContextLink(bad, 6));
        bytes memory gap = bytes.concat(context);
        gap[212 * 7 + 104] ^= 0x01; // height of header 7
        vm.expectRevert(HeaderStore.BadContext.selector);
        new HeaderStore(gap);
    }

    // ------------------------------------------------------------ the real run

    function test_acceptsRealMainnetRun() public {
        HeaderStore s = _deploy();
        uint64 cp = uint64(vm.parseJsonUint(j, ".checkpoint_height"));
        uint256 maxGas;
        uint256 total;
        for (uint256 i = 0; i < nRun; i++) {
            bytes memory raw = _raw(i);
            uint256 g = gasleft();
            s.submitHeaders(raw);
            uint256 used = g - gasleft();
            total += used;
            if (used > maxGas) maxGas = used;
            assertEq(s.canonicalAt(cp + 1 + uint64(i)), _runB32(i, "id"));
        }
        (bytes32 tip, uint64 h) = s.bestTip();
        assertEq(h, cp + nRun);
        assertEq(tip, _runB32(nRun - 1, "id"));
        assertTrue(s.isFinal(cp + 1, 18));
        emit log_named_uint("headers accepted", nRun);
        emit log_named_uint("max gas for one header", maxGas);
        emit log_named_uint("mean gas per header", total / nRun);
        assertLt(maxGas, 16_777_216, "one header must fit the Base per-transaction gas cap");
    }

    function test_batchOfTwoFitsGasCap() public {
        HeaderStore s = _deploy();
        bytes memory two = bytes.concat(_raw(0), _raw(1));
        uint256 g = gasleft();
        s.submitHeaders(two);
        uint256 used = g - gasleft();
        emit log_named_uint("gas for a batch of two headers", used);
        assertLt(used, 16_777_216);
        (, uint64 h) = s.bestTip();
        assertEq(h, uint64(vm.parseJsonUint(j, ".checkpoint_height")) + 2);
    }

    function test_resubmittingKnownHeaderIsANoop() public {
        HeaderStore s = _deploy();
        s.submitHeaders(_raw(0));
        s.submitHeaders(_raw(0));
        (, uint64 h) = s.bestTip();
        assertEq(h, uint64(vm.parseJsonUint(j, ".checkpoint_height")) + 1);
    }

    // ------------------------------------------------------------ tampered real headers

    function test_rejectsBadParent() public {
        HeaderStore s = _deploy();
        bytes memory raw = _raw(0);
        raw[3] ^= 0x01;
        bytes32 p = bytes32(raw);
        vm.expectRevert(abi.encodeWithSelector(HeaderStore.UnknownParent.selector, p));
        s.submitHeaders(raw);
        // skipping a header: run[1] has an unknown parent until run[0] is stored
        bytes memory r1 = _raw(1);
        vm.expectRevert(abi.encodeWithSelector(HeaderStore.UnknownParent.selector, bytes32(r1)));
        s.submitHeaders(r1);
    }

    function test_rejectsBadHeight() public {
        HeaderStore s = _deploy();
        bytes memory raw = _raw(0);
        raw[104] = bytes1(uint8(raw[104]) + 1);
        vm.expectRevert(HeaderStore.BadHeight.selector);
        s.submitHeaders(raw);
    }

    function test_rejectsBadTarget() public {
        HeaderStore s = _deploy();
        bytes memory raw = _raw(0);
        uint256 want = vm.parseJsonUint(j, ".run[0].target");
        raw[160] ^= 0x01; // lowest byte of the LE target
        vm.expectRevert(abi.encodeWithSelector(HeaderStore.BadDifficultyTarget.selector, want, want ^ 1));
        s.submitHeaders(raw);
    }

    function test_rejectsBadNonce() public {
        HeaderStore s = _deploy();
        bytes memory raw = _raw(0);
        raw[150] ^= 0x5a; // nonce bytes 144..160
        vm.expectRevert(HeaderStore.BadPow.selector);
        s.submitHeaders(raw);
    }

    function test_rejectsTimestampAtOrBelowMedian() public {
        HeaderStore s = _deploy();
        bytes memory raw = _raw(0);
        // six context timestamps before the checkpoint: set the header to the checkpoint's own - 600 s
        uint64 ts = uint64(vm.parseJsonUint(j, ".run[0].timestamp")) - 600;
        for (uint256 i = 0; i < 8; i++) raw[96 + i] = bytes1(uint8(ts >> (8 * i)));
        vm.expectRevert(HeaderStore.BadTimestamp.selector);
        s.submitHeaders(raw);
    }

    function test_rejectsTimestampTooFarAhead() public {
        HeaderStore s = _deploy();
        uint64 ts = uint64(vm.parseJsonUint(j, ".run[0].timestamp"));
        vm.warp(ts - 121);
        vm.expectRevert(HeaderStore.BadTimestamp.selector);
        s.submitHeaders(_raw(0));
        vm.warp(ts - 120); // exactly 120 s ahead is allowed
        s.submitHeaders(_raw(0));
    }

    function test_rejectsBelowCheckpoint() public {
        HeaderStore s = _deploy();
        vm.expectRevert(HeaderStore.BelowCheckpoint.selector);
        s.submitHeaders(_ctx(20));
    }

    function test_rejectsBadLength() public {
        HeaderStore s = _deploy();
        vm.expectRevert(HeaderStore.BadLength.selector);
        s.submitHeaders(bytes.concat(_raw(0), hex"00"));
    }

    function test_noPow_rejectsBadLogSlots() public {
        HeaderStoreNoPowForTest s = new HeaderStoreNoPowForTest(context);
        bytes memory raw = _raw(0);
        raw[192] = 0x19; // log_slots 25, the window does not allow expansion
        vm.expectRevert(abi.encodeWithSelector(HeaderStore.BadLogSlotsExpansion.selector, uint32(24), uint32(25)));
        s.submitHeaders(raw);
    }

    // ------------------------------------------------------------ synthetic heavier branch

    /// A copy of real header `i` with a different state_root, linked to `parent`. Timestamps,
    /// targets and active counts are the real ones, so every rule except proof of work holds.
    function _synthetic(HeaderStore s, uint256 i, bytes32 parent) internal view returns (bytes memory raw, bytes32 id) {
        raw = _raw(i);
        for (uint256 k = 0; k < 32; k++) raw[k] = parent[k];
        raw[40] ^= 0xff;
        (id,) = s.headerDigests(raw);
    }

    function test_noPow_syntheticHeavierBranchReorgsAndRealBranchWinsBack() public {
        HeaderStoreNoPowForTest s = new HeaderStoreNoPowForTest(context);
        uint64 cp = uint64(vm.parseJsonUint(j, ".checkpoint_height"));
        for (uint256 i = 0; i < 10; i++) s.submitHeaders(_raw(i)); // real: cp+1 .. cp+10

        // fork after real run[3] (height cp+4): synthetic heights cp+5 .. cp+11
        bytes32 parent = _runB32(3, "id");
        bytes32[] memory syn = new bytes32[](12);
        for (uint256 i = 4; i <= 10; i++) {
            (bytes memory raw, bytes32 id) = _synthetic(s, i, parent);
            s.submitHeaders(raw);
            syn[i] = id;
            parent = id;
            (bytes32 tip,) = s.bestTip();
            if (i < 9) assertEq(tip, _runB32(9, "id"), "lighter branch does not take over");
        }
        (bytes32 t, uint64 h) = s.bestTip();
        assertEq(h, cp + 11);
        assertEq(t, syn[10]);
        assertEq(s.canonicalAt(cp + 4), _runB32(3, "id"), "below the fork: real");
        for (uint256 i = 4; i <= 10; i++) assertEq(s.canonicalAt(cp + 1 + uint64(i)), syn[i]);
        assertEq(s.getHeader(_runB32(9, "id")).height, cp + 10, "the losing branch stays stored");

        // the real branch catches up: equal work at cp+11, tie goes to the smaller id
        s.submitHeaders(_raw(10));
        (t,) = s.bestTip();
        bytes32 real11 = _runB32(10, "id");
        assertEq(t, real11 < syn[10] ? real11 : syn[10], "equal work: smaller id");

        // and overtakes at cp+12: the canonical index is rewritten back
        s.submitHeaders(_raw(11));
        (t, h) = s.bestTip();
        assertEq(t, _runB32(11, "id"));
        assertEq(h, cp + 12);
        for (uint256 i = 0; i < 12; i++) assertEq(s.canonicalAt(cp + 1 + uint64(i)), _runB32(i, "id"));
        assertEq(s.canonicalAt(cp + 13), bytes32(0));
    }
}
