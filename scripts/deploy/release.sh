#!/usr/bin/env bash
set -euo pipefail
umask 077
sha=$1
run=$2
profile=${3:-production}
[[ "$profile" == production || "$profile" == phase30-test ]]
[[ "$sha" =~ ^[0-9a-f]{40}$ && "$run" =~ ^[0-9]+-[0-9]+$ ]]
test "$(id -un)" = cdnn-deploy
base=/var/www/congdongngonngu/frontend
release="$base/.releases/$sha-$run"
test "$(pwd -P)" = "$release"
test "$(realpath "$base")" = "$base"
test "$(cat .source-sha)" = "$sha"
test "$(node -p 'process.versions.node.split(".")[0]')" = 24
test ! -L "$base/.deploy.lock"
# Transport already holds this descriptor while receiving the archive.
if [[ "${CDNN_TRANSPORT_LOCKED:-}" == 1 ]]; then
  test "$(readlink /proc/self/fd/9)" = "$base/.deploy.lock"
else
  exec 9> "$base/.deploy.lock"
fi
flock -n 9 || { echo 'Application deployment is already running' >&2; exit 1; }
test -d "$base/dist" && test ! -L "$base/dist"
candidate="$base/.cdnn-next-$sha-$run"
rollback="$base/.cdnn-rollback-$sha-$run"
test ! -e "$candidate" && test ! -L "$candidate"
test ! -e "$rollback" && test ! -L "$rollback"
# A previous interrupted activation must be classified before another exchange.
python3 scripts/deploy/retention.py --check --lock-fd 9
record() {
  local live_inode
  test ! -L "$base/.deployment-ledger.jsonl"
  live_inode=$(stat -c '%d:%i' "$base/dist")
  printf '{"attempted_sha":"%s","result":"%s","retained_original":"%s","rollback":"%s","live_inode":"%s","backup_inode":"%s","timestamp":"%s"}\n' "$sha" "$1" "$candidate" "$rollback" "$live_inode" "${old_inode:-}" "$(date -u +%FT%TZ)" >> "$base/.deployment-ledger.jsonl"
  node scripts/deploy/release-assets.cjs sync "$base/.deployment-ledger.jsonl" "$base"
}
prune() {
  # Retention is best effort after a durable terminal result; never roll back a
  # healthy deployment because cleanup was deferred.
  cd "$base"
  exec python3 "$release/scripts/deploy/retention.py" --apply --lock-fd 9 --post-deploy-status "$1"
}
before_intent() {
  local status=$?
  trap - EXIT INT TERM
  if [[ ! -e "$release/activation-intent.json" ]]; then
    record failed_before_intent
    prune "$status"
  fi
  exit "$status"
}
trap before_intent EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
node scripts/deploy/release-assets.cjs reserve "$base"
npm ci --include=dev
node scripts/deploy/build-profile.cjs build "$profile"
npm audit --omit=dev --audit-level=moderate
node scripts/deploy/verify.cjs artifact "$profile"
node scripts/deploy/release-assets.cjs space "$base" "$base/dist" "$release/dist"
printf '{"sha":"%s","profile":"%s"}\n' "$sha" "$profile" > dist/cdnn-release.json
node scripts/deploy/release-assets.cjs assets "$base/dist/assets" "$release/dist/assets"
# Retain an exact original and a separate rollback union for clients that saw new hashes.
cp -a "$base/dist" "$rollback"
node scripts/deploy/release-assets.cjs assets "$release/dist/assets" "$rollback/assets"
previous_index=$(node scripts/deploy/release-assets.cjs index-digest "$rollback")
# Verify the previous website before treating its exact original as a backup.
node scripts/deploy/verify.cjs "rollback:$previous_index" "$profile"
find dist "$rollback" -type d -exec chmod 755 {} +
find dist "$rollback" -type f -exec chmod 644 {} +
mv -T "$release/dist" "$candidate"
mkdir "$release/.exchange-a" "$release/.exchange-b"
python3 scripts/deploy/exchange.py "$release/.exchange-a" "$release/.exchange-b"
python3 scripts/deploy/exchange.py "$release/.exchange-a" "$release/.exchange-b"
rmdir "$release/.exchange-a" "$release/.exchange-b"
old_inode=$(stat -c '%d:%i' "$base/dist")
new_inode=$(stat -c '%d:%i' "$candidate")
rollback_inode=$(stat -c '%d:%i' "$rollback")
verify() {
  for attempt in $(seq 1 12); do
    if node scripts/deploy/verify.cjs "$1" "$profile"; then return 0; fi
    printf 'Verification retry %s/12\n' "$attempt"
    sleep 5
  done
  return 1
}
recover() {
  local status=$?
  trap - EXIT INT TERM
  local live_inode
  test ! -L "$base/.deployment-ledger.jsonl"
  live_inode=$(stat -c '%d:%i' "$base/dist")
  if [[ "$live_inode" == "$old_inode" ]]; then record failed_without_activation
  elif [[ "$live_inode" == "$new_inode" && "$(stat -c '%d:%i' "$candidate")" == "$old_inode" && "$(stat -c '%d:%i' "$rollback")" == "$rollback_inode" ]]; then
    if python3 scripts/deploy/exchange.py "$base/dist" "$rollback" && verify "rollback:$previous_index"; then record rolled_back; else record rollback_failed; fi
  else
    record rollback_failed
    echo 'Unknown release inode pair; operator inspection required' >&2
  fi
  prune "$status"
  exit "$status"
}
printf '{"sha":"%s","old_inode":"%s","new_inode":"%s","candidate":"%s","rollback_inode":"%s","previous_index":"%s"}\n' "$sha" "$old_inode" "$new_inode" "$candidate" "$rollback_inode" "$previous_index" > "$release/activation-intent.json"
node scripts/deploy/release-assets.cjs sync "$release/activation-intent.json" "$release" "$base"
trap recover EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
python3 scripts/deploy/exchange.py "$base/dist" "$candidate"
test "$(stat -c '%d:%i' "$base/dist")" = "$new_inode"
verify "$sha"
record verified
trap - EXIT INT TERM
printf 'DEPLOYED_SHA=%s RESULT=verified\n' "$sha"
prune 0
