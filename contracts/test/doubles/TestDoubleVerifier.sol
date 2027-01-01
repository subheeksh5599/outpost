// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IReceiptVerifier} from "../../src/interfaces/IReceiptVerifier.sol";

/// @notice TEST DOUBLE, never deployed. Returns a payment the test registered for a given receipt
///         byte string and reverts for any other bytes. It lets the order-book state machine be
///         tested quickly and exhaustively; OrderBookRealReceipt.t.sol runs the same flow with the
///         real ReceiptVerifier and real mainnet receipts.
contract TestDoubleVerifier is IReceiptVerifier {
    mapping(bytes32 => bool) internal known;
    mapping(bytes32 => bytes32) internal txid;
    mapping(bytes32 => uint64) internal height;
    mapping(bytes32 => uint64) internal timestamp;
    mapping(bytes32 => bytes32) internal inputOwner;
    mapping(bytes32 => Output[]) internal outputs;

    error UnknownReceipt();

    function set(bytes calldata receipt, VerifiedPayment calldata p) external {
        bytes32 k = keccak256(receipt);
        known[k] = true;
        txid[k] = p.txid;
        height[k] = p.height;
        timestamp[k] = p.timestamp;
        inputOwner[k] = p.inputOwner;
        delete outputs[k];
        for (uint256 i = 0; i < p.outputs.length; i++) {
            outputs[k].push(p.outputs[i]);
        }
    }

    function verify(bytes calldata receipt) external view returns (VerifiedPayment memory p) {
        bytes32 k = keccak256(receipt);
        if (!known[k]) revert UnknownReceipt();
        p.txid = txid[k];
        p.height = height[k];
        p.timestamp = timestamp[k];
        p.inputOwner = inputOwner[k];
        p.outputs = outputs[k];
    }
}
