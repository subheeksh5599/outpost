//! Dumps a run of real Parano1d mainnet headers, plus the consensus values the
//! header store must reproduce, using Parano1d's own noid_chain code.
//!
//! Input: a `headers.bin` file (every raw 212-byte header from genesis, as a
//! peer-to-peer verified header download writes it). Every header in the run is
//! checked here with `validate_header_timeless` before it is written, so the
//! vectors are real, consensus-valid mainnet headers.
//!
//! Usage: headers <headers.bin> <checkpoint_height> <run_length> > headers.json
use noid_chain::consensus::difficulty::{block_work, next_target};
use noid_chain::consensus::header::{asert_anchor_height, validate_header_timeless};
use noid_chain::consensus::params::{CONSENSUS_FINALITY_DEPTH, EXPANSION_HEADER_LOOKBACK};
use noid_chain::consensus::pow::{block_id, poseidon_pow_digest};
use noid_chain::consensus::{expected_child_log_slots, AnchorInfo};
use noid_chain::consensus::forks::ACTIVE_SCHEDULE;
use noid_chain::BlockHeader;
use serde_json::{json, Value};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};

const W: u64 = 212;

fn hb(b: &[u8]) -> String {
    let mut s = String::from("0x");
    for x in b {
        s.push_str(&format!("{:02x}", x));
    }
    s
}

/// A little-endian 256-bit value as a big-endian 0x hex number (what Solidity's uint256 parses).
fn le_num(b: &[u8; 32]) -> String {
    let mut r = *b;
    r.reverse();
    hb(&r)
}

fn read_raw(f: &mut File, h: u64) -> [u8; 212] {
    let mut buf = [0u8; 212];
    f.seek(SeekFrom::Start(h * W)).unwrap();
    f.read_exact(&mut buf).unwrap();
    buf
}

fn header(f: &mut File, h: u64) -> BlockHeader {
    let raw = read_raw(f, h);
    let hd = BlockHeader::from_bytes(&raw).expect("decode");
    assert_eq!(hd.height, h);
    assert_eq!(hd.to_bytes(), raw, "raw encoding round trip");
    hd
}

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E3779B97F4A7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D049BB133111EB);
        z ^ (z >> 31)
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let path = &args[1];
    let cp: u64 = args[2].parse().unwrap();
    let n: u64 = args[3].parse().unwrap();
    let mut f = File::open(path).unwrap();
    let count = f.metadata().unwrap().len() / W;
    assert!(cp + n < count, "run past the end of the header file");

    // Context: the checkpoint and the 35 headers before it (median time, ASERT anchor and the
    // log_slots expansion window all read at most EXPANSION_HEADER_LOOKBACK = 35 back).
    let first = cp - EXPANSION_HEADER_LOOKBACK;
    let mut context = vec![];
    for h in first..=cp {
        let raw = read_raw(&mut f, h);
        let hd = header(&mut f, h);
        if h > first {
            let parent = header(&mut f, h - 1);
            assert_eq!(hd.prev_block_hash, block_id(&parent), "context link");
        }
        context.push(json!({"height": h, "raw": hb(&raw), "id": hb(&block_id(&hd)),
            "work": le_num(&block_work(&hd.difficulty_target))}));
    }

    let mut run = vec![];
    for h in cp + 1..=cp + n {
        let raw = read_raw(&mut f, h);
        let hd = header(&mut f, h);
        let parent = header(&mut f, h - 1);
        let ts: Vec<u64> = (h.saturating_sub(11)..h).map(|k| header(&mut f, k).timestamp).collect();
        let active: Vec<u64> = {
            let ph = h - 1;
            let start = ph - EXPANSION_HEADER_LOOKBACK;
            let end = ph - CONSENSUS_FINALITY_DEPTH;
            (start..=end).map(|k| header(&mut f, k).active_slot_count).collect()
        };
        let anchor = AnchorInfo::from_headers(h - 1, ACTIVE_SCHEDULE, |k| Ok::<_, ()>(header(&mut f, k))).unwrap();
        validate_header_timeless(
            &hd,
            &parent,
            &ts,
            &active,
            anchor.anchor_height,
            anchor.anchor_timestamp,
            &anchor.anchor_target,
        )
        .unwrap_or_else(|e| panic!("header {h} failed consensus: {e:?}"));
        let expected = next_target(
            anchor.anchor_height,
            anchor.anchor_timestamp,
            &anchor.anchor_target,
            h,
            parent.timestamp,
            hd.timestamp,
        );
        assert_eq!(expected, hd.difficulty_target);
        assert_eq!(expected_child_log_slots(h - 1, parent.log_slots, &active), hd.log_slots);
        run.push(json!({
            "height": h,
            "raw": hb(&raw),
            "id": hb(&block_id(&hd)),
            "pow": hb(&poseidon_pow_digest(&hd)),
            "target": le_num(&hd.difficulty_target),
            "work": le_num(&block_work(&hd.difficulty_target)),
            "timestamp": hd.timestamp,
            "anchor_height": anchor.anchor_height,
        }));
    }

    // ASERT vectors straight from next_target, across v1, v1.1, the v2 switch and today.
    let mut rng = Rng(0x41534552_54000001);
    let mut asert = vec![];
    let heights: Vec<u64> = vec![
        7, 95_124, 95_125, 95_130, 150_001, 210_535, 210_536, 210_537, 210_538, 210_541, 210_542,
        210_543, 210_548, 300_000, 446_000, 446_601,
    ];
    for &h in &heights {
        for _ in 0..4 {
            let anchor_h = asert_anchor_height(h - 1);
            let ref_ts = 1_790_000_000 + (rng.next() % 1_000_000);
            let mut tgt = [0u8; 32];
            let bits = 180 + (rng.next() % 60) as usize;
            for i in 0..32 {
                if i * 8 < bits {
                    tgt[i] = rng.next() as u8;
                }
            }
            let parent_ts = ref_ts + (rng.next() % 600);
            let ts = parent_ts.wrapping_add(rng.next() % 400).wrapping_sub(100);
            let out = next_target(anchor_h, ref_ts, &tgt, h, parent_ts, ts);
            asert.push(json!({"ref_height": anchor_h, "ref_ts": ref_ts, "anchor_target": le_num(&tgt),
                "height": h, "parent_ts": parent_ts, "ts": ts, "out": le_num(&out)}));
        }
    }
    // Extreme clock errors hit the clamps.
    for (pts, ts) in [(0u64, 0u64), (u64::MAX / 2, u64::MAX / 2), (5, 1_000_000_000)] {
        let mut tgt = [0u8; 32];
        tgt[26] = 0x55;
        let out = next_target(446_592, 1_798_000_000, &tgt, 446_597, pts, ts);
        asert.push(json!({"ref_height": 446_592u64, "ref_ts": 1_798_000_000u64, "anchor_target": le_num(&tgt),
            "height": 446_597u64, "parent_ts": pts, "ts": ts, "out": le_num(&out)}));
    }
    let anchors: Vec<Value> = [0u64, 5, 6, 11, 95_125, 210_534, 210_535, 210_536, 210_537, 210_540, 210_541, 210_542, 210_547, 446_000, 446_599]
        .iter()
        .map(|&h| json!([h, asert_anchor_height(h)]))
        .collect();

    let mut works = vec![];
    for _ in 0..8 {
        let mut t = [0u8; 32];
        let bytes = 1 + (rng.next() % 32) as usize;
        for b in t.iter_mut().take(bytes) {
            *b = rng.next() as u8;
        }
        works.push(json!({"target": le_num(&t), "work": le_num(&block_work(&t))}));
    }
    for t in [[0u8; 32], { let mut x = [0u8; 32]; x[0] = 1; x }, [0xffu8; 32]] {
        works.push(json!({"target": le_num(&t), "work": le_num(&block_work(&t))}));
    }

    let mut slots = vec![];
    for (ph, ls, fill) in [(1000u64, 24u32, 0.70f64), (1000, 24, 0.76), (30, 24, 0.9), (1000, 32, 0.9), (1000, 20, 0.75)] {
        let cap = 1u64 << ls;
        let mut counts = vec![];
        for i in 0..18u64 {
            let base = (cap as f64 * fill) as u64;
            counts.push(if i % 3 == 0 { base / 2 } else { base });
        }
        let out = expected_child_log_slots(ph, ls, &counts);
        slots.push(json!({"parent_height": ph, "parent_log_slots": ls, "counts": counts, "out": out}));
    }

    let out = json!({
        "source": "Parano1d mainnet headers from a peer-to-peer verified header download; each run header re-checked with noid_chain validate_header_timeless",
        "checkpoint_height": cp,
        "n_run": run.len(),
        "n_asert": asert.len(),
        "n_anchor": anchors.len(),
        "n_block_work": works.len(),
        "n_log_slots": slots.len(),
        "context": context,
        "run": run,
        "asert": asert,
        "anchor": anchors,
        "block_work": works,
        "log_slots": slots,
    });
    println!("{}", serde_json::to_string_pretty(&out).unwrap());
}
