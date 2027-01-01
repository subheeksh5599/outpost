// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReceiptVectors} from "./ReceiptVectors.sol";
import {OrderBook} from "../src/OrderBook.sol";
import {ReceiptVerifier} from "../src/ReceiptVerifier.sol";
import {TestDoubleHeaderStore} from "./doubles/TestDoubleHeaderStore.sol";
import {TestERC20} from "./doubles/TestERC20.sol";

/// The order-book flow end to end with the real ReceiptVerifier and real mainnet receipts. The
/// header store is the test double, loaded with the real header fields of each receipt's block.
contract OrderBookRealReceiptTest is ReceiptVectors {
    TestERC20 internal usdc;
    TestDoubleHeaderStore internal store;
    ReceiptVerifier internal verifier;
    OrderBook internal book;

    address internal constant BUYER = address(0xB0B);
    address internal constant SELLER = address(0x5E11);
    uint256 internal constant BASE_TX_GAS_CAP = 16_777_216;

    function setUp() public {
        vm.warp(1_800_000_000);
        _loadVectors();
        usdc = new TestERC20();
        store = new TestDoubleHeaderStore();
        verifier = new ReceiptVerifier(store);
        book = new OrderBook(address(usdc), address(store), address(verifier));
        usdc.mint(BUYER, 1e12);
        usdc.mint(SELLER, 1e12);
        vm.prank(BUYER);
        usdc.approve(address(book), type(uint256).max);
        vm.prank(SELLER);
        usdc.approve(address(book), type(uint256).max);
    }

    /// The moment before the payment's block arrives: tip one below it, Base time at the tip.
    function _tipJustBefore(uint256 i, uint64 h) internal {
        uint64 t = store.getHeader(store.canonicalAt(_height(i))).timestamp - 30;
        store.put(h - 1, keccak256("previous block"), t);
        store.setTip(h - 1);
        vm.warp(t);
    }

    /// Opens an order matching payment `i` (its first output's owner and amount), reserves it with
    /// the payment's real sender while the store's tip is just below the payment's block, then
    /// makes the block 18 deep.
    function _orderFor(uint256 i) internal returns (uint256 id, bytes memory r) {
        r = _receipt(i);
        uint64 h = _height(i);
        _loadHeader(store, i);
        _tipJustBefore(i, h);
        bytes32 recip = vm.parseJsonBytes32(vec, _k(i, "outputs[0].owner"));
        uint64 amount = uint64(vm.parseJsonUint(vec, _k(i, "outputs[0].amount")));
        vm.prank(BUYER);
        id = book.createOrder(100e6, amount, recip, uint64(block.timestamp + 1 days), 18);
        vm.prank(SELLER);
        book.reserve(id, vm.parseJsonBytes32(vec, _k(i, "input_owner")));
        store.setTip(h + 18);
    }

    function test_realReceiptClaimAndSettle() public {
        (uint256 id, bytes memory r) = _orderFor(0);
        uint256 s0 = usdc.balanceOf(SELLER);
        uint256 g = gasleft();
        verifier.cachePages(r, 0, 1); // first transaction, anyone may send it
        uint256 cached = g - gasleft();
        emit log_named_uint("cachePages gas, one-page real receipt", cached);
        assertLt(cached, BASE_TX_GAS_CAP);
        vm.prank(SELLER);
        g = gasleft();
        book.claim(id, r);
        uint256 used = g - gasleft();
        emit log_named_uint("claim gas, one-page real receipt, page cached", used);
        assertLt(used, BASE_TX_GAS_CAP);
        OrderBook.Order memory o = book.getOrder(id);
        assertEq(o.claimTxid, vm.parseJsonBytes32(vec, _k(0, "txid")));
        assertEq(o.claimHeight, _height(0));
        assertEq(book.claimTxRoot(id), vm.parseJsonBytes32(vec, _k(0, "rebuilt_tx_root")));
        vm.warp(block.timestamp + 15 minutes);
        book.settle(id);
        assertEq(usdc.balanceOf(SELLER), s0 + 100e6 + 2e6);
    }

    /// Demo step 5: an edited copy of the real receipt (amount raised, fee lowered so the page
    /// still balances) is refused.
    function test_revert_editedRealReceipt() public {
        (uint256 id, bytes memory r) = _orderFor(2);
        _setLe(r, 248, 8, _getLe(r, 248, 8) + 1_000);
        _setLe(r, 44, 8, _getLe(r, 44, 8) - 1_000);
        vm.prank(SELLER);
        vm.expectRevert(ReceiptVerifier.MerkleRootMismatch.selector);
        book.claim(id, r);
    }

    function test_revert_realReceiptWrongSeller() public {
        uint256 i = 0;
        bytes memory r = _receipt(i);
        uint64 h = _height(i);
        _loadHeader(store, i);
        _tipJustBefore(i, h);
        vm.prank(BUYER);
        uint256 id = book.createOrder(
            100e6,
            uint64(vm.parseJsonUint(vec, _k(i, "outputs[0].amount"))),
            vm.parseJsonBytes32(vec, _k(i, "outputs[0].owner")),
            uint64(block.timestamp + 1 days),
            18
        );
        vm.prank(SELLER);
        book.reserve(id, keccak256("not the real sender"));
        store.setTip(h + 18);
        vm.prank(SELLER);
        vm.expectRevert(OrderBook.WrongSender.selector);
        book.claim(id, r);
    }

    function test_revert_realReceiptBeforeReservation() public {
        uint256 i = 0;
        bytes memory r = _receipt(i);
        _loadHeader(store, i); // tip is now the payment's own height
        vm.warp(store.getHeader(store.canonicalAt(_height(i))).timestamp);
        vm.prank(BUYER);
        uint256 id = book.createOrder(
            100e6,
            uint64(vm.parseJsonUint(vec, _k(i, "outputs[0].amount"))),
            vm.parseJsonBytes32(vec, _k(i, "outputs[0].owner")),
            uint64(block.timestamp + 1 days),
            18
        );
        vm.prank(SELLER);
        book.reserve(id, vm.parseJsonBytes32(vec, _k(i, "input_owner")));
        store.setTip(_height(i) + 18);
        vm.prank(SELLER);
        vm.expectRevert(OrderBook.StalePayment.selector);
        book.claim(id, r);
    }

    /// The four-page real spend: pages cached in earlier calls, then the claim fits Base's cap.
    function test_realMultiPageReceiptWithCachedPages() public {
        uint256 i;
        for (i = 0; i < nPayments; i++) {
            if (_pages(i) == 4) break;
        }
        require(i < nPayments, "no four-page vector");
        (uint256 id, bytes memory r) = _orderFor(i);
        for (uint256 k = 0; k < 4; k++) {
            uint256 g0 = gasleft();
            verifier.cachePages(r, k, 1);
            uint256 c = g0 - gasleft();
            emit log_named_uint("cachePages gas for one page", c);
            assertLt(c, BASE_TX_GAS_CAP);
        }
        vm.prank(SELLER);
        uint256 g = gasleft();
        book.claim(id, r);
        uint256 used = g - gasleft();
        emit log_named_uint("claim gas, four-page real receipt, pages cached", used);
        assertLt(used, BASE_TX_GAS_CAP);
        assertEq(book.getOrder(id).claimTxid, vm.parseJsonBytes32(vec, _k(i, "txid")));
    }

    function test_realReceiptChallengedAfterReorg() public {
        (uint256 id, bytes memory r) = _orderFor(1);
        vm.prank(SELLER);
        book.claim(id, r);
        store.put(_height(1), keccak256("heavier branch, different block"), 1);
        uint256 b0 = usdc.balanceOf(BUYER);
        book.challenge(id);
        assertEq(usdc.balanceOf(BUYER), b0 + 2e6);
        assertEq(uint256(book.getOrder(id).status), uint256(OrderBook.Status.Open));
    }
}