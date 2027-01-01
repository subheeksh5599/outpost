// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Poseidon2b} from "../src/Poseidon2b.sol";

/// Checks the Solidity Poseidon2b against vectors emitted by Parano1d's own Rust crates
/// (tools/vectors). A single wrong bit in any constant fails here.
contract Poseidon2bTest is Test {
    string internal vectors;

    function setUp() public {
        vectors = vm.readFile("test/vectors/poseidon2b.json");
    }

    function _u(string memory key) internal view returns (uint256) {
        return vm.parseJsonUint(vectors, key);
    }

    function test_basisChangeRoundTrips() public view {
        for (uint256 i = 0; i < 128; i++) {
            uint256 col = vm.parseJsonUint(vectors, string.concat(".tower_to_flat[", vm.toString(i), "]"));
            assertEq(Poseidon2b.toFlat(uint256(1) << i), col, "tower_to_flat column");
            assertEq(Poseidon2b.toTower(col), uint256(1) << i, "flat_to_tower inverts it");
        }
    }

    function test_permutationMatchesRust() public view {
        uint256 n = 8;
        for (uint256 k = 0; k < n; k++) {
            string memory base = string.concat(".permutation[", vm.toString(k), "]");
            uint256[4] memory st;
            uint256[4] memory want;
            for (uint256 i = 0; i < 4; i++) {
                st[i] = _u(string.concat(base, ".in[", vm.toString(i), "]"));
                want[i] = _u(string.concat(base, ".out[", vm.toString(i), "]"));
            }
            uint256[4] memory got = Poseidon2b.permute(st);
            for (uint256 i = 0; i < 4; i++) {
                assertEq(got[i], want[i], string.concat("permutation vector ", vm.toString(k)));
            }
        }
    }

    function test_compressMatchesRust() public view {
        uint256 n = 6;
        for (uint256 k = 0; k < n; k++) {
            string memory base = string.concat(".compress[", vm.toString(k), "]");
            bytes32 a = vm.parseJsonBytes32(vectors, string.concat(base, ".a"));
            bytes32 b = vm.parseJsonBytes32(vectors, string.concat(base, ".b"));
            bytes32 want = vm.parseJsonBytes32(vectors, string.concat(base, ".out"));
            assertEq(Poseidon2b.compress(a, b), want, string.concat("compress vector ", vm.toString(k)));
        }
    }

    function test_spongeNoPadMatchesRust() public view {
        for (uint256 k = 0; k < 2; k++) {
            string memory base = string.concat(".sponge_no_pad[", vm.toString(k), "]");
            string memory tag = vm.parseJsonString(vectors, string.concat(base, ".tag"));
            uint256[] memory fields = vm.parseJsonUintArray(vectors, string.concat(base, ".fields"));
            bytes32 want = vm.parseJsonBytes32(vectors, string.concat(base, ".out"));
            assertEq(fields.length, 16);
            assertEq(Poseidon2b.spongeNoPad(bytes8(bytes(tag)), fields), want, string.concat("sponge ", tag));
        }
    }

    function test_gas_compress() public {
        uint256 g = gasleft();
        bytes32 d = Poseidon2b.compress(bytes32(uint256(1)), bytes32(uint256(2)));
        emit log_named_uint("gas per compress", g - gasleft());
        assertTrue(d != 0);
    }

    function test_gas_permuteFlat() public {
        uint256 g = gasleft();
        (uint256 a, uint256 b,,) = Poseidon2b.permuteFlat(1, 2, 3, 4);
        uint256 used = g - gasleft();
        emit log_named_uint("gas per permutation (flat)", used);
        // Regression guard: measured at about 373k with constantOptimizer = false (foundry.toml).
        assertLt(used, 450_000, "permutation gas");
        assertTrue(a != 0 || b != 0);
    }

    function test_gas_basisChange() public {
        uint256 x = 0x0123456789abcdef0123456789abcdef;
        uint256 g = gasleft();
        uint256 y = Poseidon2b.toFlat(x);
        uint256 used = g - gasleft();
        emit log_named_uint("gas per tower_to_flat", used);
        assertEq(Poseidon2b.toTower(y), x);
    }

    function testFuzz_mulFlatCommutesAndDistributes(uint128 a, uint128 b, uint128 c) public pure {
        assertEq(Poseidon2b.mulFlat(a, b), Poseidon2b.mulFlat(b, a));
        assertEq(Poseidon2b.mulFlat(a, uint256(b) ^ c), Poseidon2b.mulFlat(a, b) ^ Poseidon2b.mulFlat(a, c));
    }
}
