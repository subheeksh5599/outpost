// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {TestDoubleHeaderStore} from "./doubles/TestDoubleHeaderStore.sol";

/// Loads test/vectors/receipts.json: real mainnet receipts and the values the reference Rust
/// crates decoded from them (tools/receipts).
abstract contract ReceiptVectors is Test {
    string internal vec;
    uint256 internal nPayments;
    uint256 internal nTyped;

    function _loadVectors() internal {
        vec = vm.readFile("test/vectors/receipts.json");
        while (vm.keyExistsJson(vec, string.concat(".payments[", vm.toString(nPayments), "]"))) nPayments++;
        while (vm.keyExistsJson(vec, string.concat(".typed[", vm.toString(nTyped), "]"))) nTyped++;
    }

    function _k(uint256 i, string memory field) internal pure returns (string memory) {
        return string.concat(".payments[", vm.toString(i), "].", field);
    }

    function _receipt(uint256 i) internal view returns (bytes memory) {
        return vm.parseJsonBytes(vec, _k(i, "receipt_hex"));
    }

    function _typedReceipt(uint256 i) internal view returns (bytes memory) {
        return vm.parseJsonBytes(vec, string.concat(".typed[", vm.toString(i), "].receipt_hex"));
    }

    function _height(uint256 i) internal view returns (uint64) {
        return uint64(vm.parseJsonUint(vec, _k(i, "height")));
    }

    function _pages(uint256 i) internal view returns (uint256) {
        return vm.parseJsonUint(vec, _k(i, "pages"));
    }

    function _nOutputs(uint256 i) internal view returns (uint256 n) {
        while (vm.keyExistsJson(vec, _k(i, string.concat("outputs[", vm.toString(n), "]")))) n++;
    }

    /// Loads the store with the real header fields of the block of payment `i`: its height, its
    /// timestamp as the explorer reports it for the block, and the tx_root rebuilt from the
    /// block's full transaction list (not copied from the receipt).
    function _loadHeader(TestDoubleHeaderStore s, uint256 i) internal returns (bytes32) {
        return s.put(
            _height(i),
            vm.parseJsonBytes32(vec, _k(i, "rebuilt_tx_root")),
            uint64(vm.parseJsonUint(vec, _k(i, "block_timestamp")))
        );
    }

    function _loadAllHeaders(TestDoubleHeaderStore s) internal {
        for (uint256 i = 0; i < nPayments; i++) {
            _loadHeader(s, i);
        }
    }

    // Little-endian helpers for tampering with receipt bytes.
    function _getLe(bytes memory b, uint256 at, uint256 n) internal pure returns (uint256 v) {
        for (uint256 i = 0; i < n; i++) {
            v |= uint256(uint8(b[at + i])) << (8 * i);
        }
    }

    function _setLe(bytes memory b, uint256 at, uint256 n, uint256 v) internal pure {
        for (uint256 i = 0; i < n; i++) {
            b[at + i] = bytes1(uint8(v >> (8 * i)));
        }
    }

    /// Absolute offset of the part after the PagedSpend (tx_index, tx_count, path, root, height).
    function _tail(bytes memory r) internal pure returns (uint256) {
        return 9 + _getLe(r, 1, 8);
    }
}
