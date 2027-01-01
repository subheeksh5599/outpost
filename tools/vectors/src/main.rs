//! Emits Poseidon2b test vectors from Parano1d's own Rust crates, so the
//! Solidity port is checked against the reference bit for bit.
use noid_core::hardware::{flat_to_tower_u128, tower_to_flat_u128};
use noid_core::Block128;
use noid_poseidon2b::native::compression::{compress, Poseidon2bSponge};
use noid_poseidon2b::native::domain::{capacity_iv, TAG_BLOCKHDR, TAG_POWHDR};
use noid_poseidon2b::native::permutation::Poseidon2bPermutation;
use serde_json::{json, Value};

fn hx(v: u128) -> String {
    format!("0x{:032x}", v)
}
fn hb(b: &[u8]) -> String {
    let mut s = String::from("0x");
    for x in b {
        s.push_str(&format!("{:02x}", x));
    }
    s
}

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        // splitmix64
        self.0 = self.0.wrapping_add(0x9E3779B97F4A7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D049BB133111EB);
        z ^ (z >> 31)
    }
    fn u128(&mut self) -> u128 {
        ((self.next() as u128) << 64) | self.next() as u128
    }
    fn bytes32(&mut self) -> [u8; 32] {
        let mut b = [0u8; 32];
        b[..16].copy_from_slice(&self.u128().to_le_bytes());
        b[16..].copy_from_slice(&self.u128().to_le_bytes());
        b
    }
}

fn main() {
    let mut rng = Rng(0x4f55_5450_4f53_5400u64);
    let mut out = serde_json::Map::new();

    // Basis change matrices as columns: image of each unit vector.
    let t2f: Vec<Value> = (0..128).map(|i| json!(hx(tower_to_flat_u128(1u128 << i)))).collect();
    let f2t: Vec<Value> = (0..128).map(|i| json!(hx(flat_to_tower_u128(1u128 << i)))).collect();
    out.insert("tower_to_flat".into(), json!(t2f));
    out.insert("flat_to_tower".into(), json!(f2t));

    // Permutation vectors in the tower basis (what the sponge sees).
    let mut perms = vec![];
    let fixed = [[0u128; 4], [1, 0, 1, 0], [1, 2, 3, 4]];
    for s in fixed.iter() {
        let mut st = [Block128(s[0]), Block128(s[1]), Block128(s[2]), Block128(s[3])];
        let input: Vec<String> = st.iter().map(|b| hx(b.0)).collect();
        Poseidon2bPermutation.permute_mut(&mut st);
        perms.push(json!({"in": input, "out": st.iter().map(|b| hx(b.0)).collect::<Vec<_>>()}));
    }
    for _ in 0..5 {
        let mut st = [Block128(rng.u128()), Block128(rng.u128()), Block128(rng.u128()), Block128(rng.u128())];
        let input: Vec<String> = st.iter().map(|b| hx(b.0)).collect();
        Poseidon2bPermutation.permute_mut(&mut st);
        perms.push(json!({"in": input, "out": st.iter().map(|b| hx(b.0)).collect::<Vec<_>>()}));
    }
    out.insert("permutation".into(), json!(perms));

    // Two-to-one compression under the default COMPRESS tag.
    let mut comps = vec![];
    for _ in 0..6 {
        let a = rng.bytes32();
        let b = rng.bytes32();
        comps.push(json!({"a": hb(&a), "b": hb(&b), "out": hb(&compress(&a, &b))}));
    }
    out.insert("compress".into(), json!(comps));

    // Fixed-field sponges: absorb N Block128 fields, finalize_no_pad.
    let mut sponges = vec![];
    for (tag_name, tag, n) in [("BLOCKHDR", TAG_BLOCKHDR, 16usize), ("POWHDR__", TAG_POWHDR, 16usize)] {
        let fields: Vec<u128> = (0..n).map(|_| rng.u128()).collect();
        let mut s = Poseidon2bSponge::with_iv(capacity_iv(tag));
        for f in &fields {
            s.absorb(Block128(*f));
        }
        let d = s.finalize_no_pad();
        sponges.push(json!({"tag": tag_name, "fields": fields.iter().map(|f| hx(*f)).collect::<Vec<_>>(), "out": hb(&d)}));
    }
    out.insert("sponge_no_pad".into(), json!(sponges));

    println!("{}", serde_json::to_string_pretty(&Value::Object(out)).unwrap());
}
