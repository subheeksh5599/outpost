// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Checks a raw Parano1d ParanoidReceipt against the header store.
interface IReceiptVerifier {
    /// @param owner The 32-byte NOID address that received the output.
    /// @param amount The output amount in uNOID (1 NOID = 1,000,000 uNOID).
    struct Output {
        bytes32 owner;
        uint64 amount;
    }

    /// @param txid The logical transaction id (raw bytes, as the explorer prints it).
    /// @param height The block height the payment is in.
    /// @param timestamp The block timestamp (Unix seconds).
    /// @param inputOwner The single owner of every input of the payment (the sender).
    /// @param outputs Every live output, in page order.
    struct VerifiedPayment {
        bytes32 txid;
        uint64 height;
        uint64 timestamp;
        bytes32 inputOwner;
        Output[] outputs;
    }

    /// @notice Decodes `receipt`, re-derives every fact it relies on and checks it against the
    ///         canonical header at the claimed height. Reverts on any failed check.
    function verify(bytes calldata receipt) external view returns (VerifiedPayment memory);
}
