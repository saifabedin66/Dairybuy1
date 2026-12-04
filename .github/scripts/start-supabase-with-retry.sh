#!/usr/bin/env bash
# Retry only transient container-registry rate limits during disposable CI startup.
# Never retry migration, configuration, health-check, or application failures.
set -uo pipefail

if [[ $# -eq 0 ]]; then
  echo "Usage: $0 [supabase start arguments...]" >&2
  exit 2
fi

log_file="$(mktemp)"
trap 'rm -f "$log_file"' EXIT

for attempt in 1 2 3; do
  echo "Starting disposable Supabase stack (attempt ${attempt}/3)"
  if supabase start "$@" 2>&1 | tee "$log_file"; then
    exit 0
  else
    status=$?
  fi

  if ! grep -Eiq 'toomanyrequests|too many requests|rate exceeded|rate limit|429[[:space:]]+too many requests' "$log_file"; then
    echo "::error::Supabase startup failed for a non-rate-limit reason; refusing to retry."
    exit "$status"
  fi

  if [[ "$attempt" -eq 3 ]]; then
    echo "::error::Supabase image registry rate limit persisted after 3 bounded attempts."
    exit "$status"
  fi

  delay=$((attempt * 15))
  echo "::warning::Supabase image registry rate limit detected; retrying once after ${delay}s."
  sleep "$delay"
done
