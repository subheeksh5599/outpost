// Writes the HeaderStore checkpoint: 36 consecutive real mainnet headers ending at the chosen
// height (the checkpoint and the 35 before it), from the P2P-verified header file.
//
//   node checkpoint.ts [--height H] [--behind 40] [--data-dir DIR]
//     -> ../../contracts/deployments/checkpoint.json  { height, id, context }
//
// The checkpoint id is the next header's prev_block_hash, so the checkpoint must be below the
// file's tip. It is cross-checked against a public explorer's block hash for the same height.
import { readFileSync, writeFileSync, existsSync, openSync, readSync, statSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const HEADER = 212;
const EXPLORER = "https://api.noidium.com/v1/blocks/";

const a = process.argv.slice(2);
const opt = (k: string) => {
  const i = a.indexOf(`--${k}`);
  return i >= 0 ? a[i + 1] : undefined;
};
const dataDir = resolve(opt("data-dir") || join(process.env.HOME!, ".outpost/paramo1d-mainnet"));
const bundle = JSON.parse(readFileSync(join(dataDir, "accepted.json"), "utf8")).bundle;
const path = join(dataDir, bundle, "headers.bin");
const count = statSync(path).size / HEADER;
const height = Number(opt("height") ?? count - 1 - Number(opt("behind") ?? 40));
if (height + 1 >= count || height < 35) throw new Error("checkpoint must be below the file tip");

const fd = openSync(path, "r");
const read = (h: number) => {
  const b = Buffer.alloc(HEADER);
  readSync(fd, b, 0, HEADER, h * HEADER);
  if (Number(b.readBigUInt64LE(104)) !== h) throw new Error(`bad header at ${h}`);
  return b;
};
const parts: Buffer[] = [];
for (let h = height - 35; h <= height; h++) parts.push(read(h));
for (let i = 1; i < parts.length; i++) {
  if (Number(parts[i].readBigUInt64LE(104)) !== Number(parts[i - 1].readBigUInt64LE(104)) + 1) throw new Error("gap");
}
const id = "0x" + read(height + 1).subarray(0, 32).toString("hex");

const r = await fetch(EXPLORER + height, { headers: { "user-agent": "outpost-relayer" } });
const api = (await r.json()) as { hash: string; canonical: boolean };
if ("0x" + api.hash !== id || !api.canonical) throw new Error(`explorer disagrees: ${api.hash}`);

mkdirSync(join(ROOT, "contracts/deployments"), { recursive: true });
const out = join(ROOT, "contracts/deployments/checkpoint.json");
writeFileSync(out, JSON.stringify({ height, id, context: "0x" + Buffer.concat(parts).toString("hex") }, null, 2) + "\n");
console.log(`checkpoint ${height} ${id} (explorer agrees) -> ${out}`);
