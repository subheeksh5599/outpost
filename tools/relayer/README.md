# OutPost relayer

Posts real Parano1d mainnet headers to the HeaderStore on Base Sepolia.

Header source: `paramo1d run --once` (the independent Parano1d verifier, built in
`~/parano1d-hunt/paramo1d`) syncs every mainnet header over mainnet P2P and checks it with the
node's own header rules, then writes raw 212-byte headers to
`<data-dir>/<bundle>/headers.bin`. The relayer runs that sync, finds where the store's best
branch meets the file's chain, and posts the next headers, two per transaction (about 14.3M gas,
under Base's 16,777,216 per-transaction cap).

```sh
npm install
node relay.ts --dry-run            # simulate + estimate the next batch against the live store, sends nothing
node relay.ts --count 24           # post 24 headers (reads DEPLOYER_PRIVATE_KEY from ../../contracts/.env)
node relay.ts --rpc http://127.0.0.1:8545 --store 0x...   # an anvil fork or a local chain
node checkpoint.ts --behind 40     # write ../../contracts/deployments/checkpoint.json for a new deployment
```

For a trading session use `tools/session.sh deploy`, then `tools/session.sh watch 3` (hours). It deploys
fresh contracts from a recent checkpoint, which is far cheaper than posting every missed header.

Options: `--watch SECONDS` with `--hours H` (keep posting), `--no-sync` (use the existing header file), `--batch N`, `--data-dir DIR`
(default `~/.outpost/paramo1d-mainnet`), `--paramo1d BIN`, `--artifacts DIR`, `--tip WEI`,
`--min-balance ETH` (default 0.01: stops before the balance drops under this reserve).

Cost on Base Sepolia at about 0.006 gwei: about 0.000086 ETH per two headers.
