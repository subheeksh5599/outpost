// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReceiptVectors} from "./ReceiptVectors.sol";
import {HeaderStore} from "../src/HeaderStore.sol";
import {ReceiptVerifier} from "../src/ReceiptVerifier.sol";
import {IReceiptVerifier} from "../src/interfaces/IReceiptVerifier.sol";

/// No test doubles: the real HeaderStore is deployed from real mainnet headers
/// (test/vectors/headers.json), the real headers are submitted and fully validated (proof of work
/// included), and real receipts from those blocks are verified against it.
contract ReceiptVerifierRealHeadersTest is ReceiptVectors {
    string internal hj;
    uint256 internal nRun;
    HeaderStore internal store;
    ReceiptVerifier internal verifier;
    uint64 internal firstRun;
    uint64 internal lastRun;

    function setUp() public {
        _loadVectors();
        hj = vm.readFile("test/vectors/headers.json");
        nRun = vm.parseJsonUint(hj, ".n_run");
        bytes memory context;
        for (uint256 i = 0; i < 36; i++) {
            context = bytes.concat(context, vm.parseJsonBytes(hj, string.concat(".context[", vm.toString(i), "].raw")));
        }
        vm.warp(vm.parseJsonUint(hj, string.concat(".run[", vm.toString(nRun - 1), "].timestamp")) + 5);
        store = new HeaderStore(context);
        verifier = new ReceiptVerifier(store);
        firstRun = uint64(vm.parseJsonUint(hj, ".run[0].height"));
        lastRun = uint64(vm.parseJsonUint(hj, string.concat(".run[", vm.toString(nRun - 1), "].height")));
    }

    function _submitUpTo(uint64 height) internal {
        (, uint64 tip) = store.bestTip();
        for (uint256 i = 0; i < nRun && tip < height; i++) {
            uint64 h = uint64(vm.parseJsonUint(hj, string.concat(".run[", vm.toString(i), "].height")));
            if (h <= tip) continue;
            store.submitHeaders(vm.parseJsonBytes(hj, string.concat(".run[", vm.toString(i), "].raw")));
            tip = h;
        }
        (, tip) = store.bestTip();
        assertGe(tip, height, "store reached the receipt's block");
    }

    function test_realReceiptsVerifyAgainstRealHeaderStore() public {
        uint256 checked;
        uint64 maxH;
        for (uint256 i = 0; i < nPayments; i++) {
            uint64 h = _height(i);
            if (h >= firstRun && h <= lastRun && h > maxH) maxH = h;
        }
        require(maxH != 0, "no receipt inside the header run");
        _submitUpTo(maxH);
        for (uint256 i = 0; i < nPayments; i++) {
            uint64 h = _height(i);
            if (h < firstRun || h > maxH) continue;
            // The raw header's tx_root equals the root rebuilt from the block's transaction list.
            bytes32 id = store.canonicalAt(h);
            assertEq(store.getHeader(id).txRoot, vm.parseJsonBytes32(vec, _k(i, "rebuilt_tx_root")), "header tx_root");
            bytes memory r = _receipt(i);
            for (uint256 k = 0; k < _pages(i); k++) {
                verifier.cachePages(r, k, 1);
            }
            IReceiptVerifier.VerifiedPayment memory p = verifier.verify(r);
            assertEq(p.txid, vm.parseJsonBytes32(vec, _k(i, "txid")));
            assertEq(p.inputOwner, vm.parseJsonBytes32(vec, _k(i, "input_owner")));
            assertEq(p.height, h);
            emit log_named_bytes32("verified against real HeaderStore, txid", p.txid);
            checked++;
        }
        emit log_named_uint("receipts verified against the real header store", checked);
        assertGe(checked, 1);
    }
}
