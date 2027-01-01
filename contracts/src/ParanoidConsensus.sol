// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Parano1d header consensus arithmetic, ported from noid_chain (commit 6a483f5).
/// @notice Every function here mirrors one Rust function and is checked against vectors that the
///         Rust code itself emitted (tools/vectors/src/bin/headers.rs, test/vectors/headers.json).
///         Targets and work are plain 256-bit numbers: the value of the 32 header bytes read
///         little-endian, as Rust's le256_lt compares them.
library ParanoidConsensus {
    // params.rs
    uint64 internal constant BLOCK_TIME = 20;
    uint64 internal constant V2_BLOCK_TIME = 30;
    uint64 internal constant V1_1_ACTIVATION_HEIGHT = 95_125;
    uint64 internal constant V2_ACTIVATION_HEIGHT = 210_537;
    uint64 internal constant EPOCH_LENGTH = 6;
    uint64 internal constant HALFLIFE = EPOCH_LENGTH * BLOCK_TIME;
    uint64 internal constant MAX_FUTURE_DRIFT = 120;
    uint256 internal constant MEDIAN_TIME_BLOCKS = 11;
    uint64 internal constant CONSENSUS_FINALITY_DEPTH = 18;
    uint64 internal constant EXPANSION_WINDOW = CONSENSUS_FINALITY_DEPTH;
    uint64 internal constant EXPANSION_HEADER_LOOKBACK = CONSENSUS_FINALITY_DEPTH + EXPANSION_WINDOW - 1;
    uint64 internal constant EXPAND_NUM = 3;
    uint64 internal constant EXPAND_DENOM = 4;
    uint32 internal constant LOG_SLOTS_MAX = 32;
    uint256 internal constant GENESIS_TARGET = 1 << 238;
    uint256 internal constant MIN_TARGET = 1;
    uint256 internal constant MAX_TARGET = type(uint256).max;
    // MAINNET_PROOF_HASH_ACTIVATION_HEIGHT is None at this commit, so the parent-of-anchor clock
    // reference and the keep-incumbent tie rule are never active; the ports below take that branch.

    /// @notice header.rs asert_anchor_height: the target anchor for the child of `currentHeight`.
    function asertAnchorHeight(uint64 currentHeight) internal pure returns (uint64) {
        uint64 regular = (currentHeight / EPOCH_LENGTH) * EPOCH_LENGTH;
        if (currentHeight < V2_ACTIVATION_HEIGHT - 1) return regular;
        uint64 v2Anchor = V2_ACTIVATION_HEIGHT - 1;
        return regular > v2Anchor ? regular : v2Anchor;
    }

    /// @notice forks.rs ForkSchedule::ideal_elapsed for the active mainnet schedule.
    function idealElapsed(uint64 anchor, uint64 child) internal pure returns (uint256) {
        uint256 count = child > anchor ? child - anchor : 0;
        if (child < V2_ACTIVATION_HEIGHT) return count * BLOCK_TIME;
        uint64 lastOld = V2_ACTIVATION_HEIGHT - 1;
        uint64 start = anchor > lastOld ? anchor : lastOld;
        uint256 newCount = child > start ? child - start : 0;
        return (count - newCount) * BLOCK_TIME + newCount * V2_BLOCK_TIME;
    }

    /// @notice difficulty.rs next_target with the active schedule.
    function nextTarget(
        uint64 referenceHeight,
        uint64 referenceTimestamp,
        uint256 anchorTarget,
        uint64 height,
        uint64 parentTimestamp,
        uint64 timestamp
    ) internal pure returns (uint256) {
        int256 exponent;
        if (height < V2_ACTIVATION_HEIGHT) {
            // next_target_with_activation: the candidate's own timestamp, 20 s blocks.
            int256 ideal = int256(uint256(height > referenceHeight ? height - referenceHeight : 0) * BLOCK_TIME);
            int256 actual = int256(uint256(_satSubCapped(timestamp, referenceTimestamp)));
            exponent = ((actual - ideal) * 65536) / int256(uint256(HALFLIFE));
        } else {
            // v2: the parent's timestamp selects the child's target; halflife = 6 * 30 s.
            int256 actual = int256(uint256(_satSubCapped(parentTimestamp, referenceTimestamp)));
            int256 ideal = int256(idealElapsed(referenceHeight, height - 1));
            exponent = ((actual - ideal) * 65536) / int256(uint256(EPOCH_LENGTH * V2_BLOCK_TIME));
        }
        if (exponent > type(int64).max) exponent = type(int64).max;
        if (exponent < type(int64).min) exponent = type(int64).min;
        return targetFromExponent(anchorTarget, height, exponent);
    }

    /// @dev a.saturating_sub(b).min(i64::MAX as u64)
    function _satSubCapped(uint64 a, uint64 b) private pure returns (uint64) {
        uint64 d = a > b ? a - b : 0;
        return d > uint64(type(int64).max) ? uint64(type(int64).max) : d;
    }

    /// @notice difficulty.rs target_from_exponent (floor always active, as in non-test builds).
    function targetFromExponent(uint256 anchorTarget, uint64 height, int256 exponent)
        internal
        pure
        returns (uint256)
    {
        int256 shifts = exponent >> 16; // arithmetic, rounds toward minus infinity
        uint256 frac = uint256(exponent - shifts * 65536);
        uint256 factor = height >= V1_1_ACTIVATION_HEIGHT ? _bchFactor(frac) : _legacyFactor(frac);

        // 320-bit product anchorTarget * factor as (hi: bits 256..319, lo: bits 0..255).
        uint256 lo;
        uint256 hi;
        unchecked {
            uint256 a = (anchorTarget & type(uint128).max) * factor;
            uint256 b = (anchorTarget >> 128) * factor;
            lo = a + (b << 128);
            hi = (b >> 128) + (lo < a ? 1 : 0);
        }
        int256 net = shifts - 16;
        if (net >= 46) return GENESIS_TARGET;
        if (net <= -320) return MIN_TARGET;
        if (net >= 0) {
            uint256 n = uint256(net);
            hi = ((hi << n) | (n == 0 ? 0 : lo >> (256 - n))) & type(uint64).max;
            lo = lo << n;
        } else {
            uint256 n = uint256(-net);
            if (n >= 256) {
                lo = hi >> (n - 256);
                hi = 0;
            } else {
                lo = (lo >> n) | (hi << (256 - n));
                hi = hi >> n;
            }
        }
        if (net > 0 && lo == 0 && hi == 0) return GENESIS_TARGET;
        uint256 clamped;
        if (hi != 0) clamped = MAX_TARGET;
        else if (lo == 0) clamped = MIN_TARGET;
        else clamped = lo;
        return clamped > GENESIS_TARGET ? GENESIS_TARGET : clamped;
    }

    function _legacyFactor(uint256 f) private pure returns (uint256) {
        // C * (f / 65536)^2 * f is zero for f < 65536, exactly as the committed v1 rule computes it.
        return 65536 + ((195_766_423_245_049 * f + (971_821_376 * f * f) / 65536 + (uint256(1) << 47)) >> 48);
    }

    function _bchFactor(uint256 f) private pure returns (uint256) {
        return 65536 + ((195_766_423_245_049 * f + 971_821_376 * f * f + 5_127 * f * f * f + (uint256(1) << 47)) >> 48);
    }

    /// @notice difficulty.rs block_work: floor((2^256 - 1) / target) + 1, saturating; 0 for target 0.
    function blockWork(uint256 target) internal pure returns (uint256) {
        if (target == 0) return 0;
        uint256 q = type(uint256).max / target;
        return q == type(uint256).max ? q : q + 1;
    }

    /// @notice difficulty.rs add_work (saturating).
    function addWork(uint256 a, uint256 b) internal pure returns (uint256) {
        unchecked {
            uint256 c = a + b;
            return c < a ? type(uint256).max : c;
        }
    }

    /// @notice slot_expansion.rs expected_child_log_slots. `counts` must be the complete
    ///         oldest-first hard-finalized window [parent - 35, parent - 18], or empty.
    function expectedChildLogSlots(uint64 parentHeight, uint32 parentLogSlots, uint64[] memory counts)
        internal
        pure
        returns (uint32)
    {
        if (parentHeight < CONSENSUS_FINALITY_DEPTH + EXPANSION_WINDOW - 1) return parentLogSlots;
        if (counts.length != EXPANSION_WINDOW) return parentLogSlots;
        uint256 prevCapacity = parentLogSlots >= 64 ? type(uint64).max : uint256(1) << parentLogSlots;
        uint256 thresholdScaled = _satMul64(prevCapacity, EXPAND_NUM);
        uint256 atOrAbove;
        for (uint256 i = 0; i < counts.length; i++) {
            if (_satMul64(counts[i], EXPAND_DENOM) >= thresholdScaled) atOrAbove++;
        }
        if (atOrAbove > EXPANSION_WINDOW / 2) {
            uint32 next = parentLogSlots == type(uint32).max ? parentLogSlots : parentLogSlots + 1;
            return next < LOG_SLOTS_MAX ? next : LOG_SLOTS_MAX;
        }
        return parentLogSlots;
    }

    function _satMul64(uint256 a, uint256 b) private pure returns (uint256) {
        uint256 c = a * b;
        return c > type(uint64).max ? type(uint64).max : c;
    }

    /// @notice timestamps.rs median_time_past over up to 11 timestamps (any order).
    function medianTimePast(uint64[] memory ts) internal pure returns (uint64) {
        uint256 n = ts.length;
        if (n == 0) return 0;
        // insertion sort, n <= 11
        for (uint256 i = 1; i < n; i++) {
            uint64 v = ts[i];
            uint256 j = i;
            while (j > 0 && ts[j - 1] > v) {
                ts[j] = ts[j - 1];
                j--;
            }
            ts[j] = v;
        }
        return ts[n / 2];
    }
}
