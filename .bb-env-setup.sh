#!/usr/bin/env bash
set -euo pipefail
if [ ! -d node_modules ]; then
  npm ci --no-audit --no-fund --legacy-peer-deps
fi
if [ -d .githooks ]; then
  git config core.hooksPath .githooks
fi
