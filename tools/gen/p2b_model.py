"""Reference model of Parano1d's Poseidon2b in Python.

Built only from the Rust source (noid_poseidon2b, noid_core) and checked
against vectors emitted by those crates. The Solidity generator reuses it for
its constants, so every constant in the contract traces back to this check.
"""
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[2]
VECTORS = ROOT / "contracts" / "test" / "vectors" / "poseidon2b.json"
RUST_PERM = pathlib.Path.home() / "parano1d-hunt/parano1d/noid_poseidon2b/src/native/permutation.rs"

M128 = (1 << 128) - 1
STATE_SIZE, F_ROUNDS, P_ROUNDS = 4, 8, 58
N_ROUNDS = F_ROUNDS + P_ROUNDS


def load_vectors():
    return json.loads(VECTORS.read_text())


def parse_rust_tables():
    """ROUND_CONSTANTS, MDS_FULL and MDS_PARTIAL as tower-basis integers, read from the Rust file."""
    src = RUST_PERM.read_text()

    def table(name):
        m = re.search(name + r":[^=]*=\s*\[(.*?)\];", src, re.S)
        rows = re.findall(r"\[([^\[\]]*)\]", m.group(1))
        return [[int(x, 16) for x in re.findall(r"0x[0-9a-fA-F]+", r)] for r in rows]

    rc = table("ROUND_CONSTANTS")
    assert len(rc) == 4 and all(len(r) == N_ROUNDS for r in rc)
    full, partial = table("MDS_FULL"), table("MDS_PARTIAL")
    assert len(full) == 4 and len(partial) == 4
    return rc, full, partial


class Field:
    def __init__(self, vectors):
        self.t2f_cols = [int(x, 16) for x in vectors["tower_to_flat"]]
        self.f2t_cols = [int(x, 16) for x in vectors["flat_to_tower"]]

    @staticmethod
    def _apply(cols, v):
        r = 0
        i = 0
        while v:
            if v & 1:
                r ^= cols[i]
            v >>= 1
            i += 1
        return r

    def to_flat(self, v):
        return self._apply(self.t2f_cols, v)

    def to_tower(self, v):
        return self._apply(self.f2t_cols, v)

    @staticmethod
    def mul(a, b):
        """Carry-less multiply modulo x^128 + x^7 + x^2 + x + 1 (the GCM polynomial)."""
        r = 0
        while b:
            if b & 1:
                r ^= a
            a <<= 1
            b >>= 1
        return Field.reduce(r)

    @staticmethod
    def reduce(r):
        hi, lo = r >> 128, r & M128
        t = hi ^ (hi << 1) ^ (hi << 2) ^ (hi << 7)
        lo ^= t & M128
        h2 = t >> 128
        lo ^= h2 ^ (h2 << 1) ^ (h2 << 2) ^ (h2 << 7)
        return lo & M128


class Poseidon2b:
    def __init__(self, vectors=None):
        vectors = vectors or load_vectors()
        self.f = Field(vectors)
        rc, full, partial = parse_rust_tables()
        tf = self.f.to_flat
        self.rc = [[tf(rc[i][r]) for r in range(N_ROUNDS)] for i in range(4)]
        self.full = [[tf(x) for x in row] for row in full]
        self.partial = [[tf(x) for x in row] for row in partial]
        self.rc_tower, self.full_tower, self.partial_tower = rc, full, partial

    def sbox(self, x):
        m = self.f.mul
        x2 = m(x, x)
        x4 = m(x2, x2)
        return m(m(x, x2), x4)

    def _mds(self, st, mat):
        m = self.f.mul
        return [
            m(st[0], mat[i][0]) ^ m(st[1], mat[i][1]) ^ m(st[2], mat[i][2]) ^ m(st[3], mat[i][3])
            for i in range(4)
        ]

    def permute_flat(self, st):
        st = list(st)
        st = self._mds(st, self.full)
        for r in range(N_ROUNDS):
            if r < F_ROUNDS // 2 or r >= F_ROUNDS // 2 + P_ROUNDS:
                st = [self.sbox(st[i] ^ self.rc[i][r]) for i in range(4)]
                st = self._mds(st, self.full)
            else:
                st[0] = self.sbox(st[0] ^ self.rc[0][r])
                st = self._mds(st, self.partial)
        return st

    def permute_tower(self, st):
        flat = [self.f.to_flat(x) for x in st]
        return [self.f.to_tower(x) for x in self.permute_flat(flat)]


def limbs(b32: bytes):
    """A 32-byte Rust digest as two tower elements (u128 little-endian halves)."""
    return int.from_bytes(b32[:16], "little"), int.from_bytes(b32[16:], "little")


def unlimbs(a, b):
    return a.to_bytes(16, "little") + b.to_bytes(16, "little")


def capacity_iv(tag: bytes):
    label = int.from_bytes(tag, "big")
    return [(label << 64) & M128, label]


def compress(p, a: bytes, b: bytes, tag=b"COMPRESS"):
    a0, a1 = limbs(a)
    b0, b1 = limbs(b)
    hi, lo = capacity_iv(tag)
    st = p.permute_tower([a0, a1, hi, lo])
    st[0] ^= b0
    st[1] ^= b1
    st = p.permute_tower(st)
    return unlimbs(st[0], st[1])


def sponge_no_pad(p, tag: bytes, fields):
    assert len(fields) % 2 == 0
    hi, lo = capacity_iv(tag)
    st = [0, 0, hi, lo]
    for k in range(0, len(fields), 2):
        st[0] ^= fields[k]
        st[1] ^= fields[k + 1]
        st = p.permute_tower(st)
    return unlimbs(st[0], st[1])


def check():
    v = load_vectors()
    p = Poseidon2b(v)
    n = 0
    for case in v["permutation"]:
        got = p.permute_tower([int(x, 16) for x in case["in"]])
        assert got == [int(x, 16) for x in case["out"]], case
        n += 1
    for case in v["compress"]:
        got = compress(p, bytes.fromhex(case["a"][2:]), bytes.fromhex(case["b"][2:]))
        assert got.hex() == case["out"][2:], case
        n += 1
    for case in v["sponge_no_pad"]:
        got = sponge_no_pad(p, case["tag"].encode(), [int(x, 16) for x in case["fields"]])
        assert got.hex() == case["out"][2:], case
        n += 1
    return n


if __name__ == "__main__":
    print("reference model matches Rust on", check(), "vectors")
