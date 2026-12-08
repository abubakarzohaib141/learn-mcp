#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
test -s ARCHITECTURE.md || { echo "ARCHITECTURE.md is missing or empty" >&2; exit 1; }

violations="$(rg -n --glob '*.ts' '(DATABASE_URL|STEP06_CONNECTOR_PASSWORD|MIGRATION_DATABASE_URL)' src || true)"
if [[ -n "$violations" ]]; then
  echo "Architecture violation: database imports crossed the database boundary:" >&2
  echo "$violations" >&2
  exit 1
fi

if rg -n 'from ["'"'"']pg["'"'"']|import ["'"'"']pg["'"'"']' src/index.ts >/dev/null; then
  echo "Architecture violation: src/index.ts must not import the pg driver directly." >&2
  exit 1
fi

echo "Architecture check passed."

