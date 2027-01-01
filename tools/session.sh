#!/bin/bash
# Starts a trading session: fresh contracts from a recent Parano1d block, headers kept current.
# A fresh deployment costs about 0.0001 test ETH; posting a day of missed headers costs about 0.1.
#
#   tools/session.sh deploy        new contracts, headers up to now, source verification, example payment
#   tools/session.sh watch [H]     keep posting new headers for H hours (default 2)
#
# After `deploy`, rebuild and publish web/ so the site reads the new addresses.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FORGE="${FORGE:-$HOME/.foundry/bin/forge}"
RPC="${BASE_SEPOLIA_RPC:-https://sepolia.base.org}"

case "${1:-}" in
  deploy)
    cd "$ROOT/tools/relayer"
    BIN="${PARAMO1D:-$HOME/parano1d-hunt/paramo1d/target/release/paramo1d}"
    "$BIN" run --artifacts "${ARTIFACTS:-$HOME/parano1d-hunt/artifacts}" --data-dir "$HOME/.outpost/paramo1d-mainnet" --once >/dev/null 2>&1
    node checkpoint.ts --behind "${BEHIND:-60}"
    cd "$ROOT/contracts"
    "$FORGE" build -q
    set -a; . ./.env; set +a
    "$FORGE" script script/Deploy.s.sol --rpc-url "$RPC" --private-key "$DEPLOYER_PRIVATE_KEY" --broadcast --slow | grep -E "HeaderStore|ReceiptVerifier|OrderBook|checkpoint|Error" || true
    cd "$ROOT/tools/relayer"
    node relay.ts --no-sync --count 100
    node relay.ts --count 100
    node sample.ts
    ;;
  watch)
    cd "$ROOT/tools/relayer"
    exec node relay.ts --watch 45 --hours "${2:-2}"
    ;;
  *)
    sed -n '2,9p' "$0"; exit 1 ;;
esac
