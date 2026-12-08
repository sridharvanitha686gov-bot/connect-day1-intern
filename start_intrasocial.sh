#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
PYTHON_BIN="$ROOT/backend/.venv/bin/python"

if [ ! -x "$PYTHON_BIN" ]; then
  python3 -m venv "$ROOT/backend/.venv"
  "$PYTHON_BIN" -m pip install -r "$ROOT/backend/requirements.txt"
fi

cd "$ROOT/backend"
exec "$PYTHON_BIN" run.py
