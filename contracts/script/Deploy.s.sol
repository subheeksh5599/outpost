// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {HeaderStore} from "../src/HeaderStore.sol";

/// Deploys HeaderStore from deployments/checkpoint.json (36 real mainnet headers ending at the
/// checkpoint, written by tools/relayer/checkpoint.ts), then ReceiptVerifier and OrderBook when
/// their build artifacts exist (OrderBook also needs USDC code at the address: a plain local anvil
/// has none, so it deploys HeaderStore and ReceiptVerifier only). Writes deployments/base-sepolia.json on chain 84532 (or the file
/// named by DEPLOY_OUT), only when broadcasting.
///
///   forge script script/Deploy.s.sol --rpc-url $BASE_SEPOLIA_RPC --private-key $KEY --broadcast
contract Deploy is Script {
    address internal constant USDC_BASE_SEPOLIA = 0x036CbD53842c5426634e7929541eC2318f3dCF7e;

    function run() external {
        string memory cp = vm.readFile("deployments/checkpoint.json");
        bytes memory context = vm.parseJsonBytes(cp, ".context");
        uint256 cpHeight = vm.parseJsonUint(cp, ".height");
        bytes32 cpId = vm.parseJsonBytes32(cp, ".id");
        address usdc = vm.envOr("USDC", USDC_BASE_SEPOLIA);

        vm.startBroadcast();
        HeaderStore store = new HeaderStore(context);
        address verifier;
        address book;
        if (vm.exists("out/ReceiptVerifier.sol/ReceiptVerifier.json")) {
            verifier = vm.deployCode("ReceiptVerifier.sol:ReceiptVerifier", abi.encode(address(store)));
            if (vm.exists("out/OrderBook.sol/OrderBook.json") && usdc.code.length > 0) {
                book = vm.deployCode("OrderBook.sol:OrderBook", abi.encode(usdc, address(store), verifier));
            }
        }
        vm.stopBroadcast();

        require(store.checkpointId() == cpId, "checkpoint id differs from the file");
        require(store.checkpointHeight() == cpHeight, "checkpoint height differs");
        console.log("HeaderStore", address(store));
        console.log("ReceiptVerifier", verifier);
        console.log("OrderBook", book);
        console.log("checkpoint height", cpHeight);

        if (!vm.isContext(VmSafe.ForgeContext.ScriptBroadcast)) return;
        string memory o = "deployment";
        vm.serializeUint(o, "chainId", block.chainid);
        vm.serializeAddress(o, "headerStore", address(store));
        vm.serializeAddress(o, "receiptVerifier", verifier);
        vm.serializeAddress(o, "orderBook", book);
        vm.serializeAddress(o, "usdc", usdc);
        vm.serializeUint(o, "checkpointHeight", cpHeight);
        vm.serializeBytes32(o, "checkpointId", cpId);
        string memory json = vm.serializeUint(o, "deployBlock", block.number);
        string memory def = block.chainid == 84532
            ? "deployments/base-sepolia.json"
            : string.concat("deployments/local-", vm.toString(block.chainid), ".json");
        vm.writeJson(json, vm.envOr("DEPLOY_OUT", def));
    }
}
