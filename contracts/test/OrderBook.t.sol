// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {OrderBook} from "../src/OrderBook.sol";
import {IReceiptVerifier} from "../src/interfaces/IReceiptVerifier.sol";
import {TestDoubleHeaderStore} from "./doubles/TestDoubleHeaderStore.sol";
import {TestDoubleVerifier} from "./doubles/TestDoubleVerifier.sol";
import {TestERC20} from "./doubles/TestERC20.sol";

/// Order-book state machine and threat model, with test doubles for the verifier and the store.
contract OrderBookTest is Test {
    TestERC20 internal usdc;
    TestDoubleHeaderStore internal store;
    TestDoubleVerifier internal verifier;
    OrderBook internal book;

    address internal constant BUYER = address(0xB0B);
    address internal constant SELLER = address(0x5E11);
    address internal constant OTHER = address(0x07E4);
    bytes32 internal constant RECIP = keccak256("buyer fresh noid address");
    bytes32 internal constant SNOID = keccak256("seller noid address");

    uint96 internal constant USDC_AMT = 250e6;
    uint64 internal constant NOID_AMT = 1_500_000_000; // 1,500 NOID
    uint64 internal constant TIP0 = 1000;
    uint64 internal constant TIP0_TIME = 1_699_999_970; // mined 30 seconds before the tests start
    uint256 internal nonce;

    function setUp() public {
        vm.warp(1_700_000_000);
        usdc = new TestERC20();
        store = new TestDoubleHeaderStore();
        verifier = new TestDoubleVerifier();
        book = new OrderBook(address(usdc), address(store), address(verifier));
        store.put(TIP0, keccak256("block 1000"), TIP0_TIME);
        for (uint256 i = 0; i < 3; i++) {
            address a = [BUYER, SELLER, OTHER][i];
            usdc.mint(a, 1e15);
            vm.prank(a);
            usdc.approve(address(book), type(uint256).max);
        }
    }

    // ------------------------------------------------------------------ helpers

    function _create(uint96 amt, uint64 noid) internal returns (uint256 id) {
        vm.prank(BUYER);
        id = book.createOrder(amt, noid, RECIP, uint64(block.timestamp + 1 days), 18);
    }

    function _create() internal returns (uint256) {
        return _create(USDC_AMT, NOID_AMT);
    }

    function _reserve(uint256 id) internal {
        vm.prank(SELLER);
        book.reserve(id, SNOID);
        assertEq(book.getOrder(id).seller, SELLER, "recorded the seller");
    }

    /// Registers a payment in a new block at `height` and returns its receipt bytes. The block
    /// is made canonical; the tip is not moved.
    function _payment(uint64 height, bytes32 sender, bytes32 to, uint64 amount) internal returns (bytes memory r) {
        IReceiptVerifier.Output[] memory outs = new IReceiptVerifier.Output[](2);
        outs[0] = IReceiptVerifier.Output(to, amount);
        outs[1] = IReceiptVerifier.Output(sender, 12345); // change
        return _paymentOuts(height, sender, outs);
    }

    function _paymentOuts(uint64 height, bytes32 sender, IReceiptVerifier.Output[] memory outs)
        internal
        returns (bytes memory r)
    {
        nonce++;
        r = abi.encodePacked("receipt", nonce);
        bytes32 root = keccak256(abi.encode("root", height));
        if (store.canonicalAt(height) == bytes32(0)) store.put(height, root, uint64(1_700_000_000 + height));
        IReceiptVerifier.VerifiedPayment memory p = IReceiptVerifier.VerifiedPayment({
            txid: keccak256(abi.encode("txid", nonce)),
            height: height,
            timestamp: uint64(1_700_000_000 + height),
            inputOwner: sender,
            outputs: outs
        });
        verifier.set(r, p);
    }

    /// A good payment one block above the tip, with the tip then moved to `depth` above it.
    function _goodPayment(uint64 depth) internal returns (bytes memory r, uint64 h) {
        (, uint64 tip) = store.bestTip();
        h = tip + 1;
        r = _payment(h, SNOID, RECIP, NOID_AMT);
        store.setTip(h + depth);
    }

    function _claimed() internal returns (uint256 id, bytes memory r, uint64 h) {
        id = _create();
        _reserve(id);
        (r, h) = _goodPayment(18);
        vm.prank(SELLER);
        book.claim(id, r);
    }

    function _status(uint256 id) internal view returns (uint256) {
        return uint256(book.getOrder(id).status);
    }

    // ------------------------------------------------------------------ create / refund

    function test_createPullsUsdcAndRecordsOrder() public {
        uint256 before = usdc.balanceOf(BUYER);
        uint256 id = _create();
        assertEq(id, 0);
        assertEq(book.orderCount(), 1);
        OrderBook.Order memory o = book.getOrder(id);
        assertEq(o.buyer, BUYER);
        assertEq(o.usdcAmount, USDC_AMT);
        assertEq(o.noidAmount, NOID_AMT);
        assertEq(o.noidRecipient, RECIP);
        assertEq(o.minDepth, 18);
        assertEq(uint256(o.status), uint256(OrderBook.Status.Open));
        assertEq(usdc.balanceOf(BUYER), before - USDC_AMT);
        assertEq(usdc.balanceOf(address(book)), USDC_AMT);
    }

    function test_revert_createBadParams() public {
        uint64 dl = uint64(block.timestamp + 1 days);
        vm.startPrank(BUYER);
        vm.expectRevert(OrderBook.BadParams.selector);
        book.createOrder(0, NOID_AMT, RECIP, dl, 18);
        vm.expectRevert(OrderBook.BadParams.selector);
        book.createOrder(USDC_AMT, 0, RECIP, dl, 18);
        vm.expectRevert(OrderBook.BadParams.selector);
        book.createOrder(USDC_AMT, NOID_AMT, bytes32(0), dl, 18);
        vm.expectRevert(OrderBook.BadParams.selector);
        book.createOrder(USDC_AMT, NOID_AMT, RECIP, uint64(block.timestamp), 18);
        vm.expectRevert(OrderBook.BadParams.selector);
        book.createOrder(USDC_AMT, NOID_AMT, RECIP, dl, 17);
        vm.stopPrank();
    }

    function test_refundAfterDeadlineWhenOpen() public {
        uint256 id = _create();
        uint256 before = usdc.balanceOf(BUYER);
        vm.warp(book.getOrder(id).deadline + 1);
        vm.prank(BUYER);
        book.refund(id);
        assertEq(usdc.balanceOf(BUYER), before + USDC_AMT);
        assertEq(_status(id), uint256(OrderBook.Status.Refunded));
        vm.prank(BUYER);
        vm.expectRevert(abi.encodeWithSelector(OrderBook.BadStatus.selector, OrderBook.Status.Refunded));
        book.refund(id);
    }

    function test_revert_refundBeforeDeadline() public {
        uint256 id = _create();
        vm.prank(BUYER);
        vm.expectRevert(OrderBook.TooEarly.selector);
        book.refund(id);
    }

    function test_revert_refundByOther() public {
        uint256 id = _create();
        vm.warp(block.timestamp + 2 days);
        vm.prank(OTHER);
        vm.expectRevert(OrderBook.NotBuyer.selector);
        book.refund(id);
    }

    /// Threat: the buyer pulls the USDC while a seller holds a reservation.
    function test_revert_refundBlockedWhileReserved() public {
        uint256 id = _create();
        _reserve(id);
        vm.warp(book.getOrder(id).deadline + 1);
        vm.prank(BUYER);
        vm.expectRevert(abi.encodeWithSelector(OrderBook.BadStatus.selector, OrderBook.Status.Reserved));
        book.refund(id);
    }

    function test_revert_refundBlockedWhileClaimed() public {
        (uint256 id,,) = _claimed();
        vm.warp(book.getOrder(id).deadline + 1);
        vm.prank(BUYER);
        vm.expectRevert(abi.encodeWithSelector(OrderBook.BadStatus.selector, OrderBook.Status.Claimed));
        book.refund(id);
    }

    // ------------------------------------------------------------------ reserve / expire

    function test_reservePullsDepositAndRecordsTip() public {
        uint256 id = _create();
        uint256 before = usdc.balanceOf(SELLER);
        _reserve(id);
        OrderBook.Order memory o = book.getOrder(id);
        assertEq(uint256(o.status), uint256(OrderBook.Status.Reserved));
        assertEq(o.sellerNoid, SNOID);
        assertEq(o.deposit, 5e6); // 2% of 250 USDC
        assertEq(o.reservedAtTip, TIP0);
        assertEq(o.reservedUntil, block.timestamp + 60 minutes);
        assertEq(usdc.balanceOf(SELLER), before - 5e6);
    }

    /// A store that is behind cannot tell an old payment from a new one, so nobody can reserve.
    function test_revert_reserveWhileStoreIsBehind() public {
        uint256 id = _create();
        vm.warp(uint256(TIP0_TIME) + 10 minutes + 1);
        vm.prank(SELLER);
        vm.expectRevert(abi.encodeWithSelector(OrderBook.StoreBehind.selector, TIP0_TIME));
        book.reserve(id, SNOID);
        assertEq(_status(id), uint256(OrderBook.Status.Open));
    }

    function test_reserveAtTheTipAgeLimit() public {
        uint256 id = _create();
        vm.warp(uint256(TIP0_TIME) + 10 minutes);
        _reserve(id);
    }

    /// Headers may run up to 120 seconds ahead of Base; that is not "behind".
    function test_reserveWithTipAheadOfBase() public {
        uint256 id = _create();
        vm.warp(uint256(TIP0_TIME) - 100);
        _reserve(id);
    }

    function test_reserveWorksAgainOnceHeadersCatchUp() public {
        uint256 id = _create();
        vm.warp(block.timestamp + 2 hours);
        vm.prank(SELLER);
        vm.expectRevert(abi.encodeWithSelector(OrderBook.StoreBehind.selector, TIP0_TIME));
        book.reserve(id, SNOID);
        store.put(TIP0 + 240, keccak256("block 1240"), uint64(block.timestamp));
        _reserve(id);
        assertEq(book.getOrder(id).reservedAtTip, TIP0 + 240);
    }

    function test_depositIsTwoPercentWithOneUsdcFloor() public view {
        assertEq(book.depositFor(10e6), 1e6);
        assertEq(book.depositFor(50e6), 1e6);
        assertEq(book.depositFor(51e6), 1_020_000);
        assertEq(book.depositFor(1_000e6), 20e6);
    }

    function test_revert_reserveTwice() public {
        uint256 id = _create();
        _reserve(id);
        vm.prank(OTHER);
        vm.expectRevert(abi.encodeWithSelector(OrderBook.BadStatus.selector, OrderBook.Status.Reserved));
        book.reserve(id, SNOID);
    }

    function test_revert_reserveAfterDeadline() public {
        uint256 id = _create();
        vm.warp(book.getOrder(id).deadline);
        vm.prank(SELLER);
        vm.expectRevert(OrderBook.TooLate.selector);
        book.reserve(id, SNOID);
    }

    function test_revert_reserveZeroNoid() public {
        uint256 id = _create();
        vm.prank(SELLER);
        vm.expectRevert(OrderBook.BadParams.selector);
        book.reserve(id, bytes32(0));
    }

    function test_revert_unknownOrder() public {
        vm.prank(SELLER);
        vm.expectRevert(abi.encodeWithSelector(OrderBook.BadStatus.selector, OrderBook.Status.None));
        book.reserve(7, SNOID);
    }

    /// Threat 7: reserving without paying costs the deposit, which goes to the buyer.
    function test_expireReturnsDepositToBuyerAndReopens() public {
        uint256 id = _create();
        _reserve(id);
        uint256 b0 = usdc.balanceOf(BUYER);
        vm.warp(book.getOrder(id).reservedUntil + 1);
        vm.prank(OTHER); // anyone
        book.expireReservation(id);
        assertEq(usdc.balanceOf(BUYER), b0 + 5e6);
        OrderBook.Order memory o = book.getOrder(id);
        assertEq(uint256(o.status), uint256(OrderBook.Status.Open));
        assertEq(o.seller, address(0));
        assertEq(o.deposit, 0);
        assertEq(usdc.balanceOf(address(book)), USDC_AMT);
        // Reopened: another seller can reserve once the store has a recent block again.
        store.put(TIP0 + 120, keccak256("block 1120"), uint64(block.timestamp));
        vm.prank(OTHER);
        book.reserve(id, keccak256("other noid"));
        assertEq(book.getOrder(id).seller, OTHER);
    }

    function test_revert_expireBeforeWindowEnds() public {
        uint256 id = _create();
        _reserve(id);
        vm.warp(book.getOrder(id).reservedUntil);
        vm.expectRevert(OrderBook.TooEarly.selector);
        book.expireReservation(id);
    }

    function test_revert_expireWhenNotReserved() public {
        uint256 id = _create();
        vm.expectRevert(abi.encodeWithSelector(OrderBook.BadStatus.selector, OrderBook.Status.Open));
        book.expireReservation(id);
    }

    // ------------------------------------------------------------------ claim

    function test_claimRecordsPayment() public {
        (uint256 id,, uint64 h) = _claimed();
        OrderBook.Order memory o = book.getOrder(id);
        assertEq(uint256(o.status), uint256(OrderBook.Status.Claimed));
        assertEq(o.claimHeight, h);
        assertEq(o.claimedAt, block.timestamp);
        assertTrue(book.usedTxid(o.claimTxid));
        assertEq(book.claimTxRoot(id), keccak256(abi.encode("root", h)));
    }

    /// Threats 5 and 6: only the reserving seller can claim; a buyer or bystander cannot, even
    /// with a valid receipt.
    function test_revert_nonReservingSellerClaims() public {
        uint256 id = _create();
        _reserve(id);
        (bytes memory r,) = _goodPayment(18);
        vm.prank(OTHER);
        vm.expectRevert(OrderBook.NotSeller.selector);
        book.claim(id, r);
        vm.prank(BUYER);
        vm.expectRevert(OrderBook.NotSeller.selector);
        book.claim(id, r);
    }

    function test_revert_claimOnOpenOrder() public {
        uint256 id = _create();
        (bytes memory r,) = _goodPayment(18);
        vm.prank(SELLER);
        vm.expectRevert(abi.encodeWithSelector(OrderBook.BadStatus.selector, OrderBook.Status.Open));
        book.claim(id, r);
    }

    /// Threat 5: someone else's payment to the buyer's address.
    function test_revert_wrongSender() public {
        uint256 id = _create();
        _reserve(id);
        (, uint64 tip) = store.bestTip();
        bytes memory r = _payment(tip + 1, keccak256("someone else"), RECIP, NOID_AMT);
        store.setTip(tip + 19);
        vm.prank(SELLER);
        vm.expectRevert(OrderBook.WrongSender.selector);
        book.claim(id, r);
    }

    /// Threat 5: a payment made before the reservation (at or below the tip then) does not count.
    function test_revert_stalePaymentAtOrBelowReservedTip() public {
        bytes memory atTip = _payment(TIP0, SNOID, RECIP, NOID_AMT);
        bytes memory below = _payment(TIP0 - 5, SNOID, RECIP, NOID_AMT);
        uint256 id = _create();
        _reserve(id);
        store.setTip(TIP0 + 40);
        vm.startPrank(SELLER);
        vm.expectRevert(OrderBook.StalePayment.selector);
        book.claim(id, atTip);
        vm.expectRevert(OrderBook.StalePayment.selector);
        book.claim(id, below);
        vm.stopPrank();
    }

    function test_revert_insufficientAmount() public {
        uint256 id = _create();
        _reserve(id);
        (, uint64 tip) = store.bestTip();
        bytes memory r = _payment(tip + 1, SNOID, RECIP, NOID_AMT - 1);
        store.setTip(tip + 19);
        vm.prank(SELLER);
        vm.expectRevert(abi.encodeWithSelector(OrderBook.Underpaid.selector, NOID_AMT - 1, NOID_AMT));
        book.claim(id, r);
    }

    function test_revert_paymentToAnotherAddress() public {
        uint256 id = _create();
        _reserve(id);
        (, uint64 tip) = store.bestTip();
        bytes memory r = _payment(tip + 1, SNOID, keccak256("not the buyer"), NOID_AMT * 10);
        store.setTip(tip + 19);
        vm.prank(SELLER);
        vm.expectRevert(abi.encodeWithSelector(OrderBook.Underpaid.selector, 0, NOID_AMT));
        book.claim(id, r);
    }

    function test_outputsToRecipientAreSummed() public {
        uint256 id = _create();
        _reserve(id);
        (, uint64 tip) = store.bestTip();
        IReceiptVerifier.Output[] memory outs = new IReceiptVerifier.Output[](3);
        outs[0] = IReceiptVerifier.Output(RECIP, NOID_AMT / 2);
        outs[1] = IReceiptVerifier.Output(keccak256("x"), NOID_AMT);
        outs[2] = IReceiptVerifier.Output(RECIP, NOID_AMT - NOID_AMT / 2);
        bytes memory r = _paymentOuts(tip + 1, SNOID, outs);
        store.setTip(tip + 19);
        vm.prank(SELLER);
        book.claim(id, r);
        assertEq(_status(id), uint256(OrderBook.Status.Claimed));
    }

    function test_revert_notDeepEnough() public {
        uint256 id = _create();
        _reserve(id);
        (bytes memory r, uint64 h) = _goodPayment(17);
        vm.prank(SELLER);
        vm.expectRevert(OrderBook.NotDeepEnough.selector);
        book.claim(id, r);
        store.setTip(h + 18);
        vm.prank(SELLER);
        book.claim(id, r);
    }

    function test_revert_orderDepthAboveMinimumIsEnforced() public {
        vm.prank(BUYER);
        uint256 id = book.createOrder(USDC_AMT, NOID_AMT, RECIP, uint64(block.timestamp + 1 days), 40);
        _reserve(id);
        (bytes memory r, uint64 h) = _goodPayment(39);
        vm.prank(SELLER);
        vm.expectRevert(OrderBook.NotDeepEnough.selector);
        book.claim(id, r);
        store.setTip(h + 40);
        vm.prank(SELLER);
        book.claim(id, r);
    }

    /// Threat 4: one receipt used for two orders. Two orders reserved before the payment; the receipt pays both
    /// recipients' amounts, but only the first claim can use its txid.
    function test_revert_receiptUsedTwiceIsolated() public {
        uint256 a = _create();
        uint256 b = _create();
        _reserve(a);
        _reserve(b);
        (bytes memory r,) = _goodPayment(18);
        vm.startPrank(SELLER);
        book.claim(a, r);
        vm.expectRevert(OrderBook.ReceiptAlreadyUsed.selector);
        book.claim(b, r);
        vm.stopPrank();
    }

    // ------------------------------------------------------------------ settle / challenge

    function test_settlePaysSellerUsdcAndDeposit() public {
        (uint256 id,,) = _claimed();
        uint256 s0 = usdc.balanceOf(SELLER);
        vm.warp(block.timestamp + 15 minutes);
        vm.prank(OTHER); // anyone
        book.settle(id);
        assertEq(usdc.balanceOf(SELLER), s0 + USDC_AMT + 5e6);
        assertEq(_status(id), uint256(OrderBook.Status.Settled));
        assertEq(usdc.balanceOf(address(book)), 0);
        vm.expectRevert(abi.encodeWithSelector(OrderBook.BadStatus.selector, OrderBook.Status.Settled));
        book.settle(id);
        vm.expectRevert(abi.encodeWithSelector(OrderBook.BadStatus.selector, OrderBook.Status.Settled));
        book.challenge(id);
    }

    function test_revert_settleBeforeWindow() public {
        (uint256 id,,) = _claimed();
        vm.warp(block.timestamp + 15 minutes - 1);
        vm.expectRevert(OrderBook.TooEarly.selector);
        book.settle(id);
    }

    function test_revert_settleAfterReorg() public {
        (uint256 id,, uint64 h) = _claimed();
        store.put(h, keccak256("heavier branch block"), 1);
        vm.warp(block.timestamp + 1 hours);
        vm.expectRevert(OrderBook.NoLongerCanonical.selector);
        book.settle(id);
    }

    function test_revert_settleWhenTipFellBelowDepth() public {
        (uint256 id,, uint64 h) = _claimed();
        store.setTip(h + 10); // a heavier but shorter branch
        vm.warp(block.timestamp + 1 hours);
        vm.expectRevert(OrderBook.NotDeepEnough.selector);
        book.settle(id);
    }

    /// Threats 1 and 2: a heavier branch drops the claimed block; anyone reopens the order and
    /// the deposit goes to the buyer.
    function test_challengeAfterReorgReopensAndPaysBuyer() public {
        (uint256 id,, uint64 h) = _claimed();
        bytes32 txid = book.getOrder(id).claimTxid;
        store.put(h, keccak256("heavier branch block"), 1);
        uint256 b0 = usdc.balanceOf(BUYER);
        vm.prank(OTHER);
        book.challenge(id);
        assertEq(usdc.balanceOf(BUYER), b0 + 5e6);
        OrderBook.Order memory o = book.getOrder(id);
        assertEq(uint256(o.status), uint256(OrderBook.Status.Open));
        assertEq(o.seller, address(0));
        assertEq(o.claimTxid, bytes32(0));
        assertFalse(book.usedTxid(txid));
        assertEq(usdc.balanceOf(address(book)), USDC_AMT);
    }

    function test_challengeWhenBlockDropped() public {
        (uint256 id,, uint64 h) = _claimed();
        store.drop(h);
        book.challenge(id);
        assertEq(_status(id), uint256(OrderBook.Status.Open));
    }

    function test_revert_challengeWhileCanonical() public {
        (uint256 id,,) = _claimed();
        vm.expectRevert(OrderBook.StillCanonical.selector);
        book.challenge(id);
    }

    function test_revert_challengeNotClaimed() public {
        uint256 id = _create();
        vm.expectRevert(abi.encodeWithSelector(OrderBook.BadStatus.selector, OrderBook.Status.Open));
        book.challenge(id);
    }

    // ------------------------------------------------------------------ transfers

    function test_tokenWithoutReturnValueWorks() public {
        usdc.setMode(TestERC20.Mode.ReturnsNothing);
        uint256 id = _create();
        vm.warp(block.timestamp + 2 days);
        vm.prank(BUYER);
        book.refund(id);
        assertEq(_status(id), uint256(OrderBook.Status.Refunded));
    }

    function test_revert_tokenReturningFalse() public {
        usdc.setMode(TestERC20.Mode.ReturnsFalse);
        vm.prank(BUYER);
        vm.expectRevert(OrderBook.TransferFailed.selector);
        book.createOrder(USDC_AMT, NOID_AMT, RECIP, uint64(block.timestamp + 1 days), 18);
    }

    function test_revert_insufficientAllowance() public {
        vm.prank(OTHER);
        usdc.approve(address(book), 0);
        vm.prank(OTHER);
        vm.expectRevert(OrderBook.TransferFailed.selector);
        book.createOrder(USDC_AMT, NOID_AMT, RECIP, uint64(block.timestamp + 1 days), 18);
    }

    /// A token that calls back into the book during a payout cannot pay twice.
    function test_reentrantSettleIsRefused() public {
        (uint256 id,,) = _claimed();
        vm.warp(block.timestamp + 15 minutes);
        usdc.setReenter(address(book), abi.encodeCall(OrderBook.settle, (id)));
        vm.expectRevert(OrderBook.TransferFailed.selector);
        book.settle(id);
        assertEq(_status(id), uint256(OrderBook.Status.Claimed));
        usdc.setMode(TestERC20.Mode.Normal);
        book.settle(id);
        assertEq(usdc.balanceOf(address(book)), 0);
    }

    // ------------------------------------------------------------------ fuzz

    /// Full path with fuzzed amounts: every unit in equals every unit out, to the right party.
    function testFuzz_fullPathConservesFunds(uint96 amt, uint64 noid, uint64 overpay) public {
        amt = uint96(bound(amt, 1, 1e14));
        noid = uint64(bound(noid, 1, type(uint64).max / 2));
        overpay = uint64(bound(overpay, 0, type(uint64).max / 2));
        uint256 b0 = usdc.balanceOf(BUYER);
        uint256 s0 = usdc.balanceOf(SELLER);
        uint256 id = _create(amt, noid);
        _reserve(id);
        uint96 dep = book.depositFor(amt);
        assertEq(usdc.balanceOf(address(book)), uint256(amt) + dep);
        (, uint64 tip) = store.bestTip();
        bytes memory r = _payment(tip + 1, SNOID, RECIP, noid + overpay);
        store.setTip(tip + 19);
        vm.prank(SELLER);
        book.claim(id, r);
        vm.warp(block.timestamp + 15 minutes);
        book.settle(id);
        assertEq(usdc.balanceOf(BUYER), b0 - amt);
        assertEq(usdc.balanceOf(SELLER), s0 + amt);
        assertEq(usdc.balanceOf(address(book)), 0);
    }

    /// Fuzzed amounts through reserve, expire and refund: the buyer ends with the deposit on top.
    function testFuzz_expireThenRefund(uint96 amt) public {
        amt = uint96(bound(amt, 1, 1e14));
        uint256 b0 = usdc.balanceOf(BUYER);
        uint256 s0 = usdc.balanceOf(SELLER);
        uint256 id = _create(amt, NOID_AMT);
        _reserve(id);
        uint96 dep = book.depositFor(amt);
        vm.warp(block.timestamp + 61 minutes);
        book.expireReservation(id);
        vm.warp(block.timestamp + 1 days);
        vm.prank(BUYER);
        book.refund(id);
        assertEq(usdc.balanceOf(BUYER), b0 + dep);
        assertEq(usdc.balanceOf(SELLER), s0 - dep);
        assertEq(usdc.balanceOf(address(book)), 0);
    }

    /// Fuzzed shortfall: any amount below the order's NOID amount is refused.
    function testFuzz_underpaymentRefused(uint64 noid, uint64 paid) public {
        noid = uint64(bound(noid, 1, type(uint64).max));
        paid = uint64(bound(paid, 0, noid - 1));
        uint256 id = _create(USDC_AMT, noid);
        _reserve(id);
        (, uint64 tip) = store.bestTip();
        bytes memory r = _payment(tip + 1, SNOID, RECIP, paid);
        store.setTip(tip + 19);
        vm.prank(SELLER);
        vm.expectRevert(abi.encodeWithSelector(OrderBook.Underpaid.selector, paid, noid));
        book.claim(id, r);
    }
}