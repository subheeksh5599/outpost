// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IHeaderStore} from "./interfaces/IHeaderStore.sol";
import {IReceiptVerifier} from "./interfaces/IReceiptVerifier.sol";

/// @dev The two ERC-20 calls the order book makes.
interface IERC20Min {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title OrderBook
/// @notice A buyer locks USDC for an amount of NOID. A seller reserves the order with a deposit,
///         pays the buyer's NOID address with an ordinary Parano1d payment, and claims with the
///         payment's receipt. After a challenge window the seller is paid, unless a heavier branch
///         dropped the payment's block, in which case anyone can reopen the order and the deposit
///         goes to the buyer. No owner, no admin, no pause, no upgrade path.
contract OrderBook {
    enum Status {
        None,
        Open,
        Reserved,
        Claimed,
        Settled,
        Refunded
    }

    struct Order {
        address buyer;
        uint96 usdcAmount;
        uint64 noidAmount;
        uint16 minDepth;
        Status status;
        uint64 deadline;
        bytes32 noidRecipient;
        address seller;
        uint96 deposit;
        bytes32 sellerNoid;
        uint64 reservedAtTip;
        uint64 reservedUntil;
        bytes32 claimTxid;
        uint64 claimHeight;
        uint64 claimedAt;
    }

    uint16 public constant MIN_DEPTH = 18; // Parano1d CONSENSUS_FINALITY_DEPTH
    uint64 public constant RESERVATION_WINDOW = 60 minutes;
    uint64 public constant CHALLENGE_WINDOW = 15 minutes;
    /// @notice Oldest store tip a reservation accepts, by Parano1d block time. While the store is
    ///         further behind, a payment made before the reservation would sit above the tip and
    ///         look new, and a seller could pay without being able to claim in time.
    uint64 public constant MAX_TIP_AGE = 10 minutes;
    uint256 public constant DEPOSIT_BPS = 200; // 2%
    uint256 public constant MIN_DEPOSIT = 1e6; // 1 USDC (6 decimals)

    IERC20Min public immutable usdc;
    IHeaderStore public immutable headerStore;
    IReceiptVerifier public immutable verifier;

    Order[] internal orders;
    /// @notice Logical transaction ids consumed by a live or settled claim.
    mapping(bytes32 => bool) public usedTxid;
    /// @notice The tx_root of the claimed block, fixed at claim time; settle and challenge compare
    ///         the canonical header at the claim height against it.
    mapping(uint256 => bytes32) public claimTxRoot;

    uint256 private locked = 1;

    event OrderCreated(
        uint256 indexed id,
        address indexed buyer,
        uint96 usdcAmount,
        uint64 noidAmount,
        bytes32 noidRecipient,
        uint64 deadline,
        uint16 minDepth
    );
    event Reserved(uint256 indexed id, address indexed seller, bytes32 sellerNoid, uint64 reservedUntil);
    event Claimed(uint256 indexed id, bytes32 txid, uint64 height);
    event Settled(uint256 indexed id, address indexed seller, uint96 paid);
    event Challenged(uint256 indexed id);
    event ReservationExpired(uint256 indexed id);
    event Refunded(uint256 indexed id);

    error BadParams();
    error BadStatus(Status status);
    error NotBuyer();
    error NotSeller();
    error TooEarly();
    error TooLate();
    error WrongSender();
    error StalePayment();
    error ReceiptAlreadyUsed();
    error NotDeepEnough();
    error Underpaid(uint256 paid, uint256 wanted);
    error StoreBehind(uint64 tipTimestamp);
    error StillCanonical();
    error NoLongerCanonical();
    error TransferFailed();
    error Reentrancy();

    modifier nonReentrant() {
        if (locked != 1) revert Reentrancy();
        locked = 2;
        _;
        locked = 1;
    }

    constructor(address usdc_, address headerStore_, address verifier_) {
        if (usdc_.code.length == 0 || headerStore_.code.length == 0 || verifier_.code.length == 0) revert BadParams();
        usdc = IERC20Min(usdc_);
        headerStore = IHeaderStore(headerStore_);
        verifier = IReceiptVerifier(verifier_);
    }

    // ------------------------------------------------------------------ views

    function orderCount() external view returns (uint256) {
        return orders.length;
    }

    function getOrder(uint256 id) external view returns (Order memory) {
        return orders[id];
    }

    /// @notice The seller deposit for an order of `usdcAmount`: 2%, at least 1 USDC.
    function depositFor(uint96 usdcAmount) public pure returns (uint96) {
        uint256 d = (uint256(usdcAmount) * DEPOSIT_BPS) / 10_000;
        return uint96(d < MIN_DEPOSIT ? MIN_DEPOSIT : d);
    }

    // ------------------------------------------------------------------ buyer

    /// @notice Locks `usdcAmount` USDC (approve first) for `noidAmount` uNOID paid to
    ///         `noidRecipient`, a fresh NOID address for this order.
    function createOrder(uint96 usdcAmount, uint64 noidAmount, bytes32 noidRecipient, uint64 deadline, uint16 minDepth)
        external
        nonReentrant
        returns (uint256 id)
    {
        if (usdcAmount == 0 || noidAmount == 0 || noidRecipient == bytes32(0)) revert BadParams();
        if (deadline <= block.timestamp || minDepth < MIN_DEPTH) revert BadParams();
        id = orders.length;
        Order storage o = orders.push();
        o.buyer = msg.sender;
        o.usdcAmount = usdcAmount;
        o.noidAmount = noidAmount;
        o.minDepth = minDepth;
        o.status = Status.Open;
        o.deadline = deadline;
        o.noidRecipient = noidRecipient;
        emit OrderCreated(id, msg.sender, usdcAmount, noidAmount, noidRecipient, deadline, minDepth);
        _pull(msg.sender, usdcAmount);
    }

    /// @notice Returns the USDC to the buyer after the deadline, only while the order is Open.
    function refund(uint256 id) external nonReentrant {
        Order storage o = _order(id);
        if (msg.sender != o.buyer) revert NotBuyer();
        if (o.status != Status.Open) revert BadStatus(o.status);
        if (block.timestamp <= o.deadline) revert TooEarly();
        o.status = Status.Refunded;
        emit Refunded(id);
        _push(o.buyer, o.usdcAmount);
    }

    // ------------------------------------------------------------------ seller

    /// @notice Reserves an Open order for the caller, who will pay from `sellerNoid`. Pulls the
    ///         deposit. Only payments in blocks above the current best tip count for this
    ///         reservation, and the tip must be recent (MAX_TIP_AGE).
    function reserve(uint256 id, bytes32 sellerNoid) external nonReentrant {
        Order storage o = _order(id);
        if (o.status != Status.Open) revert BadStatus(o.status);
        if (block.timestamp >= o.deadline) revert TooLate();
        if (sellerNoid == bytes32(0)) revert BadParams();
        (bytes32 tipId, uint64 tip) = headerStore.bestTip();
        uint64 tipTime = headerStore.getHeader(tipId).timestamp;
        if (uint256(tipTime) + MAX_TIP_AGE < block.timestamp) revert StoreBehind(tipTime);
        uint96 dep = depositFor(o.usdcAmount);
        uint64 until = uint64(block.timestamp) + RESERVATION_WINDOW;
        o.status = Status.Reserved;
        o.seller = msg.sender;
        o.deposit = dep;
        o.sellerNoid = sellerNoid;
        o.reservedAtTip = tip;
        o.reservedUntil = until;
        emit Reserved(id, msg.sender, sellerNoid, until);
        _pull(msg.sender, dep);
    }

    /// @notice The reserving seller claims with the raw receipt of their NOID payment. Allowed
    ///         while the order is still Reserved (after `reservedUntil` anyone may expire it first).
    function claim(uint256 id, bytes calldata receipt) external nonReentrant {
        Order storage o = _order(id);
        if (o.status != Status.Reserved) revert BadStatus(o.status);
        if (msg.sender != o.seller) revert NotSeller();

        IReceiptVerifier.VerifiedPayment memory p = verifier.verify(receipt);
        if (p.inputOwner != o.sellerNoid) revert WrongSender();
        if (p.height <= o.reservedAtTip) revert StalePayment();
        if (usedTxid[p.txid]) revert ReceiptAlreadyUsed();
        if (!headerStore.isFinal(p.height, o.minDepth)) revert NotDeepEnough();
        uint256 paid;
        for (uint256 i = 0; i < p.outputs.length; i++) {
            if (p.outputs[i].owner == o.noidRecipient) paid += p.outputs[i].amount;
        }
        if (paid < o.noidAmount) revert Underpaid(paid, o.noidAmount);

        usedTxid[p.txid] = true;
        claimTxRoot[id] = headerStore.getHeader(headerStore.canonicalAt(p.height)).txRoot;
        o.status = Status.Claimed;
        o.claimTxid = p.txid;
        o.claimHeight = p.height;
        o.claimedAt = uint64(block.timestamp);
        emit Claimed(id, p.txid, p.height);
    }

    // ------------------------------------------------------------------ anyone

    /// @notice Pays USDC plus the deposit to the seller once the challenge window has passed, the
    ///         claimed block is still canonical and still deep enough.
    function settle(uint256 id) external nonReentrant {
        Order storage o = _order(id);
        if (o.status != Status.Claimed) revert BadStatus(o.status);
        if (block.timestamp < uint256(o.claimedAt) + CHALLENGE_WINDOW) revert TooEarly();
        if (!_claimStillCanonical(id, o.claimHeight)) revert NoLongerCanonical();
        if (!headerStore.isFinal(o.claimHeight, o.minDepth)) revert NotDeepEnough();
        o.status = Status.Settled;
        uint96 paid = o.usdcAmount + o.deposit;
        emit Settled(id, o.seller, paid);
        _push(o.seller, paid);
    }

    /// @notice Reopens a Claimed order whose block is no longer on the best branch. The deposit
    ///         goes to the buyer and the payment's txid is released.
    function challenge(uint256 id) external nonReentrant {
        Order storage o = _order(id);
        if (o.status != Status.Claimed) revert BadStatus(o.status);
        if (_claimStillCanonical(id, o.claimHeight)) revert StillCanonical();
        usedTxid[o.claimTxid] = false;
        delete claimTxRoot[id];
        uint96 dep = _reopen(o);
        emit Challenged(id);
        _push(o.buyer, dep);
    }

    /// @notice Reopens a Reserved order whose reservation ran out without a claim. The deposit goes
    ///         to the buyer.
    function expireReservation(uint256 id) external nonReentrant {
        Order storage o = _order(id);
        if (o.status != Status.Reserved) revert BadStatus(o.status);
        if (block.timestamp <= o.reservedUntil) revert TooEarly();
        uint96 dep = _reopen(o);
        emit ReservationExpired(id);
        _push(o.buyer, dep);
    }

    // ------------------------------------------------------------------ internals

    function _order(uint256 id) internal view returns (Order storage) {
        if (id >= orders.length) revert BadStatus(Status.None);
        return orders[id];
    }

    function _claimStillCanonical(uint256 id, uint64 height) internal view returns (bool) {
        bytes32 bid = headerStore.canonicalAt(height);
        return bid != bytes32(0) && headerStore.getHeader(bid).txRoot == claimTxRoot[id];
    }

    /// Clears the reservation and claim and returns the deposit that was held.
    function _reopen(Order storage o) internal returns (uint96 dep) {
        dep = o.deposit;
        o.status = Status.Open;
        o.seller = address(0);
        o.deposit = 0;
        o.sellerNoid = bytes32(0);
        o.reservedAtTip = 0;
        o.reservedUntil = 0;
        o.claimTxid = bytes32(0);
        o.claimHeight = 0;
        o.claimedAt = 0;
    }

    /// Safe transferFrom into this contract: the call must succeed and return nothing or true.
    function _pull(address from, uint256 amount) internal {
        _call(abi.encodeCall(IERC20Min.transferFrom, (from, address(this), amount)));
    }

    function _push(address to, uint256 amount) internal {
        _call(abi.encodeCall(IERC20Min.transfer, (to, amount)));
    }

    function _call(bytes memory data) internal {
        (bool ok, bytes memory ret) = address(usdc).call(data);
        if (!ok || (ret.length != 0 && (ret.length < 32 || abi.decode(ret, (uint256)) != 1))) {
            revert TransferFailed();
        }
    }
}
