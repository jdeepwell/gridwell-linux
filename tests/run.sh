#!/bin/sh
# Runs all unit tests (pure modules only, plain gjs). Exit code != 0 on failure.
set -u
cd "$(dirname "$0")/.."
status=0
for t in tests/*.test.js; do
    gjs -m "$t" || status=1
done
exit $status
