#!/usr/bin/env bash
# Contract tests for start-supabase-with-retry.sh; no Docker or Supabase stack required.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
helper="$script_dir/start-supabase-with-retry.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
fake_bin="$tmp/bin"
mkdir -p "$fake_bin"

cat > "$fake_bin/supabase" <<'STUB'
#!/usr/bin/env bash
count_file="${SUPABASE_TEST_COUNT_FILE:?}"
mode="${SUPABASE_TEST_MODE:?}"
count="$(cat "$count_file" 2>/dev/null || printf '0')"
count=$((count + 1))
printf '%s' "$count" > "$count_file"
case "$mode" in
  retry-success)
    if [[ "$count" -eq 1 ]]; then
      echo "toomanyrequests: Rate exceeded"
      exit 1
    fi
    echo "Supabase stack started"
    exit 0
    ;;
  permanent-failure)
    echo "invalid Supabase configuration"
    exit 42
    ;;
  persistent-rate-limit)
    echo "429 Too Many Requests"
    exit 9
    ;;
  *)
    echo "unknown test mode"
    exit 99
    ;;
esac
STUB
cat > "$fake_bin/sleep" <<'STUB'
#!/usr/bin/env bash
exit 0
STUB
chmod +x "$fake_bin/supabase" "$fake_bin/sleep"

run_helper() {
  local mode="$1"
  local count_file="$2"
  SUPABASE_TEST_MODE="$mode" SUPABASE_TEST_COUNT_FILE="$count_file" \
    PATH="$fake_bin:$PATH" bash "$helper" --exclude studio >/dev/null 2>&1
}

# One transient registry throttle must retry once and then succeed.
if ! run_helper retry-success "$tmp/retry-count"; then
  echo "Expected transient rate limit to recover on the second attempt." >&2
  exit 1
fi
[[ "$(cat "$tmp/retry-count")" -eq 2 ]]

# A deterministic configuration error must fail immediately without retry.
set +e
run_helper permanent-failure "$tmp/permanent-count"
status=$?
set -e
[[ "$status" -eq 42 ]]
[[ "$(cat "$tmp/permanent-count")" -eq 1 ]]

# A persistent rate limit must stop after exactly three attempts and fail.
set +e
run_helper persistent-rate-limit "$tmp/persistent-count"
status=$?
set -e
[[ "$status" -eq 9 ]]
[[ "$(cat "$tmp/persistent-count")" -eq 3 ]]

workflow_dir="$script_dir/../workflows"
if grep -RInE --include='*.yml' --include='*.yaml' -- '--exclude[[:space:]]+[^[:space:]]*inbucket' "$workflow_dir"; then
  echo "Supabase CLI 3.x uses 'mailpit', not the legacy 'inbucket' exclusion name." >&2
  exit 1
fi

echo "Supabase startup retry contract passed."
