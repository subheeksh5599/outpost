import { parseAbi } from "viem";

/**
 * Contract interfaces, written from the binding interface in the build spec.
 * Cross-checked against the forge build output (contracts/out) and INTERFACE_CHANGES.md.
 * Enums travel as uint8 on the wire: Status { None, Open, Reserved, Claimed, Settled, Refunded }.
 */

export const orderBookAbi = parseAbi([
  "struct Order { address buyer; uint96 usdcAmount; uint64 noidAmount; uint16 minDepth; uint8 status; uint64 deadline; bytes32 noidRecipient; address seller; uint96 deposit; bytes32 sellerNoid; uint64 reservedAtTip; uint64 reservedUntil; bytes32 claimTxid; uint64 claimHeight; uint64 claimedAt; }",
  "function createOrder(uint96 usdcAmount, uint64 noidAmount, bytes32 noidRecipient, uint64 deadline, uint16 minDepth) returns (uint256 id)",
  "function reserve(uint256 id, bytes32 sellerNoid)",
  "function claim(uint256 id, bytes receipt)",
  "function settle(uint256 id)",
  "function challenge(uint256 id)",
  "function expireReservation(uint256 id)",
  "function refund(uint256 id)",
  "function orderCount() view returns (uint256)",
  "function getOrder(uint256 id) view returns (Order)",
  "event OrderCreated(uint256 indexed id, address indexed buyer, uint96 usdcAmount, uint64 noidAmount, bytes32 noidRecipient, uint64 deadline, uint16 minDepth)",
  "event Reserved(uint256 indexed id, address indexed seller, bytes32 sellerNoid, uint64 reservedUntil)",
  "event Claimed(uint256 indexed id, bytes32 txid, uint64 height)",
  "event Settled(uint256 indexed id, address indexed seller, uint96 paid)",
  "event Challenged(uint256 indexed id)",
  "event ReservationExpired(uint256 indexed id)",
  "event Refunded(uint256 indexed id)",
  "function claimTxRoot(uint256 id) view returns (bytes32)",
  "function usedTxid(bytes32 txid) view returns (bool)",
  "function depositFor(uint96 usdcAmount) pure returns (uint96)",
  "error BadParams()",
  "error BadStatus(uint8 status)",
  "error NotBuyer()",
  "error NotSeller()",
  "error TooEarly()",
  "error TooLate()",
  "error WrongSender()",
  "error StalePayment()",
  "error ReceiptAlreadyUsed()",
  "error NotDeepEnough()",
  "error Underpaid(uint256 paid, uint256 needed)",
  "error StoreBehind(uint64 tipTimestamp)",
  "error StillCanonical()",
  "error NoLongerCanonical()",
  "error TransferFailed()",
  "error Reentrancy()",
]);

export const headerStoreAbi = parseAbi([
  "struct StoredHeader { bytes32 parent; uint64 height; uint64 timestamp; bytes32 txRoot; uint256 target; uint32 logSlots; uint64 activeSlotCount; uint256 cumulativeWork; }",
  "function submitHeaders(bytes rawHeaders)",
  "function bestTip() view returns (bytes32 id, uint64 height)",
  "function canonicalAt(uint64 height) view returns (bytes32 id)",
  "function getHeader(bytes32 id) view returns (StoredHeader)",
  "function isFinal(uint64 height, uint64 depth) view returns (bool)",
  "event HeaderStored(bytes32 indexed id, bytes32 indexed parent, uint64 height)",
  "event NewBestTip(bytes32 indexed id, uint64 height)",
  "function checkpointHeight() view returns (uint64)",
  "error BadContext()",
  "error BadDifficultyTarget(uint256 got, uint256 want)",
  "error BadHeight()",
  "error BadLength()",
  "error BadLogSlotsExpansion(uint32 got, uint32 want)",
  "error BadPow()",
  "error BadTimestamp()",
  "error BelowCheckpoint()",
  "error MissingAncestor()",
  "error UnknownParent(bytes32 parent)",
]);

export const receiptVerifierAbi = parseAbi([
  "struct Output { bytes32 owner; uint64 amount; }",
  "struct VerifiedPayment { bytes32 txid; uint64 height; uint64 timestamp; bytes32 inputOwner; Output[] outputs; }",
  "function verify(bytes receipt) view returns (VerifiedPayment)",
  "function cachePages(bytes receipt, uint256 first, uint256 count) returns (bytes32[])",
  "function pageHashOf(bytes32 pageKey) view returns (bytes32)",
  "event PageHashCached(bytes32 indexed pageKey, bytes32 pageHash)",
  "error BadMarker()",
  "error Truncated()",
  "error TrailingBytes()",
  "error TypedReceipt()",
  "error BadPagedSpend()",
  "error AuthorizationNotEmpty()",
  "error BadPage(uint256 page)",
  "error UnsupportedPage(uint256 page)",
  "error BadBalance()",
  "error SummaryMismatch()",
  "error BadTxPosition()",
  "error MerkleRootMismatch()",
  "error UnknownHeight(uint64 height)",
  "error HeaderMismatch()",
]);

export const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)",
  "error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)",
]);

/** Every ABI the revert decoder should know about. */
export const allErrorsAbi = [...orderBookAbi, ...headerStoreAbi, ...receiptVerifierAbi, ...erc20Abi];

export const STATUS = ["None", "Open", "Reserved", "Claimed", "Settled", "Refunded"] as const;
export type StatusName = (typeof STATUS)[number];
