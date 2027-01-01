//! Fetches real Parano1d mainnet receipts from the public explorer API, checks
//! each one with Parano1d's own Rust code, and writes the decoded values the
//! Solidity verifier must reproduce to `contracts/test/vectors/receipts.json`.
//!
//! Usage:
//!   cargo run --release                 # scan recent payments and pick a mix
//!   cargo run --release -- <txid> ...   # use exactly these transactions
//!
//! Every value in the output comes from the reference crates:
//! `ParanoidReceipt::from_bytes`, `PagedSpendIntent::from_bytes`,
//! `verify_merkle_inclusion`, `verify_against_header` and
//! `tx_tree::root_from_hashes`. The block's `tx_root` is rebuilt independently
//! from the explorer's list of logical transaction ids for that block and must
//! equal the receipt's `claimed_root`.
use std::collections::BTreeSet;
use std::process::Command;

use noid_chain::block_header::BlockHeader;
use noid_chain::consensus::receipt::{verify_against_header, verify_merkle_inclusion, ParanoidReceipt};
use noid_chain::tx_tree;
use noid_poseidon2b::primitives::Address;
use noid_tx::PagedSpendIntent;
use serde_json::{json, Value};

const API: &str = "https://api.noidium.com";

fn curl_json(path: &str) -> Value {
    try_json(path).unwrap_or_else(|| panic!("could not fetch {path}"))
}

/// `None` when the API answers NOT_FOUND (for example a transaction with no receipt).
fn try_json(path: &str) -> Option<Value> {
    for attempt in 0..5 {
        let out = Command::new("curl")
            .args(["-s", "--max-time", "40", &format!("{API}{path}")])
            .output()
            .expect("curl runs");
        if out.status.success() {
            if let Ok(v) = serde_json::from_slice::<Value>(&out.stdout) {
                if v.get("error").is_none() {
                    return Some(v);
                }
                if v["code"] == "NOT_FOUND" {
                    return None;
                }
                eprintln!("api error on {path}: {v}");
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(800 * (attempt + 1)));
    }
    None
}

fn unhex(s: &str) -> Vec<u8> {
    let s = s.trim_start_matches("0x");
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).expect("hex"))
        .collect()
}

fn hx(b: &[u8]) -> String {
    let mut s = String::from("0x");
    for x in b {
        s.push_str(&format!("{x:02x}"));
    }
    s
}

fn h32(s: &str) -> [u8; 32] {
    unhex(s).try_into().expect("32 bytes")
}

/// Pick a varied set of real payments: plain one-page spends with one and two
/// outputs, and multi-page spends of increasing size.
fn scan() -> Vec<String> {
    let mut picked: Vec<String> = Vec::new();
    let mut have = BTreeSet::new();
    // (pages, outputs, inputs) shapes wanted, and how many of each.
    let wanted: [((u64, u64, u64), usize); 8] = [
        ((1, 2, 1), 3),
        ((1, 1, 1), 2),
        ((1, 1, 4), 1),
        ((1, 2, 5), 1),
        ((2, 1, 12), 1),
        ((2, 2, 14), 1),
        ((3, 2, 18), 1),
        ((4, 2, 25), 1),
    ];
    let mut counts = vec![0usize; wanted.len()];
    let mut before: Option<u64> = None;
    for _ in 0..30 {
        let path = match before {
            Some(b) => format!("/v1/txs?limit=50&kind=payment&before={b}"),
            None => "/v1/txs?limit=50&kind=payment".to_string(),
        };
        let page = curl_json(&path);
        let txs = page["txs"].as_array().cloned().unwrap_or_default();
        if txs.is_empty() {
            break;
        }
        for t in &txs {
            let shape = (
                t["pages"].as_u64().unwrap_or(0),
                t["outputs"].as_u64().unwrap_or(0),
                t["inputs"].as_u64().unwrap_or(0),
            );
            let txid = t["txid"].as_str().unwrap().to_string();
            for (i, (w, n)) in wanted.iter().enumerate() {
                if *w == shape && counts[i] < *n && have.insert(txid.clone()) {
                    counts[i] += 1;
                    picked.push(txid.clone());
                }
            }
        }
        before = txs.iter().filter_map(|t| t["height"].as_u64()).min();
        if counts.iter().zip(wanted.iter()).all(|(c, (_, n))| c >= n) {
            break;
        }
    }
    picked
}

fn one(txid: &str) -> Option<Value> {
    let rec = try_json(&format!("/v1/tx/{txid}/receipt"))?;
    let hex = rec["receipt_hex"].as_str()?;
    let raw = unhex(hex);
    let receipt = ParanoidReceipt::from_bytes(&raw).expect("reference decode");
    assert_eq!(receipt.to_bytes(), raw, "bincode round trip");

    let is_trade = receipt.is_trade();
    let is_native = receipt.is_native() || receipt.paged_spend.starts_with(b"NPR1");
    let merkle_ok = verify_merkle_inclusion(&receipt);

    // Independent tx_root: rebuild it from the explorer's block transaction list.
    let height = receipt.claimed_height;
    let block = curl_json(&format!("/v1/blocks/{height}"));
    let mut leaves: Vec<(u64, [u8; 32])> = block["txs"]
        .as_array()?
        .iter()
        .map(|t| (t["position"].as_u64().unwrap(), h32(t["txid"].as_str().unwrap())))
        .collect();
    leaves.sort_by_key(|(p, _)| *p);
    let hashes: Vec<[u8; 32]> = leaves.iter().map(|(_, h)| *h).collect();
    let rebuilt_root = tx_tree::root_from_hashes(&hashes);
    let block_ts = block["ts"].as_u64()?;
    let header = BlockHeader {
        prev_block_hash: h32(block["prev_hash"].as_str()?),
        state_root: h32(block["state_root"].as_str()?),
        tx_root: rebuilt_root,
        timestamp: block_ts,
        height,
        miner_address: Address([0u8; 32]),
        nonce: 0,
        difficulty_target: [0u8; 32],
        log_slots: 0,
        active_slot_count: 0,
        alloc_counter: 0,
    };
    let header_ok = verify_against_header(&receipt, &header);
    let path_ok = tx_tree::path_from_hashes(&hashes, usize::from(receipt.tx_index)) == receipt.merkle_path;

    let mut v = json!({
        "api_txid": txid,
        "receipt_hex": hx(&raw),
        "is_trade": is_trade,
        "is_native": is_native,
        "merkle_valid": merkle_ok,
        "header_valid": header_ok,
        "rebuilt_tx_root": hx(&rebuilt_root),
        "rebuilt_path_matches": path_ok,
        "block_hash": block["hash"],
        "txid": hx(&receipt.summary.logical_txid),
        "height": height,
        "timestamp": receipt.summary.confirmed_unix,
        "block_timestamp": block_ts,
        "tx_root": hx(&receipt.claimed_root),
        "tx_index": receipt.tx_index,
        "tx_count": receipt.tx_count,
        "paged_spend_len": receipt.paged_spend.len(),
        "contract_call": false,
    });

    if !is_trade && !is_native {
        let intent_probe = PagedSpendIntent::from_bytes(&receipt.paged_spend).expect("paged spend");
        let contract_call = intent_probe
            .pages
            .iter()
            .any(|p| p.body.validity_bitmap & (noid_tx::PAGED_SPEND_CONTRACT_BIT | noid_tx::PAGED_SPEND_TERMINAL_BIT) != 0);
        v["contract_call"] = json!(contract_call);
        let intent = PagedSpendIntent::from_bytes(&receipt.paged_spend).expect("paged spend");
        let facts = noid_tx::validate_paged_spend(&intent.pages).expect("valid paged spend");
        assert_eq!(facts.logical_txid.0, intent.logical_txid().0);
        assert_eq!(facts.logical_txid.0, receipt.summary.logical_txid);
        let outputs: Vec<Value> = intent
            .pages
            .iter()
            .flat_map(|p| p.body.live_outputs().map(|(_, o)| (o.owner, o.amount)).collect::<Vec<_>>())
            .map(|(owner, amount)| json!({"owner": hx(&owner.0), "amount": amount}))
            .collect();
        v["pages"] = json!(intent.pages.len());
        v["input_owner"] = json!(hx(&facts.input_owner.0));
        v["fee"] = json!(facts.fee);
        v["live_inputs"] = json!(facts.live_inputs);
        v["outputs"] = json!(outputs);
        v["summary_outputs_match"] = json!(receipt
            .summary
            .outputs
            .iter()
            .map(|(_, a, o)| (o.0, *a))
            .eq(intent.pages.iter().flat_map(|p| p.body.live_outputs().map(|(_, o)| (o.owner.0, o.amount)).collect::<Vec<_>>())));
    }
    Some(v)
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let out_path = std::env::var("OUT").unwrap_or_else(|_| "../../contracts/test/vectors/receipts.json".into());
    let (payments, others): (Vec<String>, Vec<String>) = if args.is_empty() {
        let mut others = Vec::new();
        // One trade receipt for the refusal test, when the explorer has one.
        for kind in ["swap", "token"] {
            let list = curl_json(&format!("/v1/txs?limit=20&kind={kind}"));
            for t in list["txs"].as_array().cloned().unwrap_or_default() {
                others.push(t["txid"].as_str().unwrap().to_string());
            }
        }
        (scan(), others)
    } else {
        (args, Vec::new())
    };

    let mut vectors = Vec::new();
    let mut refused = Vec::new();
    let mut contract = Vec::new();
    for txid in payments.iter().chain(others.iter()) {
        if refused.len() >= 2 && contract.len() >= 2 && others.contains(txid) {
            continue;
        }
        eprintln!("receipt {txid}");
        match one(txid) {
            Some(v) => {
                let typed = v["is_trade"].as_bool().unwrap() || v["is_native"].as_bool().unwrap();
                if v["contract_call"].as_bool().unwrap() {
                    // Experimental contract-call pages: valid for the reference, refused on Base.
                    assert!(v["merkle_valid"].as_bool().unwrap() && v["header_valid"].as_bool().unwrap());
                    if contract.len() < 2 {
                        contract.push(v);
                    }
                } else if typed {
                    if refused.len() < 2 {
                        refused.push(v);
                    }
                } else {
                    assert!(v["merkle_valid"].as_bool().unwrap(), "{txid}: reference inclusion check failed");
                    assert!(v["header_valid"].as_bool().unwrap(), "{txid}: reference header check failed");
                    assert!(v["rebuilt_path_matches"].as_bool().unwrap(), "{txid}: path differs from block list");
                    assert!(v["summary_outputs_match"].as_bool().unwrap());
                    vectors.push(v);
                }
            }
            None => eprintln!("  no receipt for {txid}"),
        }
    }
    let doc = json!({
        "source": API,
        "note": "Real mainnet receipts. Every decoded field was produced by the reference Rust crates; tx_root was also rebuilt from the block's transaction list.",
        "payments": vectors,
        "typed": refused,
        "contract_call": contract,
    });
    std::fs::write(&out_path, serde_json::to_string_pretty(&doc).unwrap() + "\n").expect("write");
    eprintln!(
        "wrote {} payment, {} typed and {} contract-call receipts to {out_path}",
        vectors.len(),
        refused.len(),
        contract.len()
    );
}