// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title The part of the header store that the receipt verifier and the order book read.
/// @notice Byte fields (`parent`, `txRoot`, block ids) are the raw 32 bytes exactly as they appear
///         in Parano1d's 212-byte header and in a ParanoidReceipt, with no reordering.
interface IHeaderStore {
    struct StoredHeader {
        bytes32 parent;
        uint64 height;
        uint64 timestamp;
        bytes32 txRoot;
        uint256 target;
        uint32 logSlots;
        uint64 activeSlotCount;
        uint256 cumulativeWork;
    }

    function bestTip() external view returns (bytes32 id, uint64 height);

    /// @return id The header id at `height` on the best branch, or zero if unknown.
    function canonicalAt(uint64 height) external view returns (bytes32 id);

    function getHeader(bytes32 id) external view returns (StoredHeader memory);

    /// @return True when a canonical header exists at `height` and the tip is at least `height + depth`.
    function isFinal(uint64 height, uint64 depth) external view returns (bool);
}
