// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IHeaderStore} from "../../src/interfaces/IHeaderStore.sol";

/// @notice TEST DOUBLE, never deployed. Stands in for HeaderStore inside unit tests only. It is
///         loaded by each test with the real header fields (height, timestamp, tx_root) of the
///         Parano1d mainnet blocks the real receipts come from, and lets a test simulate a reorg
///         by replacing or removing the canonical header at a height.
contract TestDoubleHeaderStore is IHeaderStore {
    mapping(uint64 => bytes32) internal canon;
    mapping(bytes32 => StoredHeader) internal headers;
    uint64 public tipHeight;

    function put(uint64 height, bytes32 txRoot, uint64 timestamp) public returns (bytes32 id) {
        id = keccak256(abi.encode(height, txRoot, timestamp));
        StoredHeader storage h = headers[id];
        h.height = height;
        h.timestamp = timestamp;
        h.txRoot = txRoot;
        canon[height] = id;
        if (height > tipHeight) tipHeight = height;
    }

    function drop(uint64 height) external {
        delete canon[height];
    }

    function setTip(uint64 height) external {
        tipHeight = height;
    }

    function bestTip() external view returns (bytes32 id, uint64 height) {
        return (canon[tipHeight], tipHeight);
    }

    function canonicalAt(uint64 height) external view returns (bytes32) {
        return canon[height];
    }

    function getHeader(bytes32 id) external view returns (StoredHeader memory) {
        return headers[id];
    }

    function isFinal(uint64 height, uint64 depth) external view returns (bool) {
        return canon[height] != bytes32(0) && tipHeight >= height + depth;
    }
}
