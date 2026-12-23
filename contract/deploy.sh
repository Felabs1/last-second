#!/bin/bash
# Puts the referee and the fifteen race levels on Stellar's test network, from nothing.
# The test network is wiped a few times a year; run this again when that happens.
# Needs stellar-cli 30 and Rust. The account's secret stays in stellar-cli's own folder, never in here.
set -euo pipefail
cd "$(dirname "$0")"
who=last-second-referee
stellar keys public-key $who >/dev/null 2>&1 || stellar keys generate $who
stellar keys fund $who --network testnet >/dev/null 2>&1 || true # already funded is fine
stellar contract build --out-dir data
id=$(stellar contract deploy --wasm data/referee.wasm --source $who --network testnet -- --owner $who)
echo "$id" > testnet-id.txt
n=0
while read -r data; do
  tmp=$(mktemp); printf '%s' "$data" | xxd -r -p > "$tmp"
  stellar contract invoke --id "$id" --source $who --network testnet --send yes -- add_level --level $n --data-file-path "$tmp" </dev/null
  rm "$tmp"; n=$((n + 1))
done < <(sed -n 's/^L //p' data/jumps.txt)
echo "Referee ready: $id with $n levels"
