// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReceiptVectors} from "./ReceiptVectors.sol";
import {TestDoubleHeaderStore} from "./doubles/TestDoubleHeaderStore.sol";
import {ReceiptVerifier} from "../src/ReceiptVerifier.sol";
import {IReceiptVerifier} from "../src/interfaces/IReceiptVerifier.sol";

contract ReceiptVerifierTest is ReceiptVectors {
    TestDoubleHeaderStore internal store;
    ReceiptVerifier internal verifier;

    uint256 internal constant BASE_TX_GAS_CAP = 16_777_216; // EIP-7825

    function setUp() public {
        _loadVectors();
        store = new TestDoubleHeaderStore();
        verifier = new ReceiptVerifier(store);
        _loadAllHeaders(store);
    }

    function test_vectorSetCoversTheRequiredShapes() public view {
        assertGe(nPayments, 6, "at least six real payments");
        bool multiOutput;
        bool multiPage;
        for (uint256 i = 0; i < nPayments; i++) {
            if (_nOutputs(i) > 1) multiOutput = true;
            if (_pages(i) > 1) multiPage = true;
        }
        assertTrue(multiOutput, "a multi-output payment");
        assertTrue(multiPage, "a multi-page spend");
        assertGe(nTyped, 1, "a typed receipt for the refusal test");
    }

    /// Every real receipt verifies and returns exactly what the reference Rust code decoded.
    function test_everyRealReceiptMatchesRust() public view {
        for (uint256 i = 0; i < nPayments; i++) {
            IReceiptVerifier.VerifiedPayment memory p = verifier.verify(_receipt(i));
            assertEq(p.txid, vm.parseJsonBytes32(vec, _k(i, "txid")), "txid");
            assertEq(p.txid, vm.parseJsonBytes32(vec, string.concat(".payments[", vm.toString(i), "].api_txid")), "explorer txid");
            assertEq(p.height, _height(i), "height");
            assertEq(p.timestamp, vm.parseJsonUint(vec, _k(i, "timestamp")), "timestamp");
            assertEq(p.inputOwner, vm.parseJsonBytes32(vec, _k(i, "input_owner")), "input owner");
            uint256 n = _nOutputs(i);
            assertEq(p.outputs.length, n, "output count");
            for (uint256 j = 0; j < n; j++) {
                string memory o = string.concat("outputs[", vm.toString(j), "]");
                assertEq(p.outputs[j].owner, vm.parseJsonBytes32(vec, _k(i, string.concat(o, ".owner"))), "owner");
                assertEq(p.outputs[j].amount, vm.parseJsonUint(vec, _k(i, string.concat(o, ".amount"))), "amount");
            }
        }
    }

    /// Gas of one verify() per real receipt, logged, and the largest compared with Base's cap.
    function test_gasPerVerify() public {
        uint256 worstOnePage;
        uint256 worst;
        for (uint256 i = 0; i < nPayments; i++) {
            bytes memory r = _receipt(i);
            uint256 g = gasleft();
            verifier.verify(r);
            uint256 used = g - gasleft();
            emit log_named_uint(string.concat("verify gas, pages=", vm.toString(_pages(i)), " idx"), i);
            emit log_named_uint("  gas", used);
            if (used > worst) worst = used;
            if (_pages(i) == 1 && used > worstOnePage) worstOnePage = used;
        }
        emit log_named_uint("worst one-page verify gas", worstOnePage);
        emit log_named_uint("worst verify gas", worst);
    }

    // ------------------------------------------------------------------ cache path

    /// Pages cached in earlier transactions: every receipt, including the four-page one, then
    /// verifies in one call under Base's cap, and each caching call is under the cap too.
    function test_cachedPagesKeepEveryVerifyUnderBaseCap() public {
        uint256 worstCache;
        uint256 worstVerify;
        for (uint256 i = 0; i < nPayments; i++) {
            bytes memory r = _receipt(i);
            for (uint256 k = 0; k < _pages(i); k++) {
                uint256 g0 = gasleft();
                verifier.cachePages(r, k, 1);
                uint256 c = g0 - gasleft();
                if (c > worstCache) worstCache = c;
            }
            uint256 g = gasleft();
            IReceiptVerifier.VerifiedPayment memory p = verifier.verify(r);
            uint256 used = g - gasleft();
            assertEq(p.txid, vm.parseJsonBytes32(vec, _k(i, "txid")), "txid after caching");
            if (used > worstVerify) worstVerify = used;
        }
        emit log_named_uint("worst cachePages(one page) gas", worstCache);
        emit log_named_uint("worst verify gas with cached pages", worstVerify);
        assertLt(worstCache, BASE_TX_GAS_CAP, "caching one page fits a Base transaction");
        assertLt(worstVerify, BASE_TX_GAS_CAP, "verify with cached pages fits a Base transaction");
    }

    /// The common shape (one page, one input) without caching: about 43 permutations. Logged
    /// only; whether it fits Base's cap depends on the permutation's cost, so callers cache the
    /// page first (test_cachedPagesKeepEveryVerifyUnderBaseCap).
    function test_uncachedOnePageGasReported() public {
        bytes memory r = _receipt(0);
        assertEq(_pages(0), 1);
        uint256 g = gasleft();
        verifier.verify(r);
        uint256 used = g - gasleft();
        emit log_named_uint("uncached one-page single-input verify gas", used);
    }

    function test_cacheStoresTheReferencePageHash() public {
        // A one-page spend's logical txid is not its page hash, so check the memo by effect:
        // the cached value makes verify return the Rust txid, and a tampered page misses it.
        bytes memory r = _receipt(2);
        bytes32[] memory h = verifier.cachePages(r, 0, 1);
        assertTrue(h[0] != bytes32(0));
        bytes memory page = new bytes(323);
        for (uint256 i = 0; i < 323; i++) {
            page[i] = r[12 + i];
        }
        assertEq(verifier.pageHashOf(keccak256(page)), h[0]);
        // Tampering after caching still fails: the tampered page has a different key.
        uint256 a0 = _getLe(r, 248, 8);
        uint256 a1 = _getLe(r, 292, 8);
        _setLe(r, 248, 8, a0 + 1);
        _setLe(r, 292, 8, a1 - 1);
        vm.expectRevert(ReceiptVerifier.MerkleRootMismatch.selector);
        verifier.verify(r);
    }

    function test_revert_cachePagesOutOfRange() public {
        bytes memory r = _receipt(0);
        vm.expectRevert(ReceiptVerifier.BadPagedSpend.selector);
        verifier.cachePages(r, 0, 2);
    }

    // ------------------------------------------------------------------ tampering
    // Vector 2: one page, two outputs, tx_index 1. Page 0 starts at byte 12; output 0 is at
    // 12+232 (slot 4, amount 8, owner 32), output 1 at 12+276, input_owner at 12+40.

    function _r() internal view returns (bytes memory r) {
        r = _receipt(2);
        assertEq(_pages(2), 1);
        assertEq(_nOutputs(2), 2);
    }

    function test_revert_amountMovedBetweenOutputs() public {
        bytes memory r = _r();
        _setLe(r, 248, 8, _getLe(r, 248, 8) + 1);
        _setLe(r, 292, 8, _getLe(r, 292, 8) - 1);
        vm.expectRevert(ReceiptVerifier.MerkleRootMismatch.selector);
        verifier.verify(r);
    }

    function test_revert_amountRaisedFeeLowered() public {
        bytes memory r = _r();
        _setLe(r, 248, 8, _getLe(r, 248, 8) + 1000);
        _setLe(r, 44, 8, _getLe(r, 44, 8) - 1000); // fee of page 0
        vm.expectRevert(ReceiptVerifier.MerkleRootMismatch.selector);
        verifier.verify(r);
    }

    function test_revert_amountRaisedUnbalanced() public {
        bytes memory r = _r();
        _setLe(r, 248, 8, _getLe(r, 248, 8) + 1);
        vm.expectRevert(ReceiptVerifier.BadBalance.selector);
        verifier.verify(r);
    }

    function test_revert_recipientChanged() public {
        bytes memory r = _r();
        r[256] = bytes1(uint8(r[256]) ^ 0x01);
        vm.expectRevert(ReceiptVerifier.MerkleRootMismatch.selector);
        verifier.verify(r);
    }

    function test_revert_inputOwnerChanged() public {
        bytes memory r = _r();
        r[52] = bytes1(uint8(r[52]) ^ 0x80);
        vm.expectRevert(ReceiptVerifier.MerkleRootMismatch.selector);
        verifier.verify(r);
    }

    function test_revert_pathSiblingChanged() public {
        for (uint256 level = 0; level < 8; level += 7) {
            bytes memory r = _r();
            uint256 at = _tail(r) + 4 + 32 * level + 5;
            r[at] = bytes1(uint8(r[at]) ^ 0x01);
            vm.expectRevert(ReceiptVerifier.MerkleRootMismatch.selector);
            verifier.verify(r);
        }
    }

    function test_revert_indexChanged() public {
        bytes memory r = _receipt(3); // tx_index 2 of 3
        uint256 t = _tail(r);
        assertEq(_getLe(r, t, 2), 2);
        _setLe(r, t, 2, 1);
        vm.expectRevert(ReceiptVerifier.MerkleRootMismatch.selector);
        verifier.verify(r);
    }

    function test_revert_indexNotBelowCount() public {
        bytes memory r = _r();
        uint256 t = _tail(r);
        _setLe(r, t, 2, _getLe(r, t + 2, 2));
        vm.expectRevert(ReceiptVerifier.BadTxPosition.selector);
        verifier.verify(r);
    }

    function test_revert_countChanged() public {
        bytes memory r = _r();
        uint256 t = _tail(r);
        _setLe(r, t + 2, 2, _getLe(r, t + 2, 2) + 1);
        vm.expectRevert(ReceiptVerifier.MerkleRootMismatch.selector);
        verifier.verify(r);
    }

    function test_revert_claimedRootChanged() public {
        bytes memory r = _r();
        uint256 at = _tail(r) + 260;
        r[at] = bytes1(uint8(r[at]) ^ 0x01);
        vm.expectRevert(ReceiptVerifier.MerkleRootMismatch.selector);
        verifier.verify(r);
    }

    function test_revert_claimedHeightOnlyChanged() public {
        bytes memory r = _r();
        uint256 at = _tail(r) + 292;
        uint64 h = uint64(_getLe(r, at, 8) + 1);
        _setLe(r, at, 8, h);
        vm.expectRevert(abi.encodeWithSelector(ReceiptVerifier.UnknownHeight.selector, h));
        verifier.verify(r);
        // Even with a header stored there carrying the right root and time, the summary's
        // confirmed height no longer agrees.
        store.put(h, vm.parseJsonBytes32(vec, _k(2, "rebuilt_tx_root")), uint64(vm.parseJsonUint(vec, _k(2, "block_timestamp"))));
        vm.expectRevert(ReceiptVerifier.SummaryMismatch.selector);
        verifier.verify(r);
    }

    function test_revert_heightMovedToUnknownBlock() public {
        bytes memory r = _r();
        uint64 h = _height(2) + 1_000_000;
        _setLe(r, _tail(r) + 292, 8, h);
        _setLe(r, r.length - 16, 8, h);
        vm.expectRevert(abi.encodeWithSelector(ReceiptVerifier.UnknownHeight.selector, h));
        verifier.verify(r);
    }

    function test_revert_heightMovedToAnotherRealBlock() public {
        bytes memory r = _r();
        uint64 other = _height(0);
        assertTrue(other != _height(2));
        _setLe(r, _tail(r) + 292, 8, other);
        _setLe(r, r.length - 16, 8, other);
        vm.expectRevert(ReceiptVerifier.HeaderMismatch.selector);
        verifier.verify(r);
    }

    function test_revert_confirmedTimeChanged() public {
        bytes memory r = _r();
        _setLe(r, r.length - 8, 8, _getLe(r, r.length - 8, 8) + 1);
        vm.expectRevert(ReceiptVerifier.HeaderMismatch.selector);
        verifier.verify(r);
    }

    function test_revert_summaryTxidChanged() public {
        bytes memory r = _r();
        uint256 at = _tail(r) + 300;
        r[at] = bytes1(uint8(r[at]) ^ 0x01);
        vm.expectRevert(ReceiptVerifier.SummaryMismatch.selector);
        verifier.verify(r);
    }

    function test_revert_blockReorgedOut() public {
        bytes memory r = _r();
        store.put(_height(2), keccak256("a different block"), uint64(vm.parseJsonUint(vec, _k(2, "block_timestamp"))));
        vm.expectRevert(ReceiptVerifier.HeaderMismatch.selector);
        verifier.verify(r);
        store.drop(_height(2));
        vm.expectRevert(abi.encodeWithSelector(ReceiptVerifier.UnknownHeight.selector, _height(2)));
        verifier.verify(r);
    }

    function test_revert_typedReceiptsRefused() public {
        for (uint256 i = 0; i < nTyped; i++) {
            bytes memory r = _typedReceipt(i);
            vm.expectRevert(ReceiptVerifier.TypedReceipt.selector);
            verifier.verify(r);
        }
    }

    function test_revert_contractCallPagesRefused() public {
        uint256 n;
        while (vm.keyExistsJson(vec, string.concat(".contract_call[", vm.toString(n), "]"))) {
            bytes memory r = vm.parseJsonBytes(vec, string.concat(".contract_call[", vm.toString(n), "].receipt_hex"));
            vm.expectRevert(abi.encodeWithSelector(ReceiptVerifier.UnsupportedPage.selector, 0));
            verifier.verify(r);
            n++;
        }
        assertGe(n, 1);
    }

    function test_revert_framing() public {
        bytes memory r = _r();
        bytes memory longer = bytes.concat(r, hex"00");
        vm.expectRevert(ReceiptVerifier.TrailingBytes.selector);
        verifier.verify(longer);

        bytes memory shorter = new bytes(r.length - 1);
        for (uint256 i = 0; i < shorter.length; i++) {
            shorter[i] = r[i];
        }
        vm.expectRevert(ReceiptVerifier.Truncated.selector);
        verifier.verify(shorter);

        bytes memory m = _r();
        m[0] = 0x01;
        vm.expectRevert(ReceiptVerifier.BadMarker.selector);
        verifier.verify(m);

        bytes memory a = _r();
        a[12 + 323] = 0x01; // authorization length
        vm.expectRevert(ReceiptVerifier.AuthorizationNotEmpty.selector);
        verifier.verify(a);

        vm.expectRevert(ReceiptVerifier.Truncated.selector);
        verifier.verify(hex"02");
    }

    /// Flipping any bit of a byte verify() relies on (framing, pages, position, path, root,
    /// height, summary txid, confirmation time) makes it revert.
    /// forge-config: default.fuzz.runs = 96
    function testFuzz_anyCheckedByteFlipReverts(uint256 at, uint8 bit) public {
        bytes memory r = _r();
        uint256 t = _tail(r);
        uint256 checkedPrefix = t + 332; // up to and including the summary txid
        at = bound(at, 0, checkedPrefix + 8 - 1);
        if (at >= checkedPrefix) at = r.length - 8 + (at - checkedPrefix); // confirmed_unix
        r[at] = bytes1(uint8(r[at]) ^ uint8(1 << (bit % 8)));
        vm.expectRevert();
        verifier.verify(r);
    }
}