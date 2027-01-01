#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  printf 'Install Node.js from https://nodejs.org/ before starting.\n'
  exit 1
fi
exec node scripts/pilot.mjs "$@"
