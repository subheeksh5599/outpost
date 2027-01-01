"""Generate contracts/src/Poseidon2b.sol from the verified Python model.

Every constant in the output is computed here from Parano1d's own tables
(read out of the Rust source) and the basis-change matrices emitted by the
Rust crates, after `p2b_model.check()` has confirmed the model against the
Rust vectors. Run: python3 tools/gen/gen_poseidon2b.py
"""
import pathlib

import p2b_model as m

OUT = m.ROOT / "contracts" / "src" / "Poseidon2b.sol"


def h(v, width=32):
    return "0x" + format(v, "0{}x".format(width))


def masks():
    out = []
    for k in range(5):
        v = 0
        for pos in range(k, 256, 5):
            v |= 1 << pos
        out.append(v)
    return out


def spread_masks():
    # Bit-interleave masks for squaring: 128 bits -> even positions of 256.
    res = []
    for shift in (64, 32, 16, 8, 4, 2, 1):
        block = shift
        v = 0
        for start in range(0, 256, 2 * block):
            v |= ((1 << block) - 1) << start
        res.append((shift, v))
    return res


def basis_fn(name, cols):
    lines = [f"            function {name}(zv) -> zr {{"]
    for i, c in enumerate(cols):
        if c == 0:
            continue
        lines.append(f"                if and(zv, {h(1 << i)}) {{ zr := xor(zr, {h(c)}) }}")
    lines.append("            }")
    return "\n".join(lines)


def main():
    n = m.check()
    v = m.load_vectors()
    p = m.Poseidon2b(v)
    f = p.f
    M = masks()
    C2, C4 = f.to_flat(2), f.to_flat(4)
    # partial MDS: out_i = S ^ (d_i + 1) * x_i, with d_i the diagonal entry
    for i in range(4):
        for j in range(4):
            if i != j:
                assert p.partial_tower[i][j] == 1
    PD = [f.to_flat(p.partial_tower[i][i] ^ 1) for i in range(4)]
    # full MDS entries are tower elements below 8: b0 + b1*2 + b2*4
    for row in p.full_tower:
        for e in row:
            assert 0 < e < 8

    # Full MDS, tower entries [[5,7,1,3],[4,6,1,1],[1,3,5,7],[1,1,4,6]]: with 5 = 1+4, 7 = 1+2+4,
    # 3 = 1+2, 6 = 2+4 each row is a sum of lanes, C4*(a+b), C4*(c+d), C2*b and C2*d, so the layer
    # costs four constant multiplications instead of sixteen.
    assert p.full_tower == [[5, 7, 1, 3], [4, 6, 1, 1], [1, 3, 5, 7], [1, 1, 4, 6]]

    def full_mds_model(st):
        a, b, c, d = st
        mul = f.mul
        u, w = mul(a ^ b, C4), mul(c ^ d, C4)
        pp, q = mul(b, C2), mul(d, C2)
        s_ = a ^ b ^ c ^ d
        return [s_ ^ u ^ pp ^ q, u ^ pp ^ c ^ d, s_ ^ pp ^ q ^ w, a ^ b ^ w ^ q]

    import random
    rnd = random.Random(7)
    for _ in range(64):
        st = [rnd.getrandbits(128) for _ in range(4)]
        assert full_mds_model(st) == p._mds(st, p.full)
        pst = list(st)
        t = pst[0] ^ pst[1] ^ pst[2] ^ pst[3]
        assert [t ^ f.mul(pst[i], PD[i]) for i in range(4)] == p._mds(st, p.partial)

    def full_mds_lines(ind):
        sp = " " * ind
        return [
            f"{sp}{{",
            f"{sp}    let ab := xor(s0, s1)",
            f"{sp}    let cd := xor(s2, s3)",
            f"{sp}    let u := gmul(ab, {h(C4)})",
            f"{sp}    let w := gmul(cd, {h(C4)})",
            f"{sp}    let q := gmul(s3, {h(C2)})",
            f"{sp}    let pq := xor(gmul(s1, {h(C2)}), q)",
            f"{sp}    let up := xor(u, xor(pq, q))",
            f"{sp}    s1 := xor(up, cd)",
            f"{sp}    s0 := xor(xor(ab, cd), xor(u, pq))",
            f"{sp}    s2 := xor(xor(ab, cd), xor(pq, w))",
            f"{sp}    s3 := xor(ab, xor(w, q))",
            f"{sp}}}",
        ]

    body = []
    ind = 12
    sp = " " * ind
    body.append(f"{sp}// initial full MDS")
    body += full_mds_lines(ind)
    # Partial-round constants are tower elements 0..7, so the flat constant is
    # bit0 * flat(1) + bit1 * flat(2) + bit2 * flat(4); they are packed 3 bits per round.
    P_START = m.F_ROUNDS // 2
    assert f.to_flat(1) == 1
    codes = 0
    for k in range(m.P_ROUNDS):
        rt = p.rc_tower[0][P_START + k]
        assert 0 <= rt < 8
        assert p.rc[0][P_START + k] == (rt & 1) ^ (C2 if rt & 2 else 0) ^ (C4 if rt & 4 else 0)
        codes |= rt << (3 * k)
    for r in range(m.N_ROUNDS):
        full = r < m.F_ROUNDS // 2 or r >= m.F_ROUNDS // 2 + m.P_ROUNDS
        if r == P_START:
            body.append(f"{sp}// rounds {P_START}..{P_START + m.P_ROUNDS - 1} (partial)")
            body.append(f"{sp}for {{ let zk := 0 }} lt(zk, {m.P_ROUNDS}) {{ zk := add(zk, 1) }} {{")
            body.append(f"{sp}    let zc := and(shr(mul(3, zk), {h(codes, 64)}), 7)")
            body.append(
                f"{sp}    let zrc := xor(and(zc, 1), xor(mul(and(shr(1, zc), 1), {h(C2)}), mul(shr(2, zc), {h(C4)})))"
            )
            body.append(f"{sp}    s0 := sbox(xor(s0, zrc))")
            body.append(f"{sp}    let t := xor(xor(s0, s1), xor(s2, s3))")
            body.append(
                f"{sp}    s0 := xor(t, gmul(s0, {h(PD[0])})) s1 := xor(t, gmul(s1, {h(PD[1])})) "
                f"s2 := xor(t, gmul(s2, {h(PD[2])})) s3 := xor(t, gmul(s3, {h(PD[3])}))"
            )
            body.append(f"{sp}}}")
        if not full:
            continue
        body.append(f"{sp}// round {r} (full)")
        for i in range(4):
            rc = p.rc[i][r]
            arg = f"xor(s{i}, {h(rc)})" if rc else f"s{i}"
            body.append(f"{sp}s{i} := sbox({arg})")
        body += full_mds_lines(ind)

    MASK = h((1 << 128) - 1)
    RED = [
        "                let zh := shr(128, zr)",
        f"                zr := xor(and(zr, {MASK}), xor(xor(zh, shl(1, zh)), xor(shl(2, zh), shl(7, zh))))",
        "                zh := shr(128, zr)",
        f"                zr := xor(and(zr, {MASK}), xor(xor(zh, shl(1, zh)), xor(shl(2, zh), shl(7, zh))))",
    ]

    def product_lines(bparts):
        # bparts[j]: Yul expression for b restricted to bit positions = j (mod 5).
        out = [f"                let za{i} := and(zx, {h(M[i], 64)})" for i in range(5)]
        for k in range(5):
            terms = [f"mul(za{i}, {bparts[(k - i) % 5]})" for i in range(5)]
            expr = f"xor(xor({terms[0]}, {terms[1]}), xor(xor({terms[2]}, {terms[3]}), {terms[4]}))"
            lhs = f"and({expr}, {h(M[k], 64)})"
            out.append(f"                zr := {lhs}" if k == 0 else f"                zr := or(zr, {lhs})")
        return out

    # Carry-less product by the masked-MUL method: the operands are split by bit position mod 5;
    # an integer product of two parts carries column sums of at most 26 terms, which fit in the
    # 4 free bits between two positions of one residue class, so masking recovers the GF(2) bits.
    gm = ["            function gmul(zx, zy) -> zr {"]
    gm += [f"                let zb{j} := and(zy, {h(M[j], 64)})" for j in range(5)]
    gm += product_lines([f"zb{j}" for j in range(5)])
    gm += RED
    gm.append("            }")

    def const_fn(name, c):
        lines = [f"            function {name}(zx) -> zr {{"]
        lines += product_lines([h(c & M[j], 64) if c & M[j] else "0" for j in range(5)])
        lines += RED
        lines.append("            }")
        return "\n".join(lines)

    sq = ["            function gsq(zx) -> zr {", "                zr := zx"]
    for shift, mask in spread_masks():
        sq.append(f"                zr := and(or(zr, shl({shift}, zr)), {h(mask, 64)})")
    sq += RED
    sq.append("            }")

    consts_fns = ""
    helpers = "\n".join(
        [
            "\n".join(gm),
            "\n".join(sq),
            "            function sbox(zx) -> zr {",
            "                let zx2 := gsq(zx)",
            "                zr := gmul(gmul(zx, zx2), gsq(zx2))",
            "            }",
        ]
    )
    CIV0, CIV1 = (h(f.to_flat(x)) for x in m.capacity_iv(b"COMPRESS"))
    POW0, POW1 = (h(f.to_flat(x)) for x in m.capacity_iv(b"POWHDR__"))
    BH0, BH1 = (h(f.to_flat(x)) for x in m.capacity_iv(b"BLOCKHDR"))
    # finalize() on an empty buffer absorbs one padding block: byte 0 = 0x80, byte 31 = 0x01.
    PAD0, PAD1 = h(f.to_flat(0x80)), h(f.to_flat(1 << 120))
    consts = f"            let C2 := {h(C2)}\n            let C4 := {h(C4)}"

    sol = f"""// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// GENERATED by tools/gen/gen_poseidon2b.py from Parano1d's Rust tables. Edit the generator.
// The generator first checks its model against {n} vectors emitted by the Rust crates.

/// @title Poseidon2b over GF(2^128), as used by Parano1d.
/// @notice Width 4, rate 2, x^7 S-box, 8 full and 58 partial rounds. The permutation runs in the
///         flat (GCM polynomial) basis; Parano1d's sponge state is kept in the tower basis, so the
///         tower-facing helpers convert on the way in and out.
library Poseidon2b {{
    uint256 internal constant MASK128 = {h((1 << 128) - 1)};

    /// @notice The permutation on a flat-basis state.
    function permuteFlat(uint256 a0, uint256 a1, uint256 a2, uint256 a3)
        internal
        pure
        returns (uint256 s0, uint256 s1, uint256 s2, uint256 s3)
    {{
        assembly ("memory-safe") {{
{helpers}
{consts_fns}
            s0 := a0
            s1 := a1
            s2 := a2
            s3 := a3
{chr(10).join(body)}
        }}
    }}

    /// @notice The permutation on a tower-basis state, exactly as Parano1d's permute_mut.
    function permute(uint256[4] memory st) internal pure returns (uint256[4] memory out) {{
        (uint256 s0, uint256 s1, uint256 s2, uint256 s3) =
            permuteFlat(toFlat(st[0]), toFlat(st[1]), toFlat(st[2]), toFlat(st[3]));
        out[0] = toTower(s0);
        out[1] = toTower(s1);
        out[2] = toTower(s2);
        out[3] = toTower(s3);
    }}

    /// @notice Parano1d's 2-to-1 compress (compression.rs) under the COMPRESS tag.
    /// @dev Digests are the Rust byte strings: lane 0 little-endian, then lane 1 little-endian.
    function compress(bytes32 a, bytes32 b) internal pure returns (bytes32) {{
        (uint256 a0, uint256 a1) = limbs(a);
        (uint256 b0, uint256 b1) = limbs(b);
        (uint256 s0, uint256 s1, uint256 s2, uint256 s3) =
            permuteFlat(toFlat(a0), toFlat(a1), {CIV0}, {CIV1});
        (s0, s1,,) = permuteFlat(s0 ^ toFlat(b0), s1 ^ toFlat(b1), s2, s3);
        return digest(s0, s1);
    }}

    /// @notice Fixed-field sponge with finalize_no_pad: absorb tower-basis fields two per
    ///         permutation into a state seeded with the tag's capacity IV, then squeeze lanes 0, 1.
    function spongeNoPad(bytes8 tag, uint256[] memory towerFields) internal pure returns (bytes32) {{
        uint256 n = towerFields.length;
        require(n % 2 == 0, "Poseidon2b: odd field count");
        uint256 label = uint64(tag);
        uint256 s0;
        uint256 s1;
        uint256 s2 = toFlat((label << 64) & MASK128);
        uint256 s3 = toFlat(label);
        for (uint256 i = 0; i < n; i += 2) {{
            (s0, s1, s2, s3) = permuteFlat(s0 ^ toFlat(towerFields[i]), s1 ^ toFlat(towerFields[i + 1]), s2, s3);
        }}
        return digest(s0, s1);
    }}

    /// @notice Both header digests from the 16 tower-basis header fields of pow.rs's schedule:
    ///         the PoW digest (POWHDR__, finalize_no_pad) and the block id (BLOCKHDR, padded
    ///         finalize, so one more block 0x80..01 is absorbed). hash_block_header absorbs the
    ///         same 16 fields in the same order, so the fields are converted to the flat basis once.
    function headerDigests(uint256[16] memory tower) internal pure returns (bytes32 id, bytes32 pow) {{
        uint256[16] memory fl;
        for (uint256 i = 0; i < 16; i++) {{
            fl[i] = toFlat(tower[i]);
        }}
        uint256 s0;
        uint256 s1;
        uint256 s2 = {POW0};
        uint256 s3 = {POW1};
        for (uint256 i = 0; i < 16; i += 2) {{
            (s0, s1, s2, s3) = permuteFlat(s0 ^ fl[i], s1 ^ fl[i + 1], s2, s3);
        }}
        pow = digest(s0, s1);
        s0 = 0;
        s1 = 0;
        s2 = {BH0};
        s3 = {BH1};
        for (uint256 i = 0; i < 16; i += 2) {{
            (s0, s1, s2, s3) = permuteFlat(s0 ^ fl[i], s1 ^ fl[i + 1], s2, s3);
        }}
        (s0, s1,,) = permuteFlat(s0 ^ {PAD0}, s1 ^ {PAD1}, s2, s3);
        id = digest(s0, s1);
    }}

    /// @notice A Rust 32-byte digest as its two tower-basis u128 lanes (little-endian halves).
    function limbs(bytes32 d) internal pure returns (uint256 lo, uint256 hi) {{
        lo = bswap128(uint256(d) >> 128);
        hi = bswap128(uint256(d) & MASK128);
    }}

    /// @notice Flat-basis lanes 0 and 1 as the Rust digest bytes.
    function digest(uint256 flat0, uint256 flat1) internal pure returns (bytes32) {{
        return bytes32((bswap128(toTower(flat0)) << 128) | bswap128(toTower(flat1)));
    }}

    /// @notice Reverse the 16 low bytes of v.
    function bswap128(uint256 v) internal pure returns (uint256 r) {{
        assembly ("memory-safe") {{
            v := or(shr(8, and(v, 0xff00ff00ff00ff00ff00ff00ff00ff00)), shl(8, and(v, 0x00ff00ff00ff00ff00ff00ff00ff00ff)))
            v := or(shr(16, and(v, 0xffff0000ffff0000ffff0000ffff0000)), shl(16, and(v, 0x0000ffff0000ffff0000ffff0000ffff)))
            v := or(shr(32, and(v, 0xffffffff00000000ffffffff00000000)), shl(32, and(v, 0x00000000ffffffff00000000ffffffff)))
            r := or(shr(64, v), and(shl(64, v), 0xffffffffffffffffffffffffffffffff))
        }}
    }}

    /// @notice Tower basis to flat basis (Parano1d tower_to_flat_u128).
    function toFlat(uint256 x) internal pure returns (uint256 y) {{
        assembly ("memory-safe") {{
{basis_fn("t2f", f.t2f_cols)}
            y := t2f(x)
        }}
    }}

    /// @notice Flat basis to tower basis (Parano1d flat_to_tower_u128).
    function toTower(uint256 x) internal pure returns (uint256 y) {{
        assembly ("memory-safe") {{
{basis_fn("f2t", f.f2t_cols)}
            y := f2t(x)
        }}
    }}

    /// @notice Flat-basis multiplication, exposed for tests.
    function mulFlat(uint256 a, uint256 b) internal pure returns (uint256 r) {{
        assembly ("memory-safe") {{
{helpers}
            r := gmul(a, b)
        }}
    }}
}}
"""
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(sol)
    print("wrote", OUT, len(sol), "bytes")


if __name__ == "__main__":
    main()
